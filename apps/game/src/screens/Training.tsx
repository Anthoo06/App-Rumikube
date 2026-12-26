import { useState } from 'react';
import { hrefOf } from '../router';
import { useTraining } from '../storage/hooks';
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
  return (
    <main className="page training">
      <PageHeader title={text('training.title')}>
        {training ? <b className="rating" role="img" aria-label={text('training.rating')}>{Math.round(training.rating.rating)}</b> : null}
      </PageHeader>
      <a className="button quiet all" href={hrefOf('lessons')}><Icon name="book" />{text('home.lessons')}</a>
      <Choice
        title={text('training.mode')} isTitleHidden name="mode" value={mode} onChange={setMode}
        options={MODES.map((value) => ({ value, label: text(`training.mode.${value}`) }))}
      />
      <a className="button all" href={hrefOf('exercise', { mode })}>{text('training.all')}</a>
      <ul className="kinds" aria-label={text('training.kinds')}>
        {KINDS.map((kind) => (
          <li key={kind}><a className="card" href={hrefOf('exercise', { mode, type: kind })}>{text(`puzzle.kind.${kind}`)}</a></li>
        ))}
      </ul>
    </main>
  );
}
