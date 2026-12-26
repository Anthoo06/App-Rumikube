export interface RatingState { rating: number; games: number }

export interface RatingApi {
  /** `opponents[i]` et `ranks[i]` décrivent le même adversaire. */
  updateGame(me: RatingState, opponents: number[], myRank: number, ranks: number[]): RatingState;
  updatePuzzle(me: RatingState, puzzleRating: number, correct: boolean, hintsUsed: 0 | 1 | 2 | 3): RatingState;
}

export const INITIAL_RATING = 1000;
const PROVISIONAL_GAMES = 20;
/** Part du gain perdue à chaque aide utilisée. */
const HINT_COST = 0.25;

export const isProvisional = (state: RatingState): boolean => state.games < PROVISIONAL_GAMES;

function kFactor(state: RatingState): number {
  if (isProvisional(state)) return 40;
  return state.rating > 1800 ? 10 : 20;
}

const expectedScore = (mine: number, theirs: number): number =>
  1 / (1 + 10 ** ((theirs - mine) / 400));

function score(myRank: number, theirRank: number): number {
  if (myRank === theirRank) return 0.5;
  return myRank < theirRank ? 1 : 0;
}

/** Une partie à plusieurs compte comme une série de duels. Le résultat n'est pas arrondi. */
export const updateGame: RatingApi['updateGame'] = (me, opponents, myRank, ranks) => {
  if (opponents.length === 0 || opponents.length !== ranks.length) {
    throw new RangeError('Il faut au moins un adversaire, et un rang par adversaire.');
  }
  const surplus = ranks.reduce((sum, rank) => sum + score(myRank, rank), 0)
    - opponents.reduce((sum, rating) => sum + expectedScore(me.rating, rating), 0);
  return {
    rating: me.rating + (kFactor(me) / opponents.length) * surplus,
    games: me.games + 1,
  };
};

/** Un exercice compte comme un duel. Les aides réduisent le gain, jamais la perte. */
export const updatePuzzle: RatingApi['updatePuzzle'] = (me, puzzleRating, correct, hintsUsed) => {
  const expected = expectedScore(me.rating, puzzleRating);
  const surplus = correct ? (1 - expected) * (1 - HINT_COST * hintsUsed) : -expected;
  return { rating: me.rating + kFactor(me) * surplus, games: me.games + 1 };
};

/** Chaque titre commence à peu près à la force du bot qui porte le même nom. */
const TITLES = [
  ['novice', 0], ['amateur', 850], ['player', 1050], ['confirmed', 1300], ['expert', 1650], ['master', 1850], ['grandmaster', 2000],
] as const;
export type Title = (typeof TITLES)[number][0];

/** `next` : l'Elo du titre suivant ; `progress` : le chemin parcouru entre les deux, de 0 à 1. */
export function titleOf(rating: number): { title: Title; next: number | null; progress: number } {
  const index = Math.max(0, TITLES.filter(([, from]) => rating >= from).length - 1);
  const [title, from] = TITLES[index]!;
  const next = TITLES[index + 1]?.[1] ?? null;
  return { title, next, progress: next === null ? 1 : Math.max(0, (rating - from) / (next - from)) };
}
