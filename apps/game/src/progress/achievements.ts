// Les succès : des familles à paliers, chaque palier vaut une médaille. Rien n'est gardé, tout se recalcule.
import type { Settings } from '../settings';

export const ACHIEVEMENTS = [
  { id: 'games', goals: [1, 10, 50, 100, 500] },
  { id: 'wins', goals: [1, 10, 50, 100] },
  { id: 'level', goals: [5, 10, 15, 20] },
  { id: 'row', goals: [3, 5, 10] },
  { id: 'four', goals: [1, 10, 25] },
  { id: 'elo', goals: [1200, 1500, 1800, 2000] },
  { id: 'puzzles', goals: [10, 100, 500, 1000] },
  { id: 'lessons', goals: [1, 6] },
  { id: 'days', goals: [3, 7, 30, 100] },
  { id: 'accuracy', goals: [90, 100] },
  { id: 'brilliant', goals: [1, 10] },
  { id: 'turn', goals: [6, 10, 15] },
  { id: 'opening', goals: [1, 10] },
] as const satisfies readonly { id: string; goals: readonly number[] }[];

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];
export type Values = Record<AchievementId, number>;

/** Des tuiles à gagner. Ce qui était déjà offert le reste. */
export const REWARDS = [
  { tiles: 'pearl', medals: 10 },
  { tiles: 'ebony', medals: 20 },
] as const satisfies readonly { tiles: Settings['tiles']; medals: number }[];

export interface Facts {
  /** De la plus ancienne à la plus récente. */
  games: readonly { won: boolean; levels: readonly number[]; assisted: boolean }[];
  /** Le plus haut atteint en partie. */
  elo: number;
  /** Mon tour d'ouverture et mes tuiles posées à chaque tour, par partie. */
  plays: readonly { openedAt: number | null; tiles: readonly number[] }[];
  reviews: readonly { accuracy: number; brilliants: number }[];
  solved: number;
  lessons: number;
  bestStreak: number;
}

export function valuesFrom({ games, elo, plays, reviews, solved, lessons, bestStreak }: Facts): Values {
  const fair = games.filter(({ assisted }) => !assisted);
  const won = fair.filter((game) => game.won);
  let row = 0;
  let bestRow = 0;
  for (const game of fair) {
    row = game.won ? row + 1 : 0;
    bestRow = Math.max(bestRow, row);
  }
  return {
    games: games.length,
    wins: won.length,
    level: Math.max(0, ...won.flatMap(({ levels }) => levels)),
    row: bestRow,
    four: won.filter(({ levels }) => levels.length === 3).length,
    elo: Math.floor(elo),
    puzzles: solved,
    lessons,
    days: bestStreak,
    accuracy: Math.floor(Math.max(0, ...reviews.map(({ accuracy }) => accuracy))),
    brilliant: reviews.reduce((sum, { brilliants }) => sum + brilliants, 0),
    turn: Math.max(0, ...plays.flatMap(({ tiles }) => tiles)),
    opening: plays.filter(({ openedAt }) => openedAt === 1).length,
  };
}

export const medalsOf = (values: Values): number =>
  ACHIEVEMENTS.reduce((sum, { id, goals }) => sum + goals.filter((goal) => values[id] >= goal).length, 0);

export interface Medal { id: AchievementId; goal: number }

/** Le plus haut palier franchi dans chaque famille. */
export const earnedBetween = (before: Values, after: Values): Medal[] =>
  ACHIEVEMENTS.flatMap(({ id, goals }) => {
    const goal = goals.filter((step) => before[id] < step && step <= after[id]).at(-1);
    return goal === undefined ? [] : [{ id, goal }];
  });
