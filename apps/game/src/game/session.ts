// Fait avancer une manche : applique les actions, fait jouer les bots et montre leurs coups.
// Ne connaît pas l'affichage : il s'abonne et lit `view()`.
import type { Action, CoreApi, EngineApi, EngineMove, GameResult, GameState, PlayerIndex, PublicEvent, RuleError, TableSet, TileId } from '@rumikube/bridge';
import type { Places } from '../table/places';
import { ME, isSolo, type Match } from './match';
import { applyStep } from './steps';

export interface SessionView {
  match: Match;
  state: GameState;
  history: PublicEvent[];
  /** La table à montrer : pendant le coup d'un bot ou d'un ami, elle avance étape par étape. */
  table: TableSet[];
  phase: 'human' | 'thinking' | 'moving' | 'over';
  /** Tuiles posées par les adversaires depuis mon dernier tour. */
  lastTiles: TileId[];
  /** Tuiles que je viens de piocher. */
  drawn: TileId[];
  /** Mon dernier coup, et la position où je l'ai joué. */
  lastMove: { state: GameState; action: Action } | null;
}

export interface SessionOptions {
  core: CoreApi;
  engine: Pick<EngineApi, 'botMove' | 'bestPlay'>;
  match: Match;
  /** Laisse le temps de voir : réflexion d'un bot, ou étape de son coup. S'interrompt avec `signal`. */
  pause: (moment: 'thinking' | 'step', signal: AbortSignal) => Promise<void>;
  /** Appelé après chaque action, pour la sauvegarde. */
  onChange: (match: Match, result: GameResult | null) => void;
}

/** Celui qui remplace un ami absent. */
const STAND_IN = { level: 10, persona: 'balanced' } as const;

/** Celui qui tient l'appareil : moi, ou chacun à son tour quand on joue à plusieurs dessus. */
const viewerOf = ({ online }: Match, { seats, current }: GameState): PlayerIndex => online?.me ?? (seats.every((seat) => seat.kind === 'human') ? current : ME);

function lastIndexOf(history: readonly PublicEvent[], player: PlayerIndex): number {
  for (let i = history.length - 1; i >= 0; i--) if (history[i]!.player === player) return i;
  return -1;
}

const actionOf = (move: EngineMove): Action => (move.type === 'play' ? { type: 'play', table: move.table } : move);

const drawOrPass = ({ pool, hasDrawn }: GameState): { type: 'draw' | 'pass' } => ({ type: pool.length > 0 && !hasDrawn ? 'draw' : 'pass' });

/** Toutes les tuiles de la table, plus certaines de la main de celui qui joue, chacune une fois. */
function isDraftOf({ table, racks, current }: GameState, draft: unknown): draft is TableSet[] {
  if (!Array.isArray(draft) || !draft.every((set) => typeof set?.id === 'string' && Array.isArray(set.tiles) && set.tiles.length > 0)) return false;
  const tiles = (draft as TableSet[]).flatMap((set) => set.tiles);
  const shown = new Set(tiles);
  const known = table.flatMap((set) => set.tiles);
  const allowed = new Set([...known, ...racks[current]!]);
  return shown.size === tiles.length && new Set(draft.map(({ id }) => id)).size === draft.length
    && known.every((tile) => shown.has(tile)) && tiles.every((tile) => allowed.has(tile));
}

export class GameSession {
  readonly #options: SessionOptions;
  readonly #listeners = new Set<() => void>();
  #view: SessionView;
  #running: AbortController | null = null;
  /** En ligne : les places que l'hôte fait jouer par un bot. */
  #standIns: ReadonlySet<number> = new Set();
  #places: Places;
  /** L'indice du tour, demandé une seule fois au moteur. */
  #hint: { state: GameState; move: Promise<EngineMove | null> } | null = null;

  constructor(options: SessionOptions) {
    this.#options = options;
    this.#places = options.match.places ?? {};
    const { state, history } = options.core.replay(options.match.record);
    this.#view = this.#viewOf(options.match, state, history, [], null);
  }

  view = (): SessionView => this.#view;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Lance ou relance les bots. Sans effet s'ils jouent déjà ou si c'est au joueur. */
  start(): void {
    if (!this.#running && this.#isBotTurn()) void this.#runBots();
  }

  /** En ligne, seul l'hôte fait jouer les bots ; les autres reçoivent leurs coups. */
  #isBotTurn(): boolean {
    const { phase, match: { online }, state } = this.#view;
    return phase === 'thinking' && (!online || (online.me === ME && (state.seats[state.current]!.kind === 'bot' || this.#standIns.has(state.current))));
  }

  /** Les places des amis absents, à faire jouer par un bot. */
  standIn(players: ReadonlySet<number>): void {
    this.#standIns = players;
    if (this.#running && !this.#isBotTurn()) this.pause();
    this.start();
  }

  /**
   * Les actions d'un autre appareil, à partir de la numéro `from`. Celles déjà jouées à l'identique sont sautées,
   * et si l'une diffère, c'est la nouvelle qui compte. Rend faux, sans rien changer, si elles ne se suivent pas.
   */
  receive(from: number, actions: readonly Action[]): boolean {
    const { match, lastMove, drawn } = this.#view;
    const mine = match.record.actions;
    if (from > mine.length) return false;
    let at = 0;
    while (at < actions.length && from + at < mine.length && JSON.stringify(actions[at]) === JSON.stringify(mine[from + at])) at++;
    const fresh = actions.slice(at);
    if (fresh.length === 0) return true;
    this.dispose();
    if (from + at === mine.length && fresh.length === 1) {
      if (this.#apply(fresh[0]!)) return false;
    } else {
      const record = { ...match.record, actions: [...mine.slice(0, from + at), ...fresh] };
      const { state, history } = this.#options.core.replay(record);
      const before = this.#view.phase === 'over' ? match.scores.slice(0, -1) : match.scores;
      const scores = state.result ? [...before, state.result.points] : before;
      this.#show(this.#viewOf({ ...match, record, scores }, state, history, drawn, lastMove));
      this.#save();
    }
    this.start();
    return true;
  }

  /**
   * En ligne : la table telle qu'un autre joueur est en train de l'arranger, après `count` actions.
   * Rien n'est joué : le coup validé, la pioche ou le brouillon suivant la remplace.
   */
  preview(count: number, table: TableSet[]): void {
    const { match, state, phase } = this.#view;
    if (phase !== 'thinking' || this.#running || count !== match.record.actions.length || !isDraftOf(state, table)) return;
    this.#show({ ...this.#view, table });
  }

  dispose(): void {
    this.#running?.abort();
    this.#running = null;
  }

  /** Arrête les bots, même au milieu d'un coup : ils le rejoueront. `start` les relance. */
  pause(): void {
    this.dispose();
    const { match, state, history, drawn, lastMove } = this.#view;
    this.#show(this.#viewOf(match, state, history, drawn, lastMove));
  }

  play = (table: TableSet[]): RuleError | null => this.#human({ type: 'play', table });
  /** Pioche ; passe s'il n'y a plus de tuiles, ou finit le tour si l'on a déjà pioché. */
  draw = (): RuleError | null => this.#human(drawOrPass(this.#view.state));
  timeout = (): RuleError | null => this.#human({ type: 'timeout' });

  resign(): void {
    if (this.#view.phase === 'over') return;
    this.dispose();
    this.#apply({ type: 'resign', player: viewerOf(this.#view.match, this.#view.state) });
  }

  canTakeBack(): boolean {
    const { match, phase } = this.#view;
    return phase === 'human' && match.setup.undo !== false && isSolo(match.record) && this.#myLastTurn() >= 0;
  }

  /** Revient au début de mon dernier tour. */
  takeBack(): void {
    if (!this.canTakeBack()) return;
    const { match } = this.#view;
    const record = { ...match.record, actions: match.record.actions.slice(0, this.#myLastTurn()) };
    const { state, history } = this.#options.core.replay(record);
    this.#show(this.#viewOf({ ...match, record, assisted: true }, state, history, [], null));
    this.#save();
  }

  /** Ce moment de la partie : le même après un rechargement ou un tour annulé. */
  #moment(): string {
    const { scores, record } = this.#view.match;
    return `${scores.length}:${record.actions.length}`;
  }

  /** En ligne, jamais : la partie se joue à armes égales. */
  canHint(): boolean {
    const { online, setup: { hints }, hintAt } = this.#view.match;
    return !online && hints !== false && (hints !== 1 || hintAt === undefined || hintAt === this.#moment());
  }

  /** Le meilleur coup à poser, ou null s'il n'y en a pas. La partie ne compte plus pour l'Elo. */
  hint = (): Promise<EngineMove | null> => {
    if (!this.canHint()) return Promise.resolve(null);
    const { match, state, history } = this.#view;
    if (this.#hint?.state === state) return this.#hint.move;
    const move = this.#options.engine.bestPlay(this.#options.core.viewFor(state, viewerOf(match, state), history));
    this.#hint = { state, move };
    const before = match.hintAt;
    const hintAt = this.#moment();
    move.catch(() => {
      if (this.#hint?.move === move) this.#hint = null;
      // Un indice raté ne se perd pas.
      const { match: { hintAt: at, ...rest } } = this.#view;
      if (before !== undefined || at !== hintAt) return;
      this.#show({ ...this.#view, match: rest });
      this.#save();
    });
    if (!match.assisted || before !== hintAt) {
      this.#show({ ...this.#view, match: { ...match, assisted: true, hintAt } });
      this.#save();
    }
    return move;
  };

  places = (): Places => this.#places;

  /** Hors de `view` : une combinaison déplacée ne change rien à la partie. */
  keepPlaces(places: Places): void {
    if (places === this.#places) return;
    this.#places = places;
    if (this.#view.phase !== 'over') this.#save();
  }

  #save(): void {
    const { match, state } = this.#view;
    this.#options.onChange({ ...match, places: this.#places }, state.result);
  }

  /** La première action de mon dernier tour : il peut en compter deux, piocher puis poser. */
  #myLastTurn(): number {
    const { history } = this.#view;
    const last = lastIndexOf(history, ME);
    return last > 0 && history[last - 1]!.player === ME ? last - 1 : last;
  }

  #human(action: Action): RuleError | null {
    if (this.#view.phase !== 'human') return null;
    const error = this.#apply(action);
    if (!error) this.start();
    return error;
  }

  /** Applique une action. En cas de refus, rien ne change. */
  #apply(action: Action): RuleError | null {
    const { match, state, history } = this.#view;
    const applied = this.#options.core.applyAction(state, action);
    if (!applied.ok) return applied.error;

    const next = applied.state;
    const viewer = viewerOf(match, state);
    const mine = applied.events.some((event) => event.player === viewer);
    const had = new Set(state.racks[viewer]);
    const drawn = mine ? next.racks[viewer]!.filter((tile) => !had.has(tile)) : this.#view.drawn;
    const lastMove = mine ? { state, action } : this.#view.lastMove;
    const record = { ...match.record, actions: [...match.record.actions, action] };
    const scores = next.result ? [...match.scores, next.result.points] : match.scores;
    this.#show(this.#viewOf({ ...match, record, scores }, next, [...history, ...applied.events], drawn, lastMove));
    this.#save();
    return null;
  }

  #viewOf(match: Match, state: GameState, history: PublicEvent[], drawn: TileId[], lastMove: SessionView['lastMove']): SessionView {
    const since = history.slice(lastIndexOf(history, viewerOf(match, state)) + 1);
    return {
      match,
      state,
      history,
      table: state.table,
      phase: state.result ? 'over' : (match.online ? match.online.me === state.current : state.seats[state.current]!.kind === 'human') ? 'human' : 'thinking',
      lastTiles: since.flatMap((event) => (event.type === 'played' ? event.tiles : [])),
      drawn,
      lastMove,
    };
  }

  #show(view: SessionView): void {
    this.#view = view;
    for (const listener of this.#listeners) listener();
  }

  async #runBots(): Promise<void> {
    const controller = new AbortController();
    this.#running = controller;
    const { signal } = controller;
    try {
      while (this.#isBotTurn()) await this.#botTurn(signal);
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      if (this.#running === controller) this.#running = null;
    }
  }

  async #botTurn(signal: AbortSignal): Promise<void> {
    const { core, pause } = this.#options;
    const { state, history } = this.#view;
    const player: PlayerIndex = state.current;
    const seat = state.seats[player]!;
    const { level, persona } = seat.kind === 'bot' ? seat : STAND_IN;

    let move: EngineMove;
    try {
      const view = core.viewFor(state, player, history);
      const seed = `${state.seed}:${state.turn}`;
      const [found] = await Promise.all([this.#options.engine.botMove(view, level, persona, seed, signal), pause('thinking', signal)]);
      const checked = core.applyAction(state, actionOf(found));
      if (!checked.ok) throw new Error(`coup de bot refusé : ${checked.error.code}`);
      move = found;
    } catch (error) {
      signal.throwIfAborted();
      // Une partie ne doit jamais rester bloquée par un bot.
      console.error(error);
      move = drawOrPass(state);
    }
    signal.throwIfAborted();

    if (move.type === 'play') {
      // L'ami qu'il remplace a pu laisser un brouillon.
      this.#show({ ...this.#view, table: state.table });
      for (const step of move.steps) {
        this.#show({ ...this.#view, phase: 'moving', table: applyStep(this.#view.table, step) });
        await pause('step', signal);
        signal.throwIfAborted();
      }
    }
    this.#apply(actionOf(move));
  }
}
