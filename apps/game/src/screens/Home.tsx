import { JOKER_KIND, kindOf, tileId } from '@rumikube/bridge';
import { hrefOf } from '../router';
import { EngineStatus } from '../ui/EngineStatus';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';

const FAN = [kindOf(tileId('K', 7)), kindOf(tileId('R', 7)), kindOf(tileId('B', 7)), kindOf(tileId('O', 7)), JOKER_KIND];

export function Home() {
  const text = useText();
  return (
    <main className="page home">
      <div className="fan" aria-hidden="true">{FAN.map((kind) => <Tile key={kind} kind={kind} />)}</div>
      <h1 tabIndex={-1}>{text('app.name')}</h1>
      <p>{text('home.intro')}</p>
      <nav>
        <a className="button" href={hrefOf('new')}>{text('home.play')}</a>
        <a className="button quiet" href={hrefOf('table')}>{text('home.table')}</a>
        <a className="button quiet" href={hrefOf('settings')}>{text('home.settings')}</a>
      </nav>
      <footer><EngineStatus /></footer>
    </main>
  );
}
