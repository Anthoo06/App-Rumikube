// Ce que l'historique dit du joueur : niveau par thème, erreurs à revoir, séance du jour, test de niveau.
import type { Puzzle, PuzzleKind, PuzzleTheme } from '@rumikube/bridge';
import type { Mode } from './training';

/** Un exercice déjà fait. */
export interface Past {
  puzzleId: string;
  kind: PuzzleKind;
  themes: PuzzleTheme[];
  correct: boolean;
  /** Nombre d'aides demandées. */
  hints: number;
  mode: Mode | 'test';
  at: number;
  /** Cote de l'exercice ; absente des plus anciens. */
  rating?: number;
  /** Fait pendant la séance du jour. */
  isDaily?: boolean;
}

export type Random = () => number;
const oneOf = <T>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length)]!;

const DAY = 24 * 60 * 60 * 1000;
const startOfDay = (now: number): number => new Date(now).setHours(0, 0, 0, 0);

// Niveau

interface Result { rating: number; score: number }
const scoreOf = ({ correct, hints }: Pick<Past, 'correct' | 'hints'>): number => (correct ? 1 - 0.25 * hints : 0);

/** Le niveau le plus vraisemblable après ces résultats, en partant de `center`, plus ou moins `spread`. */
export function estimate(center: number, spread: number, results: readonly Result[]): number {
  const slope = Math.LN10 / 400;
  let level = center;
  for (let i = 0; i < 30; i++) {
    let pull = (center - level) / spread ** 2;
    let stiffness = 1 / spread ** 2;
    for (const { rating, score } of results) {
      const expected = 1 / (1 + 10 ** ((rating - level) / 400));
      pull += slope * (score - expected);
      stiffness += slope ** 2 * expected * (1 - expected);
    }
    level += Math.max(-200, Math.min(200, pull / stiffness));
  }
  return level;
}

const THEME_MEMORY = 30;
const THEME_SPREAD = 120;
/** Moins d'essais ou moins d'écart que cela ne prouve rien. */
const WEAK = { attempts: 4, gap: -25 };

/** Écart entre mon niveau et celui de chaque thème déjà travaillé. `past` va du plus récent au plus ancien. */
export function themeGaps(level: number, past: readonly Past[]): Map<PuzzleTheme, { gap: number; attempts: number }> {
  const results = new Map<PuzzleTheme, Result[]>();
  for (const attempt of past) {
    if (attempt.mode !== 'normal' || attempt.rating === undefined) continue;
    for (const theme of attempt.themes) {
      const known = results.get(theme) ?? [];
      if (known.length < THEME_MEMORY) known.push({ rating: attempt.rating, score: scoreOf(attempt) });
      results.set(theme, known);
    }
  }
  return new Map([...results].map(([theme, list]) => [theme, { gap: estimate(level, THEME_SPREAD, list) - level, attempts: list.length }]));
}

export function weakestTheme(gaps: ReturnType<typeof themeGaps>): PuzzleTheme | undefined {
  const weak = [...gaps].filter(([, { gap, attempts }]) => attempts >= WEAK.attempts && gap <= WEAK.gap);
  return weak.sort(([, a], [, b]) => a.gap - b.gap)[0]?.[0];
}

// Répétition espacée

/** Jours avant de revoir un exercice raté, puis après chaque réussite. */
const REVIEW_DAYS = [1, 3, 7, 21];

/** Les exercices ratés pas encore acquis, avec leur date de retour, du plus pressé au moins pressé. */
export function reviews(past: readonly Past[]): { puzzleId: string; due: number }[] {
  const pending = new Map<string, { step: number; due: number }>();
  for (const { puzzleId, correct, mode, at } of [...past].reverse()) {
    // En course, on se trompe par hâte.
    if (mode === 'race') continue;
    const known = pending.get(puzzleId);
    if (!correct) {
      pending.set(puzzleId, { step: 0, due: at + REVIEW_DAYS[0]! * DAY });
    } else if (known && at >= known.due) {
      const step = known.step + 1;
      if (step === REVIEW_DAYS.length) pending.delete(puzzleId);
      else pending.set(puzzleId, { step, due: at + REVIEW_DAYS[step]! * DAY });
    }
  }
  return [...pending].map(([puzzleId, { due }]) => ({ puzzleId, due })).sort((a, b) => a.due - b.due);
}

// Choix

/** Un exercice de cet écart sous mon niveau se réussit trois fois sur quatre. */
const EASIER = 400 * Math.log10(3);
/** On tire parmi les plus proches, pour varier. */
const CLOSEST = 12;
/** Assez pour ne pas revoir un exercice trop tôt : le lot en compte 1 000. */
const RECENT = 300;
const REVIEW_SHARE = 0.25;
const WEAK_SHARE = 0.3;

export interface Player { rating: number; past: readonly Past[]; now: number }

function closest(pool: readonly Puzzle[], level: number, gaps: ReturnType<typeof themeGaps>, random: Random): Puzzle | undefined {
  const distance = (puzzle: Puzzle): number => {
    const gap = puzzle.themes.reduce((sum, theme) => sum + (gaps.get(theme)?.gap ?? 0), 0) / Math.max(1, puzzle.themes.length);
    return Math.abs(puzzle.rating - (level + gap - EASIER));
  };
  const nearest = pool.map((puzzle) => ({ puzzle, far: distance(puzzle) })).sort((a, b) => a.far - b.far).slice(0, CLOSEST);
  return nearest.length > 0 ? oneOf(nearest, random).puzzle : undefined;
}

/** Vise trois réussites sur quatre. Les erreurs à revoir et le thème faible reviennent plus souvent. */
export function pickPuzzle(pack: readonly Puzzle[], { rating, past, now, kind }: Player & { kind?: PuzzleKind | undefined }, random: Random): Puzzle {
  const all = kind ? pack.filter((puzzle) => puzzle.kind === kind) : pack;
  const late = new Set(reviews(past).filter(({ due }) => due <= now).map(({ puzzleId }) => puzzleId));
  const toReview = all.filter(({ id }) => late.has(id));
  if (toReview.length > 0 && random() < REVIEW_SHARE) return oneOf(toReview, random);

  const done = new Set(past.slice(0, RECENT).map(({ puzzleId }) => puzzleId));
  const fresh = all.filter(({ id }) => !done.has(id));
  // Tout a été fait : on recommence, sauf par le dernier.
  const pool = fresh.length > 0 ? fresh : all.filter(({ id }) => id !== past[0]?.puzzleId);
  const gaps = themeGaps(rating, past);
  const weak = kind ? undefined : weakestTheme(gaps);
  const chosen = weak && random() < WEAK_SHARE ? pool.filter(({ themes }) => themes.includes(weak)) : [];
  return closest(chosen.length > 0 ? chosen : pool, rating, gaps, random)!;
}

// Séance du jour

/** Trois erreurs, quatre exercices du thème faible, trois variés. */
const DAILY = ['varied', 'weak', 'mistake', 'weak', 'varied', 'mistake', 'weak', 'varied', 'weak', 'mistake'] as const;
export const DAILY_COUNT = DAILY.length;

/** Ce qui est déjà fait de la séance d'aujourd'hui. */
export function dailyProgress(past: readonly Past[], now: number): { done: number; solved: number } {
  const today = past.filter(({ isDaily, at }) => isDaily && at >= startOfDay(now));
  return { done: Math.min(DAILY_COUNT, today.length), solved: today.filter(({ correct }) => correct).length };
}

/** Le reste de la séance d'aujourd'hui. */
export function dailyPuzzles(pack: readonly Puzzle[], { rating, past, now }: Player, random: Random): Puzzle[] {
  const byId = new Map(pack.map((puzzle) => [puzzle.id, puzzle]));
  const today = new Set(past.filter(({ at }) => at >= startOfDay(now)).map(({ puzzleId }) => puzzleId));
  const mistakes = reviews(past).flatMap(({ puzzleId }) => byId.get(puzzleId) ?? []).filter(({ id }) => !today.has(id));
  const gaps = themeGaps(rating, past);
  const weak = weakestTheme(gaps);
  const done = new Set(past.slice(0, RECENT).map(({ puzzleId }) => puzzleId));
  const chosen: Puzzle[] = [];
  for (const slot of DAILY.slice(dailyProgress(past, now).done)) {
    const free = pack.filter((puzzle) => !done.has(puzzle.id) && !chosen.includes(puzzle));
    const kinds = new Set(chosen.map(({ kind }) => kind));
    const mistake = slot === 'mistake' ? mistakes.find((puzzle) => !chosen.includes(puzzle)) : undefined;
    const inTheme = slot === 'weak' && weak ? free.filter(({ themes }) => themes.includes(weak)) : [];
    const varied = free.filter(({ kind }) => !kinds.has(kind));
    const puzzle = mistake ?? closest([inTheme, varied, free, pack].find((pool) => pool.length > 0)!, rating, gaps, random);
    if (puzzle) chosen.push(puzzle);
  }
  return chosen;
}

// Test de niveau

export const TEST_COUNT = 10;
const TEST_START = { center: 1000, spread: 400 };
/** Trop longs pour un test. */
const NOT_IN_TEST: readonly PuzzleKind[] = ['memory', 'endgame'];

/** Le niveau d'après les réponses du test. */
export const testLevel = (answers: readonly Pick<Past, 'rating' | 'correct' | 'hints'>[]): number =>
  estimate(TEST_START.center, TEST_START.spread, answers.map((answer) => ({ rating: answer.rating!, score: scoreOf(answer) })));

/** Une question à une chance sur deux : c'est elle qui en apprend le plus. Les types changent. */
export function testPuzzle(pack: readonly Puzzle[], asked: readonly Puzzle[], level: number, random: Random): Puzzle {
  const last = new Set(asked.slice(-3).map(({ kind }) => kind));
  const pool = pack.filter((puzzle) => !NOT_IN_TEST.includes(puzzle.kind) && !last.has(puzzle.kind) && !asked.includes(puzzle));
  return oneOf(pool.sort((a, b) => Math.abs(a.rating - level) - Math.abs(b.rating - level)).slice(0, 6), random);
}
