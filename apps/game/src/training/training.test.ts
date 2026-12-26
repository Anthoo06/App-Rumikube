import { expect, test } from 'vitest';
import { loadPuzzlePack, type Puzzle } from '@rumikube/bridge';
import { aidsOf, isRunOver, tablesToRemember } from './training';

const pack = await loadPuzzlePack();
const of = (kind: Puzzle['kind']) => pack.find((puzzle) => puzzle.kind === kind)!;

test('la course dure trois minutes, la survie s’arrête à trois erreurs', () => {
  expect(isRunOver({ mode: 'race', solved: 9, failed: 5 }, 179_999)).toBe(false);
  expect(isRunOver({ mode: 'race', solved: 0, failed: 0 }, 180_000)).toBe(true);
  expect(isRunOver({ mode: 'survival', solved: 9, failed: 2 }, 1e9)).toBe(false);
  expect(isRunOver({ mode: 'survival', solved: 0, failed: 3 }, 0)).toBe(true);
  expect(isRunOver({ mode: 'normal', solved: 9, failed: 9 }, 1e9)).toBe(false);
});

test('trois aides : le thème, la première tuile, la première étape', () => {
  const puzzle = of('place-tile');
  const play = puzzle.solution[0]!;
  if (play.type !== 'play') throw new Error('solution attendue');
  const [step] = play.steps;
  expect(aidsOf(puzzle)).toEqual([{ theme: puzzle.themes[0] }, { tile: step!.tiles[0] }, { steps: [step] }]);
  expect(aidsOf(of('odds'))).toEqual([]);
  expect(aidsOf(of('endgame'))).toEqual([]);
});

test('la mémoire montre chaque table où une tuile est posée', () => {
  const puzzle = of('memory');
  const shown = tablesToRemember(puzzle);
  expect(shown).toHaveLength(puzzle.history!.filter(({ type }) => type === 'played').length);
  expect(shown.every(({ tiles, table }) => tiles.every((tile) => table.some((set) => set.tiles.includes(tile))))).toBe(true);
});
