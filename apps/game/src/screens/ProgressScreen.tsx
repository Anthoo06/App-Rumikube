import { useMemo, useState, type CSSProperties } from 'react';
import { INITIAL_RATING, isProvisional, titleOf, type RatingState } from '@rumikube/rating';
import { isRanked, playStats, poolOf, reviewStats, themeStats, winStats, type Pool, type Score } from '../progress/progress';
import { useElo } from '../progress/useElo';
import { GradeSign } from '../review/Grade';
import type { Progress } from '../storage/storage';
import { hrefOf } from '../router';
import { Icon } from '../ui/Icon';
import { Choice } from '../ui/Choice';
import { LineChart } from '../ui/LineChart';
import { PageHeader } from '../ui/PageHeader';
import { useCore } from '../useCore';
import { useLanguage, useText } from '../useText';
import './ProgressScreen.css';

type Board = Pool | 'puzzles';
const BOARDS: readonly Board[] = ['duo', 'group', 'puzzles'];
interface Point { at: number; rating: number }

export function ProgressScreen() {
  const text = useText();
  const found = useElo();
  const [chosen, setChosen] = useState<Board | null>(null);
  if (found === undefined) return null;
  if (found === null) {
    return (
      <main className="page">
        <PageHeader title={text('progress.title')} />
        <p role="alert">{text('storage.error')}</p>
      </main>
    );
  }
  const { progress, elo } = found;
  const lastGame = progress.games.filter(isRanked).at(-1);
  const board = chosen ?? (lastGame ? poolOf(lastGame) : 'duo');
  const points: Point[] = board === 'puzzles' ? progress.attempts.flatMap(({ at, after }) => (after === undefined ? [] : [{ at, rating: after }])) : elo[board].points;
  return (
    <main className="page progress">
      <PageHeader title={text('progress.title')}><a className="icon" href={hrefOf('achievements')} aria-label={text('achievements.title')} title={text('achievements.title')}><Icon name="medal" /></a></PageHeader>
      <Choice name="board" title={text('progress.board')} isTitleHidden value={board} options={BOARDS.map((value) => ({ value, label: text(`progress.board.${value}`) }))} onChange={setChosen} />
      <Rating key={board} now={board === 'puzzles' ? progress.puzzles : elo[board].now} points={points} />
      {board === 'puzzles' ? <PuzzleStats attempts={progress.attempts} /> : <GameStats progress={progress} pool={board} />}
    </main>
  );
}

function Rating({ now, points }: { now: RatingState; points: readonly Point[] }) {
  const text = useText();
  const language = useLanguage();
  const [chosen, setIndex] = useState<number | null>(null);
  // Le départ, puis l'Elo après chaque partie.
  const curve: (Point | { at: null; rating: number })[] = [{ at: null, rating: INITIAL_RATING }, ...points];
  const index = Math.min(chosen ?? curve.length - 1, curve.length - 1);
  const isLast = index === curve.length - 1;
  const { at, rating } = isLast ? { ...curve[index]!, rating: now.rating } : curve[index]!;
  const { title, progress } = titleOf(rating);
  const ratings = curve.map((point) => point.rating);
  const low = Math.floor(Math.min(...ratings) / 50) * 50;
  const high = Math.max(low + 100, Math.ceil(Math.max(...ratings) / 50) * 50);
  const date = at === null ? null : new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(at);
  return (
    <section className="card rating">
      <p>
        <b>{Math.round(rating)}</b>
        <span>{text(`progress.title.${title}`)}</span>
        {isLast ? isProvisional(now) ? <small>{text('progress.provisional')}</small> : null : <small>{date ?? text('progress.start')}</small>}
      </p>
      <progress max={1} value={progress} aria-label={text('progress.next')} />
      {points.length > 0 ? (
        <LineChart
          label={text('progress.curve')}
          scale={[String(high), String((low + high) / 2), String(low)]}
          values={ratings.map((value) => (value - low) / (high - low))}
          index={index}
          onIndex={setIndex}
          pickLabel={text('progress.pick')}
          valueText={[Math.round(rating), date].filter((part) => part !== null).join(', ')}
        />
      ) : null}
    </section>
  );
}

function PuzzleStats({ attempts }: Pick<Progress, 'attempts'>) {
  const text = useText();
  const themes = useMemo(() => themeStats(attempts), [attempts]);
  return themes.length > 0 ? <Scores rows={themes} labelOf={(theme) => text(`puzzle.theme.${theme}`)} /> : null;
}

function GameStats({ progress, pool }: { progress: Progress; pool: Pool }) {
  const text = useText();
  const language = useLanguage();
  const core = useCore();
  const games = useMemo(() => progress.games.filter((game) => poolOf(game) === pool), [progress, pool]);
  const { players, levels } = useMemo(() => winStats(games), [games]);
  const { opening, tiles } = useMemo(() => (core ? playStats(core, games) : { opening: null, tiles: null }), [core, games]);
  const { accuracy, faults } = useMemo(() => {
    const ids = new Set(games.map(({ id }) => id));
    return reviewStats(progress.reviews.filter(({ id }) => ids.has(id)).map(({ review }) => review));
  }, [progress, games]);
  if (games.length === 0) return null;
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const figures = ([['accuracy', accuracy && Math.round(accuracy)], ['opening', opening], ['tiles', tiles]] as const).filter(([, value]) => value !== null);
  return (
    <>
      <Scores rows={players} labelOf={(count) => text(pool === 'duo' ? 'progress.wins' : `progress.players.${count as 3 | 4}`)} />
      {figures.length > 0 ? (
        <dl className="figures">
          {figures.map(([name, value]) => <div key={name} className="card"><dt>{text(`progress.${name}`)}</dt><dd>{number.format(value!)}</dd></div>)}
        </dl>
      ) : null}
      {faults.length > 0 ? (
        <ul className="card faults" aria-label={text('progress.faults')}>{faults.map(([grade, count]) => <li key={grade}><GradeSign grade={grade} /><span>{text(`grade.${grade}`)}</span><b>{count}</b></li>)}</ul>
      ) : null}
      <details>
        <summary>{text('progress.levels')}</summary>
        <Scores rows={levels} labelOf={(level) => text(`level.${level as 0}`)} />
      </details>
    </>
  );
}

function Scores<Key extends string | number>({ rows, labelOf }: { rows: readonly Score<Key>[]; labelOf: (key: Key) => string }) {
  const text = useText();
  return (
    <ul className="card scores">
      {rows.map(({ key, won, played }) => (
        <li key={key}>
          <span>{labelOf(key)}</span>
          <b aria-label={text('progress.score', { won, played })}>{won}<small>/{played}</small></b>
          <i aria-hidden="true" style={{ '--share': won / played } as CSSProperties} />
        </li>
      ))}
    </ul>
  );
}
