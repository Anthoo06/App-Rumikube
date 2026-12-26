// La partie du plateau que l'on voit. Le plateau se mesure en largeurs de tuile, l'écran en pixels.
import { around, contains, grow, type Point, type Rect } from './places';

export interface Camera {
  /** Point du plateau affiché dans le coin haut gauche. */
  x: number;
  y: number;
  /** Largeur d'une tuile à l'écran. */
  size: number;
}

export interface Size { width: number; height: number }

const SMALLEST = 12;
const LARGEST = 96;
/** En dessous, les nombres se lisent mal : on ne dézoome pas tout seul plus bas. */
const READABLE = 28;
/** Marge autour de ce que l'on montre. */
const MARGIN = 0.3;
/** Ce qui reste visible du contenu quand on s'éloigne au maximum. */
const LEASH = 2;

const between = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const toScreen = ({ x, y, size }: Camera, point: Point): Point => ({ x: (point.x - x) * size, y: (point.y - y) * size });
export const toWorld = ({ x, y, size }: Camera, point: Point): Point => ({ x: x + point.x / size, y: y + point.y / size });

export const viewOf = ({ x, y, size }: Camera, { width, height }: Size): Rect =>
  ({ left: x, top: y, right: x + width / size, bottom: y + height / size });

export function zoomAt(camera: Camera, point: Point, factor: number): Camera {
  const size = between(camera.size * factor, SMALLEST, LARGEST);
  const fixed = toWorld(camera, point);
  return { x: fixed.x - point.x / size, y: fixed.y - point.y / size, size };
}

const sizeToShow = (rect: Rect, screen: Size) => Math.min(screen.width / (rect.right - rect.left), screen.height / (rect.bottom - rect.top));

/** Montre tout ce rectangle, centré, avec des tuiles d'au plus `largest` pixels. */
export function fit(content: Rect, screen: Size, largest: number): Camera {
  const size = between(sizeToShow(grow(content, MARGIN), screen), SMALLEST, largest);
  return {
    x: (content.left + content.right - screen.width / size) / 2,
    y: (content.top + content.bottom - screen.height / size) / 2,
    size,
  };
}

/** Rend `rect` visible en changeant la vue le moins possible, en dézoomant un peu si c'est permis. */
export function reveal(camera: Camera, screen: Size, rect: Rect, canZoom = true): Camera {
  const view = viewOf(camera, screen);
  if (contains(view, rect)) return camera;
  const wanted = grow(rect, MARGIN);
  const both = around([view, wanted])!;
  const size = Math.min(camera.size, sizeToShow(both, screen));
  if (canZoom && size >= READABLE) return { x: both.left, y: both.top, size };

  const kept = canZoom ? Math.min(camera.size, Math.max(SMALLEST, sizeToShow(wanted, screen))) : camera.size;
  const [width, height] = [screen.width / kept, screen.height / kept];
  return { x: between(camera.x, wanted.right - width, wanted.left), y: between(camera.y, wanted.bottom - height, wanted.top), size: kept };
}

/** Garde toujours un bout du contenu à l'écran. */
export function clamp(camera: Camera, screen: Size, content: Rect): Camera {
  const [width, height] = [screen.width / camera.size, screen.height / camera.size];
  return {
    x: between(camera.x, content.left + LEASH - width, content.right - LEASH),
    y: between(camera.y, content.top + LEASH - height, content.bottom - LEASH),
    size: camera.size,
  };
}
