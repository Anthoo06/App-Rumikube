// Où vont les tuiles tenues, d'après leur position à l'écran.
import type { Target } from './gestures';

export interface Box { left: number; top: number; right: number; bottom: number }

export interface DropScene {
  /** Les tuiles tenues. */
  ghost: Box;
  /** Les combinaisons restées sur la table, avec la place de chacune de leurs tuiles. */
  sets: { id: string; tiles: Box[] }[];
  board: Box;
  rack: Box;
  tileWidth: number;
  canGlue: (id: string, at: number) => boolean;
}

/** Portée de l'aimant, en largeurs de tuile. */
const REACH = 0.5;

const centerX = (box: Box) => (box.left + box.right) / 2;
const centerY = (box: Box) => (box.top + box.bottom) / 2;
/** La table et la main prennent toute la largeur : seule la hauteur compte. */
const isLevelWith = (box: Box, y: number) => y >= box.top && y <= box.bottom;

/** Distance entre les bords de deux rectangles ; 0 s'ils se touchent. */
function gap(a: Box, b: Box): number {
  const x = Math.max(0, a.left - b.right, b.left - a.right);
  const y = Math.max(0, a.top - b.bottom, b.top - a.bottom);
  return Math.hypot(x, y);
}

/** Nombre de rectangles placés avant ce point, dans l'ordre de lecture. */
function countBefore(boxes: Box[], x: number, y: number): number {
  return boxes.filter((box) => box.bottom < y || (box.top <= y && centerX(box) < x)).length;
}

function around(boxes: Box[]): Box {
  return {
    left: Math.min(...boxes.map((b) => b.left)),
    top: Math.min(...boxes.map((b) => b.top)),
    right: Math.max(...boxes.map((b) => b.right)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

export function findTarget({ ghost, sets, board, rack, tileWidth, canGlue }: DropScene): Target | null {
  const x = centerX(ghost);
  const y = centerY(ghost);
  if (isLevelWith(rack, y)) return { to: 'rack' };
  if (!isLevelWith(board, y)) return null;

  const near = sets
    .map(({ id, tiles }) => ({
      id,
      at: countBefore(tiles, x, y),
      gap: Math.min(...tiles.map((tile) => gap(ghost, tile))),
      far: Math.min(...tiles.map((tile) => Math.hypot(centerX(tile) - x, centerY(tile) - y))),
    }))
    .filter((set) => set.gap <= REACH * tileWidth)
    .sort((a, b) => a.gap - b.gap || a.far - b.far);
  const magnet = near.find(({ id, at }) => canGlue(id, at));
  if (magnet) return { to: 'set', id: magnet.id, at: magnet.at };

  return { to: 'new', index: countBefore(sets.map((set) => around(set.tiles)), x, y) };
}
