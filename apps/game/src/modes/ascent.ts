// L'ascension : battre les niveaux l'un après l'autre. Où l'on en est se relit dans les parties gardées.
import type { CoreApi } from '@rumikube/bridge';
import { DEFAULT_RULES, startMatch, type Match } from '../game/match';
import { MAX_LEVEL } from '../game/setup';
import type { SavedGame } from '../storage/storage';

/** Victoires pour monter, défaites pour recommencer la série : la meilleure de trois manches. */
export const ROUNDS_TO_WIN = 2;
const ID = /^ascension-(\d+)-/;

/** `level` : le niveau à battre, ou un de plus que le dernier quand tout est gagné. */
export interface Ascent { level: number; won: number; lost: number }

export const isAscent = (matchId: string): boolean => ID.test(matchId);

export function ascentOf(games: readonly Pick<SavedGame, 'matchId' | 'won' | 'finishedAt'>[]): Ascent {
  let now: Ascent = { level: 0, won: 0, lost: 0 };
  for (const { matchId, won } of [...games].sort((a, b) => a.finishedAt - b.finishedAt)) {
    if (Number(ID.exec(matchId)?.[1] ?? NaN) !== now.level) continue;
    now = won ? { ...now, won: now.won + 1 } : { ...now, lost: now.lost + 1 };
    if (now.won === ROUNDS_TO_WIN) now = { level: now.level + 1, won: 0, lost: 0 };
    if (now.lost === ROUNDS_TO_WIN) now = { ...now, won: 0, lost: 0 };
  }
  return now;
}

export const ascentMatch = (core: CoreApi, level: number, playerName: string): Match =>
  startMatch(core, { ...DEFAULT_RULES, bots: [{ level: Math.min(level, MAX_LEVEL), persona: 'balanced' }], format: 'one', hints: false, undo: false },
    playerName, `ascension-${level}-${crypto.randomUUID()}`);
