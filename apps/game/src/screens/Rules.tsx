import { JOKER_KIND, kindOf, tileId, type Color } from '@rumikube/bridge';
import type { TextKey } from '../i18n';
import { useParams } from '../router';
import { PageHeader } from '../ui/PageHeader';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';
import './Rules.css';

/** « R4 R5 | B1 » : deux combinaisons. J : un joker. */
const RULES: readonly { name: string; tiles: string }[] = [
  { name: 'run', tiles: 'R4 R5 R6' },
  { name: 'group', tiles: 'K8 R8 O8' },
  { name: 'opening', tiles: 'B9 B10 B11' },
  { name: 'joker', tiles: 'O2 J O4' },
  { name: 'rearrange', tiles: 'K3 K4 K5 | K6 R6 B6' },
  { name: 'draw', tiles: '' },
  { name: 'win', tiles: '' },
  { name: 'ranked', tiles: '' },
];
const kindsOf = (text: string) => text.split(' ').map((tile) => (tile === 'J' ? JOKER_KIND : kindOf(tileId(tile[0] as Color, Number(tile.slice(1))))));

export function Rules() {
  const text = useText();
  const isPlaying = useParams().get('retour') === 'partie';
  return (
    <main className="page rules">
      <PageHeader title={text('rules.title')} back={isPlaying ? 'game' : 'home'} />
      <ul>
        {RULES.map(({ name, tiles }) => (
          <li key={name} className="card">
            {tiles ? <span className="sets" aria-hidden="true">{tiles.split(' | ').map((set) => <span key={set}>{kindsOf(set).map((kind) => <Tile key={kind} kind={kind} />)}</span>)}</span> : null}
            <p><b>{text(`rules.${name}` as TextKey)}</b> {text(`rules.${name}.how` as TextKey)}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
