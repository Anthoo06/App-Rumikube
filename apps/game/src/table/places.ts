// Où se trouve chaque combinaison sur le plateau. L'affichage seul s'en sert : le moteur l'ignore.
// Unité : une largeur de tuile. Les places sont donc les mêmes sur tous les écrans.
import type { TableSet, TileId } from '@rumikube/bridge';

export interface Point { x: number; y: number }
export interface Rect { left: number; top: number; right: number; bottom: number }
/** Le coin haut gauche d'une combinaison. */
export type Place = Point;
/** Par `setId`. */
export type Places = Readonly<Record<string, Place>>;

export interface Draft { table: TableSet[]; places: Places }

/** Les mêmes mesures servent au CSS : voir `.set`. */
export const TILE_HEIGHT = 1.36;
export const GAP = 0.04;
/** Bord de la combinaison, que l'on tire pour la déplacer entière. */
export const PAD_X = 0.32;
export const PAD_Y = 0.16;
/** D'une tuile à la suivante. */
export const STEP = 1 + GAP;
/** Espace laissé entre deux combinaisons. */
const SPACE = 0.2;
/** Un bot complète souvent sa combinaison en plusieurs étapes : on garde la place. */
const ROOM_TO_GROW = 2;

const sizeOf = (count: number) => ({ width: count * STEP - GAP + 2 * PAD_X, height: TILE_HEIGHT + 2 * PAD_Y });

export function rectOf(count: number, { x, y }: Point): Rect {
  const { width, height } = sizeOf(count);
  return { left: x, top: y, right: x + width, bottom: y + height };
}

export const around = (rects: readonly Rect[]): Rect | null => (rects.length === 0 ? null : {
  left: Math.min(...rects.map((r) => r.left)),
  top: Math.min(...rects.map((r) => r.top)),
  right: Math.max(...rects.map((r) => r.right)),
  bottom: Math.max(...rects.map((r) => r.bottom)),
});

export const grow = (rect: Rect, by: number): Rect => ({ left: rect.left - by, top: rect.top - by, right: rect.right + by, bottom: rect.bottom + by });

export const boundsOf = (table: readonly TableSet[], places: Places): Rect | null =>
  around(table.flatMap(({ id, tiles }) => (places[id] ? [rectOf(tiles.length, places[id])] : [])));

export const contains = (outer: Rect, inner: Rect): boolean =>
  inner.left >= outer.left && inner.top >= outer.top && inner.right <= outer.right && inner.bottom <= outer.bottom;

/** Distance que l'on accepte de parcourir pour ne pas sortir de l'écran. */
const HIDDEN_COST = 12;

/** Marge minuscule contre les erreurs d'arrondi. */
const EPSILON = 1e-6;
const isTooClose = (a: Rect, b: Rect) =>
  a.left < b.right + SPACE - EPSILON && b.left < a.right + SPACE - EPSILON && a.top < b.bottom + SPACE - EPSILON && b.top < a.bottom + SPACE - EPSILON;

/** Part de `rect` hors de la vue, de 0 à 1. */
function hiddenPart(rect: Rect, view: Rect): number {
  const width = Math.max(0, Math.min(rect.right, view.right) - Math.max(rect.left, view.left));
  const height = Math.max(0, Math.min(rect.bottom, view.bottom) - Math.max(rect.top, view.top));
  return 1 - (width * height) / ((rect.right - rect.left) * (rect.bottom - rect.top));
}

/** La place libre la plus proche de l'endroit voulu, dans `view` si possible. */
function nearestFree(count: number, wanted: Point, taken: readonly Rect[], view?: Rect): Point {
  const isFree = (point: Point) => !taken.some((rect) => isTooClose(rectOf(count, point), rect));
  if (isFree(wanted)) return wanted;
  // La meilleure place touche forcément le bord d'une voisine.
  const { width, height } = sizeOf(count);
  const xs = [wanted.x, ...taken.flatMap((r) => [r.left - SPACE - width, r.right + SPACE])];
  const ys = [wanted.y, ...taken.flatMap((r) => [r.top - SPACE - height, r.bottom + SPACE])];
  return xs
    .flatMap((x) => ys.map((y) => ({
      x,
      y,
      cost: Math.hypot(x - wanted.x, y - wanted.y) + (view ? HIDDEN_COST * hiddenPart(rectOf(count, { x, y }), view) : 0),
    })))
    .sort((a, b) => a.cost - b.cost)
    .map(({ x, y }) => ({ x, y }))
    .find(isFree)!;
}

/** Une place alignée sur les voisines, dans la vue si possible, dans l'ordre de lecture. */
function freeSpot(count: number, taken: readonly Rect[], view: Rect): Point {
  const corner = { x: view.left + SPACE, y: view.top + SPACE };
  const spots = [corner, ...taken.flatMap((r) => [
    { x: r.right + SPACE, y: r.top },
    { x: r.left, y: r.bottom + SPACE },
    { x: corner.x, y: r.bottom + SPACE },
  ])];
  const choose = (room: number, inView: boolean) => spots
    .filter((spot) => (!inView || contains(view, rectOf(count + room, spot))) && !taken.some((r) => isTooClose(rectOf(count + room, spot), r)))
    .sort((a, b) => a.y - b.y || a.x - b.x)[0];
  return choose(ROOM_TO_GROW, true) ?? choose(0, true)
    // Rien dans la vue : sous les combinaisons déjà là.
    ?? { x: corner.x, y: Math.max(corner.y, ...taken.map((r) => r.bottom + SPACE)) };
}

const isSame = (a: readonly TileId[], b: readonly TileId[]) => a.length === b.length && a.every((tile, i) => tile === b[i]);

export const isSameTable = (a: readonly TableSet[], b: readonly TableSet[]): boolean =>
  a.length === b.length && a.every((set, i) => set.id === b[i]!.id && isSame(set.tiles, b[i]!.tiles));

/** L'endroit où ses tuiles étaient déjà posées ; null si elles viennent toutes d'ailleurs. */
function anchorOf(set: TableSet, before: Draft, moving: ReadonlySet<TileId>): Point | null {
  const stayed = ({ tiles }: TableSet) => tiles.filter((tile) => set.tiles.includes(tile) && !moving.has(tile));
  const known = before.table.filter(({ id }) => before.places[id]);
  const origin = known.find((old) => old.id === set.id && stayed(old).length > 0)
    ?? known.reduce<TableSet | null>((best, old) => (stayed(old).length > (best ? stayed(best).length : 0) ? old : best), null);
  if (!origin) return null;
  const tile = stayed(origin)[0]!;
  const place = before.places[origin.id]!;
  return { x: place.x + (origin.tiles.indexOf(tile) - set.tiles.indexOf(tile)) * STEP, y: place.y };
}

interface Change {
  before: Draft;
  table: readonly TableSet[];
  /** Les tuiles déplacées par le joueur ; `at` est leur centre, s'il a choisi un endroit. */
  drop?: { tiles: readonly TileId[]; at?: Point };
  /** La partie visible du plateau. */
  view: Rect;
}

/**
 * Les places après un changement. Une combinaison intacte ne bouge jamais ; une combinaison
 * modifiée garde ses tuiles là où elles étaient ; les autres vont dans un espace vide.
 */
export function settle({ before, table, drop, view }: Change): Places {
  const moving = new Set(drop?.tiles);
  const places: Record<string, Point> = {};
  const taken: Rect[] = [];
  const put = ({ id, tiles }: TableSet, place: Point) => {
    places[id] = place;
    taken.push(rectOf(tiles.length, place));
  };

  const dropped: TableSet[] = [];
  const homeless: TableSet[] = [];
  const changed: TableSet[] = [];
  for (const set of table) {
    const old = before.table.find(({ id }) => id === set.id);
    if (set.tiles.every((tile) => moving.has(tile))) (drop?.at ? dropped : homeless).push(set);
    else if (old && before.places[set.id] && isSame(old.tiles, set.tiles)) put(set, before.places[set.id]!);
    else changed.push(set);
  }
  for (const set of changed) {
    const anchor = anchorOf(set, before, moving);
    if (anchor) put(set, nearestFree(set.tiles.length, anchor, taken, view));
    else homeless.push(set);
  }
  for (const set of dropped) {
    const { width, height } = sizeOf(set.tiles.length);
    put(set, nearestFree(set.tiles.length, { x: drop!.at!.x - width / 2, y: drop!.at!.y - height / 2 }, taken));
  }
  for (const set of homeless) put(set, freeSpot(set.tiles.length, taken, view));
  // Même ordre que la table, pour comparer facilement deux dispositions.
  return Object.fromEntries(table.map(({ id }) => [id, places[id]!]));
}

/** Déplace plusieurs combinaisons ensemble. Les autres ne bougent pas. */
export function moveSets({ table, places }: Draft, ids: readonly string[], by: Point): Places {
  const moved = { ...places };
  const taken = table.filter(({ id }) => !ids.includes(id)).map(({ id, tiles }) => rectOf(tiles.length, places[id]!));
  for (const { id, tiles } of table) {
    if (!ids.includes(id)) continue;
    moved[id] = nearestFree(tiles.length, { x: places[id]!.x + by.x, y: places[id]!.y + by.y }, taken);
    taken.push(rectOf(tiles.length, moved[id]));
  }
  return moved;
}

/** Des lignes d'au plus `limit` de large. */
function flow(sets: readonly TableSet[], limit: number): Places {
  const places: Record<string, Point> = {};
  let [x, y] = [0, 0];
  for (const { id, tiles } of sets) {
    const { width, height } = sizeOf(tiles.length);
    if (x > 0 && x + width > limit + EPSILON) [x, y] = [0, y + height + SPACE];
    places[id] = { x, y };
    x += width + SPACE;
  }
  return places;
}

/** Tout aligner, dans l'ordre où l'on lit le plateau. `aspect` : largeur ÷ hauteur de l'écran. */
export function tidy(table: readonly TableSet[], places: Places, aspect: number): Places {
  if (table.length === 0) return {};
  const row = (id: string) => Math.round(places[id]!.y / (TILE_HEIGHT + PAD_Y));
  const sets = [...table].sort((a, b) => row(a.id) - row(b.id) || places[a.id]!.x - places[b.id]!.x);
  const widths = sets.map(({ tiles }) => sizeOf(tiles.length).width);
  const widest = Math.max(...widths);
  const total = widths.reduce((sum, width) => sum + width + SPACE, 0);
  // Parmi quelques largeurs de ligne, celle qui laisse les tuiles les plus grandes à l'écran.
  const zoomOf = (option: Places) => {
    const { right, bottom } = boundsOf(sets, option)!;
    return Math.min(aspect / right, 1 / bottom);
  };
  return Array.from({ length: 25 }, (_, i) => flow(sets, widest + ((total - widest) * i) / 24))
    .reduce((best, option) => (zoomOf(option) > zoomOf(best) + EPSILON ? option : best));
}
