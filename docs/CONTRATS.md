# Contrats techniques

Ces types sont la frontière entre les deux Claude. Ils iront tels quels dans `packages/bridge/src/types.ts` (lot A0). Les structures Rust équivalentes sont sérialisées en JSON avec les mêmes noms, et un test vérifie l'aller-retour de chaque type.
Tout changement suit la procédure de [REPARTITION.md](REPARTITION.md).

## 1. Tuiles et notation

- `TileId` va de 0 à 105 et désigne une tuile physique. Les deux exemplaires d'une tuile ont des identifiants différents.
- `TileKind` va de 0 à 52 : `kind = id >> 1`. Pour les kinds 0 à 51 : `couleur = floor(kind / 13)`, `nombre = kind % 13 + 1`. Le kind 52 est le joker (identifiants 104 et 105).
- Ordre des couleurs : `K` noir, `R` rouge, `B` bleu, `O` orange.
- L'interface française affiche N, R, B, O. Les fichiers utilisent toujours K, R, B, O.

**Notation d'une position** (partage, tests, exercices), champs séparés par `/` :

```
v1/<table>/<main du joueur 0>;<main du joueur 1>;…/<pioche>/<trait>/<ouvertures>
v1/R5.R6.R7,K9.B9.O9/K7.B7.J;?7/38/0/11
```

- Tuiles séparées par `.`, combinaisons par `,`, joueurs par `;`. Table ou main vide : `-`.
- `?7` : main inconnue de 7 tuiles. Pioche : nombre de tuiles.
- `trait` : numéro du joueur qui doit jouer. `ouvertures` : un 0 ou un 1 par joueur.
- Le total doit faire 106, sauf dans l'éditeur où l'on complète la pioche automatiquement. L'exemple ci-dessus est donc une saisie d'éditeur, pas une partie complète.

## 2. Règles : `crates/core`, exposées par `packages/bridge`

```ts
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
```

Règles d'usage :

- `CoreApi` est synchrone, par WebAssembly, y compris dans l'application PC. Il faut attendre une fois `initCore(): Promise<CoreApi>` au démarrage.
- `applyAction` est pure : elle ne modifie jamais l'état reçu.
- L'interface garde elle-même le brouillon du tour. Elle envoie la table finale au moment de valider, et utilise `checkSet` en direct.
- Quand un joueur humain abandonne, la partie s'arrête. Il est dernier, et les autres sont classés selon les points en main. Sa main compte au moins autant que la plus lourde.
- `points` peut avoir des décimales quand plusieurs gagnants se partagent le total.
- Avec `openingPoints: 0` et `openingRun: 'none'`, tout le monde est considéré comme ayant déjà ouvert.
- Règles par défaut de l'application, les seules qui comptent pour l'Elo : 30 points, `openingRun: 'pure'`, `playAfterDraw: false`. Les exercices suivent ces règles.
- `openingRun` : l'ouverture contient au moins une suite (`'pure'` : sans joker). Les points se comptent sur tout ce qui est posé. `opening-too-low` passe avant `opening-needs-run`.
- `playAfterDraw` : `draw` garde la main et met `hasDrawn` à vrai. Le joueur envoie ensuite `play` ou `pass`, et un second `draw` rend `already-drawn`. `timeout` finit alors le tour sans repiocher. `turn` n'avance qu'à la fin du tour.
- Une ancienne sauvegarde sans `openingRun`, `playAfterDraw` ou `hasDrawn` est lue comme `'none'`, `false`, `false`.
- Un appel absurde (état abîmé, nombre de joueurs faux, texte de position illisible) lève une erreur. Un coup interdit rend `{ ok: false, error }`.
- `checkSet` juge l'ordre reçu. `arrangeSet` peut déplacer un joker : l'appeler seulement si l'ordre choisi par le joueur n'est pas valide.
- `setId` est un texte libre, unique dans la table. L'application invente ceux de ses nouvelles combinaisons, et `applyAction` garde tous ceux de la table proposée.
- Parties en plusieurs manches : le premier joueur de la manche 1 est tiré au sort, puis on passe au joueur suivant à chaque manche, avec `firstPlayer`.
- `formatPosition` et `parsePosition` acceptent des combinaisons invalides (exercices de réparation). Ils refusent seulement les tuiles inconnues ou en trop.
- Le chronomètre est géré par l'application, qui envoie `timeout`.
- Pioche vide, `timeout` équivaut à `pass`. S'il reste moins de tuiles que la pénalité, on pioche ce qui reste.

## 3. Moteur : `crates/engine`, exposé par `packages/bridge`

`createEngine(): Promise<EngineApi>` choisit seul le moteur : natif dans Tauri, WebAssembly dans un Worker sur le web, factice si on le demande. L'interface ne voit aucune différence.

Tous les appels sont asynchrones. `AbortSignal` les interrompt : par un identifiant de tâche en natif, par arrêt du Worker sur le web.

Côté Tauri, A fournit un plugin Rust dans `crates/engine-tauri`. B l'enregistre dans `src-tauri` avec `.plugin(tauri_plugin_rumikube::init())` et ajoute la permission `rumikube:default`.

`engineInfo(): Promise<EngineInfo>` est l'appel d'essai du pont.

```ts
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
```

Précisions :

- **Étapes (`MoveStep`)** : elles se jouent dans l'ordre. Un `to.setId` inconnu crée la combinaison. `index` se compte après le retrait des tuiles déplacées. Une combinaison vidée disparaît. Entre deux étapes, une combinaison peut être invalide.
- `EngineMove.table` garde l'identifiant des combinaisons conservées ou modifiées, et en donne un nouveau aux autres.
- **Arrêt** : la promesse est rejetée avec une `DOMException` nommée `AbortError`. Les autres échecs sont des `Error` dont le message commence par « Moteur : » et ne s'affichent pas tels quels au joueur.
- **Pause d'une analyse** : arrêter, puis relancer avec la même entrée. Le moteur garde sa dernière analyse et reprendra les simulations déjà faites (A5). L'interface n'a rien à gérer.
- **`valid-set`** : la combinaison à juger est la seule de `position.table`.
- **Lot livré** (A10) : `loadPuzzlePack(): Promise<Puzzle[]>` dans `@rumikube/bridge`, dans un fichier séparé chargé à la demande.

- Une limite de temps rend un résultat dépendant de la machine. Les bots utilisent donc un nombre fixe de simulations : même vue, même niveau et même graine donnent le même coup.
- Le moteur renvoie des codes (`Reason`), jamais de phrases. L'application les traduit.
- Une finale (`win-endgame`) se joue avec `gameFromPosition` puis, pour l'adversaire, le premier coup d'`analyze({ mode: 'open', state })`, qui est exact. `checkPuzzle` ne sert pas pour ce type. **Réussie si le joueur gagne.** Le joueur voit la main adverse.
- **Tuiles hors jeu** : si `poolCount` vaut 0 et que toutes les mains sont connues, les tuiles absentes de la position ne comptent pas. Seules les finales composées s'en servent.
- **`memory`** : `position` est celle d'avant `history`, sans aucune main connue, pour ne pas donner la réponse.
- **`best-move`** : une seule réponse est acceptée, et le moteur ne propose l'exercice que si elle est nettement la meilleure.

## 4. Elo : `packages/rating`

```ts
export interface RatingState { rating: number; games: number }

export interface RatingApi {
  updateGame(me: RatingState, opponents: number[], myRank: number, ranks: number[]): RatingState;
  updatePuzzle(me: RatingState, puzzleRating: number, correct: boolean, hintsUsed: 0 | 1 | 2 | 3): RatingState;
}
```

`opponents[i]` et `ranks[i]` décrivent le même adversaire.

## 5. Stockage : `apps/game`

Base IndexedDB `rumikube`, versionnée. Tables : `profiles`, `games`, `currentGame`, `reviews`, `puzzles`, `attempts`, `ratings`, `achievements`, `settings`.
Une partie est stockée comme `GameRecord` (état initial et actions), ce qui suffit à la revoir et à l'analyser.
