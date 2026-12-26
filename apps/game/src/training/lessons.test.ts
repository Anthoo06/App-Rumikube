import { describe, expect, test } from 'vitest';
import { createEngine, initCore, loadPuzzlePack } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { LESSONS, exercisesOf, solve } from './lessons';

const core = await initCore(await readWasm());
const engine = await createEngine({ wasmBytes: await readWasm() });
const pack = await loadPuzzlePack();

test('six leçons', () => expect(LESSONS).toHaveLength(6));

for (const { id, steps } of LESSONS) {
  describe(id, () => {
    steps.forEach((step, i) => test(`étape ${i + 1}`, async () => {
      const puzzle = await solve(core, engine, step);
      if (puzzle.goal.type === 'choice') return expect(puzzle.goal.accepted).toHaveLength(1);
      const [move] = puzzle.solution;
      if (move?.type !== 'play') throw new Error('aucune solution');
      expect(await engine.checkPuzzle(puzzle, { type: 'table', table: move.table })).toEqual({ correct: true });
    }));

    test('cinq exercices faciles et différents pour finir', () => {
      const exercises = exercisesOf(pack, id, () => 0);
      expect(new Set(exercises.map((puzzle) => puzzle.id)).size).toBe(5);
      expect(Math.max(...exercises.map(({ rating }) => rating))).toBeLessThan(1300);
    });
  });
}
