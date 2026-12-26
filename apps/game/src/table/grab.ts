import type { TileId } from '@rumikube/bridge';

/** Ce que l'on tient : une tuile, ou le bord d'une combinaison (`tile` nul). */
export interface Grab { tile: TileId | null; setId: string | null }

/** Un doigt vise mal : le bord s'attrape aussi un peu à côté, en pixels. */
const FINGER = 10;

/** Ce qu'il y a sous le doigt ou la souris ; null sur le fond. */
export function grabAt(root: Element, { clientX, clientY, pointerType }: PointerEvent): Grab | null {
  // Pas `event.target` : au doigt, le navigateur le remplace par le bouton le plus proche.
  const element = document.elementFromPoint(clientX, clientY);
  if (!element || !root.contains(element)) return null;
  const tile = element.closest<HTMLElement>('[data-tile]');
  let set = element.closest<HTMLElement>('[data-set]');
  if (!set && pointerType === 'touch' && element.matches('.board')) {
    set = [...root.querySelectorAll<HTMLElement>('[data-set]')].find((other) => {
      const { left, top, right, bottom } = other.getBoundingClientRect();
      return clientX > left - FINGER && clientX < right + FINGER && clientY > top - FINGER && clientY < bottom + FINGER;
    }) ?? null;
  }
  return tile || set ? { tile: tile ? Number(tile.dataset.tile) : null, setId: set?.dataset.set ?? null } : null;
}
