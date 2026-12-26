// Contrat commun, décrit dans docs/CONTRATS.md. Le Rust équivalent est dans crates/core et crates/engine.

export type Color = 'K' | 'R' | 'B' | 'O';
export type TileId = number;
export type TileKind = number;
export type PlayerIndex = 0 | 1 | 2 | 3;

/** L'ordre des tuiles compte pour une suite : il fixe la valeur du joker. */
export interface TableSet { id: string; tiles: TileId[] }

export interface GameConfig {
  openingPoints: 0 | 30 | 50;
  turnSeconds: null | 30 | 60 | 120;
  timeoutDraw: 1 | 3;
  /** Suite exigée pour ouvrir : sans joker, avec ou sans joker, ou aucune. Absent des anciennes parties : aucune. */
  openingRun?: 'pure' | 'any' | 'none';
  /** Après avoir pioché, le joueur peut encore poser pendant ce tour. Absent : non. */
  playAfterDraw?: boolean;
}

export type Seat =
  | { kind: 'human'; name: string }
  | { kind: 'bot'; name: string; level: number; persona: Persona };

export type Persona = 'balanced' | 'rusher' | 'hoarder' | 'architect' | 'careful';

/** État complet. Réservé à l'arbitre, à la sauvegarde et à l'analyse mains ouvertes. */
export interface GameState {
  version: 1;
  seed: string;
  config: GameConfig;
  seats: Seat[];
  racks: TileId[][];
  opened: boolean[];
  table: TableSet[];
  pool: TileId[];
  current: PlayerIndex;
  turn: number;
  consecutivePasses: number;
  /** Le joueur au trait a pioché et peut encore poser. Toujours faux sans `playAfterDraw`. */
  hasDrawn?: boolean;
  result: GameResult | null;
}

/** Ce qu'un joueur a le droit de voir. Seule entrée possible pour un bot. */
export interface PlayerView {
  config: GameConfig;
  me: PlayerIndex;
  current: PlayerIndex;
  rack: TileId[];
  table: TableSet[];
  rackCounts: number[];
  opened: boolean[];
  poolCount: number;
  turn: number;
  consecutivePasses: number;
  /** Le joueur au trait a pioché et peut encore poser. Toujours faux sans `playAfterDraw`. */
  hasDrawn?: boolean;
  history: PublicEvent[];
}

export type Action =
  | { type: 'play'; table: TableSet[] }   // la table finale proposée
  | { type: 'draw' }
  | { type: 'pass' }                      // si la pioche est vide, ou pour finir son tour après avoir pioché
  | { type: 'timeout' }                   // envoyée par l'arbitre, jamais par un bot
  | { type: 'resign'; player: PlayerIndex };  // possible hors de son tour ; termine la partie, dernière place

export type PublicEvent =
  | { type: 'played'; player: PlayerIndex; tiles: TileId[]; table: TableSet[] }
  | { type: 'drew'; player: PlayerIndex; count: number }
  | { type: 'passed'; player: PlayerIndex }
  | { type: 'resigned'; player: PlayerIndex };

export interface GameResult {
  reason: 'empty-rack' | 'blocked' | 'resign';
  ranks: number[];      // 1 = premier ; une égalité donne le même rang
  points: number[];
  rackPoints: number[];
}

export type RuleError =
  | { code: 'game-over' }
  | { code: 'nothing-played' }
  | { code: 'invalid-set'; setId: string; reason: SetError }
  | { code: 'table-tile-missing'; tiles: TileId[] }
  | { code: 'unknown-tile'; tiles: TileId[] }
  | { code: 'duplicate-tile'; tiles: TileId[] }
  | { code: 'duplicate-set-id'; setId: string }
  | { code: 'unknown-player' }
  | { code: 'opening-too-low'; points: number; required: number }
  | { code: 'opening-needs-run'; pure: boolean }
  | { code: 'opening-touches-table' }
  | { code: 'pool-empty' }
  | { code: 'already-drawn' }
  | { code: 'pass-not-allowed' };

export type SetError = 'too-short' | 'too-long' | 'mixed' | 'duplicate-color' | 'gap' | 'out-of-range';

export type SetCheck =
  | { ok: true; kind: 'group' | 'run'; points: number; represents: TileKind[] }
  | { ok: false; reason: SetError };

export type ApplyResult =
  | { ok: true; state: GameState; events: PublicEvent[] }
  | { ok: false; error: RuleError };

export interface GameRecord {
  version: 1;
  initial: GameState;
  actions: Action[];
}

export interface CoreApi {
  /** Sans `firstPlayer`, le premier joueur est tiré au sort. */
  createGame(seed: string, seats: Seat[], config: GameConfig, firstPlayer?: PlayerIndex): GameState;
  applyAction(state: GameState, action: Action): ApplyResult;
  viewFor(state: GameState, player: PlayerIndex, history: PublicEvent[]): PlayerView;
  checkSet(tiles: TileId[]): SetCheck;
  /** Met des tuiles en vrac dans l'ordre valide qui vaut le plus, ou rend l'ordre reçu s'il n'y en a pas. */
  arrangeSet(tiles: TileId[]): { tiles: TileId[]; check: SetCheck };
  /** Applique les `upTo` premières actions, ou toutes. */
  replay(record: GameRecord, upTo?: number): { state: GameState; history: PublicEvent[] };
  formatPosition(position: Position): string;
  parsePosition(text: string): Position;
  positionOf(view: PlayerView): Position;
  /** Distribue au hasard les mains inconnues et la pioche. Lève une erreur si le compte des tuiles est impossible. */
  gameFromPosition(position: Position, seats: Seat[], config: GameConfig, seed: string): GameState;
}

/** Position partageable, avec mains éventuellement inconnues. */
export interface Position {
  table: TableSet[];
  racks: (TileId[] | { unknown: number })[];
  poolCount: number;
  current: PlayerIndex;
  opened: boolean[];
}

// --- Moteur ---

/** Une étape lisible et animable d'un coup. */
export interface MoveStep {
  tiles: TileId[];
  from: { kind: 'rack' } | { kind: 'set'; setId: string };
  to: { setId: string; index: number };
}

export type EngineMove =
  | { type: 'play'; tiles: TileId[]; table: TableSet[]; steps: MoveStep[] }
  | { type: 'draw' }
  | { type: 'pass' };

export interface Evaluation {
  winRate: number[];        // par joueur, 0 à 1
  points: number[];         // score moyen attendu
  margin: number;           // demi-intervalle à 95 % sur winRate du joueur au trait
  exact: boolean;           // vrai seulement si la recherche est complète
  turnsToEnd?: number;      // tours restants, seulement si `exact`
}

export type Reason =
  | { code: 'wins-now' }
  | { code: 'opens'; points: number }
  | { code: 'sheds-points'; points: number }
  | { code: 'keeps-joker' }
  | { code: 'uses-joker' }
  | { code: 'useful-draws'; kinds: TileKind[]; count: number };

export interface Line {
  move: EngineMove;
  evaluation: Evaluation;
  reasons: Reason[];
  continuation: EngineMove[];   // suite probable, peut être vide
}

export interface AnalysisUpdate {
  lines: Line[];                // de la meilleure à la moins bonne
  simulations: number;
  done: boolean;
}

export type AnalysisInput =
  | { mode: 'player'; view: PlayerView }
  | { mode: 'open'; state: GameState }
  | { mode: 'position'; position: Position; config: GameConfig };

export type MoveGrade =
  | 'brilliant' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'missed-win';

export interface ReviewedTurn {
  actionIndex: number;
  player: PlayerIndex;
  played: Line;
  best: Line;
  loss: number;                 // chances de victoire perdues, 0 à 1
  grade: MoveGrade;
}

export interface GameReview {
  turns: ReviewedTurn[];
  accuracy: number[];           // 0 à 100 par joueur
  winRateCurve: number[][];     // [action][joueur]
  luck: number[];               // par joueur, -1 à 1 : part de pioches utiles, moins celle attendue au hasard
}

export type PuzzleKind =
  | 'valid-set' | 'opening' | 'max-play' | 'place-tile' | 'free-joker' | 'finish'
  | 'repair' | 'best-move' | 'odds' | 'memory' | 'endgame';

export type PuzzleTheme =
  | 'basics' | 'opening' | 'extend' | 'split-run' | 'steal-group' | 'chain'
  | 'joker' | 'strategy' | 'counting' | 'endgame';

export type PuzzleGoal =
  | { type: 'play-at-least'; tiles: number }
  | { type: 'opening-at-least'; points: number }
  | { type: 'place'; tile: TileId }
  | { type: 'replay-joker'; joker: TileId }
  | { type: 'empty-rack' }
  | { type: 'repair-table' }
  | { type: 'choice'; choices: PuzzleChoice[]; accepted: number[] }
  | { type: 'win-endgame' };

export type PuzzleChoice =
  | { type: 'boolean'; value: boolean }
  | { type: 'tile'; kind: TileKind }
  | { type: 'move'; move: EngineMove };

export interface Puzzle {
  version: 1;
  id: string;
  kind: PuzzleKind;
  themes: PuzzleTheme[];
  rating: number;
  position: Position;
  goal: PuzzleGoal;
  solution: EngineMove[];
  history?: PublicEvent[];      // exercices de mémoire : coups à montrer puis à cacher
}

export type PuzzleAnswer =
  | { type: 'table'; table: TableSet[] }
  | { type: 'choice'; index: number };

export type PuzzleVerdict =
  | { correct: true }
  | { correct: false; error?: RuleError; achieved?: number; required?: number };

export interface TileOdds {
  kind: TileKind;
  pool: number;                 // probabilité, 0 à 1, qu'au moins un exemplaire soit dans la pioche
  players: number[];            // même chose dans la main de chaque joueur
  unlocks: boolean;             // la piocher permettrait de poser, ou de poser plus
}

export interface AnalysisOptions {
  lines: number;
  maxMs: number | null;         // null : jusqu'à l'arrêt par `AbortSignal`
  include?: Action[];           // coups toujours évalués et rendus, en plus des `lines` meilleurs
  threads?: number;             // natif seulement
}

/** Réponse d'essai : même `selfTest` en natif et en WebAssembly. */
export interface EngineInfo { backend: 'native' | 'wasm'; version: string; selfTest: number }

export interface LevelInfo { level: number; nameKey: string; elo: number; calibrated: boolean }

export interface EngineApi {
  levels(): Promise<LevelInfo[]>;
  /** Coup qui pose le plus de tuiles ; null si rien n'est jouable. */
  bestPlay(view: PlayerView): Promise<EngineMove | null>;
  botMove(view: PlayerView, level: number, persona: Persona, seed: string, signal?: AbortSignal): Promise<EngineMove>;
  analyze(
    input: AnalysisInput,
    options: AnalysisOptions,
    onUpdate: (update: AnalysisUpdate) => void,
    signal?: AbortSignal,
  ): Promise<AnalysisUpdate>;
  reviewGame(
    record: GameRecord,
    options: { players: PlayerIndex[]; depth: 'quick' | 'deep' },
    onProgress: (ratio: number) => void,
    signal?: AbortSignal,
  ): Promise<GameReview>;
  tileOdds(view: PlayerView): Promise<TileOdds[]>;
  puzzlesFromReview(record: GameRecord, review: GameReview): Promise<Puzzle[]>;
  generatePuzzle(
    request: { kind?: PuzzleKind; theme?: PuzzleTheme; rating: number; seed: string },
    signal?: AbortSignal,
  ): Promise<Puzzle>;
  checkPuzzle(puzzle: Puzzle, answer: PuzzleAnswer): Promise<PuzzleVerdict>;
}
