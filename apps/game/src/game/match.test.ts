import { expect, test } from 'vitest';
import { initCore, type GameState } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { botSeats, isMatchOver, isSolo, nextRound, startMatch, totals, winnersOf, type GameSetup, type Match } from './match';

const core = await initCore(await readWasm());
const setup = (changes: Partial<GameSetup> = {}): GameSetup => ({
  bots: [{ level: 3, persona: 'balanced' }, { level: 8, persona: 'rusher' }],
  openingPoints: 30, turnSeconds: null, timeoutDraw: 1, format: 'one', ...changes,
});
/** Ajoute des manches finies, sans les jouer. */
const withScores = (match: Match, ...scores: number[][]): Match => ({ ...match, scores });

test('le joueur est toujours à la première place, les bots ont des noms différents', () => {
  const seats = botSeats('Moi', setup().bots);
  expect(seats[0]).toEqual({ kind: 'human', name: 'Moi' });
  expect(seats.slice(1)).toMatchObject([{ kind: 'bot', level: 3, persona: 'balanced' }, { kind: 'bot', level: 8, persona: 'rusher' }]);
  expect(new Set(seats.map((seat) => seat.name)).size).toBe(3);
});

test('même graine, même donne', () => {
  const racks = (seed: string) => (startMatch(core, setup(), 'Moi', seed).record.initial as GameState).racks;
  expect(racks('a')).toEqual(racks('a'));
  expect(racks('a')).not.toEqual(racks('b'));
});

test('la manche suivante change la donne et commence par le joueur suivant', () => {
  const first = startMatch(core, setup({ format: 'three' }), 'Moi', 'a');
  const second = nextRound(core, withScores(first, [10, -4, -6]));
  expect(second.record.initial.current).toBe((first.record.initial.current + 1) % 3);
  expect(second.record.initial.racks).not.toEqual(first.record.initial.racks);
  expect(second.record.actions).toEqual([]);
  expect(second.scores).toEqual([[10, -4, -6]]);
});

test('fin de la rencontre selon le format', () => {
  const match = (format: GameSetup['format'], ...scores: number[][]) => isMatchOver(withScores(startMatch(core, setup({ format }), 'Moi', 'a'), ...scores));
  const round = [50, -20, -30];
  expect(match('one')).toBe(false);
  expect(match('one', round)).toBe(true);
  expect(match('three', round, round)).toBe(false);
  expect(match('three', round, round, round)).toBe(true);
  expect(match('five', round, round, round, round)).toBe(false);
  expect(match('five', round, round, round, round, round)).toBe(true);
  expect(match('points200', round, round, round)).toBe(false);
  expect(match('points200', round, round, round, round)).toBe(true);
});

test('totalise les points de chaque joueur', () => {
  expect(totals(withScores(startMatch(core, setup(), 'Moi', 'a'), [10, -4, -6], [-5, 5, 0]))).toEqual([5, 1, -6]);
  expect(totals(startMatch(core, setup(), 'Moi', 'a'))).toEqual([0, 0, 0]);
});

test('le gagnant de la rencontre a le meilleur total ; une égalité se partage', () => {
  const three = startMatch(core, setup({ format: 'three' }), 'Moi', 'a');
  expect(winnersOf(withScores(three, [10, -4, -6], [-20, 25, -5], [0, 0, 0]))).toEqual([1]);
  expect(winnersOf(withScores(three, [10, 10, -20]))).toEqual([0, 1]);
});

test('abandonner termine la rencontre, et on ne peut pas la gagner', () => {
  const three = startMatch(core, setup({ format: 'three' }), 'Moi', 'a');
  const left: Match = { ...withScores(three, [100, -40, -60], [-20, 15, 5]), record: { ...three.record, actions: [{ type: 'resign', player: 0 }] } };
  expect(isMatchOver(left)).toBe(true);
  expect(winnersOf(left)).toEqual([1]);
});

test('à plusieurs sur le même appareil, ou entre bots', () => {
  const shared = startMatch(core, setup({ players: ['Ana', 'Tom', 'Zoé'] }), 'Moi', 'a');
  expect(shared.record.initial.seats).toEqual(['Ana', 'Tom', 'Zoé'].map((name) => ({ kind: 'human', name })));
  const watched = startMatch(core, setup({ watch: true }), 'Moi', 'a');
  expect(watched.record.initial.seats).toMatchObject([{ kind: 'bot', name: 'Léo', level: 3 }, { kind: 'bot', name: 'Mia', level: 8 }]);
  expect([shared, watched, startMatch(core, setup(), 'Moi', 'a')].map(({ record }) => isSolo(record))).toEqual([false, false, true]);
});

test('à plusieurs, celui qui abandonne ne peut pas gagner', () => {
  const match = startMatch(core, setup({ players: ['Ana', 'Tom'] }), 'Moi', 'a');
  const resigned: Match = { ...match, scores: [[0, 0]], record: { ...match.record, actions: [{ type: 'resign', player: 1 }] } };
  expect(winnersOf(resigned)).toEqual([0]);
});

test('une partie guidée ne compte pas pour l’Elo', () => {
  expect(startMatch(core, setup({ guided: true }), 'Moi', 'a').assisted).toBe(true);
  expect(startMatch(core, setup({ guided: false }), 'Moi', 'a').assisted).toBe(false);
});
