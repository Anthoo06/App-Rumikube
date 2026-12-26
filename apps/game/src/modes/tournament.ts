// Le tournoi : huit ou seize participants, trois ou quatre tours en duel. Tout se retrouve depuis son identifiant et mes parties gardées.
import type { CoreApi } from '@rumikube/bridge';
import { DEFAULT_RULES, startMatch, type Match } from '../game/match';
import { MAX_LEVEL } from '../game/setup';
import type { SavedGame } from '../storage/storage';

export const TOURNAMENT_NAMES = ['Léo', 'Mia', 'Noé', 'Zoé', 'Tom', 'Ana', 'Max', 'Eva', 'Hugo', 'Lina', 'Sam', 'Jade', 'Paul', 'Iris', 'Luc'];
const ID = /^(tournoi(?:16)?-\d+-.+)-(\d)$/;
export type Size = 8 | 16;

/** `level` : null pour moi. */
export interface Player { name: string; level: number | null }
export interface Bracket {
  /** Les participants de chaque tour, dans l'ordre du tableau ; le dernier tour n'a que le vainqueur. */
  rounds: Player[][];
  /** Celui que je dois battre maintenant. */
  opponent: Player | null;
}

export const newTournament = (level: number, seed: string = crypto.randomUUID(), size: Size = 8): string => `tournoi${size === 16 ? 16 : ''}-${level}-${seed}`;
export const sizeOf = (id: string): Size => (id.startsWith('tournoi16-') ? 16 : 8);
export const isTournament = (matchId: string): boolean => ID.test(matchId);

/** Entre 0 et 1, toujours pareil pour le même texte. */
function chance(text: string): number {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39);
  return ((hash ^ (hash >>> 15)) >>> 0) / 2 ** 32;
}

/** `results` : mes tours déjà joués, gagnés ou non. */
export function bracketOf(id: string, eloOfLevel: (level: number) => number, results: readonly boolean[]): Bracket {
  const base = Number(id.split('-')[1]);
  const size = sizeOf(id);
  // De trois niveaux sous le mien à trois au-dessus.
  const levels = Array.from({ length: size - 1 }, (_, i) => i + 1 - size / 2)
    .map((step) => ({ level: Math.min(MAX_LEVEL, Math.max(0, base + (size === 16 ? Math.trunc(step / 2) : step))), order: chance(`${id}:place:${step}`) }))
    .sort((a, b) => a.order - b.order);
  const rounds: Player[][] = [[{ name: '', level: null }, ...levels.map(({ level }, i) => ({ name: TOURNAMENT_NAMES[i]!, level }))]];

  for (let round = 0; round < Math.log2(size); round++) {
    const players = rounds[round]!;
    // Les autres matchs du tour se jouent en même temps que le mien.
    if (players[0]!.level === null && results[round] === undefined) return { rounds, opponent: players[1]! };
    rounds.push(Array.from({ length: players.length / 2 }, (_, pair) => {
      const [a, b] = [players[pair * 2]!, players[pair * 2 + 1]!];
      if (a.level === null) return results[round] ? a : b;
      const expected = 1 / (1 + 10 ** ((eloOfLevel(b.level!) - eloOfLevel(a.level)) / 400));
      return chance(`${id}:${round}:${pair}`) < expected ? a : b;
    }));
  }
  return { rounds, opponent: null };
}

/** `current` : la partie ouverte, pour un tournoi dont aucun tour n'est fini. */
export function latestTournament(games: readonly Pick<SavedGame, 'matchId' | 'won' | 'finishedAt'>[], current: string | undefined): { id: string; results: boolean[] } | null {
  const played = games.filter(({ matchId }) => isTournament(matchId)).sort((a, b) => a.finishedAt - b.finishedAt);
  const last = current && isTournament(current) ? current : played.at(-1)?.matchId;
  if (!last) return null;
  const id = ID.exec(last)![1]!;
  const results: boolean[] = [];
  for (const { matchId, won } of played) {
    const [, tournament, round] = ID.exec(matchId)!;
    if (tournament === id) results[Number(round) - 1] = won === 1;
  }
  return { id, results };
}

/** `round` : à partir de 1. */
export const tournamentMatch = (core: CoreApi, id: string, round: number, { name, level }: Player, playerName: string): Match =>
  startMatch(core, { ...DEFAULT_RULES, bots: [{ name, level: level!, persona: 'balanced' }], format: 'one', hints: false, undo: false }, playerName, `${id}-${round}`);

export function nearestLevel(rating: number, eloOfLevel: (level: number) => number): number {
  let best = 0;
  for (let level = 1; level <= MAX_LEVEL; level++) if (Math.abs(eloOfLevel(level) - rating) < Math.abs(eloOfLevel(best) - rating)) best = level;
  return best;
}
