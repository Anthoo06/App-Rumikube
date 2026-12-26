import { useEffect, useState } from 'react';
import { initCore, loadPuzzlePack, type CoreApi, type Puzzle } from '@rumikube/bridge';
import { getEngine } from '../game/engine';
import type { TextKey } from '../i18n';
import { hrefOf, useParams } from '../router';
import { storage } from '../storage/storage';
import { LESSONS, exercisesOf, solve } from '../training/lessons';
import { PuzzleBoard } from '../training/PuzzleBoard';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';
import './Training.css';

type LessonPlan = (typeof LESSONS)[number];
interface Page { puzzle: Puzzle; text?: TextKey }

export function Lesson() {
  const id = useParams().get('id');
  const lesson = LESSONS.find((other) => other.id === id) ?? LESSONS[0]!;
  return <OpenLesson key={lesson.id} lesson={lesson} />;
}

async function load({ id, steps }: LessonPlan): Promise<{ core: CoreApi; pages: Page[] }> {
  const [core, engine, pack] = await Promise.all([initCore(), getEngine(), loadPuzzlePack()]);
  const written = await Promise.all(steps.map(async (step): Promise<Page> => ({ puzzle: await solve(core, engine, step), text: step.text })));
  return { core, pages: [...written, ...exercisesOf(pack, id, Math.random).map((puzzle): Page => ({ puzzle }))] };
}

function OpenLesson({ lesson }: { lesson: LessonPlan }) {
  const text = useText();
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof load>> | 'failed' | null>(null);
  /** `attempt` : chaque nouvel essai repart de zéro. */
  const [{ index, attempt }, setPlace] = useState({ index: 0, attempt: 0 });
  useEffect(() => {
    let mounted = true;
    load(lesson).then((found) => mounted && setLoaded(found), (error: unknown) => {
      console.error(error);
      if (mounted) setLoaded('failed');
    });
    return () => { mounted = false; };
  }, [lesson]);

  if (loaded === null) return null;
  if (loaded === 'failed') return <main className="page"><PageHeader title={text(`lesson.${lesson.id}`)} back="lessons" /><p>{text('training.failed')}</p></main>;

  const { core, pages } = loaded;
  const page = pages[index];
  if (!page) {
    const following = LESSONS[LESSONS.indexOf(lesson) + 1];
    return (
      <main className="page score">
        <PageHeader title={text('lesson.finished')} back="lessons" />
        {following ? <a className="button" href={hrefOf('lesson', { id: following.id })}>{text('lesson.nextLesson')}</a>
          : <a className="button" href={hrefOf('new')}>{text('home.play')}</a>}
      </main>
    );
  }

  const finish = async () => {
    const profile = await storage.ensureProfile();
    await storage.finishLesson(profile.id, lesson.id);
  };
  const onNext = () => {
    if (index + 1 === pages.length) finish().catch(console.warn);
    setPlace({ index: index + 1, attempt: 0 });
  };
  return (
    <main data-puzzle={page.puzzle.id}>
      <h1 className="sr-only" tabIndex={-1}>{text(`lesson.${lesson.id}`)}</h1>
      <PuzzleBoard
        key={`${index}:${attempt}`}
        core={core}
        puzzle={page.puzzle}
        prompt={page.text && text(page.text)}
        onAnswer={() => {}}
        onNext={onNext}
        onRetry={() => setPlace({ index, attempt: attempt + 1 })}
        gain={null}
        menu={<a className="round" href={hrefOf('lessons')} aria-label={text('home.lessons')} title={text('home.lessons')}><Icon name="back" /></a>}
        clock={<span className="clock" role="img" aria-label={text('lesson.progress', { step: index + 1, count: pages.length })}>{index + 1}/{pages.length}</span>}
      />
    </main>
  );
}
