// Les étoiles d'une victoire contre des bots. L'ascension et le tournoi ont leurs propres récompenses.
import type { GameResult } from '@rumikube/bridge';
import { ME, isSolo, starsOf, type Match } from '../game/match';
import { isAscent } from './ascent';
import { isTournament } from './tournament';

export const starsWon = (match: Match, { ranks }: GameResult): 1 | 2 | 3 | null =>
  ranks[ME] === 1 && isSolo(match.record) && !isAscent(match.id) && !isTournament(match.id) ? starsOf(match.setup) : null;
