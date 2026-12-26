// Conseils en quatre degrés : tu peux jouer, quelles tuiles, la première étape, puis la solution montrée.
import { kindOf, type EngineMove, type MoveStep, type TableSet, type TileId } from '@rumikube/bridge';
import { translate, type Language } from '../i18n';
import { tileName } from '../ui/Tile';

export type Play = Extract<EngineMove, { type: 'play' }>;

export interface Hint {
  /** Calculé depuis la table du début du tour. */
  move: Play;
  degree: 1 | 2 | 3 | 4;
}

/** Les tuiles de la combinaison qui reçoit l'étape, si elle existe déjà. */
const receiverOf = (setId: string, table: readonly TableSet[]): TileId[] => table.find(({ id }) => id === setId)?.tiles ?? [];

/** Les tuiles à mettre en avant. `table` : celle du début du tour. */
export function hintTiles({ move, degree }: Hint, table: readonly TableSet[]): Set<TileId> {
  if (degree === 2) return new Set([...move.tiles, ...move.steps.flatMap(({ tiles }) => tiles)]);
  if (degree === 3) return new Set([...move.steps[0]!.tiles, ...receiverOf(move.steps[0]!.to.setId, table)]);
  return new Set();
}

export function hintMessage(language: Language, { move, degree }: Hint, table: readonly TableSet[]): string {
  return degree === 3 ? describeStep(language, 'table.hint', move.steps[0]!, table) : translate(language, `table.hint.${degree}`);
}

/** Une étape en une phrase. `table` : celle d'avant l'étape. */
export function describeStep(language: Language, about: 'table.hint' | 'analysis.step', { tiles, to }: MoveStep, table: readonly TableSet[]): string {
  const list = new Intl.ListFormat(language, { type: 'conjunction' });
  const names = (named: readonly TileId[]) => list.format(named.map((tile) => tileName(language, kindOf(tile))));
  const receiver = receiverOf(to.setId, table);
  if (receiver.length > 0) return translate(language, `${about}.add`, { tiles: names(tiles), set: names(receiver) });
  return translate(language, tiles.length > 1 ? `${about}.join` : `${about}.apart`, { tiles: names(tiles) });
}
