// Se promener et zoomer sur le plateau. Un doigt sur le fond promène, deux doigts zooment.
import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { clamp, fit, reveal, viewOf, zoomAt, type Camera, type Size } from './camera';
import { grabAt } from './grab';
import { contains, type Point, type Rect } from './places';

/** Largeur des tuiles dans le plateau, avant le zoom. */
export const WORLD_TILE = 48;
const THRESHOLD = 6;
const WHEEL_ZOOM = 0.0025;

const transformOf = ({ x, y, size }: Camera) => `scale(${size / WORLD_TILE}) translate(${-x * WORLD_TILE}px, ${-y * WORLD_TILE}px)`;

/** Garde la vue hors de React : elle change à chaque image pendant un geste. */
export class CameraControl {
  #camera: Camera;
  readonly #comfortable: number;
  readonly #listeners = new Set<() => void>();
  #animation: Animation | undefined;
  #board: HTMLElement | null = null;
  #world: HTMLElement | null = null;
  /** L'étendue des combinaisons. */
  content: Rect | null = null;

  /** `size` : largeur de tuile confortable, jamais dépassée sans que le joueur zoome. */
  constructor(size: number) {
    this.#comfortable = size;
    this.#camera = { x: 0, y: 0, size };
  }

  attach(board: HTMLElement | null, world: HTMLElement | null): void {
    this.#board = board;
    this.#world = world;
  }

  get = (): Camera => this.#camera;
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  screen(): Size {
    // Avant le premier affichage, une estimation suffit pour placer les combinaisons.
    return this.#board ? { width: this.#board.clientWidth, height: this.#board.clientHeight } : { width: window.innerWidth, height: window.innerHeight / 2 };
  }
  view = (): Rect => viewOf(this.#camera, this.screen());
  showsAll = (): boolean => !this.content || contains(this.view(), this.content);

  set(camera: Camera, animate = false): void {
    const next = this.content ? clamp(camera, this.screen(), this.content) : camera;
    const from = transformOf(this.#camera);
    this.#animation?.cancel();
    this.#camera = next;
    if (this.#world) {
      this.#world.style.transform = transformOf(next);
      if (animate && transformOf(next) !== from) {
        this.#animation = this.#world.animate([{ transform: from }, { transform: transformOf(next) }], { duration: 240, easing: 'ease-out' });
      }
    }
    for (const listener of this.#listeners) listener();
  }

  panBy(dx: number, dy: number): void {
    const { x, y, size } = this.#camera;
    this.set({ x: x + dx / size, y: y + dy / size, size });
  }
  zoomAt(point: Point, factor: number): void {
    this.set(zoomAt(this.#camera, point, factor));
  }
  showAll(animate: boolean): void {
    if (this.content) this.set(fit(this.content, this.screen(), this.#comfortable), animate);
  }
  reveal(rect: Rect, animate: boolean, canZoom = true): void {
    const next = reveal(this.#camera, this.screen(), rect, canZoom);
    if (next !== this.#camera) this.set(next, animate);
  }
}

interface CameraOptions {
  board: RefObject<HTMLElement | null>;
  world: RefObject<HTMLElement | null>;
  size: number;
  isAnimated: () => boolean;
  /** Un geste se termine par un « click » du navigateur, à ignorer. */
  justDragged: RefObject<boolean>;
}

export function useCamera({ board: boardRef, world, size, isAnimated, justDragged }: CameraOptions): CameraControl {
  const [camera] = useState(() => new CameraControl(size));

  useLayoutEffect(() => {
    camera.attach(boardRef.current, world.current);
    return () => camera.attach(null, null);
  }, [camera, boardRef, world]);

  useEffect(() => {
    const board = boardRef.current!;
    const pointers = new Map<number, Point>();
    /** Un seul pointeur, parti du fond. */
    let pan: { id: number; start: Point; moving: boolean } | null = null;

    const pointOf = (event: MouseEvent): Point => {
      const { left, top } = board.getBoundingClientRect();
      return { x: event.clientX - left, y: event.clientY - top };
    };
    const pinchOf = (): { middle: Point; spread: number } => {
      const [a, b] = [...pointers.values()] as [Point, Point];
      return { middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, spread: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    };

    const onDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button === 2) return;
      const point = pointOf(event);
      pointers.set(event.pointerId, point);
      if (pointers.size > 1) {
        pan = null;
        justDragged.current = true;
      } else if (event.button === 1 || !grabAt(board, event)) {
        pan = { id: event.pointerId, start: point, moving: false };
        if (event.button === 1) event.preventDefault();
      }
    };

    const onMove = (event: PointerEvent) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const point = pointOf(event);
      if (pointers.size === 2) {
        const before = pinchOf();
        pointers.set(event.pointerId, point);
        const after = pinchOf();
        camera.zoomAt(before.middle, after.spread / before.spread);
        camera.panBy(before.middle.x - after.middle.x, before.middle.y - after.middle.y);
        return;
      }
      if (pan?.id === event.pointerId) {
        if (!pan.moving) {
          if (Math.hypot(point.x - pan.start.x, point.y - pan.start.y) < THRESHOLD) return;
          pan.moving = true;
          justDragged.current = true;
          board.dataset.panning = '';
        }
        camera.panBy(last.x - point.x, last.y - point.y);
      }
      pointers.set(event.pointerId, point);
    };

    const onEnd = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      delete board.dataset.panning;
      // Après un zoom, le doigt qui reste continue à promener.
      const [rest] = pointers;
      pan = rest ? { id: rest[0], start: rest[1], moving: true } : null;
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 32 : 1;
      if (event.ctrlKey || event.metaKey) camera.zoomAt(pointOf(event), Math.exp(-event.deltaY * unit * WHEEL_ZOOM));
      else if (event.shiftKey && event.deltaX === 0) camera.panBy(event.deltaY * unit, 0);
      else camera.panBy(event.deltaX * unit, event.deltaY * unit);
    };
    const onDoubleClick = (event: MouseEvent) => { if (event.target === board) camera.showAll(isAnimated()); };

    // Quand la main grandit ou que le téléphone tourne, rien ne bouge tant que tout reste visible.
    let showedAll = camera.showsAll();
    const unsubscribe = camera.subscribe(() => { showedAll = camera.showsAll(); });
    const observer = new ResizeObserver(() => {
      if (showedAll && !camera.showsAll()) camera.showAll(false);
    });
    observer.observe(board);

    board.addEventListener('pointerdown', onDown);
    board.addEventListener('wheel', onWheel, { passive: false });
    board.addEventListener('dblclick', onDoubleClick);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    return () => {
      unsubscribe();
      observer.disconnect();
      board.removeEventListener('pointerdown', onDown);
      board.removeEventListener('wheel', onWheel);
      board.removeEventListener('dblclick', onDoubleClick);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
  }, [camera, boardRef, justDragged, isAnimated]);

  return camera;
}
