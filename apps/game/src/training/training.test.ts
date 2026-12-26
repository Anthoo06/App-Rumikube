import { expect, test } from 'vitest';
import { loadPuzzlePack, type Puzzle } from '@rumikube/bridge';
import { aidsOf, isRunOver, pickPuzzle, tablesToRemember } from './training';

const pack = await loadPuzzlePack();
const first = () => 0;
const of = (kind: Puzzle['kind']) => pack.find((puzzle) => puzzle.kind === kind)!;

test('un exercice est un peu plus facile que mon niveau, pour réussir trois fois sur quatre', () => {
  for (const rating of [700, 1000, 1500]) {
    const puzzle = pickPuzzle(pack, { rating, recent: [] }, Math.random);
    expect(Math.abs(puzzle.rating - (rating - 190))).toBeLessThan(120);
  }
});

test('un exercice récent ne revient pas, un type choisi est respecté', () => {
  const again = pickPuzzle(pack, { rating: 1000, recent: [] }, first);
  expect(pickPuzzle(pack, { rating: 1000, recent: [again.id] }, first).id).not.toBe(again.id);
  expect(pickPuzzle(pack, { rating: 1000, recent: [], kind: 'memory' }, first).kind).toBe('memory');
});

test('quand tout a été vu, on recommence', () => {
  const recent = pack.map(({ id }) => id);
  expect(pickPuzzle(pack, { rating: 1000, recent }, first)).toBeDefined();
});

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
