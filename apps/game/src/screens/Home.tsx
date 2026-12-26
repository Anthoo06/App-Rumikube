import { JOKER_KIND, kindOf, tileId } from '@rumikube/bridge';
import { hrefOf } from '../router';
import { useActiveProfile, useSavedMatch } from '../storage/hooks';
import { EngineStatus } from '../ui/EngineStatus';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';

const FAN = [kindOf(tileId('K', 7)), kindOf(tileId('R', 7)), kindOf(tileId('B', 7)), kindOf(tileId('O', 7)), JOKER_KIND];

export function Home() {
  const text = useText();
  const match = useSavedMatch();
  const profile = useActiveProfile();
  return (
    <main className="page home">
      <div className="fan" aria-hidden="true">{FAN.map((kind) => <Tile key={kind} kind={kind} />)}</div>
      <h1 tabIndex={-1}>{text('app.name')}</h1>
      <p>{text('home.intro')}</p>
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
    </main>
  );
}
