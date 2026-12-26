import type { CSSProperties } from 'react';
import { JOKER_KIND, kindOf, tileId } from '@rumikube/bridge';
import { useCurrentGame } from '../game/current';
import { dailyOf } from '../game/daily';
import { hrefOf } from '../router';
import { useActiveProfile, useSavedGame, useSavedMatch, useStreak } from '../storage/hooks';
import { Icon } from '../ui/Icon';
import { Scene } from '../ui/Scene';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';
import { outcomeOf } from './History';
import './Home.css';

const FAN = [kindOf(tileId('B', 7)), JOKER_KIND, kindOf(tileId('R', 12))];

export function Home() {
  const text = useText();
  const match = useSavedMatch();
  const profile = useActiveProfile();
  const streak = useStreak() ?? 0;
  const isUnreadable = useCurrentGame((game) => game.isUnreadable);
  return (
    <main className="home">
      <Scene />
      {streak >= 2 ? <span className="streak" role="img" aria-label={text('home.streak', { days: streak })}><Icon name="flame" />{streak}</span> : null}
      <a className="button quiet trophy" href={hrefOf('progress')} aria-label={text('progress.title')}><Icon name="trophy" /></a>
      <div className="stage">
        <h1 tabIndex={-1}>{text('app.name')}</h1>
        <div className="fan" aria-hidden="true">{FAN.map((kind, i) => <span key={kind} style={{ '--i': i } as CSSProperties}><Tile kind={kind} /></span>)}</div>
      </div>
      <div className="menu">
        {isUnreadable ? <p role="alert">{text('home.unreadable')}</p> : null}
        <nav>
          {match ? (
            <a className="button main" href={hrefOf('game')}>
              {text('home.resume')}
            </a>
          ) : null}
          <a className={match ? 'button half quiet' : 'button main'} href={hrefOf('new')}>{text(match ? 'new.title' : 'home.play')}</a>
          <a className="button half quiet" href={hrefOf('online')}>{text('online.title')}</a>
          <Daily />
          <a className="button half quiet" href={hrefOf('training')}>{text('home.training')}</a>
          <a className="link" href={hrefOf('modes')}><Icon name="modes" />{text('modes.title')}</a>
          <a className="link" href={hrefOf('history')}><Icon name="history" />{text('home.history')}</a>
          <a className="link" href={hrefOf('profiles')} aria-label={text('home.profiles.active', { name: profile?.name ?? '' })}><Icon name="profile" />{profile?.name || text('home.profiles')}</a>
          <a className="link" href={hrefOf('settings')}><Icon name="settings" />{text('home.settings')}</a>
        </nav>
      </div>
    </main>
  );
}

/** Le défi du jour : à jouer, à reprendre, ou son résultat. */
function Daily() {
  const text = useText();
  const profile = useActiveProfile();
  const daily = dailyOf(new Date(), profile?.id ?? '');
  const done = useSavedGame(`${daily.id}:1`);
  const match = useSavedMatch();
  const isReady = profile !== undefined && done !== undefined && match !== undefined;
  if (done) return <a className="button half quiet" href={hrefOf('review', { partie: done.id })}>{text('daily.title')} <small>{text(`history.${outcomeOf(done.result)}`)}</small></a>;
  if (match?.id === daily.id) return <a className="button half quiet" href={hrefOf('game')}>{text('daily.title')} <small>{text('home.resume')}</small></a>;
  const onPlay = async () => {
    await useCurrentGame.getState().play(daily.start, text('game.me'));
    window.location.hash = hrefOf('game');
  };
  return <button type="button" className="button half quiet" disabled={!isReady} onClick={() => void onPlay()}>{text('daily.title')}</button>;
}
