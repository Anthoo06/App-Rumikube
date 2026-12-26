import { beforeAll, expect, test } from 'vitest';
import { createEngine, initCore, type AnalysisInput, type AnalysisUpdate, type CoreApi, type EngineApi, type GameConfig, type Seat } from '../src';
import { readWasm } from '../src/node';

const config: GameConfig = { openingPoints: 30, turnSeconds: null, timeoutDraw: 1 };
const seats: Seat[] = [{ kind: 'human', name: 'a' }, { kind: 'human', name: 'b' }];
let core: CoreApi;
let engine: EngineApi;
let input: AnalysisInput;
beforeAll(async () => {
  const wasmBytes = await readWasm();
  core = await initCore(wasmBytes);
  engine = await createEngine({ wasmBytes });
  const position = core.parsePosition('v1/R5.R6.R7,K1.K2.K3/R8.K9.B9.O9.B1;?9/86/0/11');
  input = { mode: 'position', position, config };
});

test('analyse progressive, puis reprise là où elle en était', async () => {
  const updates: AnalysisUpdate[] = [];
  const last = await engine.analyze(input, { lines: 2, maxMs: 400 }, (u) => updates.push(u));
  expect(updates.length).toBeGreaterThan(1);
  expect(last.done).toBe(true);
  expect(last.lines).toHaveLength(2);
  expect(updates.map((u) => u.simulations)).toEqual(updates.map((u) => u.simulations).sort((a, b) => a - b));
  const again: AnalysisUpdate[] = [];
  await engine.analyze(input, { lines: 2, maxMs: 100 }, (u) => again.push(u));
  expect(again[0]!.simulations).toBe(last.simulations);
});

test("sans limite, l'arrêt rejette puis la reprise continue", async () => {
  const stop = new AbortController();
  let seen = 0;
  await expect(engine.analyze(input, { lines: 1, maxMs: null }, (u) => {
    seen = u.simulations;
    if (seen >= 100) stop.abort();
  }, stop.signal)).rejects.toMatchObject({ name: 'AbortError' });
  const last = await engine.analyze(input, { lines: 1, maxMs: 1 }, () => {});
  expect(last.simulations).toBeGreaterThanOrEqual(seen);
});

test('entrée impossible : erreur claire, et le moteur continue', async () => {
  const position = core.parsePosition('v1/-/?5;K1/100/0/11');
  await expect(engine.analyze({ mode: 'position', position, config }, { lines: 1, maxMs: 10 }, () => {})).rejects.toThrow(/inconnue/);
  expect((await engine.analyze(input, { lines: 1, maxMs: 1 }, () => {})).lines).toHaveLength(1);
});

test('probabilités', async () => {
  const view = core.viewFor(core.createGame('p', seats, config, 0), 0, []);
  const odds = await engine.tileOdds(view);
  expect(odds).toHaveLength(53);
  expect(odds.every((o) => o.pool >= 0 && o.pool <= 1)).toBe(true);
});
