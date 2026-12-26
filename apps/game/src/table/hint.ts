// Le conseil montre d'abord quelles tuiles servent, puis le coup.
import { kindOf, type EngineMove, type MoveStep, type TableSet, type TileId } from '@rumikube/bridge';
import { translate, type Language } from '../i18n';
import { tileName } from '../ui/Tile';

export type Play = Extract<EngineMove, { type: 'play' }>;

/** Les tuiles de la combinaison qui reçoit l'étape, si elle existe déjà. */
const receiverOf = (setId: string, table: readonly TableSet[]): TileId[] => table.find(({ id }) => id === setId)?.tiles ?? [];

/** Les tuiles qui servent, posées ou déplacées. */
export const hintTiles = ({ tiles, steps }: Play): Set<TileId> => new Set([...tiles, ...steps.flatMap((step) => step.tiles)]);

/** Une étape en une phrase. `table` : celle d'avant l'étape. */
export function describeStep(language: Language, { tiles, to }: MoveStep, table: readonly TableSet[]): string {
  const list = new Intl.ListFormat(language, { type: 'conjunction' });
  const names = (named: readonly TileId[]) => list.format(named.map((tile) => tileName(language, kindOf(tile))));
  const receiver = receiverOf(to.setId, table);
  if (receiver.length > 0) return translate(language, 'analysis.step.add', { tiles: names(tiles), set: names(receiver) });
  return translate(language, tiles.length > 1 ? 'analysis.step.join' : 'analysis.step.apart', { tiles: names(tiles) });
}
