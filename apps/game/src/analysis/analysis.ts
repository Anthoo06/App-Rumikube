// Ce que l'analyseur montre d'une partie : un tour, ses coups et leurs étapes.
import type { Action, AnalysisInput, CoreApi, EngineMove, GameConfig, GameRecord, GameState, MoveStep, PlayerIndex, PlayerView, Position, Seat, TableSet, TileId } from '@rumikube/bridge';
import { applyStep } from '../game/steps';
import type { Language } from '../i18n';
import { describeStep } from '../table/hint';

export type AnalysisMode = 'player' | 'open';

/** La partie juste avant l'action `index`. */
export interface Moment {
  state: GameState;
  /** Le joueur au trait. */
  player: PlayerIndex;
  view: PlayerView;
  /** Le coup joué, ou null s'il n'y a rien à évaluer : abandon ou temps écoulé. */
  played: Action | null;
  /** Tuiles posées par les autres depuis son dernier tour. */
  lastTiles: TileId[];
}

export function momentAt(core: CoreApi, record: GameRecord, index: number): Moment {
  const { state, history } = core.replay(record, index);
  const player = state.current;
  const action = record.actions[index];
  const lastTiles: TileId[] = [];
  for (let i = history.length - 1; i >= 0 && history[i]!.player !== player; i--) {
    const event = history[i]!;
    if (event.type === 'played') lastTiles.push(...event.tiles);
  }
  const isMove = action?.type === 'play' || action?.type === 'draw' || action?.type === 'pass';
  return { state, player, view: core.viewFor(state, player, history), played: isMove ? action : null, lastTiles };
}

/** Une position composée. Les mains cachées de `state` sont tirées au sort : seule leur taille compte. */
export function momentOf(core: CoreApi, position: Position, seats: Seat[], config: GameConfig): Moment {
  const state = core.gameFromPosition(position, seats, config, 'position');
  return { state, player: state.current, view: core.viewFor(state, state.current, []), played: null, lastTiles: [] };
}

export const inputOf = ({ state, view }: Moment, mode: AnalysisMode): AnalysisInput =>
  (mode === 'open' ? { mode, state } : { mode, view });

const tilesOf = (table: readonly TableSet[]): TileId[] => table.flatMap((set) => set.tiles);

/** Deux coups qui posent les mêmes tuiles comptent comme le même, comme dans le moteur. */
export function keyOf(move: EngineMove | Action, before: readonly TableSet[]): string {
  if (move.type !== 'play') return move.type;
  const had = new Set(tilesOf(before));
  const placed = 'tiles' in move ? move.tiles : tilesOf(move.table).filter((tile) => !had.has(tile));
  return [...placed].sort((a, b) => a - b).join();
}

export const isPlayed = ({ state, played }: { state: { table: TableSet[] }; played: Action | null }, move: EngineMove): boolean =>
  played !== null && keyOf(played, state.table) === keyOf(move, state.table);

/** Des entiers dont la somme fait 100. */
export function percents(rates: readonly number[]): number[] {
  const whole = rates.map((rate) => Math.floor(rate * 100 + 1e-9));
  const missing = 100 - whole.reduce((sum, value) => sum + value, 0);
  const byRest = rates.map((rate, i) => ({ i, rest: rate * 100 - whole[i]! })).sort((a, b) => b.rest - a.rest);
  for (const { i } of byRest.slice(0, missing)) whole[i]!++;
  return whole;
}

/** La table avant la première étape, puis après chacune. */
export const tablesOf = (table: TableSet[], steps: readonly MoveStep[]): TableSet[][] =>
  steps.reduce((tables, step) => [...tables, applyStep(tables.at(-1)!, step)], [table]);

/** `table` : celle d'avant l'étape. */
export const stepText = (language: Language, step: MoveStep, table: readonly TableSet[]): string =>
  describeStep(language, step, table);
