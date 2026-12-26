import type { CSSProperties } from 'react';
import { JOKER_KIND, kindOf, tileId } from '@rumikube/bridge';
import { useCurrentGame } from '../game/current';
import { hrefOf } from '../router';
import { useActiveProfile, useSavedMatch, useStreak } from '../storage/hooks';
import { Icon } from '../ui/Icon';
import { Scene } from '../ui/Scene';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';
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
          <a className={match ? 'button main quiet' : 'button main'} href={hrefOf('new')}>{text(match ? 'new.title' : 'home.play')}</a>
          <a className="button half quiet" href={hrefOf('training')}>{text('home.training')}</a>
          <a className="button half quiet" href={hrefOf('modes')}>{text('modes.title')}</a>
          <a className="link" href={hrefOf('position')}><Icon name="position" />{text('home.position')}</a>
          <a className="link" href={hrefOf('history')}><Icon name="history" />{text('home.history')}</a>
          <a className="link" href={hrefOf('profiles')} aria-label={text('home.profiles.active', { name: profile?.name ?? '' })}><Icon name="profile" />{profile?.name || text('home.profiles')}</a>
          <a className="link" href={hrefOf('settings')}><Icon name="settings" />{text('home.settings')}</a>
        </nav>
      </div>
    </main>
  );
}
