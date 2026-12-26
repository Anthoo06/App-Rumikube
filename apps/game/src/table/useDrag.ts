// Suit le doigt ou la souris : appuyer, tirer, lâcher. Ne décide jamais du résultat, il le demande.
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { TileId } from '@rumikube/bridge';
import { toScreen, toWorld, type Camera } from './camera';
import { findTarget, type Box, type DropScene } from './drop';
import type { PullDirection, Target } from './gestures';
import { TILE_HEIGHT, type Point } from './places';
import { grabAt, type Grab } from './grab';
import type { CameraControl } from './useCamera';

/** Distance avant de considérer que l'on tire et que l'on ne touche pas seulement. */
const THRESHOLD = 6;
/** Au doigt, les tuiles tenues montent un peu pour rester visibles. */
const TOUCH_LIFT = 0.7;
/** Près d'un bord du plateau, il défile, après un court instant. */
const EDGE = 32;
const EDGE_DELAY = 250;
const EDGE_SPEED = 7;
/** Revenir aussi près du départ annule le déplacement de toute une combinaison. */
const WHOLE_SET_BACK = 10;

/** Les tuiles qui partent. `apart` : plusieurs combinaisons, qui gardent leur disposition. */
export interface Lifted { tiles: TileId[]; apart?: boolean }

export interface Held {
  tiles: TileId[];
  /** Place de chaque tuile dans ce que l'on tient, en pixels. */
  offsets: Point[];
  width: number;
  target: Target | null;
  marker: Box | null;
}

/** Où étaient les tuiles, et sous quelle vue. */
export interface Snapshot { boxes: Map<TileId, Box>; camera: Camera }

interface DragOptions {
  camera: CameraControl;
  /** Un geste se termine par un « click » du navigateur, à ignorer. */
  justDragged: RefObject<boolean>;
  root: RefObject<HTMLElement | null>;
  board: RefObject<HTMLElement | null>;
  rack: RefObject<HTMLElement | null>;
  ghost: RefObject<HTMLElement | null>;
  /** Les tuiles qui partent, ou null si elles n'en ont pas le droit. */
  lift: (grab: Grab, direction: PullDirection) => Lifted | null;
  /** Les combinaisons qui restent sur la table sans ces tuiles. */
  remaining: (tiles: TileId[]) => { id: string; tiles: TileId[] }[];
  /** La place des tuiles après un collage, ou null s'il est impossible. */
  preview: (tiles: TileId[], target: Target & { to: 'set' }) => TileId[][] | null;
  /** `at` : centre des tuiles lâchées, sur le plateau. */
  drop: (tiles: TileId[], target: Target, from: Snapshot, at: Point) => void;
}

interface Session {
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  grab: Grab;
  pull: null | {
    tiles: TileId[];
    apart: boolean;
    offsets: Point[];
    /** Du doigt au coin haut gauche des tuiles tenues. */
    offsetX: number;
    offsetY: number;
    /** Une tuile, puis tout ce que l'on tient. */
    width: number;
    fullWidth: number;
    fullHeight: number;
    boxes: Map<TileId, Box>;
    sets: { id: string; tiles: TileId[] }[];
    camera: Camera;
    onBoard: ReadonlySet<TileId>;
    known: Map<string, TileId[][] | null>;
    target: Target | null;
  };
}

export const boxOf = (element: Element): Box => {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return { left, top, right, bottom };
};

export function measureTiles(root: Element): Map<TileId, Box> {
  return new Map([...root.querySelectorAll('[data-tile]')].map((e) => [Number((e as HTMLElement).dataset.tile), boxOf(e)]));
}

const GAP = 2;

/** Termine les déplacements en cours, pour mesurer les vraies places. Les animations du CSS peuvent être sans fin. */
export function finishMoves(root: HTMLElement): void {
  for (const animation of root.getAnimations({ subtree: true })) if (!(animation instanceof CSSAnimation)) animation.finish();
}

export function useDrag(options: DragOptions) {
  const latest = useRef(options);
  latest.current = options;
  const [held, setHeld] = useState<Held | null>(null);
  const position = useRef('');
  /** Le calque des tuiles tenues apparaît après le début du geste : le placer dès qu'il existe. */
  const placeGhost = useRef((element: HTMLElement | null) => {
    latest.current.ghost.current = element;
    if (element) element.style.transform = position.current;
  });

  useEffect(() => {
    const root = latest.current.root.current!;
    let session: Session | null = null;
    let frame = 0;

    const ghostBox = (s: Session): Box => {
      const pull = s.pull!;
      const left = s.x - pull.offsetX;
      const top = s.y - pull.offsetY;
      return { left, top, right: left + pull.fullWidth, bottom: top + pull.fullHeight };
    };

    /** Les tuiles du plateau suivent la vue ; celles de la main ne bougent pas. */
    const shifted = (s: Session): Map<TileId, Box> => {
      const { boxes, camera, onBoard } = s.pull!;
      const now = latest.current.camera.get();
      if (now === camera) return boxes;
      const { left, top } = boxOf(latest.current.board.current!);
      const follow = (x: number, y: number) => {
        const point = toScreen(now, toWorld(camera, { x: x - left, y: y - top }));
        return { x: point.x + left, y: point.y + top };
      };
      return new Map([...boxes].map(([tile, b]) => {
        if (!onBoard.has(tile)) return [tile, b];
        const [start, end] = [follow(b.left, b.top), follow(b.right, b.bottom)];
        return [tile, { left: start.x, top: start.y, right: end.x, bottom: end.y }];
      }));
    };

    const glued = (s: Session, id: string, at: number) => {
      const { known, tiles } = s.pull!;
      const key = `${id}:${at}`;
      if (!known.has(key)) known.set(key, latest.current.preview(tiles, { to: 'set', id, at }));
      return known.get(key)!;
    };

    /** Le trait qui montre où les tuiles vont se coller. */
    const markerFor = (s: Session, target: Target | null, boxes: Map<TileId, Box>): Box | null => {
      if (target?.to !== 'set') return null;
      const moving = new Set(s.pull!.tiles);
      for (const set of glued(s, target.id, target.at) ?? []) {
        const first = set.findIndex((tile) => moving.has(tile));
        if (first < 0) continue;
        const previous = first > 0 ? boxes.get(set[first - 1]!) : undefined;
        if (previous) return { left: previous.right - 1, right: previous.right + 3, top: previous.top, bottom: previous.bottom };
        const next = boxes.get(set.slice(first).find((tile) => !moving.has(tile)) ?? -1);
        if (next) return { left: next.left - 3, right: next.left + 1, top: next.top, bottom: next.bottom };
      }
      return null;
    };

    const refresh = () => {
      const s = session;
      if (!s?.pull) return;
      const { board, rack, ghost } = latest.current;
      const box = ghostBox(s);
      position.current = `translate(${box.left}px, ${box.top}px)`;
      if (ghost.current) ghost.current.style.transform = position.current;

      const boxes = shifted(s);
      const scene: DropScene = {
        ghost: box,
        sets: s.pull.sets.map((set) => ({ id: set.id, tiles: set.tiles.map((tile) => boxes.get(tile)!) })),
        board: boxOf(board.current!),
        rack: boxOf(rack.current!),
        tileWidth: s.pull.width,
        canGlue: (id, at) => !s.pull!.apart && glued(s, id, at) !== null,
      };
      const near = s.grab.tile === null ? WHOLE_SET_BACK : s.pull.width / 2;
      const isBack = s.pull.camera === latest.current.camera.get() && Math.hypot(s.x - s.startX, s.y - s.startY) < near;
      const target = isBack ? null : findTarget(scene);
      if (JSON.stringify(target) !== JSON.stringify(s.pull.target)) {
        s.pull.target = target;
        const marker = markerFor(s, target, boxes);
        setHeld((now) => now && { ...now, target, marker });
      }
    };

    let atEdgeSince = 0;
    const autoPan = (time: number) => {
      if (!session?.pull) return;
      const { left, top, right, bottom } = boxOf(latest.current.board.current!);
      const { x, y } = session;
      const isInside = y > top - EDGE && y < bottom;
      const dx = !isInside ? 0 : x < left + EDGE ? -1 : x > right - EDGE ? 1 : 0;
      const dy = !isInside ? 0 : y < top + EDGE ? -1 : y > bottom - EDGE ? 1 : 0;
      if (dx === 0 && dy === 0) atEdgeSince = 0;
      else {
        atEdgeSince ||= time;
        if (time - atEdgeSince > EDGE_DELAY) {
          latest.current.camera.panBy(dx * EDGE_SPEED, dy * EDGE_SPEED);
          session.pull.target = null;
          refresh();
        }
      }
      frame = requestAnimationFrame(autoPan);
    };

    const begin = (s: Session): boolean => {
      const dx = s.x - s.startX;
      const dy = s.y - s.startY;
      const direction: PullDirection = Math.abs(dy) >= Math.abs(dx) ? 'up' : dx > 0 ? 'right' : 'left';
      const { lift, remaining, board, camera } = latest.current;
      const lifted = lift(s.grab, direction);
      if (!lifted) return false;
      const { tiles, apart = false } = lifted;

      // Des tuiles peuvent encore glisser vers leur place : mesurer l'arrivée.
      finishMoves(root);
      const boxes = measureTiles(root);
      const reference = boxes.get(s.grab.tile ?? tiles[0]!)!;
      const width = reference.right - reference.left;
      const height = reference.bottom - reference.top;
      const index = s.grab.tile === null ? 0 : tiles.indexOf(s.grab.tile);
      const corner = { x: Math.min(...tiles.map((tile) => boxes.get(tile)!.left)), y: Math.min(...tiles.map((tile) => boxes.get(tile)!.top)) };
      const offsets = tiles.map((tile, i): Point => {
        const box = boxes.get(tile)!;
        return apart ? { x: box.left - corner.x, y: box.top - corner.y } : { x: i * (width + GAP), y: 0 };
      });
      s.pull = {
        tiles,
        apart,
        offsets,
        width,
        fullWidth: Math.max(...offsets.map(({ x }) => x)) + width,
        fullHeight: Math.max(...offsets.map(({ y }) => y)) + height,
        boxes,
        offsetX: s.startX - reference.left + offsets[index]!.x,
        offsetY: s.startY - reference.top + offsets[index]!.y + (s.touch ? height * TOUCH_LIFT : 0),
        sets: remaining(tiles),
        camera: camera.get(),
        onBoard: new Set(measureTiles(board.current!).keys()),
        known: new Map(),
        target: null,
      };
      setHeld({ tiles, offsets, width, target: null, marker: null });
      atEdgeSince = 0;
      frame = requestAnimationFrame(autoPan);
      return true;
    };

    const stop = () => {
      cancelAnimationFrame(frame);
      session = null;
      setHeld(null);
    };

    const onDown = (event: PointerEvent) => {
      if (event.isPrimary) latest.current.justDragged.current = false;
      // Un deuxième doigt : on zoome, on ne tire plus.
      if (session) return stop();
      if (event.button !== 0 || !event.isPrimary || latest.current.camera.isPanKeyDown) return;
      const grab = grabAt(root, event);
      if (!grab) return;
      session = {
        pointerId: event.pointerId,
        touch: event.pointerType === 'touch',
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        grab,
        pull: null,
      };
    };

    const onMove = (event: PointerEvent) => {
      if (session?.pointerId !== event.pointerId) return;
      session.x = event.clientX;
      session.y = event.clientY;
      if (!session.pull) {
        if (Math.hypot(session.x - session.startX, session.y - session.startY) < THRESHOLD) return;
        latest.current.justDragged.current = true;
        if (!begin(session)) return stop();
      }
      refresh();
    };

    const onUp = (event: PointerEvent) => {
      if (session?.pointerId !== event.pointerId) return;
      const { pull } = session;
      if (pull?.target) {
        const boxes = shifted(session);
        const box = ghostBox(session);
        // Les tuiles lâchées partent de l'endroit où on les tenait.
        pull.tiles.forEach((tile, i) => {
          const [left, top] = [box.left + pull.offsets[i]!.x, box.top + pull.offsets[i]!.y];
          boxes.set(tile, { left, top, right: left + pull.width, bottom: top + pull.width * TILE_HEIGHT });
        });
        const { board, camera, drop } = latest.current;
        const { left, top } = boxOf(board.current!);
        const at = toWorld(camera.get(), { x: (box.left + box.right) / 2 - left, y: (box.top + box.bottom) / 2 - top });
        drop(pull.tiles, pull.target, { boxes, camera: camera.get() }, at);
      }
      stop();
    };

    const onCancel = (event: PointerEvent) => { if (session?.pointerId === event.pointerId) stop(); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !session?.pull) return;
      event.stopImmediatePropagation();
      stop();
    };

    // En premier : la vue réagit au même appui juste après.
    root.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);

  return { held, placeGhost: placeGhost.current };
}
