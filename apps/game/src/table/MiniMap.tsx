import { useSyncExternalStore } from 'react';
import type { TableSet } from '@rumikube/bridge';
import { useText } from '../useText';
import { around, contains, grow, rectOf, type Places, type Rect } from './places';
import type { CameraControl } from './useCamera';

/** Un débord aussi petit ne cache rien d'utile. */
const TOLERANCE = 0.2;

/** Apparaît dès qu'une combinaison est hors de l'écran. */
export function MiniMap({ camera, table, places, isAnimated }: { camera: CameraControl; table: TableSet[]; places: Places; isAnimated: () => boolean }) {
  const text = useText();
  useSyncExternalStore(camera.subscribe, camera.get);
  const view = camera.view();
  const sets = table.map(({ id, tiles }) => ({ id, rect: rectOf(tiles.length, places[id]!) }));
  const seen = grow(view, TOLERANCE);
  if (sets.every(({ rect }) => contains(seen, rect))) return null;

  const all = around([view, ...sets.map(({ rect }) => rect)])!;
  const shape = ({ left, top, right, bottom }: Rect) => ({ x: left, y: top, width: right - left, height: bottom - top });
  return (
    <button type="button" className="minimap" aria-label={text('table.showAll')} title={text('table.showAll')} onClick={() => camera.showAll(isAnimated())}>
      <svg viewBox={`${all.left} ${all.top} ${all.right - all.left} ${all.bottom - all.top}`} aria-hidden="true">
        {sets.map(({ id, rect }) => <rect key={id} {...shape(rect)} rx="0.3" />)}
        <rect className="seen" {...shape(view)} vectorEffect="non-scaling-stroke" />
      </svg>
    </button>
  );
}
