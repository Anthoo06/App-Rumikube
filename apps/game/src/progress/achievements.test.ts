import { expect, test } from 'vitest';
import { ACHIEVEMENTS, REWARDS, earnedBetween, medalsOf, valuesFrom, type Facts } from './achievements';

const none: Facts = { games: [], elo: 1000, plays: [], reviews: [], solved: 0, lessons: 0, bestStreak: 0 };
const game = (won: boolean, levels = [3], assisted = false) => ({ won, levels, assisted });

test('une quarantaine de succès, aux paliers croissants', () => {
  expect(ACHIEVEMENTS.reduce((sum, { goals }) => sum + goals.length, 0)).toBe(42);
  for (const { goals } of ACHIEVEMENTS) expect([...goals].sort((a, b) => a - b)).toEqual(goals);
  for (const { medals } of REWARDS) expect(medals).toBeLessThanOrEqual(42);
});

test('rien au départ', () => {
  expect(medalsOf(valuesFrom(none))).toBe(0);
});

test('chaque succès vient de ce qui s’est passé', () => {
  const values = valuesFrom({
    ...none, elo: 1234.6, solved: 12, lessons: 2, bestStreak: 4,
    games: [game(true, [5]), game(true, [2, 2, 12]), game(true), game(false, [20]), game(true, [20], true)],
    plays: [{ openedAt: 1, tiles: [7, 2] }, { openedAt: 3, tiles: [6] }, { openedAt: null, tiles: [] }],
    reviews: [{ accuracy: 91.9, brilliants: 2 }, { accuracy: 60, brilliants: 1 }],
  });
  expect(values).toEqual({
    games: 5, wins: 3, level: 12, four: 1, row: 3, elo: 1234, puzzles: 12, lessons: 2, days: 4, accuracy: 91, brilliant: 3, turn: 7, opening: 1,
  });
  // 1 partie, 1 victoire, 2 niveaux, 1 à quatre, 1 de suite, 1 Elo, 1 exercice, 1 leçon, 1 jour, 1 précision, 1 brillant, 1 tour, 1 ouverture
  expect(medalsOf(values)).toBe(14);
});

test('une victoire avec une aide ne donne pas de succès, et ne coupe pas la série', () => {
  expect(valuesFrom({ ...none, games: [game(true), game(true, [20], true), game(true)] })).toMatchObject({ games: 3, wins: 2, level: 3, row: 2 });
  expect(valuesFrom({ ...none, games: [game(true), game(false), game(true)] })).toMatchObject({ row: 1 });
});

test('les médailles gagnées d’un coup, le plus haut palier de chaque famille', () => {
  const before = valuesFrom(none);
  expect(earnedBetween(before, { ...before, games: 1, wins: 1, level: 10 })).toEqual([{ id: 'games', goal: 1 }, { id: 'wins', goal: 1 }, { id: 'level', goal: 10 }]);
  expect(earnedBetween({ ...before, games: 1 }, { ...before, games: 2 })).toEqual([]);
});
