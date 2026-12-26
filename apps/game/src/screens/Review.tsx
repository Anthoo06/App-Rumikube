import { useRef, useState } from 'react';
import { kindOf, type EngineMove, type GameRecord, type GameReview } from '@rumikube/bridge';
import { useCurrentGame } from '../game/current';
import { ME, repeatGame } from '../game/match';
import { Curve } from '../review/Curve';
import { GradeSign } from '../review/Grade';
import { GRADES, curveOf, gradeCounts, hasMistakes, keyMoments } from '../review/review';
import { useReview } from '../review/useReview';
import { hrefOf, useParams } from '../router';
import { useSavedGame } from '../storage/hooks';
import { sortRack } from '../table/turn';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { signed } from '../ui/signed';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';
import './Review.css';

export function Review() {
  const text = useText();
  const id = useParams().get('partie') ?? '';
  const game = useSavedGame(id);
  if (game === undefined) return null;
  return (
    <main className="page review">
      <PageHeader title={text('review.title')} back="history"><Help /></PageHeader>
      {game ? <SavedReview key={id} id={id} record={game.record} /> : <p>{text('analysis.missing')}</p>}
    </main>
  );
}

function SavedReview({ id, record }: { id: string; record: GameRecord }) {
  const text = useText();
  const { review, progress, failed } = useReview(id, record);
  const onRepeat = async () => {
    await useCurrentGame.getState().play(() => repeatGame(record, crypto.randomUUID()), '');
    window.location.hash = hrefOf('game');
  };
  return (
    <>
      {failed ? <p role="alert">{text('analysis.failed')}</p>
        : !review ? <progress value={progress} aria-label={text('analysis.thinking')} />
        : review.turns.length === 0 ? <p>{text('review.empty')}</p>
        : <Report id={id} review={review} />}
      {review && hasMistakes(review) ? <a className="button" href={hrefOf('exercise', { partie: id })}>{text('training.mistakes')}</a> : null}
      <a className="button quiet" href={hrefOf('analysis', { partie: id })}>{text('analysis.open')}</a>
      <button type="button" className="button quiet" onClick={() => void onRepeat()}>{text('review.repeat')}</button>
    </>
  );
}

function Report({ id, review }: { id: string; review: GameReview }) {
  const text = useText();
  const moments = keyMoments(review);
  const points = curveOf(review);
  // On s'arrête d'abord sur le coup le plus coûteux.
  const [index, setIndex] = useState(() => {
    const worst = [...moments].sort((a, b) => b.loss - a.loss)[0];
    return worst ? points.findIndex(({ actionIndex }) => actionIndex === worst.actionIndex) : points.length - 1;
  });
  const point = points[index]!;
  const turn = review.turns.find(({ actionIndex }) => actionIndex === point.actionIndex);
  return (
    <>
      <section className="card">
        <Curve points={points} moments={moments} index={index} onIndex={setIndex} />
        <a className="moment" href={hrefOf('analysis', { partie: id, coup: point.actionIndex })} aria-label={text('review.see', { turn: point.actionIndex + 1 })}>
          {turn ? <GradeSign grade={turn.grade} /> : null}
          <b>{Math.round(point.rate * 100)} %</b>
          <span>{turn ? text(`grade.${turn.grade}`) : null}</span>
          <Icon name="forward" />
        </a>
      </section>

      <dl className="figures">
        <div className="card"><dt>{text('review.accuracy')}</dt><dd>{Math.round(review.accuracy[ME]!)}</dd></div>
        <div className="card"><dt>{text('review.luck')}</dt><dd>{signed(Math.round(review.luck[ME]! * 100))}</dd></div>
      </dl>

      <ul className="grades" aria-label={text('review.grades')}>
        {gradeCounts(review).map(([grade, count]) => <li key={grade}><GradeSign grade={grade} /> <b>{count}</b></li>)}
      </ul>

      {moments.length > 0 ? (
        <ol className="moments" aria-label={text('review.moments')}>
          {moments.map(({ actionIndex, grade, loss, played }) => (
            <li key={actionIndex} className="card">
              <a className="moment" href={hrefOf('analysis', { partie: id, coup: actionIndex })}>
                <GradeSign grade={grade} />
                {loss > 0 ? <b>{signed(-Math.round(loss * 100))} %</b> : null}
                <Played move={played.move} />
                <Icon name="forward" />
              </a>
            </li>
          ))}
        </ol>
      ) : null}
    </>
  );
}

function Played({ move }: { move: EngineMove }) {
  const text = useText();
  if (move.type !== 'play') return <span>{text(move.type === 'draw' ? 'table.draw' : 'table.pass')}</span>;
  return <span className="tiles">{sortRack(move.tiles, 'color').map((tile) => <Tile key={tile} kind={kindOf(tile)} />)}</span>;
}

function Help() {
  const text = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="icon" aria-label={text('review.help')} title={text('review.help')} onClick={() => dialog.current!.showModal()}><b aria-hidden="true">?</b></button>
      <dialog ref={dialog} className="game-menu" aria-label={text('review.help')}>
        <ul className="legend">
          {GRADES.map((grade) => <li key={grade}><GradeSign grade={grade} /> <span aria-hidden="true"><b>{text(`grade.${grade}`)}</b></span> {grade === 'brilliant' || grade === 'best' ? null : <span>{text(`grade.${grade}.loss`)}</span>}</li>)}
        </ul>
        <p>{text('review.accuracy.help')}</p>
        <p>{text('review.luck.help')}</p>
        <button type="button" className="button" onClick={() => dialog.current!.close()}>{text('review.close')}</button>
      </dialog>
    </>
  );
}
