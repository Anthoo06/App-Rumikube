import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type MouseEvent, type ReactNode } from 'react';
import { kindOf, type EngineMove, type TableSet, type TileId } from '@rumikube/bridge';
import { applyStep } from '../game/steps';
import type { TextKey } from '../i18n';
import { Avatar, type Face } from '../ui/Avatar';
import { Tile } from '../ui/Tile';
import { useLanguage, useText } from '../useText';
import { hintMessage, hintTiles, type Hint } from './hint';
import { useLasso } from './lasso';
import { MiniMap } from './MiniMap';
import { toWorld } from './camera';
import { arrange, pickUp, place, take, type Rules, type Target } from './gestures';
import { GAP, PAD_X, PAD_Y, around, boundsOf, grow, moveSets, rectOf, settle, tidy, type Places, type Point } from './places';
import {
  beginTurn, canMove, change, isPlaced, nextTurn, problemOf, rackOf, redo, reset, sortRack, undo,
  type SortMode, type Turn, type TurnStart,
} from './turn';
import { WORLD_TILE, useCamera, type CameraControl } from './useCamera';
import type { Grab } from './grab';
import { boxOf, finishMoves, measureTiles, useDrag, type Lifted, type Snapshot } from './useDrag';
import { useFit } from './useFit';
import './GameTable.css';

export interface TablePlayer { name: string; face: Face; level?: number; tiles: number; active?: boolean }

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
  /** Où étaient les combinaisons à la dernière partie ouverte. */
  places?: Places;
  onPlaces?: (places: Places) => void;
  /** À gauche et à droite des joueurs. */
  menu?: ReactNode;
  clock?: ReactNode;
  /** Rend faux si les règles refusent ce coup. */
  onPlay: (table: TableSet[]) => boolean;
  /** Absent : on ne pioche pas ici. */
  onDraw?: () => void;
  playLabel?: string;
  /** Quoi faire quand rien n'est encore posé. */
  idle?: string;
  /** À côté de la table, ou dessous sur un petit écran. Laisse la place aux boutons pendant un essai. */
  panel?: ReactNode;
  /** Le meilleur coup depuis le début du tour, ou null. Absent : pas de conseils. */
  onHint?: (() => Promise<EngineMove | null>) | undefined;
}

const ICONS = {
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 5l5 5-5 5M20 10H10a6 6 0 0 0 0 12h3',
  reset: 'M5 4v6h6M5.500 10A8 8 0 1 1 4 14',
  color: 'M4 5h16M4 12h11M4 19h6',
  tidy: 'M4 4h7v5H4zM15 4h5v5h-5zM4 14h5v5H4zM13 14h7v5h-7z',
  hint: 'M9 18h6M10 21.500h4M12 2.500a6.500 6.500 0 0 0-4 11.600c.7.6 1 1.200 1 2h6c0-.8.3-1.400 1-2a6.500 6.500 0 0 0-4-11.600z',
  number: 'M5 19V9M12 19V5M19 19v-7',
};

function IconButton({ icon, label, disabled, onClick }: { icon: keyof typeof ICONS; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="icon" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[icon]} /></svg>
    </button>
  );
}

/** Largeur d'une tuile du plateau quand la place ne manque pas. */
function comfortableSize(): number {
  const base = window.matchMedia('(min-width: 900px) and (min-height: 600px)').matches ? 58 : 46;
  return document.documentElement.dataset.tileSize === 'large' ? base * 1.25 : base;
}
const ARROW_PAN = 60;
/** Entre deux étapes de la solution, le temps de suivre. */
const STEP_PAUSE = 650;
const NOTICE_TIME = 3500;
/** En largeurs de tuile. */
const HARMLESS_OVERHANG = 0.6;
const WORLD_STYLE = { '--tile-width': `${WORLD_TILE}px`, '--tile-scale': 1, '--gap': GAP, '--pad-x': PAD_X, '--pad-y': PAD_Y } as CSSProperties;
const RACK_WIDTHS = [54, 51, 48, 45, 42, 39, 36];

const isAnimated = () =>
  document.documentElement.dataset.motion !== 'reduced' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function GameTable({ rules, start, myTurn: isMyTurn, news, opponents, poolCount, lastTiles, drawn, places: savedPlaces, onPlaces, menu, clock, onPlay, onDraw, playLabel, idle, panel, onHint }: GameTableProps) {
  const text = useText();
  const language = useLanguage();
  const root = useRef<HTMLElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const rackArea = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLElement>(null);
  const lassoPath = useRef<SVGPathElement>(null);
  const justDragged = useRef(false);
  const camera = useCamera({ board, world, size: comfortableSize(), isAnimated, justDragged });

  const [turn, setTurn] = useState<Turn>(() =>
    beginTurn(start, settle({ before: { table: start.table, places: savedPlaces ?? {} }, table: start.table, view: camera.view() })));
  const [order, setOrder] = useState<TileId[]>(() => sortRack(start.rack, 'color'));
  /** null : rangée à la main. */
  const [sort, setSort] = useState<SortMode | null>('color');
  const [selected, setSelected] = useState<TileId[]>([]);
  const [notice, setNotice] = useState<TextKey | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  /** Le conseil se lit jusqu'au geste suivant ; ses tuiles restent marquées. */
  const [isHintRead, setHintRead] = useState(false);
  /** Étapes de la solution encore à montrer. Pendant ce temps, on regarde. */
  const [solution, setSolution] = useState<Hint['move']['steps']>([]);
  const myTurn = isMyTurn && solution.length === 0;

  if (turn.start !== start) {
    setTurn(nextTurn(turn, start, camera.view()));
    setSelected([]);
    setNotice(null);
    setHint(null);
    setSolution([]);
    const added = start.rack.filter((tile) => !order.includes(tile));
    if (added.length > 0) setOrder(sort ? sortRack([...order, ...added], sort) : [...order, ...added]);
  }

  /** Places des tuiles avant un changement, pour les faire glisser vers les nouvelles. */
  const before = useRef<Snapshot | null>(null);
  const settled = useRef<Snapshot | null>(null);
  /** Les combinaisons montrées la dernière fois, pour voir lesquelles ont changé. */
  const shown = useRef<string[]>([]);
  /** Les tuiles que le joueur vient de lâcher : la vue les suit, sans changer le zoom. */
  const dropped = useRef<TileId[] | null>(null);
  const refocus = useRef<TileId | null>(null);

  const inHand = new Set(rackOf(turn));
  const rack = order.filter((tile) => inHand.has(tile));
  const problem = useMemo(() => problemOf(rules, turn), [rules, turn]);
  const checks = useMemo(() => new Map(turn.table.map((set) => [set.id, rules.checkSet(set.tiles)])), [rules, turn.table]);
  const placedSome = start.rack.some((tile) => isPlaced(turn, tile));

  useFit(rackArea, RACK_WIDTHS, rack.length);

  useEffect(() => {
    // Un brouillon n'est pas gardé : seules comptent les places de la vraie table.
    if (turn.table === turn.start.table) onPlaces?.(turn.places);
  }, [turn, onPlaces]);

  const animateFrom = (from?: Snapshot) => { before.current = from ?? { boxes: measureTiles(root.current!), camera: camera.get() }; };

  const update = (next: Turn, from?: Snapshot) => {
    animateFrom(from);
    setTurn(next);
    setSelected([]);
    setNotice(null);
    setHintRead(true);
  };

  /** Le seul chemin par lequel des tuiles changent de place. `at` : endroit choisi sur le plateau. */
  const move = (tiles: TileId[], target: Target, at?: Point, from?: Snapshot): boolean => {
    const apply = (table: TableSet[]) => {
      update(change(turn, table, settle({ before: turn, table, drop: at ? { tiles, at } : { tiles }, view: camera.view() })), from);
      return true;
    };
    // Des combinaisons entières qui changent de place : ce n'est pas un coup, c'est toujours permis.
    const whole = target.to === 'new' ? wholeSets(tiles) : null;
    if (whole && whole.length > 1 && at) {
      const { left, top, right, bottom } = boundsOf(whole, turn.places)!;
      update(change(turn, turn.table, moveSets(turn, whole.map(({ id }) => id), { x: at.x - (left + right) / 2, y: at.y - (top + bottom) / 2 })), from);
      return true;
    }
    if (whole) return apply(turn.table);
    if (!myTurn) return false;
    if (!canMove(turn, tiles)) return setNotice('table.notice.open-first'), false;
    if (target.to === 'rack') {
      if (tiles.some((tile) => !start.rack.includes(tile))) return setNotice('table.notice.stays'), false;
      if (tiles.every((tile) => inHand.has(tile))) return false;
    }
    const table = canReceive(target) ? place(rules, turn.table, tiles, target) : null;
    return table !== null && apply(table);
  };

  /** Les combinaisons dont ce sont exactement toutes les tuiles, ou null. */
  const wholeSets = (tiles: TileId[]): TableSet[] | null => {
    const sets = turn.table.filter((set) => set.tiles.every((tile) => tiles.includes(tile)));
    return sets.length > 0 && sets.flatMap((set) => set.tiles).length === tiles.length ? sets : null;
  };

  const canReceive = (target: Target): boolean =>
    target.to !== 'set' || canMove(turn, turn.table.find((set) => set.id === target.id)?.tiles ?? []);

  const lift = ({ tile, setId }: Grab, direction: 'up' | 'left' | 'right'): Lifted | null => {
    const set = turn.table.find(({ id }) => id === setId);
    if (set && tile === null) return { tiles: set.tiles };
    if (!myTurn && set) return null;
    const whole = tile !== null && selected.includes(tile) ? wholeSets(selected) : null;
    if (whole) return { tiles: whole.flatMap(({ tiles }) => tiles), apart: whole.length > 1 };
    let tiles: TileId[];
    if (tile !== null && selected.includes(tile)) tiles = arrange(rules, selected);
    else tiles = set ? pickUp(rules, set.tiles, tile!, direction) : [tile!];
    if (canMove(turn, tiles)) return { tiles };
    setNotice('table.notice.open-first');
    return null;
  };

  const { held, placeGhost } = useDrag({
    root, board, rack: rackArea, ghost, camera, justDragged, lift,
    remaining: (tiles) => take(rules, turn.table, tiles),
    preview: (tiles, target) => {
      if (!myTurn || !canMove(turn, tiles)) return null;
      const set = take(rules, turn.table, tiles).find(({ id }) => id === target.id);
      if (!set || !canMove(turn, set.tiles)) return null;
      return place(rules, turn.table, tiles, target)?.map((other) => other.tiles) ?? null;
    },
    drop: (tiles, target, from, at) => {
      // Un adversaire a pu prendre une de ces tuiles pendant le geste.
      if (tiles.some((tile) => !inHand.has(tile) && !turn.table.some((set) => set.tiles.includes(tile)))) return;
      dropped.current = tiles;
      if (target.to === 'rack' && tiles.every((tile) => inHand.has(tile))) reorder(tiles, from);
      else move(tiles, target, at, from);
    },
  });

  useLasso({
    board, path: lassoPath, camera, justDragged,
    onSelect: (tiles) => {
      if (!myTurn) return;
      const chosen = wholeSets(tiles) ? tiles : tiles.filter((tile) => canMove(turn, [tile]));
      setNotice(chosen.length < tiles.length ? 'table.notice.open-first' : null);
      setSelected(chosen);
    },
  });

  /** Range la main à la main : les tuiles se posent devant la plus proche. */
  const reorder = (tiles: TileId[], snapshot: Snapshot) => {
    const { boxes } = snapshot;
    const from = boxes.get(tiles[0]!)!;
    const others = rack.filter((tile) => !tiles.includes(tile));
    const index = others.filter((tile) => {
      const box = boxes.get(tile)!;
      const middle = (from.top + from.bottom) / 2;
      return box.bottom < middle || (box.top <= middle && (box.left + box.right) / 2 < (from.left + from.right) / 2);
    }).length;
    const placed = order.filter((tile) => !inHand.has(tile));
    animateFrom(snapshot);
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
  };

  /** Sans endroit choisi, dans un espace vide. */
  const placeAlone = () => move(selected, { to: 'new' });

  const tidyUp = () => {
    const { width, height } = camera.screen();
    update(change(turn, turn.table, tidy(turn.table, turn.places, width / height)));
  };

  /** Au clavier, la combinaison choisie reste visible. */
  const onFocus = (event: FocusEvent) => {
    const id = event.target.matches(':focus-visible') && event.target.closest<HTMLElement>('[data-set]')?.dataset.set;
    const set = turn.table.find((other) => other.id === id);
    if (set) camera.reveal(rectOf(set.tiles.length, turn.places[set.id]!), isAnimated());
  };

  const changeSort = () => {
    const mode = sort === 'color' ? 'number' : 'color';
    animateFrom();
    setSort(mode);
    setOrder(sortRack(order, mode));
  };

  const latestStart = useRef(start);
  latestStart.current = start;
  const askHint = async () => {
    if (!myTurn || !onHint || notice === 'table.hint.thinking') return;
    if (hint) return showHint({ ...hint, degree: Math.min(hint.degree + 1, 4) as Hint['degree'] });
    setNotice('table.hint.thinking');
    let move: EngineMove | null | undefined;
    try {
      move = await onHint();
    } catch (error) {
      console.error(error);
    }
    if (latestStart.current !== start) return;
    if (move?.type === 'play') showHint({ move, degree: 1 });
    else setNotice(move === undefined ? 'table.hint.failed' : poolCount > 0 ? 'table.hint.none.draw' : 'table.hint.none.pass');
  };
  const showHint = (next: Hint) => {
    // Les étapes partent de la table du début du tour.
    if (next.degree >= 3) update(reset(turn));
    if (next.degree === 4) setSolution(next.move.steps);
    setHint(next);
    setHintRead(false);
    setNotice(null);
  };
  useEffect(() => {
    const [step, ...rest] = solution;
    if (!step) return;
    const timer = setTimeout(() => {
      const table = applyStep(turn.table, step);
      animateFrom();
      setTurn(change(turn, table, settle({ before: turn, table, view: camera.view() })));
      setSolution(rest);
    }, STEP_PAUSE);
    return () => clearTimeout(timer);
  }, [solution, turn, camera]);

  // Dans l'analyse, l'avis couvre le panneau : il s'efface seul.
  const hasPanel = panel !== undefined;
  useEffect(() => {
    if (!hasPanel || !notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_TIME);
    return () => clearTimeout(timer);
  }, [hasPanel, notice]);

  const draw = () => {
    if (!myTurn || !onDraw) return;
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
    else if (key === 'h') void askHint();
    else if (key === 'enter' && !focused) play();
    else if (key.startsWith('arrow')) {
      const direction = key.slice(5) as Direction;
      if (!moveFocus(root.current!, direction)) camera.panBy(ARROW_PAN * ARROWS[direction].x, ARROW_PAN * ARROWS[direction].y);
      event.preventDefault();
    }
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => shortcuts.current(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Chaque tuile glisse de son ancienne place à la nouvelle, puis la vue montre ce qui a changé.
  useLayoutEffect(() => {
    const isFirst = settled.current === null;
    const old = before.current ?? settled.current;
    before.current = null;
    finishMoves(root.current!);

    camera.content = boundsOf(turn.table, turn.places);
    if (isFirst) camera.showAll(false);
    const now: Snapshot = { boxes: measureTiles(root.current!), camera: camera.get() };
    settled.current = now;
    if (isAnimated()) {
      if (old) glide(root.current!, board.current!, old, now);
      else if (turn.table.length === 0) deal(rackArea.current!);
    }

    const rects = turn.table.map(({ id, tiles }) => ({ key: `${id} ${tiles.join()} ${JSON.stringify(turn.places[id])}`, tiles, rect: rectOf(tiles.length, turn.places[id]!) }));
    const mine = dropped.current;
    dropped.current = null;
    const touched = around(rects.filter(({ key, tiles }) => (mine ? tiles.some((tile) => mine.includes(tile)) : !shown.current.includes(key))).map(({ rect }) => rect));
    if (mine && isAnimated()) {
      const joined = turn.table.find(({ tiles }) => tiles.some((tile) => mine.includes(tile)) && tiles.some((tile) => !mine.includes(tile)));
      if (joined) bump(root.current!, joined, mine);
    }
    shown.current = rects.map(({ key }) => key);
    // Un bord qui dépasse à peine ne vaut pas de bouger la vue sous le doigt.
    if (touched && !isFirst) camera.reveal(mine ? grow(touched, -HARMLESS_OVERHANG) : touched, isAnimated(), !mine);

    if (refocus.current !== null) {
      root.current!.querySelector<HTMLElement>(`[data-tile="${refocus.current}"]`)?.focus();
      refocus.current = null;
    }
  }, [turn.table, turn.places, order, camera]);

  const isHinted = (tile: TileId) => isMyTurn && (hinted?.has(tile) ?? false) && !isPlaced(turn, tile);
  const mark = (tile: TileId) => (isHinted(tile) ? 'hint' as const : isPlaced(turn, tile) ? 'new' as const : lastTiles.includes(tile) ? 'last' as const : undefined);
  const isHeld = (tile: TileId) => held?.tiles.includes(tile) ?? false;
  const hinted = hint ? hintTiles(hint, start.table) : null;
  const status: string = !isMyTurn ? news ?? ''
    : notice ? text(notice)
    : hint && !isHintRead ? hintMessage(language, hint, start.table)
    : news && turn.table === start.table ? news
    : idle && problem?.code === 'nothing-played' ? idle
    : problem ? text(`table.problem.${problem.code}`, { ...problem })
    : text('table.ready');

  return (
    <section ref={root} className="game" data-waiting={!isMyTurn || undefined} data-dragging={held !== null || undefined}
      data-panel={panel ? 'yes' : undefined} data-draft={turn.table !== start.table || selected.length > 0 || undefined} data-notice={notice !== null || undefined}>
      <header className="players">
        {menu}
        <div className="seats">
          {opponents.map((player) => (
            <span key={player.name} className="player" data-active={player.active || undefined}>
              <span className="coin">
                <Avatar face={player.face} />
                <b className="count">{player.tiles}</b>
              </span>{' '}
              <span className="who">
                <b>{player.name}</b>{player.level === undefined ? null : <small>{text('table.level', { level: player.level })}</small>}
              </span>
            </span>
          ))}
        </div>
        <span className="pool">{text('table.pool')} <b className="count">{poolCount}</b></span>
        {clock}
      </header>

      <div className="board-area">
        <div ref={board} className="board" role="group" aria-label={text('table.board')} onClick={onClick} onFocus={onFocus}>
          <Cloth camera={camera} />
          <div ref={world} className="world" style={WORLD_STYLE}>
            {turn.table.map((set) => {
              const check = checks.get(set.id)!;
              // Pendant le coup d'un autre, une combinaison incomplète est normale.
              const reason = myTurn && !check.ok ? check.reason : null;
              const { x, y } = turn.places[set.id]!;
              return (
                <div key={set.id} className="set" role="group" data-set={set.id} data-invalid={reason !== null || undefined} style={{ left: x * WORLD_TILE, top: y * WORLD_TILE }}>
                  {set.tiles.map((tile) => (
                    <Tile key={tile} id={tile} kind={kindOf(tile)} selected={selected.includes(tile)} held={isHeld(tile)} mark={mark(tile)} />
                  ))}
                  {reason === null ? null : <small>{text(`set.${reason}`)}</small>}
                </div>
              );
            })}
          </div>
        </div>
        <svg className="lasso" aria-hidden="true"><path ref={lassoPath} /></svg>
        {lastTiles.length > 0 ? <span className="last-move">{text('table.lastMove')}</span> : null}
        <MiniMap camera={camera} table={turn.table} places={turn.places} isAnimated={isAnimated} />
      </div>

      <div ref={rackArea} className="rack" role="group" aria-label={text('table.rack')} onClick={onClick}>
        {rack.map((tile) => <Tile key={tile} id={tile} kind={kindOf(tile)} selected={selected.includes(tile)} held={isHeld(tile)} mark={isHinted(tile) ? 'hint' : drawn.includes(tile) ? 'drawn' : undefined} />)}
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
          {onHint ? <IconButton icon="hint" label={text('table.hint')} disabled={!myTurn || hint?.degree === 4} onClick={() => void askHint()} /> : null}
          <IconButton icon="undo" label={text('table.undo')} disabled={!myTurn || turn.past.length === 0} onClick={() => update(undo(turn))} />
          <IconButton icon="redo" label={text('table.redo')} disabled={!myTurn || turn.future.length === 0} onClick={() => update(redo(turn))} />
          <IconButton icon="reset" label={text('table.reset')} disabled={!myTurn || turn.table === start.table} onClick={() => update(reset(turn))} />
          <IconButton icon="tidy" label={text('table.tidy')} disabled={!myTurn || turn.table.length === 0} onClick={tidyUp} />
        </div>
        <div className="turn-end">
          {onDraw ? <button type="button" className="draw" disabled={!myTurn} aria-disabled={placedSome} onClick={draw}>{text(poolCount > 0 ? 'table.draw' : 'table.pass')}</button> : null}
          <button type="button" className="play" disabled={!myTurn || problem !== null} onClick={play}>{playLabel ?? text('table.play')}</button>
        </div>
      </div>

      {panel}

      {held ? (
        <>
          {held.marker ? <div className="magnet" style={{ left: held.marker.left, top: held.marker.top, width: held.marker.right - held.marker.left, height: held.marker.bottom - held.marker.top }} /> : null}
          <div ref={placeGhost} className="ghost" aria-hidden="true" style={{ '--tile-width': `${held.width}px`, '--tile-scale': 1 } as CSSProperties}>
            {held.tiles.map((tile, i) => <span key={tile} style={{ left: held.offsets[i]!.x, top: held.offsets[i]!.y }}><Tile kind={kindOf(tile)} /></span>)}
          </div>
        </>
      ) : null}
    </section>
  );
}

/** Fait glisser chaque tuile de `old` à `now`. Sur le plateau, le trajet se compte sans le zoom ni la promenade. */
function glide(root: HTMLElement, board: HTMLElement, old: Snapshot, now: Snapshot): void {
  const { left, top } = boxOf(board);
  const inWorld = ({ boxes, camera }: Snapshot, tile: TileId) => {
    const box = boxes.get(tile);
    return box && { ...toWorld(camera, { x: box.left - left, y: box.top - top }), width: (box.right - box.left) / camera.size };
  };
  const onScreen = ({ boxes }: Snapshot, tile: TileId) => {
    const box = boxes.get(tile);
    return box && { x: box.left, y: box.top, width: box.right - box.left };
  };
  // Une tuile qui arrive de la main d'un adversaire part de son nom.
  const player = root.querySelector('.players [data-active]');
  const known = player ? { ...old, boxes: new Map([[-1, boxOf(player)], ...old.boxes]) } : old;

  for (const element of root.querySelectorAll<HTMLElement>('[data-tile]')) {
    const tile = Number(element.dataset.tile);
    const [place, unit] = board.contains(element) ? [inWorld, WORLD_TILE] : [onScreen, 1];
    const to = place(now, tile)!;
    const name = place(known, -1);
    const from = place(known, tile) ?? (name && { ...name, width: to.width });
    if (!from) continue;
    const [dx, dy] = [(from.x - to.x) * unit, (from.y - to.y) * unit];
    if (Math.abs(dx) + Math.abs(dy) < 1) continue;
    element.animate(
      [{ transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width})` }, { transformOrigin: '0 0', transform: 'none' }],
      { duration: 170, easing: 'cubic-bezier(.2, .8, .3, 1)' },
    );
  }
}

/** Le tapis glisse avec les tuiles quand on se promène. Son motif se répète tous les 256 px. */
function Cloth({ camera }: { camera: CameraControl }) {
  const cloth = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const follow = () => {
      const { x, y, size } = camera.get();
      cloth.current!.style.transform = `translate(${-(x * size) % 256}px, ${-(y * size) % 256}px)`;
    };
    follow();
    return camera.subscribe(follow);
  }, [camera]);
  return <><div ref={cloth} className="cloth" /><div className="light" /></>;
}

/** Au début d'une manche, les tuiles arrivent une par une. */
function deal(rack: HTMLElement): void {
  [...rack.children].forEach((tile, i) => tile.animate(
    [{ opacity: 0, transform: 'translateY(-90px) rotate(-14deg) scale(1.15)' }, { opacity: 1, transform: 'none' }],
    { duration: 260, delay: i * 38, easing: 'cubic-bezier(.2, .9, .3, 1.15)', fill: 'backwards' },
  ));
}

/** Les tuiles déjà là reçoivent le petit choc de celles qui se collent. */
function bump(root: HTMLElement, { tiles }: TableSet, mine: readonly TileId[]): void {
  const first = tiles.findIndex((tile) => mine.includes(tile));
  tiles.forEach((tile, i) => {
    if (mine.includes(tile)) return;
    const push = i < first ? -1 : 1;
    root.querySelector(`[data-tile="${tile}"]`)!.animate(
      [{ transform: 'none' }, { transform: `translateX(${push * 5}px)` }, { transform: `translateX(${push * -1.5}px)` }, { transform: 'none' }],
      { duration: 210, delay: 110, easing: 'ease-out', composite: 'add' },
    );
  });
}

const ARROWS = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 } };
type Direction = keyof typeof ARROWS;

/** Gauche et droite passent d'une tuile à l'autre ; haut et bas vont à la plus proche dans ce sens. */
function moveFocus(root: HTMLElement, direction: Direction): boolean {
  const tiles = [...root.querySelectorAll<HTMLElement>('[data-tile]')];
  const index = tiles.indexOf(document.activeElement as HTMLElement);
  if (index < 0) return false;
  if (direction === 'left' || direction === 'right') tiles[index + ARROWS[direction].x]?.focus();
  else {
    const middle = (tile: HTMLElement) => {
      const { left, top, right, bottom } = boxOf(tile);
      return { x: (left + right) / 2, y: (top + bottom) / 2, height: bottom - top };
    };
    const from = middle(tiles[index]!);
    const [nearest] = tiles
      .map((tile) => ({ tile, dx: Math.abs(middle(tile).x - from.x), dy: (middle(tile).y - from.y) * ARROWS[direction].y }))
      .filter(({ dy }) => dy > from.height / 2)
      .sort((a, b) => a.dy + 2 * a.dx - b.dy - 2 * b.dx);
    nearest?.tile.focus();
  }
  return true;
}
