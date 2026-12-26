import type { CSSProperties } from 'react';
import { useCurrentGame } from '../game/current';
import { MAX_LEVEL } from '../game/setup';
import type { TextKey } from '../i18n';
import { ROUNDS_TO_WIN, ascentMatch, ascentOf, isAscent } from '../modes/ascent';
import { hrefOf } from '../router';
import { useProgress, useSavedMatch } from '../storage/hooks';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';
import './Modes.css';

export function AscentScreen() {
  const text = useText();
  const progress = useProgress();
  const match = useSavedMatch();
  if (progress === undefined || match === undefined) return null;
  const { level, won, lost } = ascentOf(progress?.games ?? []);
  const isDone = level > MAX_LEVEL;
  const results = [...Array<'won'>(won).fill('won'), ...Array<'lost'>(lost).fill('lost')];

  const onPlay = async () => {
    await useCurrentGame.getState().play((core, name) => ascentMatch(core, level, name), text('game.me'));
    window.location.hash = hrefOf('game');
  };
  return (
    <main className="page ascent">
      <PageHeader title={text('ascent.title')} back="modes" />
      <p className="target">{isDone ? <Icon name="trophy" /> : <><b>{level}</b><span>{text(`level.${level}` as TextKey)}</span></>}</p>
      {isDone ? null : (
        <span className="pips" role="img" aria-label={text('ascent.series', { won, lost })}>
          {Array.from({ length: ROUNDS_TO_WIN * 2 - 1 }, (_, i) => <i key={i} data-result={results[i]}>{results[i] ? <Icon name={results[i] === 'won' ? 'right' : 'wrong'} /> : null}</i>)}
        </span>
      )}
      <div className="ladder" aria-hidden="true">
        {Array.from({ length: MAX_LEVEL + 1 }, (_, i) => <i key={i} data-done={i < level || undefined} data-now={i === level || undefined} style={{ '--step': i } as CSSProperties} />)}
      </div>
      {match && isAscent(match.id) ? <a className="button" href={hrefOf('game')}>{text('home.resume')}</a>
        : isDone ? null : <button type="button" className="button" onClick={() => void onPlay()}>{text('home.play')}</button>}
    </main>
  );
}
