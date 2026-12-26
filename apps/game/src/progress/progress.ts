// L'Elo et les statistiques, toujours recalculés depuis les parties gardées.
import type { CoreApi, GameReview, MoveGrade } from '@rumikube/bridge';
import { INITIAL_RATING, updateGame, type RatingState } from '@rumikube/rating';
import { ME, isDefaultRules } from '../game/match';
import { FAULTS, gradeCounts } from '../review/review';
import type { SavedGame } from '../storage/storage';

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

/** `opening` : mon tour d'ouverture en moyenne ; `tiles` : mes tuiles posées par tour. */
export function playStats(core: Pick<CoreApi, 'replay'>, games: readonly SavedGame[]): { opening: number | null; tiles: number | null } {
  const openings: number[] = [];
  let turns = 0;
  let tiles = 0;
  for (const { record } of games) {
    const { history } = core.replay(record);
    let mine = 0;
    let hasOpened = false;
    history.forEach((event, i) => {
      if (event.player !== ME || event.type === 'resigned') return;
      if (history[i - 1]?.player !== ME) mine++; // piocher puis poser : un seul tour
      if (event.type !== 'played') return;
      tiles += event.tiles.length;
      if (!hasOpened) openings.push(mine);
      hasOpened = true;
    });
    turns += mine;
  }
  return { opening: averageOf(openings), tiles: turns === 0 ? null : tiles / turns };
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
