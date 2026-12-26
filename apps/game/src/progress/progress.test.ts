import { expect, test } from 'vitest';
import { initCore, type Action, type GameConfig, type GameReview } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { updateGame } from '@rumikube/rating';
import { DEFAULT_RULES, startMatch } from '../game/match';
import type { SavedGame } from '../storage/storage';
import { eloOf, isRanked, playOf, playStats, reviewStats, themeStats, winStats } from './progress';

const core = await initCore(await readWasm());
const eloOfLevel = (level: number) => 400 + 90 * level;

/** Une manche contre ces niveaux, avec ces rangs. Le premier est le mien. */
function game(id: string, levels: number[], ranks: number[], changes: Partial<SavedGame> = {}, config: Partial<GameConfig> = {}): SavedGame {
  const setup = { ...DEFAULT_RULES, ...config, bots: levels.map((level) => ({ level, persona: 'balanced' as const })), format: 'one' as const };
  const { record } = startMatch(core, setup, 'Moi', id);
  return {
    id, profileId: 'p', matchId: id, round: 1, format: 'one', finishedAt: Number(id), record, assisted: false, favorite: 0,
    won: ranks[0] === 1 ? 1 : 0, result: { reason: 'empty-rack', ranks, points: ranks.map(() => 0), rackPoints: ranks.map(() => 0) }, ...changes,
  };
}

test('seules les parties sans aide et aux règles par défaut sont classées', () => {
  expect(isRanked(game('1', [3], [1, 2]))).toBe(true);
  expect(isRanked(game('1', [3], [1, 2], {}, { turnSeconds: 30, timeoutDraw: 3 }))).toBe(true);
  expect(isRanked(game('1', [3], [1, 2], { assisted: true }))).toBe(false);
  for (const config of [{ openingPoints: 0 }, { openingRun: 'any' }, { playAfterDraw: true }] as const) expect(isRanked(game('1', [3], [1, 2], {}, config))).toBe(false);
  // Une partie d'avant la tierce franche suivait d'autres règles.
  const old = game('1', [3], [1, 2]);
  delete old.record.initial.config.openingRun;
  expect(isRanked(old)).toBe(false);
});

test('l’Elo se recalcule depuis l’historique, à part pour deux et pour plusieurs', () => {
  const games = [game('1', [3], [1, 2]), game('2', [3, 10], [2, 3, 1]), game('3', [20], [1, 2], { assisted: true }), game('4', [5], [2, 1])];
  const first = updateGame({ rating: 1000, games: 0 }, [670], 1, [2]);
  const second = updateGame(first, [850], 2, [1]);
  expect(eloOf(games, eloOfLevel)).toEqual({
    duo: { now: second, points: [{ id: '1', at: 1, rating: first.rating, change: first.rating - 1000 }, { id: '4', at: 4, rating: second.rating, change: second.rating - first.rating }] },
    group: (() => {
      const now = updateGame({ rating: 1000, games: 0 }, [670, 1300], 2, [3, 1]);
      return { now, points: [{ id: '2', at: 2, rating: now.rating, change: now.rating - 1000 }] };
    })(),
  });
  // L'ordre reçu ne change rien : seule la date compte.
  expect(eloOf([...games].reverse(), eloOfLevel)).toEqual(eloOf(games, eloOfLevel));
  expect(eloOf([], eloOfLevel)).toEqual({ duo: { now: { rating: 1000, games: 0 }, points: [] }, group: { now: { rating: 1000, games: 0 }, points: [] } });
});

test('les victoires par nombre de joueurs et par niveau', () => {
  const games = [game('1', [3], [1, 2]), game('2', [3, 3], [2, 1, 3]), game('3', [3, 10, 5], [1, 2, 3, 4]), game('4', [10], [2, 1])];
  const { players, levels } = winStats(games);
  expect(players).toEqual([{ key: 2, won: 1, played: 2 }, { key: 3, won: 0, played: 1 }, { key: 4, won: 1, played: 1 }]);
  // Deux bots du même niveau dans une partie : elle ne compte qu'une fois.
  expect(levels).toEqual([{ key: 3, won: 2, played: 3 }, { key: 5, won: 1, played: 1 }, { key: 10, won: 1, played: 2 }]);
});

/** Joue ces actions, chacune par le joueur au trait. */
function played(id: string, config: Partial<GameConfig>, pick: (turn: number, me: boolean) => Action['type'][]): SavedGame {
  const saved = game(id, [3], [1, 2], {}, config);
  let state = saved.record.initial;
  for (let turn = 0; turn < 6; turn++) {
    for (const type of pick(turn, state.current === 0)) {
      const applied = core.applyAction(state, { type } as Action);
      if (!applied.ok) throw new Error(applied.error.code);
      saved.record.actions.push({ type } as Action);
      state = applied.state;
    }
  }
  return saved;
}

test('le tour d’ouverture et les tuiles posées par tour', async () => {
  // Sans pose, pas de tour d'ouverture ; piocher puis finir compte pour un seul tour.
  expect(playStats(core, [played('1', { playAfterDraw: true }, () => ['draw', 'pass'])])).toEqual({ opening: null, tiles: 0 });
  expect(playStats(core, [])).toEqual({ opening: null, tiles: null });

  expect(playOf(core, game('9', [3], [1, 2]))).toEqual({ openedAt: null, tiles: [] });

  // Une vraie pose : ma main contient une suite, et tout se pose sans condition.
  const free = { openingPoints: 0, openingRun: 'none' } as const;
  const saved = game('7', [3], [1, 2], {}, free);
  const position = core.parsePosition('v1/-/R4.R5.R6.K1;?14/88/0/11');
  saved.record.initial = core.gameFromPosition(position, saved.record.initial.seats, { ...DEFAULT_RULES, ...free }, 'x');
  const table = [{ id: 'a', tiles: saved.record.initial.racks[0]!.slice(0, 3) }];
  saved.record.actions = [{ type: 'draw' }, { type: 'draw' }, { type: 'play', table }];
  expect(playOf(core, saved)).toEqual({ openedAt: 2, tiles: [0, 3] });
  expect(playStats(core, [saved])).toEqual({ opening: 2, tiles: 1.5 });
});

test('la précision et les fautes viennent des bilans', () => {
  const review = (accuracy: number, ...grades: GameReview['turns'][number]['grade'][]) => ({ accuracy: [accuracy], turns: grades.map((grade) => ({ grade })) }) as unknown as GameReview;
  expect(reviewStats([])).toEqual({ accuracy: null, faults: [] });
  expect(reviewStats([review(80, 'best', 'mistake', 'blunder'), review(90, 'mistake', 'good')])).toEqual({ accuracy: 85, faults: [['mistake', 2], ['blunder', 1]] });
});

test('la réussite par thème, la plus faible d’abord', () => {
  expect(themeStats([
    { themes: ['joker', 'chain'], correct: true }, { themes: ['joker'], correct: false }, { themes: ['basics'], correct: true }, { themes: ['basics'], correct: true },
  ])).toEqual([{ key: 'joker', won: 1, played: 2 }, { key: 'basics', won: 2, played: 2 }, { key: 'chain', won: 1, played: 1 }]);
});
