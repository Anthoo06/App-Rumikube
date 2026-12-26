import type { CSSProperties } from 'react';
import { JOKER_KIND, kindOf, tileId } from '@rumikube/bridge';
import { useCurrentGame } from '../game/current';
import { hrefOf } from '../router';
import { useActiveProfile, useSavedMatch } from '../storage/hooks';
import { EngineStatus } from '../ui/EngineStatus';
import { Scene } from '../ui/Scene';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';
import './Home.css';

const FAN = [kindOf(tileId('B', 1)), kindOf(tileId('O', 7)), JOKER_KIND, kindOf(tileId('R', 12)), kindOf(tileId('K', 4))];

export function Home() {
  const text = useText();
  const match = useSavedMatch();
  const profile = useActiveProfile();
  const isUnreadable = useCurrentGame((game) => game.isUnreadable);
  return (
    <main className="home">
      <Scene />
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
              <small>{text('home.resume.against', { names: match.record.initial.seats.slice(1).map((seat) => seat.name).join(', ') })}</small>
            </a>
          ) : null}
          <a className={match ? 'button main quiet' : 'button main'} href={hrefOf('new')}>{text(match ? 'new.title' : 'home.play')}</a>
          <a className="button quiet" href={hrefOf('history')}>{text('home.history')}</a>
          <a className="button quiet" href={hrefOf('profiles')}>{text('home.profiles')}{profile?.name ? <small>{profile.name}</small> : null}</a>
          <a className="button quiet" href={hrefOf('table')}>{text('home.table')}</a>
          <a className="button quiet" href={hrefOf('settings')}>{text('home.settings')}</a>
        </nav>
        <footer><EngineStatus /></footer>
      </div>
    </main>
  );
}
