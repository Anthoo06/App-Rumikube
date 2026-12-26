import { expect, test } from 'vitest';
import { initCore, type EngineMove, type GameRecord } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { startMatch } from '../game/match';
import { table, tiles } from '../table/tiles.testkit';
import { inputOf, isPlayed, momentAt, percents, stepText, tablesOf } from './analysis';

const core = await initCore(await readWasm());
const { record: start } = startMatch(core, {
  bots: [{ level: 3, persona: 'balanced' }, { level: 3, persona: 'balanced' }], openingPoints: 30, turnSeconds: null, timeoutDraw: 1, format: 'one',
}, 'Moi', 'essai');
const record: GameRecord = { ...start, actions: [{ type: 'draw' }, { type: 'draw' }, { type: 'draw' }, { type: 'resign', player: 0 }] };

test('un moment montre le tour du joueur au trait, sans rien révéler dans son point de vue', () => {
  const moment = momentAt(core, record, 1);
  const second = (start.initial.current + 1) % 3;
  expect(moment.player).toBe(second);
  expect(moment.view.rack).toEqual(start.initial.racks[second]);
  expect(moment.view.history).toHaveLength(1);
  expect(moment.played).toEqual({ type: 'draw' });
  expect(inputOf(moment, 'player')).toEqual({ mode: 'player', view: moment.view });
  expect(inputOf(moment, 'open')).toEqual({ mode: 'open', state: moment.state });
});

test('un abandon n’est pas un coup à évaluer', () => {
  expect(momentAt(core, record, 3).played).toBeNull();
});

test('le coup joué se reconnaît aux tuiles posées, quelle que soit leur disposition', () => {
  const before = table('R5 R6 R7 R8');
  const moment = { state: { table: before }, played: { type: 'play' as const, table: table('R5 R6 R7', "K8 B8 R8") } };
  const move = (placed: string): EngineMove => ({ type: 'play', tiles: tiles(placed), table: [], steps: [] });
  expect(isPlayed(moment, move('B8 K8'))).toBe(true);
  expect(isPlayed(moment, move('K8'))).toBe(false);
  expect(isPlayed(moment, { type: 'draw' })).toBe(false);
  expect(isPlayed({ ...moment, played: { type: 'draw' } }, { type: 'draw' })).toBe(true);
  expect(isPlayed({ ...moment, played: null }, { type: 'draw' })).toBe(false);
});

test('les pourcentages font toujours 100', () => {
  expect(percents([1 / 3, 1 / 3, 1 / 3])).toEqual([34, 33, 33]);
  expect(percents([0.644, 0.2, 0.156])).toEqual([64, 20, 16]);
  expect(percents([1, 0])).toEqual([100, 0]);
});

const [k8, b8, r8] = tiles('K8 B8 R8') as [number, number, number];
const steps = [
  { tiles: [k8, b8], from: { kind: 'rack' as const }, to: { setId: 'n', index: 0 } },
  { tiles: [r8], from: { kind: 'set' as const, setId: 's0' }, to: { setId: 'n', index: 2 } },
];

test('chaque étape donne une table et une phrase', () => {
  const tables = tablesOf(table('R5 R6 R7 R8'), steps);
  expect(tables.map((sets) => sets.map((set) => set.tiles.length))).toEqual([[4], [4, 2], [3, 3]]);
  expect(stepText('fr', steps[0]!, tables[0]!)).toBe('Réunis 8 noir et 8 bleu.');
  expect(stepText('fr', steps[1]!, tables[1]!)).toBe('Ajoute 8 rouge à 8 noir et 8 bleu.');
  expect(stepText('fr', { ...steps[1]!, to: { setId: 'x', index: 0 } }, tables[1]!)).toBe('Mets à part 8 rouge.');
  expect(stepText('en', steps[1]!, tables[1]!)).toBe('Add red 8 to black 8 and blue 8.');
});
