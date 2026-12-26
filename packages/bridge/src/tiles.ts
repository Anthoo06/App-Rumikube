import type { Color, TileId, TileKind } from './types';

export const COLORS: readonly Color[] = ['K', 'R', 'B', 'O'];
export const TILE_COUNT = 106;
export const JOKER_KIND: TileKind = 52;

export type TileFace = { joker: false; color: Color; number: number } | { joker: true };

export const kindOf = (tile: TileId): TileKind => tile >> 1;

export function faceOf(kind: TileKind): TileFace {
  if (!Number.isInteger(kind) || kind < 0 || kind > JOKER_KIND) throw new RangeError(`sorte inconnue : ${kind}`);
  if (kind === JOKER_KIND) return { joker: true };
  return { joker: false, color: COLORS[Math.floor(kind / 13)]!, number: (kind % 13) + 1 };
}

/** Une tuile physique ; `copy` choisit l'exemplaire. */
export function tileId(color: Color, number: number, copy: 0 | 1 = 0): TileId {
  if (!Number.isInteger(number) || number < 1 || number > 13) throw new RangeError(`nombre hors limites : ${number}`);
  return (COLORS.indexOf(color) * 13 + number - 1) * 2 + copy;
}
