// Choix d'un exercice et déroulement d'une série.
import type { MoveStep, Puzzle, PuzzleKind, PuzzleTheme, TableSet, TileId } from '@rumikube/bridge';

export const MODES = ['normal', 'race', 'survival', 'zen'] as const;
export type Mode = (typeof MODES)[number];

export const KINDS: readonly PuzzleKind[] = [
  'valid-set', 'opening', 'max-play', 'place-tile', 'free-joker', 'finish', 'repair', 'best-move', 'odds', 'memory', 'endgame',
];

/** Un exercice de cet écart sous mon niveau se réussit trois fois sur quatre. */
const EASIER = 400 * Math.log10(3);
/** On tire parmi les plus proches, pour varier. */
const CLOSEST = 12;

interface Wanted { rating: number; recent: readonly string[]; kind?: PuzzleKind | undefined }

export function pickPuzzle(pack: readonly Puzzle[], { rating, recent, kind }: Wanted, random: () => number): Puzzle {
  const all = kind ? pack.filter((puzzle) => puzzle.kind === kind) : pack;
  const done = new Set(recent);
  const fresh = all.filter(({ id }) => !done.has(id));
  // Tout a été fait : on recommence, sauf par le dernier.
  const pool = fresh.length > 0 ? fresh : all.filter(({ id }) => id !== recent[0]);
  const distance = (puzzle: Puzzle) => Math.abs(puzzle.rating - (rating - EASIER));
  const closest = [...pool].sort((a, b) => distance(a) - distance(b)).slice(0, CLOSEST);
  return closest[Math.floor(random() * closest.length)]!;
}

export const RACE_SECONDS = 180;
export const LIVES = 3;

export interface Run { mode: Mode; solved: number; failed: number }

export const isRunOver = ({ mode, failed }: Run, elapsedMs: number): boolean =>
  mode === 'race' ? elapsedMs >= RACE_SECONDS * 1000 : mode === 'survival' && failed >= LIVES;

export type Aid = { theme: PuzzleTheme } | { tile: TileId } | { steps: MoveStep[] };

/** De la plus légère à la plus forte. Chacune réduit le gain. Aucune pour une question à choix ou une finale. */
export function aidsOf({ goal, solution, themes }: Puzzle): Aid[] {
  const [move] = solution;
  if (goal.type === 'choice' || goal.type === 'win-endgame' || move?.type !== 'play' || move.steps.length === 0) return [];
  const [step] = move.steps;
  return [...themes.slice(0, 1).map((theme) => ({ theme })), { tile: step!.tiles[0]! }, { steps: [step!] }];
}

/** Les tables à regarder, puis à se rappeler. */
export const tablesToRemember = ({ history = [] }: Puzzle): { tiles: TileId[]; table: TableSet[] }[] =>
  history.flatMap((event) => (event.type === 'played' ? [{ tiles: event.tiles, table: event.table }] : []));
