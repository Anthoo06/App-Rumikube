// Suit le doigt ou la souris : appuyer, tirer, lâcher. Ne décide jamais du résultat, il le demande.
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { TileId } from '@rumikube/bridge';
import { findTarget, type Box, type DropScene } from './drop';
import type { PullDirection, Target } from './gestures';

/** Distance avant de considérer que l'on tire et que l'on ne touche pas seulement. */
const THRESHOLD = 6;
/** Au doigt, les tuiles tenues montent un peu pour rester visibles. */
const TOUCH_LIFT = 0.7;
const EDGE = 36;

export interface Grab { tile: TileId | null; setId: string | null }

export interface Held { tiles: TileId[]; width: number; target: Target | null; marker: Box | null }

interface DragOptions {
  root: RefObject<HTMLElement | null>;
  board: RefObject<HTMLElement | null>;
  rack: RefObject<HTMLElement | null>;
  ghost: RefObject<HTMLElement | null>;
  /** Les tuiles qui partent, ou null si elles n'en ont pas le droit. */
  lift: (grab: Grab, direction: PullDirection) => TileId[] | null;
  /** Les combinaisons qui restent sur la table sans ces tuiles. */
  remaining: (tiles: TileId[]) => { id: string; tiles: TileId[] }[];
  /** La place des tuiles après un collage, ou null s'il est impossible. */
  preview: (tiles: TileId[], target: Target & { to: 'set' }) => TileId[][] | null;
  drop: (tiles: TileId[], target: Target, boxes: Map<TileId, Box>) => void;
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
    /** Du doigt au coin haut gauche des tuiles tenues. */
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
    boxes: Map<TileId, Box>;
    sets: { id: string; tiles: TileId[] }[];
    scrollTop: number;
    known: Map<string, TileId[][] | null>;
    target: Target | null;
  };
}

const boxOf = (element: Element): Box => {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return { left, top, right, bottom };
};

export function measureTiles(root: Element): Map<TileId, Box> {
  return new Map([...root.querySelectorAll('[data-tile]')].map((e) => [Number((e as HTMLElement).dataset.tile), boxOf(e)]));
}

const GAP = 2;

export function useDrag(options: DragOptions) {
  const latest = useRef(options);
  latest.current = options;
  const [held, setHeld] = useState<Held | null>(null);
  /** Un geste se termine par un « click » du navigateur, à ignorer. */
  const justDragged = useRef(false);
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
      return { left, top, right: left + (pull.width + GAP) * pull.tiles.length - GAP, bottom: top + pull.height };
    };

    const shifted = (s: Session): Map<TileId, Box> => {
      const scrolled = latest.current.board.current!.scrollTop - s.pull!.scrollTop;
      if (scrolled === 0) return s.pull!.boxes;
      return new Map([...s.pull!.boxes].map(([tile, b]) => [tile, { ...b, top: b.top - scrolled, bottom: b.bottom - scrolled }]));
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
        canGlue: (id, at) => glued(s, id, at) !== null,
      };
      const isBack = Math.hypot(s.x - s.startX, s.y - s.startY) < s.pull.width / 2;
      const target = isBack ? null : findTarget(scene);
      if (JSON.stringify(target) !== JSON.stringify(s.pull.target)) {
        s.pull.target = target;
        const marker = markerFor(s, target, boxes);
        setHeld((now) => now && { ...now, target, marker });
      }
    };

    /** Près du haut ou du bas d'une table qui défile, elle avance toute seule. */
    const autoScroll = () => {
      if (!session?.pull) return;
      const board = latest.current.board.current!;
      const { top, bottom } = boxOf(board);
      const before = board.scrollTop;
      if (session.y > top - EDGE && session.y < top + EDGE) board.scrollTop -= 6;
      else if (session.y < bottom && session.y > bottom - EDGE) board.scrollTop += 6;
      if (board.scrollTop !== before) {
        session.pull.target = null;
        refresh();
      }
      frame = requestAnimationFrame(autoScroll);
    };

    const begin = (s: Session): boolean => {
      const dx = s.x - s.startX;
      const dy = s.y - s.startY;
      const direction: PullDirection = Math.abs(dy) >= Math.abs(dx) ? 'up' : dx > 0 ? 'right' : 'left';
      const { lift, remaining, board } = latest.current;
      const tiles = lift(s.grab, direction);
      if (!tiles) return false;

      // Des tuiles peuvent encore glisser vers leur place : mesurer l'arrivée.
      for (const animation of root.getAnimations({ subtree: true })) animation.finish();
      const boxes = measureTiles(root);
      const reference = boxes.get(s.grab.tile ?? tiles[0]!)!;
      const width = reference.right - reference.left;
      const height = reference.bottom - reference.top;
      const index = s.grab.tile === null ? 0 : tiles.indexOf(s.grab.tile);
      s.pull = {
        tiles,
        width,
        height,
        boxes,
        offsetX: s.startX - reference.left + index * (width + GAP),
        offsetY: s.startY - reference.top + (s.touch ? height * TOUCH_LIFT : 0),
        sets: remaining(tiles),
        scrollTop: board.current!.scrollTop,
        known: new Map(),
        target: null,
      };
      setHeld({ tiles, width, target: null, marker: null });
      frame = requestAnimationFrame(autoScroll);
      return true;
    };

    const stop = () => {
      cancelAnimationFrame(frame);
      session = null;
      setHeld(null);
    };

    const onDown = (event: PointerEvent) => {
      justDragged.current = false;
      if (session || event.button !== 0 || !event.isPrimary) return;
      const element = event.target as Element;
      const tile = element.closest<HTMLElement>('[data-tile]');
      const set = element.closest<HTMLElement>('[data-set]');
      if (!tile && !set) return;
      session = {
        pointerId: event.pointerId,
        touch: event.pointerType === 'touch',
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        grab: { tile: tile ? Number(tile.dataset.tile) : null, setId: set?.dataset.set ?? null },
        pull: null,
      };
    };

    const onMove = (event: PointerEvent) => {
      if (session?.pointerId !== event.pointerId) return;
      session.x = event.clientX;
      session.y = event.clientY;
      if (!session.pull) {
        if (Math.hypot(session.x - session.startX, session.y - session.startY) < THRESHOLD) return;
        justDragged.current = true;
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
          const left = box.left + i * (pull.width + GAP);
          boxes.set(tile, { left, top: box.top, right: left + pull.width, bottom: box.bottom });
        });
        latest.current.drop(pull.tiles, pull.target, boxes);
      }
      stop();
    };

    const onCancel = (event: PointerEvent) => { if (session?.pointerId === event.pointerId) stop(); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !session?.pull) return;
      event.stopImmediatePropagation();
      stop();
    };

    root.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);

  return { held, justDragged, placeGhost: placeGhost.current };
}
