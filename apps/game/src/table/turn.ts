// Brouillon du tour en cours. La partie ne change que lorsque la table est validée.
import { JOKER_KIND, kindOf, type GameConfig, type TableSet, type TileId } from '@rumikube/bridge';
import type { Rules } from './gestures';
import { isSameTable, settle, type Draft, type Places, type Rect } from './places';

export interface TurnStart {
  rack: TileId[];
  table: TableSet[];
  opened: boolean;
  openingPoints: number;
  /** La suite exigée pour ouvrir. Absent : aucune. */
  openingRun?: GameConfig['openingRun'];
  /** Une table à réparer : rien à poser, tout à remettre en ordre. */
  repair?: boolean;
}

export interface Turn extends Draft {
  start: TurnStart;
  /** Les places au début du tour. */
  startPlaces: Places;
  past: Draft[];
  future: Draft[];
}

export type TurnProblem =
  | { code: 'nothing-played' }
  | { code: 'invalid-sets'; count: number }
  | { code: 'opening-too-low'; missing: number }
  | { code: 'opening-needs-run'; pure: boolean };

export type SortMode = 'color' | 'number';

const tilesOf = (table: readonly TableSet[]): Set<TileId> => new Set(table.flatMap((set) => set.tiles));

export const beginTurn = (start: TurnStart, places: Places = {}): Turn =>
  ({ start, startPlaces: places, table: start.table, places, past: [], future: [] });

/** Le tour suivant. Une combinaison que personne n'a touchée reste où elle est. */
export function nextTurn(turn: Turn, start: TurnStart, view: Rect): Turn {
  const isKept = turn.table === turn.start.table || isSameTable(turn.table, start.table);
  const before = isKept ? turn : { table: turn.start.table, places: turn.startPlaces };
  return beginTurn(start, settle({ before, table: start.table, view }));
}

/** Les places que les autres ont choisies, dans tout le tour : annuler un geste ne défait que les miens. */
export function follow(turn: Turn, shared: Places): Turn {
  const put = (places: Places): Places => {
    const moved = Object.keys(places).filter((id) => shared[id] && (shared[id].x !== places[id]!.x || shared[id].y !== places[id]!.y));
    return moved.length === 0 ? places : { ...places, ...Object.fromEntries(moved.map((id) => [id, { x: shared[id]!.x, y: shared[id]!.y }])) };
  };
  const all = (drafts: Draft[]) => drafts.map((draft) => ({ ...draft, places: put(draft.places) }));
  const places = put(turn.places);
  return places === turn.places ? turn : { ...turn, places, startPlaces: put(turn.startPlaces), past: all(turn.past), future: all(turn.future) };
}

const draftOf = ({ table, places }: Draft): Draft => ({ table, places });

export const change = (turn: Turn, table: TableSet[], places: Places = turn.places): Turn =>
  ({ ...turn, table, places, past: [...turn.past, draftOf(turn)], future: [] });

export function undo(turn: Turn): Turn {
  const last = turn.past.at(-1);
  return last ? { ...turn, ...last, past: turn.past.slice(0, -1), future: [draftOf(turn), ...turn.future] } : turn;
}

export function redo(turn: Turn): Turn {
  const [next, ...future] = turn.future;
  return next ? { ...turn, ...next, past: [...turn.past, draftOf(turn)], future } : turn;
}

/** Remet la table du début du tour. S'annule comme un autre geste. */
export const reset = (turn: Turn): Turn => (turn.table === turn.start.table ? turn : change(turn, turn.start.table, turn.startPlaces));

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
  if (placed.size === 0 && !turn.start.repair) return { code: 'nothing-played' };

  const checks = turn.table.map((set) => ({ set, check: rules.checkSet(set.tiles) }));
  const count = checks.filter(({ check }) => !check.ok).length;
  if (count > 0) return { code: 'invalid-sets', count };

  if (!turn.start.opened) {
    const { openingRun = 'none' } = turn.start;
    const mine = checks.filter(({ set }) => set.tiles.every((tile) => placed.has(tile)));
    const points = mine.reduce((sum, { check }) => sum + (check.ok ? check.points : 0), 0);
    if (points < turn.start.openingPoints) return { code: 'opening-too-low', missing: turn.start.openingPoints - points };
    const isPure = openingRun === 'pure';
    const hasRun = mine.some(({ set, check }) => check.ok && check.kind === 'run' && !(isPure && set.tiles.some((tile) => kindOf(tile) === JOKER_KIND)));
    if (openingRun !== 'none' && !hasRun) return { code: 'opening-needs-run', pure: isPure };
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
