// Un doigt sur le fond entoure des tuiles pour les choisir ensemble.
import { useEffect, useRef, type RefObject } from 'react';
import type { TileId } from '@rumikube/bridge';
import { grabAt } from './grab';
import type { Point } from './places';
import type { CameraControl } from './useCamera';

const THRESHOLD = 6;

/** Vrai si le point est dans la boucle, que l'on referme d'un trait droit. */
export function isInside(loop: readonly Point[], { x, y }: Point): boolean {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [a, b] = [loop[i]!, loop[j]!];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

interface LassoOptions {
  board: RefObject<HTMLElement | null>;
  /** Le trait, dessiné sans passer par React : il change à chaque image. */
  path: RefObject<SVGPathElement | null>;
  camera: CameraControl;
  justDragged: RefObject<boolean>;
  /** Les tuiles entourées. Aucune si l'on a seulement touché le fond. */
  onSelect: (tiles: TileId[]) => void;
}

export function useLasso(options: LassoOptions): void {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const board = latest.current.board.current!;
    let loop: Point[] = [];
    let pointer: number | null = null;

    const pointOf = ({ clientX, clientY }: PointerEvent): Point => ({ x: clientX, y: clientY });
    const draw = () => {
      const { left, top } = board.getBoundingClientRect();
      latest.current.path.current?.setAttribute('d', loop.length < 2 ? '' : `M${loop.map(({ x, y }) => `${x - left} ${y - top}`).join('L')}Z`);
    };
    const stop = () => {
      pointer = null;
      loop = [];
      draw();
    };

    const onDown = (event: PointerEvent) => {
      if (!event.isPrimary) return stop();
      if (event.button !== 0 || latest.current.camera.isPanKeyDown || grabAt(board, event)) return;
      pointer = event.pointerId;
      loop = [pointOf(event)];
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      const point = pointOf(event);
      if (loop.length === 1 && Math.hypot(point.x - loop[0]!.x, point.y - loop[0]!.y) < THRESHOLD) return;
      latest.current.justDragged.current = true;
      loop.push(point);
      draw();
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      latest.current.onSelect([...board.querySelectorAll<HTMLElement>('[data-tile]')].filter((tile) => {
        const { left, top, right, bottom } = tile.getBoundingClientRect();
        return isInside(loop, { x: (left + right) / 2, y: (top + bottom) / 2 });
      }).map((tile) => Number(tile.dataset.tile)));
      stop();
    };

    board.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', stop);
    return () => {
      board.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);
}
