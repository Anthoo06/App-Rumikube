// Tirer pour casser, approcher pour coller. Aucune règle du jeu ici : seul le moteur dit
// si une combinaison est valide.
import { JOKER_KIND, faceOf, kindOf, type CoreApi, type TableSet, type TileId } from '@rumikube/bridge';

export type Rules = Pick<CoreApi, 'checkSet' | 'arrangeSet'>;
export type PullDirection = 'up' | 'left' | 'right';

export type Target =
  /** `at` : nombre de tuiles de la combinaison à gauche de l'endroit visé. */
  | { to: 'set'; id: string; at: number }
  | { to: 'new' }
  | { to: 'rack' };

function numberOf(tile: TileId): number | null {
  const face = faceOf(kindOf(tile));
  return face.joker ? null : face.number;
}

/** Une combinaison incomplète compte comme un groupe si ses nombres sont tous égaux. */
function isGroup(rules: Rules, tiles: readonly TileId[]): boolean {
  const check = rules.checkSet([...tiles]);
  if (check.ok) return check.kind === 'group';
  const numbers = new Set(tiles.map(numberOf).filter((n) => n !== null));
  return tiles.length > 1 && numbers.size === 1;
}

/** Les tuiles qui partent quand on tire `grabbed` dans cette direction. */
export function pickUp(rules: Rules, tiles: readonly TileId[], grabbed: TileId, direction: PullDirection): TileId[] {
  if (direction === 'up' || isGroup(rules, tiles)) return [grabbed];
  const index = tiles.indexOf(grabbed);
  return direction === 'right' ? tiles.slice(index) : tiles.slice(0, index + 1);
}

/** Copie de `list` où `count` éléments, à partir de `index`, sont remplacés par `items`. */
const spliced = <T>(list: readonly T[], index: number, count: number, items: readonly T[]): T[] =>
  [...list.slice(0, index), ...items, ...list.slice(index + count)];

function freshId(taken: Iterable<string>): string {
  const ids = new Set(taken);
  let n = 1;
  while (ids.has(`p${n}`)) n++;
  return `p${n}`;
}

/** Remplace la combinaison `index` par des morceaux. Le premier garde l'identifiant. */
function replaceSet(table: readonly TableSet[], index: number, pieces: readonly TileId[][]): TableSet[] {
  const ids = table.map((set) => set.id);
  const sets = pieces.map((tiles, i) => {
    const id = i === 0 ? table[index]!.id : freshId(ids);
    ids.push(id);
    return { id, tiles };
  });
  return spliced(table, index, 1, sets);
}

/** Enlève des tuiles de la table. Une suite trouée se coupe en morceaux. */
export function take(rules: Rules, table: readonly TableSet[], removed: readonly TileId[]): TableSet[] {
  const gone = new Set(removed);
  let result = [...table];
  for (const set of table) {
    if (!set.tiles.some((tile) => gone.has(tile))) continue;
    const pieces: TileId[][] = [[]];
    for (const tile of set.tiles) {
      if (!gone.has(tile)) pieces.at(-1)!.push(tile);
      else if (pieces.at(-1)!.length > 0) pieces.push([]);
    }
    const kept = pieces.filter((piece) => piece.length > 0);
    const parts = kept.length > 1 && isGroup(rules, set.tiles) ? [kept.flat()] : kept;
    result = replaceSet(result, result.findIndex((other) => other.id === set.id), parts);
  }
  return result;
}

/** Range des tuiles auxquelles il en manque une pour être valides ; null si une seule ne suffit pas. */
function arrangeIncomplete(rules: Rules, tiles: readonly TileId[]): TileId[] | null {
  for (let kind = 0; kind < JOKER_KIND; kind++) {
    const missing = [kind * 2, kind * 2 + 1].find((tile) => !tiles.includes(tile));
    if (missing === undefined) continue;
    const arranged = rules.arrangeSet([...tiles, missing]);
    if (arranged.check.ok) return arranged.tiles.filter((tile) => tile !== missing);
  }
  return null;
}

/** Ordre valide si possible, sinon ordre d'un morceau incomplet, sinon l'ordre reçu. */
export function arrange(rules: Rules, tiles: readonly TileId[]): TileId[] {
  if (tiles.length < 2 || rules.checkSet([...tiles]).ok) return [...tiles];
  const arranged = rules.arrangeSet([...tiles]);
  return arranged.check.ok ? arranged.tiles : arrangeIncomplete(rules, tiles) ?? [...tiles];
}

/**
 * Colle `piece` à `target`. Rend une combinaison, ou deux quand un double coupe une longue suite,
 * ou null si ces tuiles ne vont pas ensemble.
 */
export function glue(rules: Rules, target: readonly TileId[], piece: readonly TileId[], at: number): TileId[][] | null {
  const valid = (tiles: TileId[]) => rules.checkSet(tiles).ok;
  const part = arrange(rules, piece);

  // L'endroit visé compte d'abord : c'est lui qui donne sa valeur à un joker.
  const after = [...target, ...part];
  const before = [...part, ...target];
  const sides = at * 2 >= target.length ? [after, before] : [before, after];
  const wanted = [spliced(target, at, 0, part), ...sides].find(valid);
  if (wanted) return [wanted];

  const arranged = rules.arrangeSet(after);
  if (arranged.check.ok) return [arranged.tiles];

  const cuts = target.map((_, i) => i).slice(1).sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
  for (const cut of cuts) {
    const left = target.slice(0, cut);
    const right = target.slice(cut);
    for (const pair of [[[...left, ...part], right], [left, [...part, ...right]]]) if (pair.every(valid)) return pair;
  }

  const incomplete = arrangeIncomplete(rules, after);
  return incomplete && [incomplete];
}

/** La table après avoir déplacé `tiles`, de la main ou de la table, vers `target`. Null si c'est impossible. */
export function place(rules: Rules, table: TableSet[], tiles: readonly TileId[], target: Target): TableSet[] | null {
  const rest = take(rules, table, tiles);
  if (target.to === 'rack') return rest;
  if (target.to === 'new') {
    // Toute une combinaison change seulement de place : elle garde son identifiant.
    if (table.some((set) => set.tiles.length === tiles.length && set.tiles.every((tile) => tiles.includes(tile)))) return table;
    const id = freshId([...table, ...rest].map((set) => set.id));
    return [...rest, { id, tiles: arrange(rules, tiles) }];
  }
  const index = rest.findIndex((set) => set.id === target.id);
  const glued = index < 0 ? null : glue(rules, rest[index]!.tiles, tiles, target.at);
  return glued && replaceSet(rest, index, glued);
}
