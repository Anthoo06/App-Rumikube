import type { MoveStep, TableSet } from '@rumikube/bridge';

/** La table après une étape d'un coup. Entre deux étapes, une combinaison peut être incomplète. */
export function applyStep(table: readonly TableSet[], { tiles, to }: MoveStep): TableSet[] {
  const moving = new Set(tiles);
  const rest = table.map((set) => (set.tiles.some((tile) => moving.has(tile)) ? { ...set, tiles: set.tiles.filter((tile) => !moving.has(tile)) } : set));
  const target = rest.find((set) => set.id === to.setId);
  const next = target
    ? rest.map((set) => (set === target ? { ...set, tiles: [...set.tiles.slice(0, to.index), ...tiles, ...set.tiles.slice(to.index)] } : set))
    : [...rest, { id: to.setId, tiles: [...tiles] }];
  return next.filter((set) => set.tiles.length > 0);
}
