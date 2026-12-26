import { beforeAll, expect, test, vi } from 'vitest';
import { createEngine, initCore, tileId, type CoreApi, type EngineApi, type PlayerView, type PuzzleKind } from '../src';
import { readWasm } from '../src/node';
import { fixtures } from './contract';

let core: CoreApi;
let engine: EngineApi;
beforeAll(async () => {
  const wasmBytes = await readWasm();
  core = await initCore(wasmBytes);
  engine = await createEngine({ mode: 'mock', wasmBytes });
});

const view: PlayerView = {
  ...fixtures.PlayerView[0]!, config: fixtures.GameState[0]!.config, opened: [false, false], table: [],
  rack: [tileId('R', 10), tileId('R', 11), tileId('R', 12), 0],
};

test('21 niveaux', async () => {
  expect((await engine.levels()).map((l) => l.level)).toEqual([...Array(21).keys()]);
});

test('le bot pioche, ou passe si la pioche est vide', async () => {
  expect(await engine.botMove(view, 5, 'balanced', 's')).toEqual({ type: 'draw' });
  expect(await engine.botMove({ ...view, poolCount: 0 }, 5, 'balanced', 's')).toEqual({ type: 'pass' });
});

test('analyse progressive avec une pose valide', async () => {
  const onUpdate = vi.fn();
  const last = await engine.analyze({ mode: 'player', view }, { lines: 3, maxMs: 50 }, onUpdate);
  expect(onUpdate).toHaveBeenCalledTimes(5);
  expect(last.done).toBe(true);
  const best = last.lines[0]!.move;
  if (best.type !== 'play') throw new Error('pose attendue');
  expect(best.table.every((set) => core.checkSet(set.tiles).ok)).toBe(true);
  for (const { evaluation } of last.lines) {
    expect(evaluation.winRate.reduce((a, b) => a + b)).toBeCloseTo(1);
  }
});

test("l'analyse s'arrête sur demande", async () => {
  const stop = new AbortController();
  const running = engine.analyze({ mode: 'player', view }, { lines: 1, maxMs: 60_000 }, () => {}, stop.signal);
  stop.abort();
  await expect(running).rejects.toMatchObject({ name: 'AbortError' });
});

test('analyse sans limite : tourne jusqu’à l’arrêt', async () => {
  const stop = new AbortController();
  let updates = 0;
  const running = engine.analyze({ mode: 'player', view }, { lines: 1, maxMs: null }, () => {
    if (++updates === 6) stop.abort();
  }, stop.signal);
  await expect(running).rejects.toMatchObject({ name: 'AbortError' });
  expect(updates).toBe(6);
});

test('un coup demandé est toujours évalué', async () => {
  const update = await engine.analyze({ mode: 'player', view }, { lines: 1, maxMs: 5, include: [{ type: 'draw' }] }, () => {});
  expect(update.lines.map((line) => line.move.type)).toEqual(['play', 'draw']);
});

test('probabilités entre 0 et 1 pour les 53 sortes', async () => {
  const odds = await engine.tileOdds(view);
  expect(odds).toHaveLength(53);
  expect(odds.every((o) => [o.pool, ...o.players].every((p) => p >= 0 && p <= 1))).toBe(true);
});

test('chaque type a un exercice dont la solution est acceptée', async () => {
  const kinds: PuzzleKind[] = ['valid-set', 'opening', 'max-play', 'place-tile', 'free-joker', 'finish', 'repair', 'best-move', 'odds', 'memory', 'endgame'];
  for (const kind of kinds) {
    const puzzle = await engine.generatePuzzle({ kind, rating: 1000, seed: 'x' });
    expect(puzzle.kind).toBe(kind);
    const move = puzzle.solution[0];
    const answer = puzzle.goal.type === 'choice'
      ? ({ type: 'choice', index: puzzle.goal.accepted[0]! } as const)
      : ({ type: 'table', table: move?.type === 'play' ? move.table : [] } as const);
    expect(await engine.checkPuzzle(puzzle, answer), kind).toEqual({ correct: true });
  }
});

test('bilan : un tour noté par action du joueur demandé', async () => {
  const onProgress = vi.fn();
  const review = await engine.reviewGame(fixtures.GameRecord[0]!, { players: [0], depth: 'quick' }, onProgress);
  expect(review.turns.map((t) => t.actionIndex)).toEqual([1, 3]);
  expect(onProgress).toHaveBeenLastCalledWith(1);
});
