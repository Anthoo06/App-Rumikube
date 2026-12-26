import { useEffect, useRef, useState } from 'react';
import type { ReviewedTurn } from '@rumikube/bridge';
import { getEngine } from '../game/engine';
import { ME } from '../game/match';
import type { GameSession, SessionView } from '../game/session';
import { signed } from '../ui/signed';
import { useText } from '../useText';
import { GradeSign } from './Grade';
import { Played } from './Played';
import './Verdict.css';

type LastMove = NonNullable<SessionView['lastMove']>;

/** L'avis du moteur sur mon dernier coup, pendant que les bots jouent. */
function useVerdict(lastMove: LastMove | null): ReviewedTurn | null {
  const [found, setFound] = useState<{ lastMove: LastMove; turn: ReviewedTurn | null } | null>(null);
  useEffect(() => {
    if (!lastMove) return;
    const stop = new AbortController();
    getEngine()
      .then((engine) => engine.reviewGame({ version: 1, initial: lastMove.state, actions: [lastMove.action] }, { players: [ME], depth: 'quick' }, () => {}, stop.signal))
      .then(({ turns }) => { if (!stop.signal.aborted) setFound({ lastMove, turn: turns[0] ?? null }); }, (error: unknown) => { if (!stop.signal.aborted) console.error(error); });
    return () => stop.abort();
  }, [lastMove]);
  return found?.lastMove === lastMove ? found.turn : null;
}

/** Partie guidée : le signe de mon dernier coup ; en le touchant, ce qu'il fallait jouer. */
export function Verdict({ session, lastMove }: { session: GameSession; lastMove: LastMove | null }) {
  const text = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const turn = useVerdict(lastMove);
  if (!turn) return null;
  const { grade, loss, best } = turn;
  const isBest = grade === 'best' || grade === 'brilliant';
  return (
    <>
      <button type="button" className="verdict" onClick={() => dialog.current!.showModal()}><GradeSign grade={grade} /></button>
      <dialog ref={dialog} className="game-menu verdict-card" aria-label={text(`grade.${grade}`)} onKeyDown={(event) => event.nativeEvent.stopPropagation()}>
        <p><GradeSign grade={grade} /> <b aria-hidden="true">{text(`grade.${grade}`)}</b>{loss >= 0.005 ? <span>{signed(-Math.round(loss * 100))} %</span> : null}</p>
        {isBest ? null : <p className="better"><span>{text('grade.best')}</span><Played move={best.move} /></p>}
        <button type="button" className="button" onClick={() => dialog.current!.close()}>{text('game.menu.resume')}</button>
        {isBest || !session.canTakeBack() ? null
          : <button type="button" className="button quiet" onClick={() => { dialog.current!.close(); session.takeBack(); }}>{text('game.menu.takeBack')}</button>}
      </dialog>
    </>
  );
}
