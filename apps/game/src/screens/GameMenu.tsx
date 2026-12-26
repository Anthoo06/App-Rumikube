import { useRef, useState } from 'react';
import { useCurrentGame } from '../game/current';
import { ME, isSolo } from '../game/match';
import type { GameSession } from '../game/session';
import { useOnline } from '../online/store';
import { hrefOf } from '../router';
import { Icon } from '../ui/Icon';
import { useText } from '../useText';
import './GameMenu.css';

export function GameMenu({ session }: { session: GameSession }) {
  const text = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [isResigning, setResigning] = useState(false);
  const saveFailed = useCurrentGame((game) => game.saveFailed);
  const { setup, record, online } = session.view().match;
  /** En ligne à trois ou quatre, un invité s'en va et un bot finit pour lui : la partie des autres continue. */
  const resign = () => (record.initial.seats.length > 2 && online && online.me !== ME ? useOnline.getState().quit() : session.resign());
  const close = () => dialog.current!.close();

  return (
    <>
      <button type="button" className="round" aria-label={text('game.menu')} title={text('game.menu')} onClick={() => { setResigning(false); dialog.current!.showModal(); }}>
        <Icon name="menu" />
      </button>
      {/* Les raccourcis de la table ne doivent pas agir derrière le menu. */}
      <dialog ref={dialog} className="game-menu" aria-label={text('game.menu')} onKeyDown={(event) => event.nativeEvent.stopPropagation()}>
        {isResigning ? (
          <>
            <p>{text('game.menu.resignSure')}</p>
            <button type="button" className="button" onClick={() => { close(); resign(); }}>{text('game.menu.resignYes')}</button>
            <button type="button" className="button quiet" onClick={close}>{text('game.menu.resume')}</button>
          </>
        ) : (
          <>
            <button type="button" className="button" onClick={close}>{text('game.menu.resume')}</button>
            {setup.undo === false || !isSolo(record) ? null : (
              <button type="button" className="button quiet" disabled={!session.canTakeBack()} onClick={() => { close(); session.takeBack(); }}>
                {text('game.menu.takeBack')}
              </button>
            )}
            {setup.watch ? null : <button type="button" className="button quiet" onClick={() => setResigning(true)}>{text('game.menu.resign')}</button>}
            <a className="button quiet" href={hrefOf('rules', { retour: 'partie' })}>{text('rules.title')}</a>
            <a className="button quiet" href={hrefOf('home')}>{text('game.menu.leave')}</a>
            {saveFailed ? <p role="alert">{text('game.menu.notSaved')}</p> : null}
          </>
        )}
      </dialog>
    </>
  );
}
