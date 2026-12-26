import { beforeAll, expect, test } from 'vitest';
import { createEngine, loadPuzzlePack, type EngineApi, type Puzzle } from '../src';
import { readWasm } from '../src/node';

let engine: EngineApi;
let pack: Puzzle[];
beforeAll(async () => {
  engine = await createEngine({ wasmBytes: await readWasm() });
  pack = await loadPuzzlePack();
});

test('le lot livré couvre tous les types et toutes les cotes', () => {
  expect(pack.length).toBeGreaterThan(950);
  expect(new Set(pack.map((p) => p.id)).size).toBe(pack.length);
  expect(new Set(pack.map((p) => p.kind)).size).toBe(11);
  expect(new Set(pack.flatMap((p) => p.themes)).size).toBe(10);
  for (let rating = 400; rating < 2000; rating += 200) {
    const near = pack.filter((p) => p.rating >= rating && p.rating < rating + 200);
    expect(near.length, `cote ${rating}`).toBeGreaterThan(30);
  }
});

test('chaque corrigé du lot est accepté', async () => {
  for (const puzzle of pack) {
    const [first] = puzzle.solution;
    if (puzzle.goal.type === 'choice') {
      const { choices, accepted } = puzzle.goal;
      const verdicts = await Promise.all(choices.map((_, index) => engine.checkPuzzle(puzzle, { type: 'choice', index })));
      expect(verdicts.flatMap((v, i) => (v.correct ? [i] : [])), puzzle.id).toEqual(accepted);
    } else if (puzzle.goal.type !== 'win-endgame' && first?.type === 'play') {
      expect(await engine.checkPuzzle(puzzle, { type: 'table', table: first.table }), puzzle.id).toEqual({ correct: true });
      expect((await engine.checkPuzzle(puzzle, { type: 'table', table: puzzle.position.table })).correct, puzzle.id).toBe(false);
    } else {
      expect(puzzle.goal.type, puzzle.id).toBe('win-endgame');
    }
  }
});

test('un exercice neuf, sur un thème et une cote', async () => {
  const request = { theme: 'extend', rating: 900, seed: 'ts' } as const;
  const puzzle = await engine.generatePuzzle(request);
  expect(puzzle.themes).toContain('extend');
  expect(Math.abs(puzzle.rating - 900)).toBeLessThan(350);
  expect(await engine.generatePuzzle(request)).toEqual(puzzle);
});
