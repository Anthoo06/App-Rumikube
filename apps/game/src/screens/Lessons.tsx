import { hrefOf } from '../router';
import { useDoneLessons } from '../storage/hooks';
import { LESSONS } from '../training/lessons';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';
import './Training.css';

export function Lessons() {
  const text = useText();
  const done = useDoneLessons();
  return (
    <main className="page">
      <PageHeader title={text('home.lessons')} back="training" />
      <ol className="lesson-list" aria-label={text('home.lessons')}>
        {LESSONS.map(({ id }, i) => {
          const name = text(`lesson.${id}`);
          const isDone = done?.includes(id) ?? false;
          return (
            <li key={id}>
              <a className="card" href={hrefOf('lesson', { id })}>
                <span className="number">{i + 1}</span>{' '}
                <span>{name}{isDone ? <span className="sr-only">{text('lesson.done')}</span> : null}</span>
                {isDone ? <span className="sign"><Icon name="right" /></span> : <Icon name="forward" />}
              </a>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
