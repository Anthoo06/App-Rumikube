// Composer une position : ajouter, retirer, compter. Le texte de la position est dans l'adresse.
import { JOKER_KIND, kindOf, type CoreApi, type PlayerIndex, type Position, type TileId, type TileKind } from '@rumikube/bridge';

const TILES = 106;
const HAND = 14;
const LONGEST_RUN = 13;

/** Où va la prochaine tuile. `set` peut valoir `table.length` : une nouvelle combinaison. */
export type Place = { zone: 'table'; set: number } | { zone: 'rack'; player: number };

type Rack = Position['racks'][number];
export const isKnown = (rack: Rack): rack is TileId[] => Array.isArray(rack);
export const sizeOf = (rack: Rack): number => (isKnown(rack) ? rack.length : rack.unknown);

export const newPosition = (): Position => ({ table: [], racks: [[], { unknown: HAND }], poolCount: TILES - HAND, current: 0, opened: [true, true] });

/** Tuiles ni sur la table ni en main. */
export const spareOf = ({ table, racks }: Position): number =>
  TILES - table.reduce((sum, { tiles }) => sum + tiles.length, 0) - racks.reduce((sum, rack) => sum + sizeOf(rack), 0);

/** Toutes les mains visibles : la pioche peut être vide, et les tuiles absentes hors jeu. */
export const canBeEndgame = ({ racks }: Position): boolean => racks.every(isKnown);
export const isEndgame = (position: Position): boolean => canBeEndgame(position) && position.poolCount === 0;

/** Remet la pioche d'accord avec le reste et retire les combinaisons vides. */
export function settle(position: Position): Position {
  return { ...position, table: position.table.filter(({ tiles }) => tiles.length > 0), poolCount: isEndgame(position) ? 0 : Math.max(0, spareOf(position)) };
}

const tilesOf = ({ table, racks }: Position): TileId[] => [...table.flatMap(({ tiles }) => tiles), ...racks.filter(isKnown).flat()];

/** Le premier exemplaire encore libre de cette tuile. */
function freeCopy(position: Position, kind: TileKind): TileId | undefined {
  const used = new Set(tilesOf(position));
  return [kind * 2, kind * 2 + 1].find((tile) => !used.has(tile));
}

export function canAdd(position: Position, place: Place, kind: TileKind): boolean {
  const replacesUnknown = place.zone === 'rack' && !isKnown(position.racks[place.player]!) && sizeOf(position.racks[place.player]!) > 0;
  return freeCopy(position, kind) !== undefined && (replacesUnknown || spareOf(position) > 0);
}

/** Vrai si cette tuile peut rejoindre la combinaison commencée, sinon elle en commence une autre. */
function goesWith(tiles: readonly TileId[], kind: TileKind): boolean {
  const kinds = [...tiles.map(kindOf), kind].filter((one) => one !== JOKER_KIND);
  const count = tiles.length + 1;
  const numbers = kinds.map((one) => one % LONGEST_RUN);
  const colors = kinds.map((one) => Math.floor(one / LONGEST_RUN));
  const isGroup = new Set(numbers).size <= 1 && new Set(colors).size === colors.length && count <= 4;
  const span = Math.max(...numbers) - Math.min(...numbers);
  const isRun = new Set(colors).size <= 1 && new Set(numbers).size === numbers.length && span < Math.max(3, count) && count <= LONGEST_RUN;
  return isGroup || isRun;
}

export interface Draft { position: Position; place: Place }

export function addTile(core: Pick<CoreApi, 'arrangeSet'>, position: Position, place: Place, kind: TileKind): Draft {
  const tile = freeCopy(position, kind);
  if (tile === undefined || !canAdd(position, place, kind)) return { position, place };
  if (place.zone === 'rack') {
    const racks = position.racks.map((rack, i): Rack => (i !== place.player ? rack : isKnown(rack) ? [...rack, tile] : [tile]));
    return { position: settle({ ...position, racks }), place };
  }
  const current = position.table[place.set];
  const table = current && goesWith(current.tiles, kind)
    ? position.table.map((set) => (set === current ? { ...set, tiles: core.arrangeSet([...set.tiles, tile]).tiles } : set))
    : [...position.table, { id: `s${position.table.length}`, tiles: [tile] }];
  const set = table.length > position.table.length ? position.table.length : place.set;
  return { position: settle({ ...position, table }), place: { zone: 'table', set } };
}

export function removeTile(position: Position, place: Place, tile: TileId): Draft {
  const without = (tiles: TileId[]) => tiles.filter((other) => other !== tile);
  const next = settle({
    ...position,
    table: position.table.map((set) => ({ ...set, tiles: without(set.tiles) })),
    racks: position.racks.map((rack) => (isKnown(rack) ? without(rack) : rack)),
  });
  const isSetGone = place.zone === 'table' && next.table.length < position.table.length;
  return { position: next, place: isSetGone ? { zone: 'table', set: next.table.length } : place };
}

/** Cache une main et dit combien de tuiles elle contient. */
export function setCount(position: Position, player: number, count: number): Position {
  const others = spareOf(position) + sizeOf(position.racks[player]!);
  const unknown = Math.min(Math.max(count, 1), others);
  return settle({ ...position, racks: position.racks.map((rack, i) => (i === player ? { unknown } : rack)) });
}

export function setPlayers(position: Position, count: number): Position {
  const racks = position.racks.slice(0, count);
  const opened = position.opened.slice(0, count);
  let spare = spareOf({ ...position, racks });
  while (racks.length < count) {
    const unknown = Math.min(HAND, spare);
    spare -= unknown;
    racks.push({ unknown });
    opened.push(true);
  }
  return settle({ ...position, racks, opened, current: position.current < count ? position.current : 0 });
}

export const setCurrent = (position: Position, player: number): Position => ({ ...position, current: player as PlayerIndex });
export const toggleOpened = (position: Position, player: number): Position =>
  ({ ...position, opened: position.opened.map((opened, i) => (i === player ? !opened : opened)) });
export const setEndgame = (position: Position, isOn: boolean): Position =>
  ({ ...position, poolCount: isOn && canBeEndgame(position) ? 0 : spareOf(position) });

export type PositionProblem = 'sets' | 'mine' | 'empty';

/** Ce qui empêche d'analyser ou de jouer, ou null. */
export function problemOf(rules: Pick<CoreApi, 'checkSet'>, { table, racks, current }: Position): PositionProblem | null {
  if (table.some(({ tiles }) => !rules.checkSet(tiles).ok)) return 'sets';
  const mine = racks[current]!;
  if (!isKnown(mine) || mine.length === 0) return 'mine';
  return racks.some((rack) => sizeOf(rack) === 0) ? 'empty' : null;
}

/** Le texte d'une position, reçu seul ou dans un lien. */
export function textIn(shared: string): string {
  const link = /[?&](?:p|position)=([^&\s]+)/.exec(shared);
  if (!link) return shared.trim();
  try {
    return decodeURIComponent(link[1]!);
  } catch {
    return '';
  }
}

export function readPosition(core: Pick<CoreApi, 'parsePosition'>, shared: string): Position | null {
  try {
    const position = core.parsePosition(textIn(shared));
    return spareOf(position) < 0 ? null : settle(position);
  } catch {
    return null;
  }
}
