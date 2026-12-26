// Déroulement d'une série. Le choix des exercices est dans adapt.ts.
import type { MoveStep, Puzzle, PuzzleKind, PuzzleTheme, TableSet, TileId } from '@rumikube/bridge';

export const MODES = ['normal', 'race', 'survival', 'zen'] as const;
export type Mode = (typeof MODES)[number];

export const KINDS: readonly PuzzleKind[] = [
  'valid-set', 'opening', 'max-play', 'place-tile', 'free-joker', 'finish', 'repair', 'best-move', 'odds', 'memory', 'endgame',
];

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
