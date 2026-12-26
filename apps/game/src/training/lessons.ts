// Les leçons : quelques étapes écrites à la main, puis cinq exercices du lot.
import { JOKER_KIND, kindOf, tileId, type Color, type CoreApi, type EngineApi, type GameConfig, type Puzzle, type PuzzleChoice, type PuzzleGoal, type PuzzleTheme, type Seat, type TileKind } from '@rumikube/bridge';
import type { TextKey } from '../i18n';
import { pickPuzzle } from './adapt';

export type LessonId = 'basics' | 'moves' | 'advanced' | 'strategy' | 'reading' | 'endgame';

export interface Step {
  text: TextKey;
  /** Combinaisons séparées par une virgule, tuiles par un point, comme dans la notation des positions. */
  table: string;
  rack: string;
  goal: Exclude<PuzzleGoal['type'], 'win-endgame' | 'repair-table'>;
  /** Nombre de tuiles, points, ou tuile à placer. */
  target?: number | string;
  /** Réponses d'une question, dans l'ordre affiché. */
  choices?: readonly (string | boolean)[];
  /** Rang de la bonne réponse. */
  right?: number;
}

const play = (text: TextKey, table: string, rack: string, target: number): Step => ({ text, table, rack, goal: 'play-at-least', target });
const ask = (text: TextKey, table: string, rack: string, choices: readonly (string | boolean)[], right: number): Step =>
  ({ text, table, rack, goal: 'choice', choices, right });

export const LESSONS: readonly { id: LessonId; steps: readonly Step[] }[] = [
  {
    id: 'basics',
    steps: [
      play('lesson.basics.group', '', 'K7.R7.B7.O3.R11', 3),
      play('lesson.basics.run', '', 'B4.B5.B6.R5.K9', 3),
      ask('lesson.basics.end', 'R12.R13.R1', '', [true, false], 1),
      play('lesson.basics.extend', 'R5.R6.R7,K9.B9.O9', 'R4.R9.K1', 2),
      { text: 'lesson.basics.opening', table: 'K2.K3.K4', rack: 'R9.R10.R11.O4.B2', goal: 'opening-at-least', target: 30 },
      play('lesson.basics.joker', '', 'B8.B10.J.K3', 3),
      { text: 'lesson.basics.win', table: 'O2.O3.O4,R1.B1.O1', rack: 'O5.K1', goal: 'empty-rack' },
      ask('lesson.basics.score', '', '', ['K13', 'J', 'O5'], 1),
    ],
  },
  {
    id: 'moves',
    steps: [
      play('lesson.moves.end', 'R3.R4.R5.R6', 'K6.B6', 2),
      play('lesson.moves.fourth', 'K8.R8.B8.O8', 'O9.O10', 2),
      play('lesson.moves.split', 'B3.B4.B5.B6.B7', 'B5', 1),
      play('lesson.moves.middle', 'K1.K2.K3.K4.K5.K6.K7', 'R4.O4', 2),
    ],
  },
  {
    id: 'advanced',
    steps: [
      play('lesson.advanced.groups', 'R5.R6.R7', 'K5.B5.O6.B6.K7.O7', 6),
      play('lesson.advanced.runs', 'R5.B5.K5,R6.B6.K6,R7.B7.K7', 'R8.B4', 2),
      play('lesson.advanced.chain', 'K8.R8.B8.O8,K9.R9.B9.O9', 'O10', 1),
      { text: 'lesson.advanced.joker', table: 'R4.J.R6', rack: 'R5.K9.K10', goal: 'replay-joker' },
    ],
  },
  {
    id: 'strategy',
    steps: [
      ask('lesson.strategy.alone', '', 'R5.R6.K9.B9.O2', ['R5', 'K9', 'O2'], 2),
      ask('lesson.strategy.heavy', '', 'O1.R6.B13', ['O1', 'R6', 'B13'], 2),
      { text: 'lesson.strategy.opening', table: 'R1.R2.R3', rack: 'K10.K11.K12.R4.O6', goal: 'opening-at-least', target: 30 },
      { text: 'lesson.strategy.joker', table: 'B6.B7.B8', rack: 'K4.K5.J', goal: 'empty-rack' },
    ],
  },
  {
    id: 'reading',
    steps: [
      ask('lesson.reading.twice', 'R5.R6.R7,R5.K5.B5', '', ['R6', 'R5', 'K5'], 1),
      ask('lesson.reading.likely', 'O8.O9.O10,K9.R9.O9,B2.B3.B4', '', ['O9', 'B3', 'K6'], 2),
      ask('lesson.reading.deduce', 'B4.B5.B6', '', ['K13', 'B7', 'R1'], 1),
    ],
  },
  {
    id: 'endgame',
    steps: [
      ask('lesson.endgame.blocked', '', '', ['B11', 'J', 'K2'], 2),
      { text: 'lesson.endgame.finish', table: 'R3.R4.R5.R6,K8.R8.B8.O8', rack: 'K6.B6.O9.O10', goal: 'empty-rack' },
    ],
  },
];

const CONFIG: GameConfig = { openingPoints: 30, turnSeconds: null, timeoutDraw: 1 };
const SEATS: Seat[] = [{ kind: 'human', name: '' }, { kind: 'human', name: '' }];
const THEIR_TILES = 14;
const TILES = 106;

const kindFrom = (name: string): TileKind => (name === 'J' ? JOKER_KIND : kindOf(tileId(name[0] as Color, Number(name.slice(1)))));
const choiceFrom = (choice: string | boolean): PuzzleChoice =>
  (typeof choice === 'boolean' ? { type: 'boolean', value: choice } : { type: 'tile', kind: kindFrom(choice) });

/** L'étape sous la forme d'un exercice, avec la solution trouvée par le moteur. */
export async function solve(core: CoreApi, engine: Pick<EngineApi, 'bestPlay'>, step: Step): Promise<Puzzle> {
  const { table, rack, goal: type, target } = step;
  const count = (text: string) => (text ? text.split(/[.,]/).length : 0);
  const pool = TILES - count(table) - count(rack) - THEIR_TILES;
  const isOpening = type === 'opening-at-least';
  const position = core.parsePosition(`v1/${table || '-'}/${rack || '-'};?${THEIR_TILES}/${pool}/0/${isOpening ? '01' : '11'}`);
  const isQuestion = type === 'choice';
  const goal: PuzzleGoal = isQuestion ? { type, choices: step.choices!.map(choiceFrom), accepted: [step.right!] }
    : type === 'play-at-least' ? { type, tiles: target as number }
    : isOpening ? { type, points: target as number }
    : type === 'empty-rack' ? { type }
    : { type: 'replay-joker', joker: position.table.flatMap(({ tiles }) => tiles).find((tile) => kindOf(tile) === JOKER_KIND)! };
  const best = isQuestion ? null : await engine.bestPlay(core.viewFor(core.gameFromPosition(position, SEATS, CONFIG, step.text), 0, []));
  return { version: 1, id: step.text, kind: isQuestion ? 'odds' : 'max-play', themes: [], rating: 0, position, goal, solution: best ? [best] : [] };
}

const FOLLOW_UP: Record<LessonId, { themes: PuzzleTheme[]; kinds?: Puzzle['kind'][] }> = {
  basics: { themes: ['basics', 'opening'], kinds: ['valid-set', 'opening', 'max-play', 'finish'] },
  moves: { themes: ['extend', 'split-run', 'steal-group'] },
  advanced: { themes: ['chain', 'joker'], kinds: ['free-joker', 'max-play', 'place-tile', 'finish'] },
  strategy: { themes: ['strategy'] },
  reading: { themes: ['counting'] },
  endgame: { themes: ['endgame'] },
};
const FOLLOW_UP_COUNT = 5;

/** Des exercices faciles sur ce que l'on vient d'apprendre, du plus simple au plus dur. */
export function exercisesOf(pack: readonly Puzzle[], id: LessonId, random: () => number): Puzzle[] {
  const { themes, kinds } = FOLLOW_UP[id];
  const about = pack.filter((puzzle) => themes.includes(puzzle.themes[0]!) && (!kinds || kinds.includes(puzzle.kind)));
  const chosen: Puzzle[] = [];
  while (chosen.length < FOLLOW_UP_COUNT) {
    const others = about.filter((puzzle) => !chosen.includes(puzzle));
    chosen.push(pickPuzzle(others, { rating: 0, past: [], now: 0 }, random));
  }
  return chosen.sort((a, b) => a.rating - b.rating);
}
