import { kindOf, tileId, faceOf, type Color, type TableSet, type TileId } from '@rumikube/bridge';

/** « R5 » est le premier exemplaire, « R5' » le second, « J » et « J' » les jokers. */
export function tile(text: string): TileId {
  const copy = text.endsWith("'") ? 1 : 0;
  if (text[0] === 'J') return 104 + copy;
  return tileId(text[0] as Color, Number.parseInt(text.slice(1), 10), copy);
}

export const tiles = (text: string): TileId[] => (text ? text.split(' ').map(tile) : []);

export const table = (...sets: string[]): TableSet[] => sets.map((set, i) => ({ id: `s${i}`, tiles: tiles(set) }));

export function show(ids: readonly TileId[]): string {
  return ids
    .map((id) => {
      const face = faceOf(kindOf(id));
      return (face.joker ? 'J' : `${face.color}${face.number}`) + (id % 2 ? "'" : '');
    })
    .join(' ');
}

export const showTable = (sets: readonly TableSet[]): string[] => sets.map((set) => show(set.tiles));
