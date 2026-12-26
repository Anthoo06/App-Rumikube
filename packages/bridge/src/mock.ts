// Moteur factice : respecte l'API pour construire les écrans. Ses pourcentages sont inventés
// et ses bots piochent toujours. Il ne remplace ni les règles ni le solveur.

import { JOKER_KIND, TILE_COUNT, kindOf, tileId } from './tiles';
import type {
  Action, AnalysisInput, AnalysisUpdate, CoreApi, EngineApi, EngineMove, Evaluation, GameReview, Line,
  PlayerIndex, Position, Puzzle, PuzzleGoal, PuzzleKind, PuzzleTheme, ReviewedTurn, TableSet, TileId,
} from './types';

const LEVEL_NAMES = 21;
const REVIEW_STEP_MS = 5;

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
}

const skip = (poolCount: number): EngineMove => ({ type: poolCount > 0 ? 'draw' : 'pass' });

/** Une pose d'exemple : la première combinaison de 3 tuiles, sans joker, trouvée dans la main. */
function sampleMove(core: CoreApi, rack: TileId[], table: TableSet[], minPoints: number): EngineMove | null {
  const tiles = rack.filter((t) => kindOf(t) !== JOKER_KIND).sort((a, b) => a - b);
  for (let i = 0; i < tiles.length; i++) {
    for (let j = i + 1; j < tiles.length; j++) {
      for (let k = j + 1; k < tiles.length; k++) {
        const set = [tiles[i]!, tiles[j]!, tiles[k]!];
        const check = core.checkSet(set);
        if (check.ok && check.points >= minPoints) return layDown(set, table);
      }
    }
  }
  return null;
}

function layDown(tiles: TileId[], table: TableSet[]): EngineMove {
  let n = table.length;
  while (table.some((set) => set.id === `mock-${n}`)) n++;
  const id = `mock-${n}`;
  return {
    type: 'play',
    tiles,
    table: [...table, { id, tiles }],
    steps: tiles.map((tile, index) => ({ tiles: [tile], from: { kind: 'rack' }, to: { setId: id, index } })),
  };
}

interface Spot { rack: TileId[]; table: TableSet[]; poolCount: number; players: number; me: PlayerIndex; minPoints: number }

function spotOf(input: AnalysisInput): Spot {
  switch (input.mode) {
    case 'player': {
      const { rack, table, poolCount, rackCounts, me, opened, config } = input.view;
      return { rack, table, poolCount: input.view.hasDrawn ? 0 : poolCount, players: rackCounts.length, me, minPoints: opened[me] ? 0 : config.openingPoints };
    }
    case 'open': {
      const { racks, table, pool, current, opened, config } = input.state;
      return { rack: racks[current]!, table, poolCount: input.state.hasDrawn ? 0 : pool.length, players: racks.length, me: current, minPoints: opened[current] ? 0 : config.openingPoints };
    }
    case 'position': {
      const { racks, table, poolCount, current, opened } = input.position;
      const rack = racks[current]!;
      return { rack: Array.isArray(rack) ? rack : [], table, poolCount, players: racks.length, me: current, minPoints: opened[current] ? 0 : input.config.openingPoints };
    }
  }
}

function evaluation(spot: Spot, mine: number, margin: number): Evaluation {
  const others = (1 - mine) / (spot.players - 1);
  return {
    winRate: Array.from({ length: spot.players }, (_, i) => (i === spot.me ? mine : others)),
    points: Array.from({ length: spot.players }, (_, i) => (i === spot.me ? 1 : -1) * 12.5),
    margin,
    exact: false,
  };
}

function sampleLines(core: CoreApi, spot: Spot, margin: number): Line[] {
  const play = sampleMove(core, spot.rack, spot.table, spot.minPoints);
  const lines: Line[] = [];
  if (play?.type === 'play') {
    const points = play.tiles.reduce((sum, tile) => sum + (kindOf(tile) % 13) + 1, 0);
    lines.push({
      move: play,
      evaluation: evaluation(spot, 0.62, margin),
      reasons: [spot.minPoints > 0 ? { code: 'opens', points } : { code: 'sheds-points', points }],
      continuation: [skip(spot.poolCount)],
    });
  }
  lines.push({ move: skip(spot.poolCount), evaluation: evaluation(spot, 0.41, margin), reasons: [], continuation: [] });
  return lines;
}

function includedLine(action: Action, spot: Spot, margin: number): Line[] {
  let move: EngineMove;
  if (action.type === 'play') {
    const before = new Set(spot.table.flatMap((set) => set.tiles));
    const tiles = action.table.flatMap((set) => set.tiles).filter((tile) => !before.has(tile));
    move = { type: 'play', tiles, table: action.table, steps: [] };
  } else if (action.type === 'draw' || action.type === 'pass') {
    move = action;
  } else {
    return [];
  }
  return [{ move, evaluation: evaluation(spot, 0.33, margin), reasons: [], continuation: [] }];
}

const PUZZLES: Record<PuzzleKind, { theme: PuzzleTheme; goal: PuzzleGoal }> = {
  'valid-set': { theme: 'basics', goal: { type: 'choice', choices: [{ type: 'boolean', value: true }, { type: 'boolean', value: false }], accepted: [0] } },
  opening: { theme: 'opening', goal: { type: 'opening-at-least', points: 30 } },
  'max-play': { theme: 'extend', goal: { type: 'play-at-least', tiles: 3 } },
  'place-tile': { theme: 'extend', goal: { type: 'place', tile: tileId('R', 10) } },
  'free-joker': { theme: 'joker', goal: { type: 'replay-joker', joker: 104 } },
  finish: { theme: 'chain', goal: { type: 'empty-rack' } },
  repair: { theme: 'basics', goal: { type: 'repair-table' } },
  'best-move': { theme: 'strategy', goal: { type: 'choice', choices: [{ type: 'move', move: { type: 'draw' } }, { type: 'move', move: { type: 'pass' } }], accepted: [0] } },
  odds: { theme: 'counting', goal: { type: 'choice', choices: [{ type: 'tile', kind: 7 }, { type: 'tile', kind: 20 }], accepted: [1] } },
  memory: { theme: 'counting', goal: { type: 'choice', choices: [{ type: 'tile', kind: 3 }, { type: 'tile', kind: 30 }], accepted: [0] } },
  endgame: { theme: 'endgame', goal: { type: 'win-endgame' } },
};

function samplePuzzle(kind: PuzzleKind, rating: number, seed: string): Puzzle {
  const rack = [tileId('R', 10), tileId('R', 11), tileId('R', 12)];
  const joker: TableSet = { id: 's0', tiles: [tileId('B', 1), 104, tileId('B', 3)] };
  const table = kind === 'free-joker' ? [joker] : [{ id: 's0', tiles: [tileId('K', 9), tileId('B', 9), tileId('O', 9)] }];
  const position: Position = { table, racks: [rack, { unknown: 14 }], poolCount: 106 - 3 - 3 - 14, current: 0, opened: [kind !== 'opening', true] };
  const { theme, goal } = PUZZLES[kind];
  return { version: 1, id: `mock-${kind}-${seed}`, kind, themes: [theme], rating, position, goal, solution: goal.type === 'choice' ? [] : [layDown(rack, table)],
    ...(kind === 'memory' && { history: [{ type: 'played' as const, player: 1 as const, tiles: table[0]!.tiles, table }] }),
  };
}

export function createMockEngine(core: CoreApi): EngineApi {
  return {
    async levels() {
      return Array.from({ length: LEVEL_NAMES }, (_, level) => ({ level, nameKey: `level.${level}`, elo: 600 + 70 * level, calibrated: false }));
    },

    async bestPlay(view) {
      const spot = spotOf({ mode: 'player', view });
      return sampleMove(core, spot.rack, spot.table, spot.minPoints);
    },

    async botMove(view, _level, _persona, _seed, signal) {
      await wait(50, signal);
      return skip(view.hasDrawn ? 0 : view.poolCount);
    },

    async analyze(input, options, onUpdate, signal) {
      const spot = spotOf(input);
      const rounds = options.maxMs === null ? Infinity : 5;
      let update: AnalysisUpdate | undefined;
      for (let round = 1; round <= rounds; round++) {
        await wait(options.maxMs === null ? 200 : Math.min(200, options.maxMs / rounds), signal);
        update = {
          lines: [
            ...sampleLines(core, spot, 0.1 / round).slice(0, options.lines),
            ...(options.include ?? []).flatMap((action) => includedLine(action, spot, 0.1 / round)),
          ],
          simulations: round * 200,
          done: round === rounds,
        };
        onUpdate(update);
      }
      return update!;
    },

    async reviewGame(record, options, onProgress, signal) {
      const players = record.initial.seats.length;
      const turns: ReviewedTurn[] = [];
      const grades = ['best', 'good', 'inaccuracy', 'mistake', 'blunder', 'brilliant', 'missed-win'] as const;
      const losses = [0, 0.02, 0.05, 0.11, 0.2, 0, 0.3];
      for (const [actionIndex] of record.actions.entries()) {
        await wait(REVIEW_STEP_MS, signal);
        const player = ((record.initial.current + actionIndex) % players) as PlayerIndex;
        if (options.players.includes(player)) {
          const spot: Spot = { rack: [], table: [], poolCount: 1, players, me: player, minPoints: 0 };
          const line = sampleLines(core, spot, 0.02)[0]!;
          const i = turns.length % grades.length;
          turns.push({ actionIndex, player, played: line, best: line, loss: losses[i]!, grade: grades[i]! });
        }
        onProgress((actionIndex + 1) / record.actions.length);
      }
      const review: GameReview = {
        turns,
        accuracy: Array.from({ length: players }, (_, i) => 80 - 5 * i),
        winRateCurve: record.actions.map((_, i) => {
          const first = 0.5 + 0.3 * Math.sin(i / 3);
          return Array.from({ length: players }, (_, p) => (p === 0 ? first : (1 - first) / (players - 1)));
        }),
        luck: Array.from({ length: players }, (_, i) => (i === 0 ? 0.04 : -0.04 / (players - 1))),
      };
      return review;
    },

    async tileOdds(view) {
      const seen = new Set([...view.rack, ...view.table.flatMap((set) => set.tiles)]);
      const hidden = TILE_COUNT - seen.size;
      const atLeastOne = (copies: number, places: number) => 1 - (1 - places / hidden) ** copies;
      return Array.from({ length: JOKER_KIND + 1 }, (_, kind) => {
        const copies = [2 * kind, 2 * kind + 1].filter((tile) => !seen.has(tile)).length;
        return {
          kind,
          pool: atLeastOne(copies, view.poolCount),
          players: view.rackCounts.map((count, i) => (i === view.me ? Number(view.rack.some((t) => kindOf(t) === kind)) : atLeastOne(copies, count))),
          unlocks: copies > 0 && kind % 9 === 0,
        };
      });
    },

    async puzzlesFromReview(_record, review) {
      const bad = review.turns.filter((turn) => turn.grade === 'mistake' || turn.grade === 'blunder' || turn.grade === 'missed-win');
      return bad.map((turn) => samplePuzzle('max-play', 1000, String(turn.actionIndex)));
    },

    async generatePuzzle(request, signal) {
      await wait(20, signal);
      const kinds = Object.keys(PUZZLES) as PuzzleKind[];
      const kind = request.kind ?? kinds.find((k) => PUZZLES[k].theme === request.theme) ?? 'max-play';
      return samplePuzzle(kind, request.rating, request.seed);
    },

    async checkPuzzle(puzzle, answer) {
      if (answer.type === 'choice') {
        return puzzle.goal.type === 'choice' && puzzle.goal.accepted.includes(answer.index) ? { correct: true } : { correct: false };
      }
      const invalid = answer.table.map((set) => ({ set, check: core.checkSet(set.tiles) })).find(({ check }) => !check.ok);
      if (invalid && !invalid.check.ok) {
        return { correct: false, error: { code: 'invalid-set', setId: invalid.set.id, reason: invalid.check.reason } };
      }
      const placed = new Set(answer.table.flatMap((set) => set.tiles));
      const wanted = puzzle.solution.flatMap((move) => (move.type === 'play' ? move.tiles : []));
      const achieved = wanted.filter((tile) => placed.has(tile)).length;
      return achieved === wanted.length ? { correct: true } : { correct: false, achieved, required: wanted.length };
    },
  };
}
