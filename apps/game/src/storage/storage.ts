// Ce que l'application garde sur l'appareil. Les réglages sont dans localStorage : voir settings.ts.
import { Dexie, type Table } from 'dexie';
import type { CoreApi, GameRecord, GameResult, GameReview, Puzzle } from '@rumikube/bridge';
import { INITIAL_RATING, type RatingState } from '@rumikube/rating';
import { ME, isMatchOver, type Match, type MatchFormat } from '../game/match';
import type { Past } from '../training/adapt';
import type { LessonId } from '../training/lessons';

export interface Profile {
  id: string;
  /** Vide tant que le joueur n'a pas donné de nom. */
  name: string;
  createdAt: number;
}

/** Une manche finie. */
export interface SavedGame {
  id: string;
  profileId: string;
  matchId: string;
  /** Numéro de la manche, à partir de 1. */
  round: number;
  format: MatchFormat;
  finishedAt: number;
  record: GameRecord;
  result: GameResult;
  assisted: boolean;
  /** Un booléen ne s'indexe pas dans IndexedDB. */
  won: 0 | 1;
  favorite: 0 | 1;
}

export type Attempt = Omit<Past, 'at'>;

export interface Training {
  rating: RatingState;
  /** Les derniers exercices faits, du plus récent au plus ancien. */
  past: Past[];
}

export interface PastAttempt extends Past {
  /** Mon Elo d'exercices après celui-ci. Absent des plus anciens. */
  after?: number;
}

/** De quoi recalculer l'Elo et les statistiques. Du plus ancien au plus récent. */
export interface Progress { games: SavedGame[]; reviews: SavedReview[]; attempts: PastAttempt[]; puzzles: RatingState }

export type GameFilter = 'all' | 'won' | 'lost' | 'favorite';

// Une donnée abîmée ne doit jamais empêcher l'application de s'ouvrir.
const isRecord = (record: GameRecord | undefined): boolean =>
  record?.version === 1 && Array.isArray(record.actions) && Array.isArray(record.initial?.seats) && Array.isArray(record.initial.racks);
const isMatch = (match: Match | undefined): match is Match =>
  match?.version === 1 && Array.isArray(match.setup?.bots) && Array.isArray(match.scores) && isRecord(match.record);
const isReview = (review: GameReview | undefined): review is GameReview => Array.isArray(review?.turns) && Array.isArray(review.winRateCurve);
const isGame = (game: SavedGame | undefined): game is SavedGame =>
  isRecord(game?.record) && Array.isArray(game?.result?.ranks) && Array.isArray(game.result.points);

/** Où attend une partie illisible. */
const asideOf = (profileId: string): string => `${profileId}:illisible`;

interface CurrentGame { profileId: string; match: Match; savedAt: number }
export interface SavedReview { id: string; review: GameReview }
interface SavedAttempt extends PastAttempt { profileId: string }
interface KeptPuzzle { profileId: string; id: string; puzzle: Puzzle }
interface PuzzleRating { profileId: string; rating: RatingState }
interface DoneLessons { profileId: string; done: LessonId[] }
interface Setting { key: 'activeProfile'; value: string }

/** Assez pour retrouver les erreurs à revoir, trois semaines plus tard. */
const PAST = 2000;

export class Storage {
  readonly #db: Dexie;
  readonly #now: () => number;
  readonly #profiles: Table<Profile, string>;
  readonly #games: Table<SavedGame, string>;
  readonly #current: Table<CurrentGame, string>;
  readonly #reviews: Table<SavedReview, string>;
  readonly #attempts: Table<SavedAttempt, number>;
  readonly #puzzleRatings: Table<PuzzleRating, string>;
  readonly #kept: Table<KeptPuzzle, [string, string]>;
  readonly #lessons: Table<DoneLessons, string>;
  readonly #settings: Table<Setting, string>;

  constructor(name = 'rumikube', now: () => number = Date.now) {
    this.#db = new Dexie(name);
    this.#now = now;
    // Ne jamais modifier une version publiée : en ajouter une, avec sa conversion.
    this.#db.version(1).stores({
      profiles: 'id, createdAt',
      games: 'id, [profileId+finishedAt], [profileId+won+finishedAt], [profileId+favorite+finishedAt]',
      currentGame: 'profileId',
      settings: 'key',
    });
    this.#db.version(2).stores({ reviews: 'id' });
    this.#db.version(3).stores({ attempts: '++id, [profileId+at]', puzzleRatings: 'profileId' });
    this.#db.version(4).stores({ lessons: 'profileId' });
    this.#db.version(5).stores({ keptPuzzles: '[profileId+id]' });
    this.#profiles = this.#db.table('profiles');
    this.#games = this.#db.table('games');
    this.#current = this.#db.table('currentGame');
    this.#reviews = this.#db.table('reviews');
    this.#attempts = this.#db.table('attempts');
    this.#puzzleRatings = this.#db.table('puzzleRatings');
    this.#kept = this.#db.table('keptPuzzles');
    this.#lessons = this.#db.table('lessons');
    this.#settings = this.#db.table('settings');
  }

  delete = (): Promise<void> => this.#db.delete();

  // Profils

  profiles = (): Promise<Profile[]> => this.#profiles.orderBy('createdAt').toArray();

  async activeProfile(): Promise<Profile | undefined> {
    const active = await this.#settings.get('activeProfile');
    return (active && await this.#profiles.get(active.value)) ?? this.#profiles.orderBy('createdAt').first();
  }

  /** Le profil actif ; crée le premier si besoin. */
  ensureProfile(): Promise<Profile> {
    return this.#db.transaction('rw', this.#profiles, this.#settings, async () => await this.activeProfile() ?? this.addProfile(''));
  }

  addProfile(name: string): Promise<Profile> {
    const profile = { id: crypto.randomUUID(), name: name.trim(), createdAt: this.#now() };
    return this.#db.transaction('rw', this.#profiles, this.#settings, async () => {
      await this.#profiles.add(profile);
      await this.selectProfile(profile.id);
      return profile;
    });
  }

  async selectProfile(id: string): Promise<void> {
    await this.#settings.put({ key: 'activeProfile', value: id });
  }

  async renameProfile(id: string, name: string): Promise<void> {
    await this.#profiles.update(id, { name: name.trim() });
  }

  /** Efface aussi ses parties et ses exercices. Le dernier profil reste. */
  deleteProfile(id: string): Promise<void> {
    return this.#db.transaction('rw', [this.#profiles, this.#games, this.#current, this.#reviews, this.#attempts, this.#puzzleRatings, this.#kept, this.#lessons], async () => {
      if (await this.#profiles.count() <= 1) return;
      await this.#profiles.delete(id);
      await this.#current.bulkDelete([id, asideOf(id)]);
      await this.#puzzleRatings.delete(id);
      await this.#lessons.delete(id);
      await this.#attemptsOf(id).delete();
      await this.#keptOf(id).delete();
      const games = this.#games.where('[profileId+finishedAt]').between([id, Dexie.minKey], [id, Dexie.maxKey]);
      await this.#reviews.bulkDelete(await games.primaryKeys());
      await games.delete();
    });
  }

  // Parties

  async currentMatch(profileId: string): Promise<Match | undefined> {
    const match = (await this.#current.get(profileId))?.match;
    return isMatch(match) ? match : undefined;
  }

  /** Garde la partie que l'on n'arrive pas à rouvrir, sans la proposer encore. */
  setAside(profileId: string): Promise<void> {
    return this.#db.transaction('rw', this.#current, async () => {
      const row = await this.#current.get(profileId);
      if (row) await this.#current.put({ ...row, profileId: asideOf(profileId) });
      await this.#current.delete(profileId);
    });
  }

  /** À appeler après chaque action. `result` : résultat de la manche si elle est finie. */
  saveMatch(profileId: string, match: Match, result: GameResult | null): Promise<void> {
    return this.#db.transaction('rw', this.#games, this.#current, async () => {
      if (result) await this.#addGame(profileId, match, result);
      if (result && isMatchOver(match)) await this.#current.delete(profileId);
      else await this.#current.put({ profileId, match, savedAt: this.#now() });
    });
  }

  /** Avant une nouvelle partie. Celle où l'on a déjà joué compte comme un abandon. */
  async abandonCurrent(core: CoreApi, profileId: string): Promise<void> {
    const match = await this.currentMatch(profileId);
    if (match) {
      const { state, history } = core.replay(match.record);
      const resigned = core.applyAction(state, { type: 'resign', player: ME });
      if (resigned.ok && history.some((event) => event.player === ME)) {
        const actions = [...match.record.actions, { type: 'resign' as const, player: ME }];
        const { result } = resigned.state;
        await this.saveMatch(profileId, { ...match, record: { ...match.record, actions }, scores: [...match.scores, result!.points] }, result);
      }
    }
    await this.#current.delete(profileId);
  }

  games(profileId: string, filter: GameFilter, limit: number): Promise<SavedGame[]> {
    const [index, prefix] = filter === 'all' ? ['[profileId+finishedAt]', [profileId]]
      : filter === 'favorite' ? ['[profileId+favorite+finishedAt]', [profileId, 1]]
      : ['[profileId+won+finishedAt]', [profileId, filter === 'won' ? 1 : 0]];
    return this.#games.where(index).between([...prefix, Dexie.minKey], [...prefix, Dexie.maxKey]).reverse().filter(isGame).limit(limit).toArray();
  }

  async game(id: string): Promise<SavedGame | undefined> {
    const game = await this.#games.get(id);
    return isGame(game) ? game : undefined;
  }

  /** Le bilan d'une manche, long à calculer. */
  async review(gameId: string): Promise<GameReview | undefined> {
    const review = (await this.#reviews.get(gameId))?.review;
    return isReview(review) ? review : undefined;
  }

  async saveReview(gameId: string, review: GameReview): Promise<void> {
    await this.#reviews.put({ id: gameId, review });
  }

  async setFavorite(gameId: string, favorite: boolean): Promise<void> {
    await this.#games.update(gameId, { favorite: favorite ? 1 : 0 });
  }

  async progress(profileId: string): Promise<Progress> {
    const games = (await this.games(profileId, 'all', Infinity)).reverse();
    const [reviews, attempts, { rating }] = await Promise.all([
      this.#reviews.bulkGet(games.map(({ id }) => id)), this.#attemptsOf(profileId).toArray(), this.training(profileId),
    ]);
    return { games, reviews: reviews.filter((row) => row !== undefined && isReview(row.review)) as SavedReview[], attempts, puzzles: rating };
  }

  // Exercices

  async training(profileId: string): Promise<Training> {
    const rating = (await this.#puzzleRatings.get(profileId))?.rating ?? { rating: INITIAL_RATING, games: 0 };
    return { rating, past: await this.#attemptsOf(profileId).reverse().limit(PAST).toArray() };
  }

  /** `puzzle` : l'exercice entier s'il n'est pas dans le lot livré, pour pouvoir le revoir. */
  saveAttempt(profileId: string, attempt: Attempt, rating: RatingState, puzzle?: Puzzle): Promise<void> {
    return this.#db.transaction('rw', this.#attempts, this.#puzzleRatings, this.#kept, async () => {
      if (puzzle) await this.#kept.put({ profileId, id: puzzle.id, puzzle });
      await this.#attempts.add({ ...attempt, profileId, at: this.#now(), after: rating.rating });
      await this.#puzzleRatings.put({ profileId, rating });
    });
  }

  /** Les exercices tirés de ses parties. */
  keptPuzzles = async (profileId: string): Promise<Puzzle[]> => (await this.#keptOf(profileId).toArray()).map(({ puzzle }) => puzzle);

  #keptOf(profileId: string) {
    return this.#kept.where('[profileId+id]').between([profileId, Dexie.minKey], [profileId, Dexie.maxKey]);
  }

  /** Les leçons finies. */
  lessons = async (profileId: string): Promise<LessonId[]> => (await this.#lessons.get(profileId))?.done ?? [];

  finishLesson(profileId: string, id: LessonId): Promise<void> {
    return this.#db.transaction('rw', this.#lessons, async () => {
      const done = await this.lessons(profileId);
      if (!done.includes(id)) await this.#lessons.put({ profileId, done: [...done, id] });
    });
  }

  #attemptsOf(profileId: string) {
    return this.#attempts.where('[profileId+at]').between([profileId, Dexie.minKey], [profileId, Dexie.maxKey]);
  }

  /** Une manche déjà enregistrée n'est pas remplacée : elle garde sa date et son favori. */
  async #addGame(profileId: string, match: Match, result: GameResult): Promise<void> {
    const round = match.scores.length;
    const id = `${match.id}:${round}`;
    if (await this.#games.get(id)) return;
    await this.#games.add({
      id, profileId, matchId: match.id, round, format: match.setup.format, finishedAt: this.#now(),
      record: match.record, result, assisted: match.assisted, won: result.ranks[ME] === 1 ? 1 : 0, favorite: 0,
    });
  }
}

export const storage = new Storage();
