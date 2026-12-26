// L'Elo et les statistiques, toujours recalculés depuis les parties gardées.
import type { CoreApi, GameReview, MoveGrade } from '@rumikube/bridge';
import { INITIAL_RATING, updateGame, type RatingState } from '@rumikube/rating';
import { ME, isDefaultRules } from '../game/match';
import { FAULTS, gradeCounts } from '../review/review';
import type { Progress, SavedGame } from '../storage/storage';
import type { Facts } from './achievements';
import { dayOf, streakOf } from './streak';

/** À deux, ou à trois et quatre : ce n'est pas le même jeu. */
export type Pool = 'duo' | 'group';
export interface EloPoint { id: string; at: number; rating: number; change: number }
export interface Elo { now: RatingState; points: EloPoint[] }
export interface Score<Key> { key: Key; won: number; played: number }

export const poolOf = ({ record }: Pick<SavedGame, 'record'>): Pool => (record.initial.seats.length === 2 ? 'duo' : 'group');

export const isRanked = ({ assisted, record }: Pick<SavedGame, 'assisted' | 'record'>): boolean => !assisted && isDefaultRules(record.initial.config);

export function eloOf(games: readonly SavedGame[], eloOfLevel: (level: number) => number): Record<Pool, Elo> {
  const elo: Record<Pool, Elo> = { duo: { now: { rating: INITIAL_RATING, games: 0 }, points: [] }, group: { now: { rating: INITIAL_RATING, games: 0 }, points: [] } };
  for (const game of games.filter(isRanked).sort((a, b) => a.finishedAt - b.finishedAt)) {
    const pool = elo[poolOf(game)];
    const { ranks } = game.result;
    const bots = game.record.initial.seats.flatMap((seat, i) => (seat.kind === 'bot' ? [{ elo: eloOfLevel(seat.level), rank: ranks[i]! }] : []));
    const now = updateGame(pool.now, bots.map((bot) => bot.elo), ranks[ME]!, bots.map((bot) => bot.rank));
    pool.points.push({ id: game.id, at: game.finishedAt, rating: now.rating, change: now.rating - pool.now.rating });
    pool.now = now;
  }
  return elo;
}

/** Compte chaque élément sous toutes ses clés. */
function scores<Item, Key>(items: readonly Item[], keysOf: (item: Item) => Iterable<Key>, isWon: (item: Item) => boolean): Score<Key>[] {
  const found = new Map<Key, Score<Key>>();
  for (const item of items) {
    for (const key of new Set(keysOf(item))) {
      const score = found.get(key) ?? { key, won: 0, played: 0 };
      found.set(key, { key, won: score.won + (isWon(item) ? 1 : 0), played: score.played + 1 });
    }
  }
  return [...found.values()];
}

export function winStats(games: readonly SavedGame[]): { players: Score<number>[]; levels: Score<number>[] } {
  const isWon = ({ won }: SavedGame) => won === 1;
  const sorted = (keysOf: (game: SavedGame) => number[]) => scores(games, keysOf, isWon).sort((a, b) => a.key - b.key);
  return {
    players: sorted(({ record }) => [record.initial.seats.length]),
    levels: sorted(({ record }) => record.initial.seats.flatMap((seat) => (seat.kind === 'bot' ? [seat.level] : []))),
  };
}

const averageOf = (values: readonly number[]): number | null => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length);

/** `openedAt` : mon tour d'ouverture, à partir de 1 ; `tiles` : mes tuiles posées à chacun de mes tours. */
export interface Play { openedAt: number | null; tiles: number[] }

export function playOf(core: Pick<CoreApi, 'replay'>, { record }: SavedGame): Play {
  const { history } = core.replay(record);
  const tiles: number[] = [];
  let openedAt: number | null = null;
  history.forEach((event, i) => {
    if (event.player !== ME || event.type === 'resigned') return;
    if (history[i - 1]?.player !== ME) tiles.push(0); // piocher puis poser : un seul tour
    if (event.type !== 'played') return;
    tiles[tiles.length - 1]! += event.tiles.length;
    openedAt ??= tiles.length;
  });
  return { openedAt, tiles };
}

export function playStats(core: Pick<CoreApi, 'replay'>, games: readonly SavedGame[]): { opening: number | null; tiles: number | null } {
  const all = games.map((game) => playOf(core, game));
  return { opening: averageOf(all.flatMap(({ openedAt }) => (openedAt === null ? [] : [openedAt]))), tiles: averageOf(all.flatMap(({ tiles }) => tiles)) };
}

/** Seules les parties dont le bilan a été ouvert ont une précision. */
export function reviewStats(reviews: readonly GameReview[]): { accuracy: number | null; faults: [MoveGrade, number][] } {
  const counts = new Map<MoveGrade, number>();
  for (const [grade, count] of reviews.flatMap(gradeCounts)) if (FAULTS.includes(grade)) counts.set(grade, (counts.get(grade) ?? 0) + count);
  return { accuracy: averageOf(reviews.map(({ accuracy }) => accuracy[ME]!)), faults: [...counts].sort((a, b) => b[1] - a[1]) };
}

/** Du thème le moins réussi au mieux réussi. */
export const themeStats = <Theme>(attempts: readonly { themes: readonly Theme[]; correct: boolean }[]): Score<Theme>[] =>
  scores(attempts, ({ themes }) => themes, ({ correct }) => correct).sort((a, b) => a.won / a.played - b.won / b.played || b.played - a.played);

const bestOf = ({ points }: Elo): number => Math.max(INITIAL_RATING, ...points.map(({ rating }) => rating));

/** Ce que les succès regardent. */
export function factsOf(core: Pick<CoreApi, 'replay'>, { games, reviews, attempts, lessons }: Progress, elo: Record<Pool, Elo>): Facts {
  return {
    games: games.map(({ won, assisted, record }) => ({ won: won === 1, assisted, levels: record.initial.seats.flatMap((seat) => (seat.kind === 'bot' ? [seat.level] : [])) })),
    elo: Math.max(bestOf(elo.duo), bestOf(elo.group)),
    plays: games.map((game) => playOf(core, game)),
    reviews: reviews.map(({ review: { accuracy, turns } }) => ({ accuracy: accuracy[ME]!, brilliants: turns.filter(({ grade }) => grade === 'brilliant').length })),
    solved: attempts.filter(({ correct }) => correct).length,
    lessons: lessons.length,
    bestStreak: streakOf([...games.map(({ finishedAt }) => finishedAt), ...attempts.map(({ at }) => at)].map(dayOf), dayOf(Date.now())).best,
  };
}
