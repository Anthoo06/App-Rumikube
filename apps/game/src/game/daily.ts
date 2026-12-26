// Le défi du jour : une seule donne par date, la même pour tout le monde.
import type { CoreApi } from '@rumikube/bridge';
import { DEFAULT_RULES, startMatch, type Match } from './match';

/** Du dimanche au samedi, comme `getDay`. */
const LEVELS = [15, 3, 5, 7, 9, 11, 13];

export interface Daily {
  id: string;
  level: number;
  start: (core: CoreApi, playerName: string) => Match;
}

export function dailyOf(date: Date, profileId: string): Daily {
  const day = `defi-${date.toLocaleDateString('sv')}`; // defi-2026-12-26
  const id = `${day}-${profileId}`;
  const level = LEVELS[date.getDay()]!;
  const bots = [{ level, persona: 'balanced' as const }, { level, persona: 'balanced' as const }];
  return { id, level, start: (core, playerName) => startMatch(core, { ...DEFAULT_RULES, bots, format: 'one' }, playerName, id, day) };
}
