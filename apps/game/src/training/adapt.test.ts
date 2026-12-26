import { expect, test } from 'vitest';
import { loadPuzzlePack, type Puzzle, type PuzzleTheme } from '@rumikube/bridge';
import { updatePuzzle, type RatingState } from '@rumikube/rating';
import {
  DAILY_COUNT, TEST_COUNT, dailyProgress, dailyPuzzles, estimate, pickPuzzle, reviews, testLevel, testPuzzle, themeGaps, weakestTheme,
  type Past, type Random,
} from './adapt';

const pack = await loadPuzzlePack();
const first = () => 0;
const DAY = 24 * 60 * 60 * 1000;
const NOON = new Date(2027, 0, 10, 12).getTime();

/** Hasard reproductible. */
function randomFrom(seed: number): Random {
  let state = seed * 2654435761 % 2 ** 32;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ state >>> 15, state | 1);
    mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61);
    return ((mixed ^ mixed >>> 14) >>> 0) / 2 ** 32;
  };
}

const attemptOf = (puzzle: Puzzle, correct: boolean, at = NOON, more: Partial<Past> = {}): Past => ({
  puzzleId: puzzle.id, kind: puzzle.kind, themes: puzzle.themes, rating: puzzle.rating, correct, hints: 0, mode: 'normal', at, ...more,
});
const chance = (level: number, puzzle: Puzzle) => 1 / (1 + 10 ** ((puzzle.rating - level) / 400));

/** Le test de niveau passé par un joueur de ce vrai niveau. */
function takeTest(level: number, random: Random) {
  const asked: Puzzle[] = [];
  const answers: Past[] = [];
  while (asked.length < TEST_COUNT) {
    const puzzle = testPuzzle(pack, asked, testLevel(answers), random);
    asked.push(puzzle);
    answers.push(attemptOf(puzzle, random() < chance(level, puzzle)));
  }
  return { asked, rating: testLevel(answers) };
}

/** Le test, puis des exercices, dix par jour. `weak` : points perdus sur ce thème. */
function train(level: number, count: number, random: Random, weak?: { theme: PuzzleTheme; loss: number }) {
  let rating: RatingState = { rating: takeTest(level, random).rating, games: TEST_COUNT };
  let past: Past[] = [];
  for (let i = 0; i < count; i++) {
    const now = NOON + Math.floor(i / 10) * DAY;
    const puzzle = pickPuzzle(pack, { rating: rating.rating, past, now }, random);
    const mine = level - (weak && puzzle.themes.includes(weak.theme) ? weak.loss : 0);
    const correct = random() < chance(mine, puzzle);
    past = [attemptOf(puzzle, correct, now), ...past];
    rating = updatePuzzle(rating, puzzle.rating, correct, 0);
  }
  return { rating, past };
}

test('joueurs simulés : environ trois réussites sur quatre, quel que soit le niveau', () => {
  for (const level of [800, 1000, 1300, 1600, 2000]) {
    const rates = Array.from({ length: 20 }, (_, seed) => {
      const { past } = train(level, 200, randomFrom(seed + 1));
      const settled = past.slice(0, 160); // le temps que le niveau se place
      return settled.filter(({ correct }) => correct).length / settled.length;
    });
    const mean = rates.reduce((a, b) => a + b) / rates.length;
    expect(mean, `niveau ${level} : ${mean.toFixed(3)}`).toBeGreaterThan(0.68);
    expect(mean, `niveau ${level} : ${mean.toFixed(3)}`).toBeLessThan(0.82);
  }
}, 30_000);

test('un thème faible est reconnu, et revient plus souvent', () => {
  const share = (past: Past[]) => past.slice(0, 100).filter(({ themes }) => themes.includes('counting')).length / 100;
  let found = 0;
  let weak = 0;
  let usual = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const player = train(1300, 200, randomFrom(seed), { theme: 'counting', loss: 400 });
    found += weakestTheme(themeGaps(player.rating.rating, player.past)) === 'counting' ? 1 : 0;
    weak += share(player.past);
    usual += share(train(1300, 200, randomFrom(seed)).past);
  }
  expect(found).toBeGreaterThanOrEqual(9);
  expect(weak).toBeGreaterThan(1.5 * usual);
}, 30_000);

test('test de niveau : dix questions suffisent à s’approcher', () => {
  for (const level of [600, 1000, 1400, 1800]) {
    const errors = Array.from({ length: 60 }, (_, seed) => {
      const { asked, rating } = takeTest(level, randomFrom(seed + 1));
      expect(new Set(asked.map(({ id }) => id)).size).toBe(TEST_COUNT);
      return Math.abs(rating - level);
    });
    const mean = errors.reduce((a, b) => a + b) / errors.length;
    expect(mean, `niveau ${level} : ${Math.round(mean)}`).toBeLessThan(200);
  }
});

test('le niveau estimé monte avec les réussites et reste fini', () => {
  const all = (score: number) => Array.from({ length: 10 }, () => ({ rating: 1000, score }));
  expect(estimate(1000, 400, [])).toBe(1000);
  expect(estimate(1000, 400, all(0.5))).toBeCloseTo(1000);
  expect(estimate(1000, 400, all(1))).toBeGreaterThan(1300);
  expect(estimate(1000, 400, all(1))).toBeLessThan(2200);
  expect(estimate(1000, 400, all(0)) + estimate(1000, 400, all(1))).toBeCloseTo(2000);
});

test('un exercice raté revient après 1, 3, 7 puis 21 jours', () => {
  const puzzle = pack[0]!;
  let past = [attemptOf(puzzle, false)];
  let now = NOON;
  for (const days of [1, 3, 7, 21]) {
    expect(reviews(past)).toEqual([{ puzzleId: puzzle.id, due: now + days * DAY }]);
    // Réussi trop tôt, il reste à revoir.
    past = [attemptOf(puzzle, true, now + 1), ...past];
    expect(reviews(past)[0]!.due).toBe(now + days * DAY);
    now += days * DAY;
    past = [attemptOf(puzzle, true, now), ...past];
  }
  expect(reviews(past)).toEqual([]);
  expect(reviews([attemptOf(puzzle, false, now), attemptOf(puzzle, true, now), attemptOf(puzzle, false)])[0]!.due).toBe(now + DAY);
  expect(reviews([attemptOf(puzzle, false, NOON, { mode: 'race' })])).toEqual([]);
});

test('une erreur à revoir est proposée, seulement le jour venu', () => {
  const missed = pack.at(-1)!; // loin du niveau : jamais tiré autrement
  const past = [attemptOf(missed, false)];
  expect(pickPuzzle(pack, { rating: 1000, past, now: NOON + DAY - 1 }, first).id).not.toBe(missed.id);
  expect(pickPuzzle(pack, { rating: 1000, past, now: NOON + DAY }, first).id).toBe(missed.id);
  expect(pickPuzzle(pack, { rating: 1000, past, now: NOON + DAY, kind: missed.kind === 'odds' ? 'memory' : 'odds' }, first).id).not.toBe(missed.id);
});

test('un exercice récent ne revient pas, un type choisi est respecté, et quand tout est vu on recommence', () => {
  const pick = (past: Past[]) => pickPuzzle(pack, { rating: 1000, past, now: NOON, kind: 'memory' }, first);
  const again = pick([]);
  expect(again.kind).toBe('memory');
  expect(pick([attemptOf(again, true)]).id).not.toBe(again.id);
  const all = pack.filter(({ kind }) => kind === 'memory').map((puzzle) => attemptOf(puzzle, true));
  expect(pick(all).id).not.toBe(all[0]!.puzzleId);
});

test('séance du jour : trois erreurs, quatre du thème faible, trois variés', () => {
  const yesterday = NOON - DAY;
  const counting = pack.filter(({ themes }) => themes.includes('counting') && !themes.includes('joker'));
  const past = [
    ...counting.filter(({ rating }) => rating < 900).slice(0, 5).map((puzzle) => attemptOf(puzzle, false, yesterday)),
    ...pack.filter(({ kind }) => kind === 'max-play').slice(0, 20).map((puzzle) => attemptOf(puzzle, true, yesterday)),
  ];
  const player = { rating: 1000, past, now: NOON };
  const session = dailyPuzzles(pack, player, randomFrom(1));
  const failed = new Set(past.filter(({ correct }) => !correct).map(({ puzzleId }) => puzzleId));
  const mistakes = session.filter(({ id }) => failed.has(id));
  expect(session).toHaveLength(DAILY_COUNT);
  expect(new Set(session.map(({ id }) => id)).size).toBe(DAILY_COUNT);
  expect(mistakes).toHaveLength(3);
  expect(session.filter((puzzle) => !mistakes.includes(puzzle) && puzzle.themes.includes('counting')).length).toBeGreaterThanOrEqual(4);

  // Quittée après quatre exercices, elle reprend au cinquième ; demain, elle recommence.
  const started = [...session.slice(0, 4).map((puzzle, i) => attemptOf(puzzle, i > 0, NOON, { isDaily: true })).reverse(), ...past];
  expect(dailyProgress(started, NOON)).toEqual({ done: 4, solved: 3 });
  const rest = dailyPuzzles(pack, { ...player, past: started }, randomFrom(2));
  expect(rest).toHaveLength(DAILY_COUNT - 4);
  expect(rest.some(({ id }) => started.slice(0, 4).some(({ puzzleId }) => puzzleId === id))).toBe(false);
  expect(dailyProgress(started, NOON + DAY).done).toBe(0);
});

test('nouveau joueur : la séance du jour est complète et variée', () => {
  const session = dailyPuzzles(pack, { rating: 1000, past: [], now: NOON }, randomFrom(3));
  expect(session).toHaveLength(DAILY_COUNT);
  expect(new Set(session.map(({ kind }) => kind)).size).toBeGreaterThanOrEqual(9);
});
