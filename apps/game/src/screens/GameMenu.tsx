import { useRef, useState } from 'react';
import { useCurrentGame } from '../game/current';
import type { GameSession } from '../game/session';
import { hrefOf } from '../router';
import { useText } from '../useText';
import './GameMenu.css';

export function GameMenu({ session }: { session: GameSession }) {
  const text = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [isResigning, setResigning] = useState(false);
  const saveFailed = useCurrentGame((game) => game.saveFailed);
  const close = () => dialog.current!.close();

  return (
    <>
      <button type="button" className="menu-button" aria-label={text('game.menu')} title={text('game.menu')} onClick={() => { setResigning(false); dialog.current!.showModal(); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      {/* Les raccourcis de la table ne doivent pas agir derrière le menu. */}
      <dialog ref={dialog} className="game-menu" aria-label={text('game.menu')} onKeyDown={(event) => event.nativeEvent.stopPropagation()}>
        {isResigning ? (
          <>
            <p>{text('game.menu.resignSure')}</p>
            <button type="button" className="button" onClick={() => { close(); session.resign(); }}>{text('game.menu.resignYes')}</button>
            <button type="button" className="button quiet" onClick={close}>{text('game.menu.resume')}</button>
          </>
        ) : (
          <>
            <button type="button" className="button" onClick={close}>{text('game.menu.resume')}</button>
            <button type="button" className="button quiet" disabled={!session.canTakeBack()} onClick={() => { close(); session.takeBack(); }}>
              {text('game.menu.takeBack')}
              <small>{text('game.menu.takeBackNote')}</small>
            </button>
            <button type="button" className="button quiet" onClick={() => setResigning(true)}>{text('game.menu.resign')}</button>
            <a className="button quiet" href={hrefOf('home')}>{text('game.menu.leave')}</a>
            {saveFailed ? <p role="alert">{text('game.menu.notSaved')}</p> : null}
          </>
        )}
      </dialog>
    </>
  );
}
