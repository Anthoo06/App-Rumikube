// Une table en ligne. L'hôte fait foi : il tient la liste des joueurs et les actions de la manche, et joue les bots.
// Les messages peuvent se perdre ou arriver deux fois. Chacun redit donc régulièrement où il en est,
// et l'hôte renvoie ce qui manque. Ne connaît ni l'affichage ni le réseau.
import type { Action, GameRecord, PlayerIndex, TableSet } from '@rumikube/bridge';
import { isMatchOver, type GameSetup, type Match } from '../game/match';
import type { GameSession } from '../game/session';
import { isSameTable, type Places } from '../table/places';
import { mergeLayout, stampMoves, type Layout } from './layout';

export const MAX_PEOPLE = 4;
const BEAT = 4000;
/** Sans nouvelles depuis ce temps, un joueur est absent ; puis il quitte la table si rien n'est commencé. */
const AWAY = 13_000;
const GONE = 40_000;
/** Actions par message : les relais refusent les trop grands. */
const CHUNK = 20;
const NAME_LENGTH = 20;

/** `tag` : pour l'ajouter en ami d'un geste. */
export interface Person { id: string; name: string; isHere: boolean; tag?: string }

/** La manche sans ses actions, telle que l'hôte l'envoie. */
interface Round { id: string; setup: GameSetup; scores: number[][]; initial: GameRecord['initial']; people: (string | null)[] }
interface Progress { key: string; count: number }

type Body =
  /** `isOpen` : on peut encore entrer. `game` : la manche en cours, ou la dernière. */
  | { type: 'table'; people: Person[]; bots: number; isOpen: boolean; game: Progress | null }
  | { type: 'round'; round: Round }
  | { type: 'actions'; key: string; start: number; actions: Action[] }
  /** La table que quelqu'un arrange en ce moment, après `count` actions. Pour voir seulement. `layout` : où il la pose. */
  | { type: 'draft'; key: string; count: number; table: TableSet[]; layout: Layout }
  /** Des combinaisons changent de place. Permis à tous, à tout moment. */
  | { type: 'layout'; key: string; layout: Layout }
  | { type: 'here'; name: string; tag?: string; game: Progress | null }
  | { type: 'bye' };
/** `n` : grandit toujours, même après un redémarrage. `to` : pour un seul joueur. */
type Message = Body & { from: string; n: number; to?: string };

export interface RoomView {
  code: string;
  isHost: boolean;
  me: string;
  isOnline: boolean;
  /** L'hôte en premier. Vide tant que la table n'a pas répondu. */
  people: Person[];
  bots: number;
  /** Pourquoi l'on ne peut pas entrer, ou plus rester. */
  refused: 'full' | 'started' | 'closed' | null;
  /** Où sont les combinaisons, les mêmes places pour tous. */
  layout: Layout;
}

export interface RoomOptions {
  code: string;
  isHost: boolean;
  me: string;
  name: string;
  tag?: string;
  send: (message: unknown) => void;
  /** Une nouvelle manche arrive de l'hôte. L'appel attend qu'elle soit ouverte, avec `attach`. */
  onRound: (match: Match) => Promise<void>;
  /** Quand l'hôte rouvre sa partie : les joueurs déjà placés, et le nombre de bots. */
  people?: Person[];
  bots?: number;
  now?: () => number;
}

const keyOf = (match: Match): string => match.record.initial.seed;

export class Room {
  readonly #options: RoomOptions;
  readonly #now: () => number;
  readonly #listeners = new Set<() => void>();
  readonly #lastNumber = new Map<string, number>();
  readonly #heardAt = new Map<string, number>();
  /** Remplacés par un bot jusqu'à leur retour. */
  readonly #replaced = new Set<string>();
  #view: RoomView;
  #session: GameSession | null = null;
  #unsubscribe: (() => void) | null = null;
  /** Actions que les autres ont déjà reçues de moi, ou moi d'eux. */
  #sent = 0;
  /** Ma table en cours d'arrangement, ou celle du bot que je fais jouer. */
  #draft: { count: number; table: TableSet[] } | null = null;
  #number = 0;
  #queue: Promise<void> = Promise.resolve();
  #beat: ReturnType<typeof setInterval>;

  constructor(options: RoomOptions) {
    this.#options = options;
    this.#now = options.now ?? Date.now;
    const { code, isHost, me, name, tag } = options;
    const people = isHost ? [{ id: me, name, isHere: true, ...(tag && { tag }) }, ...(options.people ?? []).filter(({ id }) => id !== me)] : [];
    for (const { id } of people) this.#heardAt.set(id, this.#now());
    this.#view = { code, isHost, me, isOnline: false, people, bots: options.bots ?? 0, refused: null, layout: {} };
    this.#beat = setInterval(() => this.beat(), BEAT);
  }

  view = (): RoomView => this.#view;
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Une manche commencée, tant que toute la rencontre n'est pas finie. */
  isPlaying = (): boolean => this.#session !== null && !isMatchOver(this.#session.view().match);

  setOnline(isOnline: boolean): void {
    this.#show({ isOnline });
    if (isOnline) this.beat();
  }

  setBots(bots: number): void {
    this.#show({ bots });
    this.beat();
  }

  /** Redit où j'en suis. */
  beat(): void {
    const { isHost, refused } = this.#view;
    if (refused) return;
    if (isHost) {
      this.#lookAround();
      this.#sendTable();
    } else {
      this.#lookAround();
      this.#send({ type: 'here', name: this.#options.name, tag: this.#options.tag, game: this.#progress() });
    }
    // Les derniers ont pu se perdre.
    this.#sendDraft();
    this.#sendLayout(isHost ? this.#view.layout : this.#mine());
  }

  /**
   * Ma table telle que je la vois. Les autres voient mes tuiles se poser sans attendre la fin de mon tour,
   * et bouger même hors de mon tour. `isMine` : j'ai fait un geste. Sinon, les places viennent du jeu, et ce sont celles de l'hôte qui comptent.
   */
  arrange = (table: TableSet[], places: Places, isMine: boolean): void => {
    if (!this.#session) return;
    const { isHost, me, layout } = this.#view;
    const moved = isMine || isHost ? stampMoves(layout, table.map(({ id }) => id), places, me) : null;
    if (moved) this.#show({ layout: { ...layout, ...moved } });
    if (this.#session.view().phase === 'human' && this.#keepDraft(table)) this.#sendDraft();
    else if (moved) this.#sendLayout(moved);
  };

  /** Faux si les autres la voient déjà ainsi. */
  #keepDraft(table: TableSet[]): boolean {
    const { state, match } = this.#session!.view();
    const count = match.record.actions.length;
    if (isSameTable(this.#draft?.count === count ? this.#draft.table : state.table, table)) return false;
    this.#draft = { count, table };
    return true;
  }

  /** La manche ouverte à l'écran. L'hôte l'annonce aux autres. */
  attach(session: GameSession): void {
    this.#unsubscribe?.();
    if (this.#progress()?.key !== keyOf(session.view().match)) this.#show({ layout: {} });
    this.#session = session;
    this.#draft = null;
    this.#sent = session.view().match.record.actions.length;
    this.#unsubscribe = session.subscribe(() => this.#publish());
    if (!this.#view.isHost || !this.isPlaying()) return;
    this.#applyReplaced();
    this.#sendRound();
    this.beat();
  }

  isReplaced = (id: string): boolean => this.#replaced.has(id);

  /** L'hôte fait jouer un bot à la place de cette personne, jusqu'à son retour. */
  replace(id: string): void {
    this.#replaced.add(id);
    this.#applyReplaced();
    this.#show({});
  }

  /** Quitte la table pour de bon. */
  leave(): void {
    if (!this.#view.refused) this.#send({ type: 'bye' });
    this.close();
  }

  close(): void {
    clearInterval(this.#beat);
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    this.#session = null;
  }

  /** Un message déchiffré. Traités un par un : ouvrir une manche prend du temps. */
  receive(value: unknown): Promise<void> {
    this.#queue = this.#queue.then(async () => {
      try {
        await this.#read(value as Message);
      } catch (error) {
        // Un message abîmé ne doit pas arrêter la partie.
        console.warn(error);
      }
    });
    return this.#queue;
  }

  async #read(message: Message): Promise<void> {
    if (typeof message !== 'object' || message === null) return;
    const { from, n, to } = message;
    const { me, isHost, refused } = this.#view;
    if (typeof from !== 'string' || !Number.isFinite(n) || from === me || refused) return;
    // Le même message passe par plusieurs relais.
    if (n <= (this.#lastNumber.get(from) ?? 0)) return;
    this.#lastNumber.set(from, n);
    if (to !== undefined && to !== me) return;
    if (message.type === 'draft' || message.type === 'layout') return this.#watch(message);
    if (isHost) this.#asHost(message);
    else await this.#asGuest(message);
  }

  /** Les places de tous ; mais le brouillon seulement de celui dont c'est le tour, ou de l'hôte quand il fait jouer un bot. */
  #watch(message: Message & { type: 'draft' | 'layout' }): void {
    const { from, key } = message;
    if (!this.#session || key !== this.#progress()!.key || this.#replaced.has(from) || this.#seatOf(from) === null) return;
    const layout = mergeLayout(this.#view.layout, message.layout);
    if (layout !== this.#view.layout) this.#show({ layout });
    const { current } = this.#session.view().state;
    if (message.type === 'draft' && (this.#seatOf(from) === current || from === this.#view.people[0]?.id)) this.#session.preview(message.count, message.table);
  }

  #asHost(message: Message): void {
    const { from } = message;
    if (message.type === 'here') this.#welcome(from, String(message.name).trim().slice(0, NAME_LENGTH) || '?', message.game, message.tag);
    else if (message.type === 'bye') this.#farewell(from);
    else if (message.type === 'actions' && message.key === this.#progress()?.key) this.#accept(from, message.start, message.actions);
  }

  #welcome(id: string, name: string, game: Progress | null, tag?: string): void {
    const { people, bots } = this.#view;
    const known = people.some((person) => person.id === id);
    if (!known) {
      // Trop tard ou complet : la liste envoyée le lui dira.
      if (this.isPlaying() || people.length >= MAX_PEOPLE) return this.#sendTable(id);
      this.#heardAt.set(id, this.#now());
      this.#show({ people: [...people, { id, name, isHere: true, ...(tag && { tag: String(tag) }) }], bots: Math.min(bots, MAX_PEOPLE - people.length - 1) });
      return this.#sendTable();
    }
    this.#heardAt.set(id, this.#now());
    this.#lookAround();
    if (this.#replaced.delete(id)) this.#applyReplaced();
    const mine = this.#progress();
    if (!mine || this.#seatOf(id) === null) return;
    if (game?.key !== mine.key) this.#sendRound(id);
    else if (game.count < mine.count) this.#sendActions(game.count, id);
  }

  #farewell(id: string): void {
    if (this.isPlaying() && this.#seatOf(id) !== null) {
      this.#heardAt.set(id, -Infinity);
      this.#lookAround();
      this.replace(id);
    } else this.#show({ people: this.#view.people.filter((person) => person.id !== id) });
    this.#sendTable();
  }

  /** Les actions d'un ami. Seulement à son tour, sauf pour abandonner. */
  #accept(id: string, from: number, actions: readonly Action[]): void {
    const session = this.#session!;
    const seat = this.#seatOf(id);
    if (seat === null || !Array.isArray(actions)) return;
    for (const [i, action] of actions.entries()) {
      const { state, match } = session.view();
      const count = match.record.actions.length;
      if (from + i < count) continue;
      const isAllowed = action.type === 'resign' ? action.player === seat : state.current === seat;
      // Refusée : je lui renvoie la manche telle qu'elle est.
      if (from + i > count || !isAllowed || !session.receive(count, [action])) return this.#sendRound(id);
    }
  }

  async #asGuest(message: Message): Promise<void> {
    const { me, people } = this.#view;
    const host = people[0]?.id;
    if (message.type === 'table') {
      if (host && host !== message.from) return;
      this.#heardAt.set(message.from, this.#now());
      const isSeated = message.people.some(({ id }) => id === me);
      if (!isSeated && !message.isOpen) return this.#show({ people: message.people, refused: 'started' });
      if (!isSeated && message.people.length >= MAX_PEOPLE) return this.#show({ people: message.people, refused: 'full' });
      this.#show({ people: message.people, bots: message.bots });
      const mine = this.#progress();
      if (!isSeated || (message.game && (message.game.key !== mine?.key || message.game.count > mine.count))) this.beat();
      // Mon dernier coup n'est pas arrivé.
      else if (message.game && mine && message.game.count < mine.count) this.#sendActions(message.game.count);
      return;
    }
    if (message.from !== host) return;
    this.#heardAt.set(message.from, this.#now());
    if (message.type === 'round') {
      const { people: seats, initial, ...round } = message.round;
      const seat = seats.indexOf(me);
      if (seat < 0) return;
      await this.#options.onRound({
        ...round, version: 1, record: { version: 1, initial, actions: [] }, assisted: true,
        online: { code: this.#view.code, me: seat as PlayerIndex, people: seats },
      });
    } else if (message.type === 'actions') {
      if (!this.#session || message.key !== this.#progress()?.key) return this.beat();
      // Déjà connues de l'hôte : ne pas les lui renvoyer.
      this.#sent = Infinity;
      const follows = this.#session.receive(message.start, message.actions);
      this.#sent = this.#progress()!.count;
      if (!follows) this.beat();
    } else if (message.type === 'bye') this.#show({ refused: 'closed' });
  }

  #publish(): void {
    const { phase, table } = this.#session!.view();
    if (phase === 'moving' && this.#keepDraft(table)) this.#sendDraft();
    const count = this.#progress()!.count;
    if (count <= this.#sent) return;
    const from = this.#sent;
    this.#sent = count;
    this.#sendActions(from);
  }

  #progress(): Progress | null {
    if (!this.#session) return null;
    const { match } = this.#session.view();
    return { key: keyOf(match), count: match.record.actions.length };
  }

  #seatOf(id: string): number | null {
    const seat = this.#session?.view().match.online?.people.indexOf(id) ?? -1;
    return seat < 0 ? null : seat;
  }

  #applyReplaced(): void {
    this.#session?.standIn(new Set([...this.#replaced].flatMap((id) => this.#seatOf(id) ?? [])));
  }

  /** Qui est là, qui ne l'est plus. Un invité ne surveille que l'hôte, qui lui dit le reste. */
  #lookAround(): void {
    const { isHost, me, people } = this.#view;
    const now = this.#now();
    const silence = (id: string) => (id === me ? 0 : now - (this.#heardAt.get(id) ?? -Infinity));
    const next = people
      .filter(({ id }) => !isHost || this.isPlaying() || silence(id) < GONE)
      .map((person, i) => (isHost || i === 0 ? { ...person, isHere: silence(person.id) < AWAY } : person));
    if (next.length !== people.length || next.some(({ isHere }, i) => isHere !== people[i]!.isHere)) this.#show({ people: next });
  }

  #sendTable(to?: string): void {
    const { people, bots } = this.#view;
    this.#send({ type: 'table', people, bots, isOpen: !this.isPlaying(), game: this.#progress() }, to);
  }

  #sendRound(to?: string): void {
    const { match } = this.#session!.view();
    const { id, setup, scores, record, online } = match;
    // Les scores comptent déjà la manche si elle est finie : l'invité la rejouera.
    const before = this.#session!.view().phase === 'over' ? scores.slice(0, -1) : scores;
    this.#send({ type: 'round', round: { id, setup, scores: before, initial: record.initial, people: online!.people } }, to);
    if (record.actions.length > 0) this.#sendActions(0, to);
  }

  #sendActions(start: number, to?: string): void {
    const { match } = this.#session!.view();
    const { actions } = match.record;
    for (let from = start; from < actions.length; from += CHUNK) this.#send({ type: 'actions', key: keyOf(match), start: from, actions: actions.slice(from, from + CHUNK) }, to);
  }

  #sendDraft(): void {
    const mine = this.#progress();
    if (this.#draft && this.#draft.count === mine?.count) this.#send({ type: 'draft', key: mine.key, ...this.#draft, layout: this.#mine() });
  }

  /** Les places que j'ai choisies. */
  #mine = (): Layout => Object.fromEntries(Object.entries(this.#view.layout).filter(([, { by }]) => by === this.#view.me));

  /** Seulement les combinaisons encore sur la table. */
  #sendLayout(layout: Layout): void {
    if (!this.#session) return;
    const { match, table } = this.#session.view();
    const known = table.flatMap(({ id }) => (layout[id] ? [[id, layout[id]]] : []));
    if (known.length > 0) this.#send({ type: 'layout', key: keyOf(match), layout: Object.fromEntries(known) });
  }

  #send(body: Body, to?: string): void {
    this.#number = Math.max(this.#number + 1, this.#now());
    this.#options.send({ ...body, from: this.#view.me, n: this.#number, ...(to !== undefined && { to }) });
  }

  #show(changes: Partial<RoomView>): void {
    this.#view = { ...this.#view, ...changes };
    for (const listener of this.#listeners) listener();
  }
}
