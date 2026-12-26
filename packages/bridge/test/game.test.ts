import { expect, test } from 'vitest';
import { createEngine, initCore, type Action, type GameConfig, type PublicEvent, type Seat } from '../src';
import { readWasm } from '../src/node';

const config: GameConfig = { openingPoints: 30, turnSeconds: null, timeoutDraw: 1 };
const seats: Seat[] = [
  { kind: 'human', name: 'Zoé' },
  { kind: 'bot', name: 'Léo', level: 3, persona: 'balanced' },
];

test('une partie complète par WebAssembly, puis son rejeu', async () => {
  const wasmBytes = await readWasm();
  const core = await initCore(wasmBytes);
  const engine = await createEngine({ mode: 'mock', wasmBytes });
  const initial = core.createGame('partie', seats, config, 0);
  let state = initial;
  const actions: Action[] = [];
  const history: PublicEvent[] = [];
  while (!state.result) {
    const move = await engine.botMove(core.viewFor(state, state.current, history), 0, 'balanced', 's');
    const action: Action = move.type === 'play' ? { type: 'play', table: move.table } : move;
    const applied = core.applyAction(state, action);
    if (!applied.ok) throw new Error(applied.error.code);
    state = applied.state;
    history.push(...applied.events);
    actions.push(action);
  }
  expect(state.result.reason).toBe('blocked');
  expect(state.result.points.reduce((a, b) => a + b)).toBe(0);
  expect(core.replay({ version: 1, initial, actions })).toEqual({ state, history });
  expect(core.replay({ version: 1, initial, actions }, 1).history).toHaveLength(1);
}, 20_000);

test('coup interdit : erreur de règle ; état abîmé : exception', async () => {
  const core = await initCore(await readWasm());
  const state = core.createGame('x', seats, config);
  expect(core.applyAction(state, { type: 'pass' })).toEqual({ ok: false, error: { code: 'pass-not-allowed' } });
  expect(() => core.applyAction({ ...state, pool: state.pool.slice(1) }, { type: 'draw' })).toThrow(/106 tuiles/);
});

test('position : texte, partie, texte', async () => {
  const core = await initCore(await readWasm());
  const text = 'v1/R5.R6.R7/K7.B7.J;?7/93/0/11';
  const position = core.parsePosition(text);
  const game = core.gameFromPosition(position, seats, config, 'x');
  expect(core.formatPosition(core.positionOf(core.viewFor(game, 0, [])))).toBe(text);
  expect(() => core.parsePosition('bonjour')).toThrow(/champs/);
});

test('de vrais bots jouent une partie légale', async () => {
  const wasmBytes = await readWasm();
  const core = await initCore(wasmBytes);
  const engine = await createEngine({ wasmBytes });
  expect(await engine.levels()).toHaveLength(21);
  let state = core.createGame('vrais bots', [seats[1]!, seats[1]!, seats[1]!], config);
  let plays = 0;
  while (!state.result) {
    const view = core.viewFor(state, state.current, []);
    const level = [4, 9, 14][state.current]!;
    const move = await engine.botMove(view, level, 'balanced', 's');
    if (move.type === 'play') plays++;
    const applied = core.applyAction(state, move.type === 'play' ? { type: 'play', table: move.table } : move);
    if (!applied.ok) throw new Error(applied.error.code);
    state = applied.state;
  }
  expect(plays).toBeGreaterThan(5);
});

test('un arrêt déjà demandé et une vue abîmée sont refusés', async () => {
  const wasmBytes = await readWasm();
  const core = await initCore(wasmBytes);
  const engine = await createEngine({ wasmBytes });
  const view = core.viewFor(core.createGame('x', seats, config, 0), 0, []);
  await expect(engine.botMove(view, 5, 'balanced', 's', AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
  await expect(engine.bestPlay({ ...view, me: 3 })).rejects.toThrow(/^Moteur : /);
  await expect(engine.bestPlay({ ...view, rack: [1, 1] })).rejects.toThrow(/deux fois/);
});
