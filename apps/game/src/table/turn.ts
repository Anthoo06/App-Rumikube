// Brouillon du tour en cours. La partie ne change que lorsque la table est validée.
import { JOKER_KIND, kindOf, type TableSet, type TileId } from '@rumikube/bridge';
import type { Rules } from './gestures';

export interface TurnStart {
  rack: TileId[];
  table: TableSet[];
  opened: boolean;
  openingPoints: number;
}

export interface Turn {
  start: TurnStart;
  table: TableSet[];
  past: TableSet[][];
  future: TableSet[][];
}

export type TurnProblem =
  | { code: 'nothing-played' }
  | { code: 'invalid-sets'; count: number }
  | { code: 'opening-too-low'; missing: number };

export type SortMode = 'color' | 'number';

const tilesOf = (table: readonly TableSet[]): Set<TileId> => new Set(table.flatMap((set) => set.tiles));

export const beginTurn = (start: TurnStart): Turn => ({ start, table: start.table, past: [], future: [] });

export const change = (turn: Turn, table: TableSet[]): Turn =>
  ({ ...turn, table, past: [...turn.past, turn.table], future: [] });

export function undo(turn: Turn): Turn {
  const table = turn.past.at(-1);
  return table ? { ...turn, table, past: turn.past.slice(0, -1), future: [turn.table, ...turn.future] } : turn;
}

export function redo(turn: Turn): Turn {
  const [table, ...future] = turn.future;
  return table ? { ...turn, table, past: [...turn.past, turn.table], future } : turn;
}

/** Remet la table du début du tour. S'annule comme un autre geste. */
export const reset = (turn: Turn): Turn => (turn.table === turn.start.table ? turn : change(turn, turn.start.table));

export function rackOf(turn: Turn): TileId[] {
  const onTable = tilesOf(turn.table);
  return turn.start.rack.filter((tile) => !onTable.has(tile));
}

/** Vrai pour une tuile posée pendant ce tour : elle seule peut revenir en main. */
export const isPlaced = (turn: Turn, tile: TileId): boolean =>
  turn.start.rack.includes(tile) && turn.table.some((set) => set.tiles.includes(tile));

/** Avant d'avoir ouvert, on ne touche pas aux tuiles déjà sur la table. */
export const canMove = (turn: Turn, tiles: readonly TileId[]): boolean =>
  turn.start.opened || tiles.every((tile) => turn.start.rack.includes(tile));

/** Ce qui empêche de valider, ou null. Le moteur garde le dernier mot au moment de valider. */
export function problemOf(rules: Rules, turn: Turn): TurnProblem | null {
  const placed = new Set(turn.start.rack.filter((tile) => isPlaced(turn, tile)));
  if (placed.size === 0) return { code: 'nothing-played' };

  const checks = turn.table.map((set) => ({ set, check: rules.checkSet(set.tiles) }));
  const count = checks.filter(({ check }) => !check.ok).length;
  if (count > 0) return { code: 'invalid-sets', count };

  if (!turn.start.opened) {
    const points = checks.reduce((sum, { set, check }) =>
      sum + (check.ok && set.tiles.every((tile) => placed.has(tile)) ? check.points : 0), 0);
    if (points < turn.start.openingPoints) return { code: 'opening-too-low', missing: turn.start.openingPoints - points };
  }
  return null;
}

/** Rang d'une tuile dans la main : les sortes sont déjà rangées par couleur puis par nombre. */
function rankOf(tile: TileId, mode: SortMode): number {
  const kind = kindOf(tile);
  if (mode === 'color' || kind === JOKER_KIND) return kind * 2 + (tile % 2);
  return ((kind % 13) * 4 + Math.floor(kind / 13)) * 2 + (tile % 2);
}

export const sortRack = (rack: readonly TileId[], mode: SortMode): TileId[] =>
  [...rack].sort((a, b) => rankOf(a, mode) - rankOf(b, mode));
