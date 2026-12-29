import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { PlayerIndex, PublicEvent, TableSet } from '@rumikube/bridge';
import { useCurrentGame } from '../game/current';
import { ME, type OnlineSeats } from '../game/match';
import type { GameSession, SessionView } from '../game/session';
import { useCountdown } from '../game/useCountdown';
import { useRoom } from '../online/store';
import { Verdict } from '../review/Verdict';
import { hrefOf } from '../router';
import { GameTable } from '../table/GameTable';
import type { Places } from '../table/places';
import type { TurnStart } from '../table/turn';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { useCore } from '../useCore';
import { useText } from '../useText';
import { GameMenu } from './GameMenu';
import { GameOver } from './GameOver';
import './GameScreen.css';

export function GameScreen() {
  const session = useCurrentGame((game) => game.session);
  useEffect(() => {
    if (session) return;
    // Page rechargée ou application rouverte ici : la partie enregistrée revient.
    let mounted = true;
    const goHome = () => { if (mounted) window.location.replace(hrefOf('home')); };
    useCurrentGame.getState().resume().then((found) => { if (!found) goHome(); }, (error: unknown) => {
      console.error(error);
      goHome();
    });
    return () => { mounted = false; };
  }, [session]);
  return session ? <OpenGame key={session.view().match.record.initial.seed} session={session} /> : null;
}

/** Ce que les autres ont fait depuis le dernier tour de cette place. */
function useNews({ phase, state, history }: SessionView, seat: PlayerIndex): string {
  const text = useText();
  const nameOf = (player: number) => state.seats[player]!.name;
  if (phase === 'thinking' || phase === 'moving') return text(`game.${phase}`, { name: nameOf(state.current) });

  const describe = (event: PublicEvent): string => {
    const name = nameOf(event.player);
    if (event.type === 'played' || event.type === 'drew') {
      const count = event.type === 'played' ? event.tiles.length : event.count;
      return text(`game.event.${event.type}.${count === 1 ? 'one' : 'many'}`, { name, count });
    }
    return event.type === 'passed' ? text('game.event.passed', { name }) : '';
  };
  const since: PublicEvent[] = [];
  for (let i = history.length - 1; i >= 0 && history[i]!.player !== seat; i--) since.unshift(history[i]!);
  // Finir son tour après avoir pioché ne se raconte pas.
  return since.filter((event, i) => event.type !== 'passed' || since[i - 1]?.player !== event.player).map(describe).join(' ');
}

function OpenGame({ session }: { session: GameSession }) {
  const view = useSyncExternalStore(session.subscribe, session.view);
  const over = useRef<HTMLDivElement>(null);
  const isOver = view.phase === 'over';
  useEffect(() => {
    if (isOver) over.current?.querySelector<HTMLElement>('h1')?.focus();
  }, [isOver]);

  if (isOver) return <div ref={over}><GameOver view={view} /></div>;
  const { online, setup: { watch, players, guided } } = view.match;
  if (online) return <OnlineGame session={session} view={view} online={online} />;
  if (watch) return <WatchedGame session={session} view={view} />;
  if (players) return <SharedGame session={session} view={view} />;
  return <Board session={session} view={view} seat={ME} isMyTurn={view.phase === 'human'} aside={guided ? <Verdict session={session} lastMove={view.lastMove} /> : null} />;
}

/** Chacun sur son appareil. Quand ce n'est pas mon tour, dit pourquoi la partie attend. */
function OnlineGame({ session, view, online }: { session: GameSession; view: SessionView; online: OnlineSeats }) {
  const text = useText();
  const open = useRoom();
  const isMyTurn = view.phase === 'human';
  const wait = (): ReactNode => {
    if (!open || isMyTurn) return null;
    const { room, view: { isOnline, isHost, people, refused } } = open;
    if (refused) return <p role="alert">{text('online.refused.closed', { name: people[0]?.name ?? '' })}</p>;
    if (!isOnline) return <p role="status">{text('online.connecting')}</p>;
    // Sans l'hôte, rien n'avance.
    const away = [people[0], people.find(({ id }) => id === online.people[view.state.current])].find((person) => person && !person.isHere);
    if (!away || room.isReplaced(away.id)) return null;
    return (
      <div className="away">
        <p role="status">{text('online.away', { name: away.name })}</p>
        {isHost ? <button type="button" className="button" onClick={() => room.replace(away.id)}>{text('online.replace')}</button> : null}
      </div>
    );
  };
  return <Board session={session} view={view} seat={online.me} isMyTurn={isMyTurn} footer={wait()} onArrange={open?.room.arrange} sharedPlaces={open?.view.layout} />;
}

/** On se passe l'appareil : après son tour, chacun le tend au suivant, qui découvre sa main. */
function SharedGame({ session, view }: { session: GameSession; view: SessionView }) {
  const text = useText();
  const { current, seats } = view.state;
  /** La main montrée, ou null pendant le passage. */
  const [seat, setSeat] = useState<PlayerIndex | null>(null);
  const { name } = seats[current]!;
  if (seat === null) {
    return (
      <main className="page curtain">
        <Avatar face={faceOfPlayer(seats[current]!, current)} />
        <h1 tabIndex={-1}>{name}</h1>
        <button type="button" className="button" onClick={() => setSeat(current)}>{text('shared.show')}</button>
      </main>
    );
  }
  return (
    <Board key={seat} session={session} view={view} seat={seat} isMyTurn={seat === current}
      footer={seat === current ? null : <button type="button" className="button" onClick={() => setSeat(null)}>{text('shared.pass', { name })}</button>} />
  );
}

/** Les bots entre eux, avec la main de celui qui joue. */
function WatchedGame({ session, view }: { session: GameSession; view: SessionView }) {
  const text = useText();
  const [isPaused, setPaused] = useState(false);
  const [isHidden, setHidden] = useState(false);
  // En quittant l'écran, la partie attend.
  useEffect(() => {
    if (isPaused) session.pause();
    else session.start();
    return () => session.pause();
  }, [session, isPaused]);
  return (
    <Board session={session} view={view} seat={null} isMyTurn={false} isHandHidden={isHidden} footer={(
      <div className="watch">
        <button type="button" className="button quiet" aria-label={text(isHidden ? 'watch.show' : 'watch.hide')} onClick={() => setHidden(!isHidden)}><Icon name={isHidden ? 'hidden' : 'eye'} /></button>
        <button type="button" className="button" aria-label={text(isPaused ? 'watch.play' : 'watch.pause')} onClick={() => setPaused(!isPaused)}><Icon name={isPaused ? 'play' : 'pause'} /></button>
      </div>
    )} />
  );
}

interface BoardProps {
  session: GameSession;
  view: SessionView;
  /** La place dont on voit la main ; null : celle qui joue, vue de l'extérieur. */
  seat: PlayerIndex | null;
  isMyTurn: boolean;
  isHandHidden?: boolean;
  /** En ligne : la même table pour tous, tuiles et places. */
  onArrange?: ((table: TableSet[], places: Places, isMine: boolean) => void) | undefined;
  sharedPlaces?: Places | undefined;
  footer?: ReactNode;
  aside?: ReactNode;
}

function Board({ session, view, seat, isMyTurn, isHandHidden = false, onArrange, sharedPlaces, footer, aside }: BoardProps) {
  const text = useText();
  const core = useCore();
  const { state, table, lastTiles, drawn } = view;
  const news = useNews(view, seat ?? ME);
  const keepPlaces = useCallback((places: Places) => session.keepPlaces(places), [session]);

  const player = seat ?? state.current;
  const hand = state.racks[player]!;
  const opened = state.opened[player]!;
  const { openingPoints, openingRun, turnSeconds } = state.config;
  // Pendant le coup d'un autre, ses tuiles passent de sa main à la table.
  const placed = useMemo(() => new Set(table.flatMap((set) => set.tiles)), [table]);
  const rack = useMemo(() => {
    if (isHandHidden) return [];
    return hand.some((tile) => placed.has(tile)) ? hand.filter((tile) => !placed.has(tile)) : hand;
  }, [hand, placed, isHandHidden]);
  const start = useMemo<TurnStart>(() => ({ rack, table, opened, openingPoints, openingRun }), [rack, table, opened, openingPoints, openingRun]);

  const left = useCountdown(isMyTurn ? turnSeconds : null, String(state.turn), session.timeout);
  if (!core) return null;

  return (
    <main>
      <h1 className="sr-only" tabIndex={-1}>{text('table.title')}</h1>
      <GameTable
        rules={core}
        start={start}
        myTurn={isMyTurn}
        news={news}
        opponents={state.seats.flatMap((other, i) => (i === seat ? []
          : [{ name: other.name, face: faceOfPlayer(other, i), tiles: state.racks[i]!.filter((tile) => !placed.has(tile)).length, active: state.current === i }]))}
        poolCount={state.pool.length}
        lastTiles={lastTiles}
        drawn={drawn}
        places={session.places()}
        onPlaces={keepPlaces}
        menu={<GameMenu session={session} />}
        clock={<>
          {aside}
          {left === null ? null : (
            <span className="clock" role="timer" aria-label={text('game.time')} data-short={left <= 10 || undefined}>
              {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
            </span>
          )}
        </>}
        onArrange={onArrange}
        sharedPlaces={sharedPlaces}
        hasTurnSign
        onPlay={(finalTable) => session.play(finalTable) === null}
        onDraw={session.draw}
        drawLabel={state.hasDrawn && isMyTurn ? text('table.endTurn') : undefined}
        rackLabel={seat === null ? text('analysis.rack', { name: state.seats[player]!.name }) : undefined}
        onHint={session.canHint() ? session.hint : undefined}
        isLastHint={view.match.setup.hints === 1}
        hasPile
        playLabel={text('table.endTurn')}
        footer={footer}
      />
    </main>
  );
}
