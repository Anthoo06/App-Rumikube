// Où sont les combinaisons, pour tous ceux de la table. Chaque place porte la date du dernier geste :
// la plus récente l'emporte partout, quel que soit l'ordre d'arrivée des messages.
import type { Place, Places } from '../table/places';

/** `at` : grandit à chaque geste, plus que tout ce que l'on a déjà vu. `by` départage deux gestes en même temps. */
export interface Stamp extends Place { at: number; by: string }
export type Layout = Readonly<Record<string, Stamp>>;

const isNewer = (a: Stamp, b: Stamp | undefined) => !b || a.at > b.at || (a.at === b.at && a.by > b.by);

/** Les places que je viens de changer, datées. Null si rien n'a changé. */
export function stampMoves(layout: Layout, ids: readonly string[], places: Places, by: string): Layout | null {
  const moved = ids.filter((id) => places[id] && (places[id].x !== layout[id]?.x || places[id].y !== layout[id].y));
  if (moved.length === 0) return null;
  const at = Math.max(0, ...Object.values(layout).map((stamp) => stamp.at)) + 1;
  return Object.fromEntries(moved.map((id) => [id, { ...places[id]!, at, by }]));
}

const FAR = 10_000;
const isStamp = (value: unknown): value is Stamp => {
  const { x, y, at, by } = Object(value) as Partial<Stamp>;
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x!) < FAR && Math.abs(y!) < FAR && Number.isSafeInteger(at) && typeof by === 'string';
};

/** Rend `layout` lui-même si rien de reçu n'est plus récent. */
export function mergeLayout(layout: Layout, received: unknown): Layout {
  const news = Object.entries(Object(received) as Record<string, unknown>).filter((entry): entry is [string, Stamp] => isStamp(entry[1]) && isNewer(entry[1], layout[entry[0]]));
  return news.length === 0 ? layout : { ...layout, ...Object.fromEntries(news.map(([id, { x, y, at, by }]) => [id, { x, y, at, by }])) };
}
