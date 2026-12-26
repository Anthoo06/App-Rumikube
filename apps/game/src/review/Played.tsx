import { kindOf, type EngineMove } from '@rumikube/bridge';
import { sortRack } from '../table/turn';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';

/** Un coup en images : les tuiles posées. */
export function Played({ move }: { move: EngineMove }) {
  const text = useText();
  if (move.type !== 'play') return <span>{text(move.type === 'draw' ? 'table.draw' : 'table.pass')}</span>;
  return <span className="tiles">{sortRack(move.tiles, 'color').map((tile) => <Tile key={tile} kind={kindOf(tile)} />)}</span>;
}
