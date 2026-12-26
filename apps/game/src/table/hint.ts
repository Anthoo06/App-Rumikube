// Conseils en quatre degrés : tu peux jouer, quelles tuiles, la première étape, puis la solution montrée.
import { kindOf, type EngineMove, type TableSet, type TileId } from '@rumikube/bridge';
import { translate, type Language } from '../i18n';
import { tileName } from '../ui/Tile';

export type Play = Extract<EngineMove, { type: 'play' }>;

export interface Hint {
  /** Calculé depuis la table du début du tour. */
  move: Play;
  degree: 1 | 2 | 3 | 4;
}

/** La combinaison qui reçoit les tuiles de la première étape, si elle existe déjà. */
const receiverOf = ({ steps }: Play, table: readonly TableSet[]): TileId[] =>
  table.find(({ id }) => id === steps[0]!.to.setId)?.tiles ?? [];

/** Les tuiles à mettre en avant. `table` : celle du début du tour. */
export function hintTiles({ move, degree }: Hint, table: readonly TableSet[]): Set<TileId> {
  if (degree === 2) return new Set([...move.tiles, ...move.steps.flatMap(({ tiles }) => tiles)]);
  if (degree === 3) return new Set([...move.steps[0]!.tiles, ...receiverOf(move, table)]);
  return new Set();
}

export function hintMessage(language: Language, { move, degree }: Hint, table: readonly TableSet[]): string {
  if (degree !== 3) return translate(language, `table.hint.${degree}`);
  const list = new Intl.ListFormat(language, { type: 'conjunction' });
  const names = (tiles: readonly TileId[]) => list.format(tiles.map((tile) => tileName(language, kindOf(tile))));
  const moved = move.steps[0]!.tiles;
  const receiver = receiverOf(move, table);
  if (receiver.length > 0) return translate(language, 'table.hint.add', { tiles: names(moved), set: names(receiver) });
  return translate(language, moved.length > 1 ? 'table.hint.join' : 'table.hint.apart', { tiles: names(moved) });
}
