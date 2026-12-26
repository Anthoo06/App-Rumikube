import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { kindOf, type TableSet, type TileId } from '@rumikube/bridge';
import type { TextKey } from '../i18n';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';
import type { Box } from './drop';
import { arrange, pickUp, place, take, type Rules, type Target } from './gestures';
import {
  beginTurn, canMove, change, isPlaced, problemOf, rackOf, redo, reset, sortRack, undo,
  type SortMode, type Turn, type TurnStart,
} from './turn';
import { measureTiles, useDrag, type Grab } from './useDrag';
import { useFit } from './useFit';
import './GameTable.css';

export interface TablePlayer { name: string; level?: number; tiles: number; active?: boolean }


interface GameTableProps {
  rules: Rules;
  /** Le début du tour. Un nouvel objet commence un nouveau brouillon. */
  start: TurnStart;
  /** Faux pendant le tour des autres : on peut seulement ranger sa main. */
  myTurn: boolean;
  /** Ce que font les autres, ou ce qu'ils viennent de faire. */
  news?: string;
  opponents: TablePlayer[];
  poolCount: number;
  /** Tuiles posées par les adversaires depuis mon dernier tour. */
  lastTiles: TileId[];
  drawn: TileId[];
  /** À gauche et à droite des joueurs. */
  menu?: ReactNode;
  clock?: ReactNode;
  /** Rend faux si les règles refusent ce coup. */
  onPlay: (table: TableSet[]) => boolean;
  onDraw: () => void;
}

const ICONS = {
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 5l5 5-5 5M20 10H10a6 6 0 0 0 0 12h3',
  reset: 'M5 4v6h6M5.500 10A8 8 0 1 1 4 14',
  color: 'M4 5h16M4 12h11M4 19h6',
  number: 'M5 19V9M12 19V5M19 19v-7',
};

function IconButton({ icon, label, disabled, onClick }: { icon: keyof typeof ICONS; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="icon" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[icon]} /></svg>
    </button>
  );
}

/** Largeurs de tuile essayées, de la plus grande à la plus petite. Peu de paliers : la table change rarement d'échelle. */
const BOARD_WIDTHS = window.matchMedia('(min-width: 900px) and (min-height: 600px)').matches ? [62, 54, 46, 40, 34, 28] : [46, 40, 34, 28];
const RACK_WIDTHS = [54, 51, 48, 45, 42, 39, 36];

const reducedMotion = () =>
  document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function GameTable({ rules, start, myTurn, news, opponents, poolCount, lastTiles, drawn, menu, clock, onPlay, onDraw }: GameTableProps) {
  const text = useText();
  const [turn, setTurn] = useState<Turn>(() => beginTurn(start));
  const [order, setOrder] = useState<TileId[]>(() => sortRack(start.rack, 'color'));
  /** null : rangée à la main. */
  const [sort, setSort] = useState<SortMode | null>('color');
  const [selected, setSelected] = useState<TileId[]>([]);
  const [notice, setNotice] = useState<TextKey | null>(null);

  if (turn.start !== start) {
    setTurn(beginTurn(start));
    setSelected([]);
    setNotice(null);
    const added = start.rack.filter((tile) => !order.includes(tile));
    if (added.length > 0) setOrder(sort ? sortRack([...order, ...added], sort) : [...order, ...added]);
  }

  const root = useRef<HTMLElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const rackArea = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLElement>(null);
  /** Places des tuiles avant un changement, pour les faire glisser vers les nouvelles. */
  const before = useRef<Map<TileId, Box> | null>(null);
  const settled = useRef<Map<TileId, Box>>(new Map());
  const refocus = useRef<TileId | null>(null);

  const inHand = new Set(rackOf(turn));
  const rack = order.filter((tile) => inHand.has(tile));
  const problem = useMemo(() => problemOf(rules, turn), [rules, turn]);
  const checks = useMemo(() => new Map(turn.table.map((set) => [set.id, rules.checkSet(set.tiles)])), [rules, turn.table]);
  const placedSome = start.rack.some((tile) => isPlaced(turn, tile));

  useFit(board, BOARD_WIDTHS, turn.table);
  useFit(rackArea, RACK_WIDTHS, rack.length);

  const animateFrom = (boxes?: Map<TileId, Box>) => { before.current = boxes ?? measureTiles(root.current!); };

  const update = (next: Turn, boxes?: Map<TileId, Box>) => {
    animateFrom(boxes);
    setTurn(next);
    setSelected([]);
    setNotice(null);
  };

  /** Le seul chemin par lequel des tuiles changent de place. */
  const move = (tiles: TileId[], target: Target, boxes?: Map<TileId, Box>): boolean => {
    if (!myTurn) return false;
    if (!canMove(turn, tiles)) return setNotice('table.notice.open-first'), false;
    if (target.to === 'rack') {
      if (tiles.some((tile) => !start.rack.includes(tile))) return setNotice('table.notice.stays'), false;
      if (tiles.every((tile) => inHand.has(tile))) return false;
    }
    const table = canReceive(target) ? place(rules, turn.table, tiles, target) : null;
    if (table) update(change(turn, table), boxes);
    return table !== null;
  };

  const canReceive = (target: Target): boolean =>
    target.to !== 'set' || canMove(turn, turn.table.find((set) => set.id === target.id)?.tiles ?? []);

  const lift = ({ tile, setId }: Grab, direction: 'up' | 'left' | 'right'): TileId[] | null => {
    if (!myTurn && setId !== null) return null;
    const set = turn.table.find(({ id }) => id === setId);
    let tiles: TileId[];
    if (tile !== null && selected.includes(tile)) tiles = arrange(rules, selected);
    else if (set) tiles = tile === null ? set.tiles : pickUp(rules, set.tiles, tile, direction);
    else tiles = [tile!];
    if (canMove(turn, tiles)) return tiles;
    setNotice('table.notice.open-first');
    return null;
  };

  const { held, justDragged, placeGhost } = useDrag({
    root, board, rack: rackArea, ghost, lift,
    remaining: (tiles) => take(rules, turn.table, tiles),
    preview: (tiles, target) => {
      if (!myTurn) return null;
      const set = take(rules, turn.table, tiles).find(({ id }) => id === target.id);
      if (!set || !canMove(turn, set.tiles)) return null;
      return place(rules, turn.table, tiles, target)?.map((other) => other.tiles) ?? null;
    },
    drop: (tiles, target, boxes) => {
      if (target.to === 'rack' && tiles.every((tile) => inHand.has(tile))) reorder(tiles, boxes);
      else move(tiles, target, boxes);
    },
  });

  /** Range la main à la main : les tuiles se posent devant la plus proche. */
  const reorder = (tiles: TileId[], boxes: Map<TileId, Box>) => {
    const from = boxes.get(tiles[0]!)!;
    const others = rack.filter((tile) => !tiles.includes(tile));
    const index = others.filter((tile) => {
      const box = boxes.get(tile)!;
      const middle = (from.top + from.bottom) / 2;
      return box.bottom < middle || (box.top <= middle && (box.left + box.right) / 2 < (from.left + from.right) / 2);
    }).length;
    const placed = order.filter((tile) => !inHand.has(tile));
    animateFrom(boxes);
    setOrder([...others.slice(0, index), ...tiles, ...others.slice(index), ...placed]);
    setSort(null);
    setSelected([]);
  };

  const toggle = (tile: TileId) => {
    if (!myTurn) return;
    if (!canMove(turn, [tile])) return setNotice('table.notice.open-first');
    setNotice(null);
    setSelected((now) => (now.includes(tile) ? now.filter((other) => other !== tile) : [...now, tile]));
  };

  /** Toucher, puis toucher la destination. C'est aussi le chemin du clavier. */
  const onClick = (event: MouseEvent) => {
    if (justDragged.current) {
      justDragged.current = false;
      return;
    }
    const element = event.target as Element;
    const button = element.closest<HTMLElement>('[data-tile]');
    const byKeyboard = event.detail === 0;
    if (byKeyboard) refocus.current = selected[0] ?? null;

    if (button) {
      const tile = Number(button.dataset.tile);
      if (selected.length > 0 && !selected.includes(tile) && !inHand.has(tile)) {
        const set = take(rules, turn.table, selected).find(({ tiles }) => tiles.includes(tile))!;
        const { left, width } = button.getBoundingClientRect();
        const at = set.tiles.indexOf(tile) + (byKeyboard || event.clientX > left + width / 2 ? 1 : 0);
        if (canMove(turn, set.tiles) && move(selected, { to: 'set', id: set.id, at })) return;
      }
      return toggle(tile);
    }
    if (selected.length === 0) return;
    if (element === rackArea.current) move(selected, { to: 'rack' });
    else if (element === board.current) placeAlone();
  };

  const placeAlone = () => move(selected, { to: 'new', index: take(rules, turn.table, selected).length });

  const changeSort = () => {
    const mode = sort === 'color' ? 'number' : 'color';
    animateFrom();
    setSort(mode);
    setOrder(sortRack(order, mode));
  };

  const draw = () => {
    if (!myTurn) return;
    if (placedSome) setNotice('table.notice.draw-after-reset');
    else onDraw();
  };
  const play = () => { if (myTurn && !problem && !onPlay(turn.table)) setNotice('table.notice.refused'); };

  const shortcuts = useRef<(event: KeyboardEvent) => void>(() => {});
  shortcuts.current = (event) => {
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (!myTurn) return;
      if (key === 'z') update(event.shiftKey ? redo(turn) : undo(turn));
      else if (key === 'y') update(redo(turn));
      else return;
      return event.preventDefault();
    }
    if (event.altKey) return;
    const focused = document.activeElement?.closest<HTMLElement>('button, a');
    if (key === 'escape') setSelected([]);
    else if (key === 'd') draw();
    else if (key === 't') changeSort();
    else if (key === 'enter' && !focused) play();
    else if (key.startsWith('arrow')) moveFocus(root.current!, key.slice(5)) && event.preventDefault();
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => shortcuts.current(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Chaque tuile glisse de son ancienne place à la nouvelle.
  useLayoutEffect(() => {
    const old = before.current ?? settled.current;
    const isFirst = old.size === 0;
    before.current = null;
    for (const animation of root.current!.getAnimations({ subtree: true })) animation.finish();
    const boxes = measureTiles(root.current!);
    settled.current = boxes;
    if (!isFirst && !reducedMotion()) {
      // Une tuile qui arrive de la main d'un adversaire part de son nom.
      const player = root.current!.querySelector('.players [data-active]')?.getBoundingClientRect();
      for (const [tile, box] of boxes) {
        const from = old.get(tile) ?? player;
        if (!from) continue;
        const [dx, dy, scale] = [from.left - box.left, from.top - box.top, (from.right - from.left) / (box.right - box.left)];
        if (Math.abs(dx) + Math.abs(dy) < 1) continue;
        root.current!.querySelector(`[data-tile="${tile}"]`)!.animate(
          [{ transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${scale})` }, { transformOrigin: '0 0', transform: 'none' }],
          { duration: 170, easing: 'cubic-bezier(.2, .8, .3, 1)' },
        );
      }
    }
    if (refocus.current !== null) {
      root.current!.querySelector<HTMLElement>(`[data-tile="${refocus.current}"]`)?.focus();
      refocus.current = null;
    }
  }, [turn.table, order]);

  const mark = (tile: TileId) => (isPlaced(turn, tile) ? 'new' as const : lastTiles.includes(tile) ? 'last' as const : undefined);
  const isHeld = (tile: TileId) => held?.tiles.includes(tile) ?? false;
  const status: string = !myTurn ? news ?? ''
    : notice ? text(notice)
    : news && turn.table === start.table ? news
    : problem ? text(`table.problem.${problem.code}`, { ...problem })
    : text('table.ready');

  return (
    <section ref={root} className="game" data-waiting={!myTurn || undefined} data-dragging={held !== null || undefined}>
      <header className="players">
        {menu}
        {opponents.map((player) => (
          <span key={player.name} data-active={player.active || undefined}>
            <b>{player.name}</b>{player.level === undefined ? null : ` ${text('table.level', { level: player.level })}`} <b className="count">{player.tiles}</b>
          </span>
        ))}
        <span>{text('table.pool')} <b>{poolCount}</b></span>
        {lastTiles.length > 0 ? <span className="last-move">{text('table.lastMove')}</span> : null}
        {clock}
      </header>

      <div ref={board} className="board" role="group" aria-label={text('table.board')} onClick={onClick}>
        {turn.table.map((set) => {
          const check = checks.get(set.id)!;
          return (
            <div key={set.id} className="set" role="group" data-set={set.id} data-invalid={!check.ok || undefined}>
              {set.tiles.map((tile) => (
                <Tile key={tile} id={tile} kind={kindOf(tile)} selected={selected.includes(tile)} held={isHeld(tile)} mark={mark(tile)} />
              ))}
              {check.ok ? null : <small>{text(`set.${check.reason}`)}</small>}
            </div>
          );
        })}
      </div>

      <div ref={rackArea} className="rack" role="group" aria-label={text('table.rack')} onClick={onClick}>
        {rack.map((tile) => <Tile key={tile} id={tile} kind={kindOf(tile)} selected={selected.includes(tile)} held={isHeld(tile)} mark={drawn.includes(tile) ? 'drawn' : undefined} />)}
      </div>

      <div className="actions">
        <p role="status">{status}</p>
        {selected.length > 0 ? (
          <>
            <button type="button" className="when-focused" onClick={() => { refocus.current = selected[0]!; placeAlone(); }}>{text('table.placeAlone')}</button>
            <button type="button" className="when-focused" onClick={() => { refocus.current = selected[0]!; move(selected, { to: 'rack' }); }}>{text('table.takeBack')}</button>
          </>
        ) : null}
        <div className="tools">
          <IconButton icon={sort === 'color' ? 'number' : 'color'} label={text(sort === 'color' ? 'table.sort.number' : 'table.sort.color')} onClick={changeSort} />
          <IconButton icon="undo" label={text('table.undo')} disabled={!myTurn || turn.past.length === 0} onClick={() => update(undo(turn))} />
          <IconButton icon="redo" label={text('table.redo')} disabled={!myTurn || turn.future.length === 0} onClick={() => update(redo(turn))} />
          <IconButton icon="reset" label={text('table.reset')} disabled={!myTurn || turn.table === start.table} onClick={() => update(reset(turn))} />
        </div>
        <div className="turn-end">
          <button type="button" className="draw" disabled={!myTurn} aria-disabled={placedSome} onClick={draw}>{text(poolCount > 0 ? 'table.draw' : 'table.pass')}</button>
          <button type="button" className="play" disabled={!myTurn || problem !== null} onClick={play}>{text('table.play')}</button>
        </div>
      </div>

      {held ? (
        <>
          {held.marker ? <div className="magnet" style={{ left: held.marker.left, top: held.marker.top, width: held.marker.right - held.marker.left, height: held.marker.bottom - held.marker.top }} /> : null}
          <div ref={placeGhost} className="ghost" aria-hidden="true" style={{ '--tile-width': `${held.width}px`, '--tile-scale': 1 } as React.CSSProperties}>
            {held.tiles.map((tile) => <Tile key={tile} kind={kindOf(tile)} />)}
          </div>
        </>
      ) : null}
    </section>
  );
}

/** Les flèches passent d'une tuile à l'autre, et d'une combinaison à l'autre. */
function moveFocus(root: HTMLElement, direction: string): boolean {
  const tiles = [...root.querySelectorAll<HTMLElement>('[data-tile]')];
  const index = tiles.indexOf(document.activeElement as HTMLElement);
  if (index < 0) return false;
  const groupOf = (tile: HTMLElement) => tile.parentElement!;
  let next: HTMLElement | undefined;
  if (direction === 'left' || direction === 'right') next = tiles[index + (direction === 'right' ? 1 : -1)];
  else {
    const groups = [...new Set(tiles.map(groupOf))];
    const group = groups[groups.indexOf(groupOf(tiles[index]!)) + (direction === 'down' ? 1 : -1)];
    next = group?.querySelector<HTMLElement>('[data-tile]') ?? undefined;
  }
  next?.focus();
  return true;
}
