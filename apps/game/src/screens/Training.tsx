import { useState } from 'react';
import { hrefOf } from '../router';
import { useTraining } from '../storage/hooks';
import { DAILY_COUNT, dailyProgress } from '../training/adapt';
import { KINDS, MODES, type Mode } from '../training/training';
import { Choice } from '../ui/Choice';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';
import './Training.css';

export function Training() {
  const text = useText();
  const training = useTraining();
  const [mode, setMode] = useState<Mode>('normal');
  const daily = dailyProgress(training?.past ?? [], Date.now()).done;
  const isDone = daily === DAILY_COUNT;
  return (
    <main className="page training">
      <PageHeader title={text('training.title')}>
        {training ? <b className="rating" role="img" aria-label={text('training.rating')}>{Math.round(training.rating.rating)}</b> : null}
      </PageHeader>
      {isDone ? (
        <p className="daily"><Icon name="right" /> {text('training.daily.done')}</p>
      ) : (
        <a className="button all daily" href={hrefOf('exercise', { seance: 'jour' })}>
          {text('training.daily')}{daily > 0 ? <small>{daily}/{DAILY_COUNT}</small> : null}
        </a>
      )}
      <div className="pair">
        <a className="button quiet all" href={hrefOf('lessons')}><Icon name="book" />{text('home.lessons')}</a>
        {training?.rating.games === 0 ? <a className="button quiet" href={hrefOf('exercise', { seance: 'test' })}>{text('training.test')}</a> : null}
      </div>
      <Choice
        title={text('training.mode')} isTitleHidden name="mode" value={mode} onChange={setMode}
        options={MODES.map((value) => ({ value, label: text(`training.mode.${value}`) }))}
      />
      <ul className="kinds" aria-label={text('training.kinds')}>
        <li><a className="card" href={hrefOf('exercise', { mode })}>{text('training.all')}</a></li>
        {KINDS.map((kind) => (
          <li key={kind}><a className="card" href={hrefOf('exercise', { mode, type: kind })}>{text(`puzzle.kind.${kind}`)}</a></li>
        ))}
      </ul>
    </main>
  );
}
