import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { PublicEvent } from '@rumikube/bridge';
import { useCurrentGame } from '../game/current';
import { ME } from '../game/match';
import type { GameSession, SessionView } from '../game/session';
import { useCountdown } from '../game/useCountdown';
import { hrefOf } from '../router';
import { GameTable } from '../table/GameTable';
import type { Places } from '../table/places';
import type { TurnStart } from '../table/turn';
import { faceOfPlayer } from '../ui/Avatar';
import { useCore } from '../useCore';
import { useText } from '../useText';
import { GameMenu } from './GameMenu';
import { GameOver } from './GameOver';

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

/** Ce que les adversaires ont fait depuis mon dernier tour. */
function useNews({ phase, state, history }: SessionView): string {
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
  for (let i = history.length - 1; i >= 0 && history[i]!.player !== ME; i--) since.unshift(history[i]!);
  // Finir son tour après avoir pioché ne se raconte pas.
  return since.filter((event, i) => event.type !== 'passed' || since[i - 1]?.player !== event.player).map(describe).join(' ');
}

function OpenGame({ session }: { session: GameSession }) {
  const text = useText();
  const core = useCore();
  const view = useSyncExternalStore(session.subscribe, session.view);
  const { state, table, phase, lastTiles, drawn } = view;
  const news = useNews(view);
  const keepPlaces = useCallback((places: Places) => session.keepPlaces(places), [session]);
  const isMyTurn = phase === 'human';
  const over = useRef<HTMLDivElement>(null);

  const rack = state.racks[ME]!;
  const opened = state.opened[ME]!;
  const { openingPoints, openingRun, turnSeconds } = state.config;
  const start = useMemo<TurnStart>(() => ({ rack, table, opened, openingPoints, openingRun }), [rack, table, opened, openingPoints, openingRun]);

  const left = useCountdown(isMyTurn ? turnSeconds : null, String(state.turn), session.timeout);

  useEffect(() => {
    if (phase === 'over') over.current?.querySelector<HTMLElement>('h1')?.focus();
  }, [phase]);

  if (!core) return null;
  if (phase === 'over') return <div ref={over}><GameOver view={view} /></div>;

  return (
    <main>
      <h1 className="sr-only" tabIndex={-1}>{text('table.title')}</h1>
      <GameTable
        rules={core}
        start={start}
        myTurn={isMyTurn}
        news={news}
        opponents={state.seats.flatMap((seat, i) => (seat.kind === 'bot'
          ? [{ name: seat.name, face: faceOfPlayer(seat), tiles: state.racks[i]!.length, active: state.current === i }] : []))}
        poolCount={state.pool.length}
        lastTiles={lastTiles}
        drawn={drawn}
        places={session.places()}
        onPlaces={keepPlaces}
        menu={<GameMenu session={session} />}
        clock={left === null ? null : (
          <span className="clock" role="timer" aria-label={text('game.time')} data-short={left <= 10 || undefined}>
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
          </span>
        )}
        onPlay={(finalTable) => session.play(finalTable) === null}
        onDraw={session.draw}
        drawLabel={state.hasDrawn && isMyTurn ? text('table.endTurn') : undefined}
        onHint={view.match.setup.hints === false ? undefined : session.hint}
      />
    </main>
  );
}
