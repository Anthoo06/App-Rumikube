// Exemples typés du contrat. Écrits dans fixtures/contract.json, que relit crates/api/tests/contract.rs.
// Après modification : UPDATE_FIXTURES=1 npm test -w @rumikube/bridge
import type {
  Action, AnalysisInput, AnalysisUpdate, EngineMove, GameConfig, GameRecord, GameResult, GameReview, GameState,
  LevelInfo, Line, PlayerView, Position, PublicEvent, Puzzle, PuzzleAnswer, PuzzleVerdict, RuleError, TableSet, TileOdds,
} from '../src';

const table: TableSet[] = [{ id: 's0', tiles: [34, 36, 104] }];
const config: GameConfig = { openingPoints: 30, turnSeconds: null, timeoutDraw: 1, openingRun: 'pure', playAfterDraw: true };
const result: GameResult = { reason: 'empty-rack', ranks: [1, 2], points: [25.5, -25], rackPoints: [0, 25] };

const state: GameState = {
  version: 1,
  seed: 'exemple',
  config,
  seats: [{ kind: 'human', name: 'Zoé' }, { kind: 'bot', name: 'Léo', level: 20, persona: 'hoarder' }],
  racks: [[0, 1], [105]],
  opened: [true, false],
  table,
  pool: [2, 3],
  current: 1,
  turn: 7,
  consecutivePasses: 0,
  hasDrawn: true,
  result: null,
};

const events: PublicEvent[] = [
  { type: 'played', player: 0, tiles: [34], table },
  { type: 'drew', player: 1, count: 3 },
  { type: 'passed', player: 2 },
  { type: 'resigned', player: 3 },
];

const view: PlayerView = {
  config: { openingPoints: 0, turnSeconds: 60, timeoutDraw: 3, openingRun: 'any', playAfterDraw: false },
  me: 0, current: 0, rack: [0, 1], table, rackCounts: [2, 1], opened: [true, false],
  poolCount: 2, turn: 7, consecutivePasses: 1, hasDrawn: false, history: events,
};

const position: Position = { table, racks: [[0, 1], { unknown: 7 }], poolCount: 38, current: 0, opened: [true, true] };

const play: EngineMove = {
  type: 'play', tiles: [34], table,
  steps: [
    { tiles: [34], from: { kind: 'rack' }, to: { setId: 's0', index: 0 } },
    { tiles: [104], from: { kind: 'set', setId: 's1' }, to: { setId: 's0', index: 2 } },
  ],
};

const line: Line = {
  move: play,
  evaluation: { winRate: [0.625, 0.375], points: [12.5, -12.5], margin: 0.015625, exact: false },
  reasons: [
    { code: 'wins-now' }, { code: 'opens', points: 30 }, { code: 'sheds-points', points: 12 },
    { code: 'keeps-joker' }, { code: 'uses-joker' }, { code: 'useful-draws', kinds: [0, 52], count: 3 },
  ],
  continuation: [{ type: 'draw' }, { type: 'pass' }],
};

const actions: Action[] = [{ type: 'play', table }, { type: 'draw' }, { type: 'pass' }, { type: 'timeout' }, { type: 'resign', player: 2 }];

const errors: RuleError[] = [
  { code: 'game-over' }, { code: 'nothing-played' },
  { code: 'invalid-set', setId: 's0', reason: 'too-short' },
  { code: 'invalid-set', setId: 's0', reason: 'too-long' },
  { code: 'invalid-set', setId: 's0', reason: 'mixed' },
  { code: 'invalid-set', setId: 's0', reason: 'duplicate-color' },
  { code: 'invalid-set', setId: 's0', reason: 'gap' },
  { code: 'invalid-set', setId: 's0', reason: 'out-of-range' },
  { code: 'table-tile-missing', tiles: [1] }, { code: 'unknown-tile', tiles: [2] }, { code: 'duplicate-tile', tiles: [3] },
  { code: 'duplicate-set-id', setId: 's0' }, { code: 'unknown-player' },
  { code: 'opening-too-low', points: 24, required: 30 },
  { code: 'opening-needs-run', pure: true }, { code: 'opening-touches-table' }, { code: 'pool-empty' }, { code: 'already-drawn' }, { code: 'pass-not-allowed' },
];

const goals: Puzzle['goal'][] = [
  { type: 'play-at-least', tiles: 4 }, { type: 'opening-at-least', points: 30 }, { type: 'place', tile: 5 },
  { type: 'replay-joker', joker: 104 }, { type: 'empty-rack' }, { type: 'repair-table' },
  { type: 'choice', choices: [{ type: 'boolean', value: true }, { type: 'tile', kind: 52 }, { type: 'move', move: play }], accepted: [0, 2] },
  { type: 'win-endgame' },
];
const kinds: Puzzle['kind'][] = ['valid-set', 'opening', 'max-play', 'place-tile', 'free-joker', 'finish', 'repair', 'best-move', 'odds', 'memory', 'endgame'];
const themes: Puzzle['themes'] = ['basics', 'opening', 'extend', 'split-run', 'steal-group', 'chain', 'joker', 'strategy', 'counting', 'endgame'];
const grades: GameReview['turns'][number]['grade'][] = ['brilliant', 'best', 'good', 'inaccuracy', 'mistake', 'blunder', 'missed-win'];
const personas = ['balanced', 'rusher', 'hoarder', 'architect', 'careful'] as const;

interface Fixtures {
  GameState: GameState[]; PlayerView: PlayerView[]; Action: Action[]; PublicEvent: PublicEvent[];
  GameResult: GameResult[]; RuleError: RuleError[]; GameRecord: GameRecord[]; Position: Position[];
  EngineMove: EngineMove[]; AnalysisUpdate: AnalysisUpdate[]; AnalysisInput: AnalysisInput[];
  GameReview: GameReview[]; Puzzle: Puzzle[]; PuzzleAnswer: PuzzleAnswer[]; PuzzleVerdict: PuzzleVerdict[];
  TileOdds: TileOdds[];
  LevelInfo: LevelInfo[];
}

export const fixtures: Fixtures = {
  GameState: [
    state,
    { ...state, result, seats: personas.map((persona, level) => ({ kind: 'bot', name: 'Bot', level, persona })) },
  ],
  PlayerView: [view],
  Action: actions,
  PublicEvent: events,
  GameResult: [result, { ...result, reason: 'blocked' }, { ...result, reason: 'resign' }],
  RuleError: errors,
  GameRecord: [{ version: 1, initial: state, actions }],
  Position: [position],
  EngineMove: [play, { type: 'draw' }, { type: 'pass' }],
  AnalysisUpdate: [{ lines: [line, { ...line, evaluation: { ...line.evaluation, exact: true, turnsToEnd: 3 } }], simulations: 1200, done: true }],
  AnalysisInput: [{ mode: 'player', view }, { mode: 'open', state }, { mode: 'position', position, config }],
  GameReview: [{
    turns: grades.map((grade, actionIndex) => ({ actionIndex, player: 0, played: line, best: line, loss: 0.125, grade })),
    accuracy: [81.5, 74.5], winRateCurve: [[0.5, 0.5], [0.625, 0.375]], luck: [0.125, -0.125],
  }],
  Puzzle: [
    ...goals.map((goal): Puzzle => ({ version: 1, id: 'p1', kind: 'finish', themes, rating: 1234.5, position, goal, solution: [play], history: events })),
    ...kinds.map((kind): Puzzle => ({ version: 1, id: 'p2', kind, themes: [], rating: 900.5, position, goal: goals[0]!, solution: [] })),
  ],
  PuzzleAnswer: [{ type: 'table', table }, { type: 'choice', index: 1 }],
  PuzzleVerdict: [{ correct: true }, { correct: false }, { correct: false, error: errors[2]!, achieved: 3, required: 5 }],
  TileOdds: [{ kind: 52, pool: 0.5, players: [0.25, 0.125], unlocks: true }],
  LevelInfo: [{ level: 3, nameKey: 'level.3', elo: 810.5, calibrated: false }],
};
