import { useCallback, useEffect, useState } from 'react';
import { initCore, loadPuzzlePack, type CoreApi, type Puzzle, type PuzzleKind } from '@rumikube/bridge';
import { updatePuzzle } from '@rumikube/rating';
import { getEngine } from '../game/engine';
import { useCountdown } from '../game/useCountdown';
import { hrefOf, useParams } from '../router';
import { storage, type Training } from '../storage/storage';
import { LIVES, KINDS, MODES, RACE_SECONDS, isRunOver, pickPuzzle, type Mode, type Run } from '../training/training';
import { PuzzleBoard, type Answer } from '../training/PuzzleBoard';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { signed } from '../ui/signed';
import { useText } from '../useText';
import './Training.css';

interface Loaded { core: CoreApi; puzzles: Puzzle[]; profileId: string | null; training: Training }

const NEW_PLAYER: Training = { rating: { rating: 1000, games: 0 }, recent: [] };
/** En course, le temps de voir le résultat avant la suite. */
const RACE_PAUSE = { right: 700, wrong: 1400 };

/** Les fautes d'une partie si `gameId` est donné, sinon le lot livré. */
async function load(gameId: string | null): Promise<Loaded> {
  const profile = await storage.ensureProfile().catch(() => null); // stockage refusé : on s'entraîne quand même
  const [core, training] = await Promise.all([initCore(), profile ? storage.training(profile.id).catch(() => NEW_PLAYER) : NEW_PLAYER]);
  const base = { core, profileId: profile?.id ?? null, training };
  if (gameId === null) return { ...base, puzzles: await loadPuzzlePack() };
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
  const mode = gameId === null ? MODES.find((other) => other === params.get('mode')) ?? 'normal' : 'normal';
  const [loaded, setLoaded] = useState<Loaded | 'failed' | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let mounted = true;
    load(gameId).then((found) => mounted && setLoaded(found), (error: unknown) => {
      console.error(error);
      if (mounted) setLoaded('failed');
    });
    return () => { mounted = false; };
  }, [gameId, round]);

  if (loaded === null) return null;
  if (loaded === 'failed' || loaded.puzzles.length === 0) {
    return (
      <main className="page">
        <PageHeader title={text('training.title')} back="training" />
        <p>{text(loaded === 'failed' ? 'training.failed' : 'training.noMistakes')}</p>
      </main>
    );
  }
  const again = () => { setLoaded(null); setRound(round + 1); };
  return <Series key={round} {...loaded} isList={gameId !== null} kind={kind} mode={mode} onAgain={again} />;
}

interface SeriesProps extends Loaded { isList: boolean; kind: PuzzleKind | undefined; mode: Mode; onAgain: () => void }

function Series({ core, puzzles, profileId, training, isList, kind, mode, onAgain }: SeriesProps) {
  const text = useText();
  const [{ rating, recent }, setTraining] = useState(training);
  const pick = (now: Training) => pickPuzzle(puzzles, { rating: now.rating.rating, recent: now.recent, kind }, Math.random);
  const [current, setCurrent] = useState(() => ({ puzzle: isList ? puzzles[0]! : pick(training), index: 0 }));
  const [run, setRun] = useState<Run>({ mode, solved: 0, failed: 0 });
  const [answered, setAnswered] = useState<{ correct: boolean; gain: number | null } | null>(null);
  const [isOver, setOver] = useState(false);
  const left = useCountdown(mode === 'race' && !isOver ? RACE_SECONDS : null, '', () => setOver(true));
  const { puzzle, index } = current;

  const onAnswer = useCallback(({ correct, aids }: Answer) => {
    const next = mode === 'normal' ? updatePuzzle(rating, puzzle.rating, correct, aids) : rating;
    setTraining({ rating: next, recent: [puzzle.id, ...recent] });
    setRun((now) => ({ ...now, solved: now.solved + (correct ? 1 : 0), failed: now.failed + (correct ? 0 : 1) }));
    setAnswered({ correct, gain: mode === 'normal' ? Math.round(next.rating) - Math.round(rating.rating) : null });
    if (profileId) {
      const attempt = { puzzleId: puzzle.id, kind: puzzle.kind, themes: puzzle.themes, correct, hints: aids, mode };
      storage.saveAttempt(profileId, attempt, next).catch(console.warn);
    }
  }, [puzzle, rating, recent, mode, profileId]);

  const onNext = () => {
    if (isRunOver(run, 0) || (isList && index + 1 === puzzles.length)) return setOver(true);
    setAnswered(null);
    setCurrent({ puzzle: isList ? puzzles[index + 1]! : pick({ rating, recent }), index: index + 1 });
  };

  useEffect(() => {
    if (mode !== 'race' || !answered || isOver) return;
    const timer = setTimeout(onNext, answered.correct ? RACE_PAUSE.right : RACE_PAUSE.wrong);
    return () => clearTimeout(timer);
  }, [mode, answered, isOver]);

  if (isOver) {
    return (
      <main className="page score">
        <PageHeader title={text(run.solved === 1 ? 'puzzle.score.one' : 'puzzle.score.many', { count: run.solved })} back="training" />
        <button type="button" className="button" onClick={onAgain}>{text('puzzle.again')}</button>
      </main>
    );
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
        ) : isList ? <span className="clock">{index + 1}/{puzzles.length}</span> : null}
      />
    </main>
  );
}
