import { useCallback, useEffect, useState } from 'react';
import { initCore, loadPuzzlePack, type CoreApi, type Puzzle, type PuzzleKind } from '@rumikube/bridge';
import { updatePuzzle } from '@rumikube/rating';
import { getEngine } from '../game/engine';
import { useCountdown } from '../game/useCountdown';
import { hrefOf, useParams } from '../router';
import { storage, type Training } from '../storage/storage';
import { TEST_COUNT, dailyProgress, dailyPuzzles, pickPuzzle, testLevel, testPuzzle, DAILY_COUNT, type Past, type Player } from '../training/adapt';
import { LIVES, KINDS, MODES, RACE_SECONDS, isRunOver, type Mode, type Run } from '../training/training';
import { PuzzleBoard, type Answer } from '../training/PuzzleBoard';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { signed } from '../ui/signed';
import { useText } from '../useText';
import './Training.css';

/** Au choix, les fautes d'une partie, la séance du jour ou le test de niveau. */
type SeriesKind = 'free' | 'mistakes' | 'daily' | 'test';
interface Loaded { core: CoreApi; puzzles: Puzzle[]; profileId: string | null; training: Training }

const NEW_PLAYER: Training = { rating: { rating: 1000, games: 0 }, past: [] };
const playerOf = ({ rating, past }: Training): Player => ({ rating: rating.rating, past, now: Date.now() });
/** En course, le temps de voir le résultat avant la suite. */
const RACE_PAUSE = { right: 700, wrong: 1400 };

/** Les fautes d'une partie si `gameId` est donné, le reste de la séance du jour, ou tout le lot. */
async function load(series: SeriesKind, gameId: string | null): Promise<Loaded> {
  const profile = await storage.ensureProfile().catch(() => null); // stockage refusé : on s'entraîne quand même
  const [core, training] = await Promise.all([initCore(), profile ? storage.training(profile.id).catch(() => NEW_PLAYER) : NEW_PLAYER]);
  const base = { core, profileId: profile?.id ?? null, training };
  if (gameId === null) {
    const kept = profile && series !== 'test' ? await storage.keptPuzzles(profile.id).catch(() => []) : [];
    const pack = [...await loadPuzzlePack(), ...kept];
    return { ...base, puzzles: series === 'daily' ? dailyPuzzles(pack, playerOf(training), Math.random) : pack };
  }
  const [game, review] = await Promise.all([storage.game(gameId), storage.review(gameId)]);
  return { ...base, puzzles: game && review ? await (await getEngine()).puzzlesFromReview(game.record, review) : [] };
}

export function Exercise() {
  const params = useParams();
  return <Loading key={params.toString()} params={params} />;
}

function Loading({ params }: { params: URLSearchParams }) {
  const text = useText();
  const gameId = params.get('partie');
  const kind = KINDS.find((other) => other === params.get('type'));
  const session = params.get('seance');
  const series: SeriesKind = gameId !== null ? 'mistakes' : session === 'jour' ? 'daily' : session === 'test' ? 'test' : 'free';
  const mode = series === 'free' ? MODES.find((other) => other === params.get('mode')) ?? 'normal' : 'normal';
  const [loaded, setLoaded] = useState<Loaded | 'failed' | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let mounted = true;
    load(series, gameId).then((found) => mounted && setLoaded(found), (error: unknown) => {
      console.error(error);
      if (mounted) setLoaded('failed');
    });
    return () => { mounted = false; };
  }, [series, gameId, round]);

  if (loaded === null) return null;
  if (loaded !== 'failed' && loaded.puzzles.length === 0 && series === 'daily') return <Score title={text('training.daily.done')} />;
  if (loaded === 'failed' || loaded.puzzles.length === 0) {
    return (
      <main className="page">
        <PageHeader title={text('training.title')} back="training" />
        <p>{text(loaded === 'failed' ? 'training.failed' : 'training.noMistakes')}</p>
      </main>
    );
  }
  const again = () => { setLoaded(null); setRound(round + 1); };
  return <Series key={round} {...loaded} series={series} kind={kind} mode={mode} onAgain={again} />;
}

/** La fin d'une série. */
function Score({ title, onAgain }: { title: string; onAgain?: () => void }) {
  const text = useText();
  return (
    <main className="page score">
      <PageHeader title={title} back="training" />
      {onAgain
        ? <button type="button" className="button" onClick={onAgain}>{text('puzzle.again')}</button>
        : <a className="button" href={hrefOf('training')}>{text('training.title')}</a>}
    </main>
  );
}

interface SeriesProps extends Loaded { series: SeriesKind; kind: PuzzleKind | undefined; mode: Mode; onAgain: () => void }

function Series({ core, puzzles, profileId, training, series, kind, mode, onAgain }: SeriesProps) {
  const text = useText();
  const isList = series === 'mistakes' || series === 'daily';
  const [{ rating, past }, setTraining] = useState(training);
  const [asked, setAsked] = useState<Puzzle[]>([]);
  const pick = (index: number) =>
    isList ? puzzles[index]!
      : series === 'test' ? testPuzzle(puzzles, asked, testLevel(past.slice(0, asked.length)), Math.random)
      : pickPuzzle(puzzles, { ...playerOf({ rating, past }), kind }, Math.random);
  const [current, setCurrent] = useState(() => ({ puzzle: pick(0), index: 0 }));
  /** Une séance du jour commencée plus tôt reprend où elle en était. */
  const [before] = useState(() => (series === 'daily' ? dailyProgress(training.past, Date.now()) : { done: 0, solved: 0 }));
  const count = series === 'test' ? TEST_COUNT : isList ? puzzles.length : null;
  const [run, setRun] = useState<Run>({ mode, solved: before.solved, failed: 0 });
  const [answered, setAnswered] = useState<{ correct: boolean; gain: number | null } | null>(null);
  const [isOver, setOver] = useState(false);
  const left = useCountdown(mode === 'race' && !isOver ? RACE_SECONDS : null, '', () => setOver(true));
  const { puzzle, index } = current;

  const onAnswer = useCallback(({ correct, aids }: Answer) => {
    const attempt: Past = {
      puzzleId: puzzle.id, kind: puzzle.kind, themes: puzzle.themes, rating: puzzle.rating, correct, hints: aids, at: Date.now(),
      mode: series === 'test' ? 'test' : mode, ...(series === 'daily' && { isDaily: true }),
    };
    const all = [attempt, ...past];
    const next = series === 'test' ? { rating: testLevel(all.slice(0, asked.length + 1)), games: asked.length + 1 }
      : mode === 'normal' ? updatePuzzle(rating, puzzle.rating, correct, aids) : rating;
    setTraining({ rating: next, past: all });
    setAsked([...asked, puzzle]);
    setRun((now) => ({ ...now, solved: now.solved + (correct ? 1 : 0), failed: now.failed + (correct ? 0 : 1) }));
    setAnswered({ correct, gain: mode === 'normal' && series !== 'test' ? Math.round(next.rating) - Math.round(rating.rating) : null });
    if (profileId) {
      storage.saveAttempt(profileId, attempt, next, series === 'mistakes' ? puzzle : undefined).catch(console.warn);
    }
  }, [puzzle, rating, past, asked, series, mode, profileId]);

  const onNext = () => {
    if (isRunOver(run, 0) || index + 1 === count) return setOver(true);
    setAnswered(null);
    setCurrent({ puzzle: pick(index + 1), index: index + 1 });
  };

  useEffect(() => {
    if (mode !== 'race' || !answered || isOver) return;
    const timer = setTimeout(onNext, answered.correct ? RACE_PAUSE.right : RACE_PAUSE.wrong);
    return () => clearTimeout(timer);
  }, [mode, answered, isOver]);

  if (isOver) {
    const title = series === 'test' ? `${text('training.rating')} : ${Math.round(rating.rating)}`
      : text(run.solved === 1 ? 'puzzle.score.one' : 'puzzle.score.many', { count: run.solved });
    return series === 'test' || series === 'daily' ? <Score title={title} /> : <Score title={title} onAgain={onAgain} />;
  }

  const lives = LIVES - run.failed;
  return (
    <main>
      <h1 className="sr-only" tabIndex={-1}>{text(`puzzle.kind.${puzzle.kind}`)}</h1>
      <PuzzleBoard
        key={index}
        core={core}
        puzzle={puzzle}
        onAnswer={onAnswer}
        onNext={mode === 'race' ? undefined : onNext}
        gain={answered?.gain ? signed(answered.gain) : null}
        menu={<a className="round" href={hrefOf('training')} aria-label={text('training.title')} title={text('training.title')}><Icon name="back" /></a>}
        clock={left !== null ? (
          <span className="clock" role="timer" data-short={left <= 10 || undefined}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
        ) : mode === 'survival' ? (
          <span className="lives" role="img" aria-label={text('puzzle.lives', { count: lives })}>
            {Array.from({ length: LIVES }, (_, i) => <span key={i} data-lost={i >= lives || undefined}><Icon name="heart" /></span>)}
          </span>
        ) : count ? <span className="clock">{before.done + index + 1}/{series === 'daily' ? DAILY_COUNT : count}</span> : null}
      />
    </main>
  );
}
