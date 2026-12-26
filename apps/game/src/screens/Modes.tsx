import type { ReactNode } from 'react';
import { useCurrentGame } from '../game/current';
import { dailyOf } from '../game/daily';
import { MAX_LEVEL } from '../game/setup';
import type { TextKey } from '../i18n';
import { ascentOf } from '../modes/ascent';
import { hrefOf } from '../router';
import { useActiveProfile, useProgress, useSavedGame, useSavedMatch } from '../storage/hooks';
import { Icon, type IconName } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';
import { outcomeOf } from './History';
import './Modes.css';

export function Modes() {
  const text = useText();
  const progress = useProgress();
  const ascent = progress ? Math.min(ascentOf(progress.games).level, MAX_LEVEL) : 0;
  return (
    <main className="page modes">
      <PageHeader title={text('modes.title')} />
      <nav>
        <DailyMode />
        <Mode icon="climb" title="ascent.title" href={hrefOf('ascent')}>{text(`level.${ascent}` as TextKey)}</Mode>
        <Mode icon="trophy" title="tournament.title" href={hrefOf('tournament')} />
        <Mode icon="online" title="online.title" href={hrefOf('online')} />
        <Mode icon="people" title="modes.shared" href={hrefOf('new', { mode: 'plusieurs' })} />
        <Mode icon="eye" title="modes.watch" href={hrefOf('new', { mode: 'regarder' })} />
        <Mode icon="sandbox" title="modes.sandbox" href={hrefOf('sandbox')} />
      </nav>
    </main>
  );
}

function Mode({ icon, title, href, disabled, onClick, children }: { icon: IconName; title: TextKey; href?: string; disabled?: boolean; onClick?: () => void; children?: ReactNode }) {
  const text = useText();
  const content = <><Icon name={icon} /><b>{text(title)}</b> {children ? <small>{children}</small> : null}</>;
  return href ? <a className="card" href={href}>{content}</a> : <button type="button" className="card" disabled={disabled} onClick={onClick}>{content}</button>;
}

/** Le défi du jour : à jouer, à reprendre, ou son résultat. */
function DailyMode() {
  const text = useText();
  const profile = useActiveProfile();
  const daily = dailyOf(new Date(), profile?.id ?? '');
  const done = useSavedGame(`${daily.id}:1`);
  const match = useSavedMatch();
  const isReady = profile !== undefined && done !== undefined && match !== undefined;
  if (done) return <Mode icon="calendar" title="daily.title" href={hrefOf('review', { partie: done.id })}>{text(`history.${outcomeOf(done.result)}`)}</Mode>;
  if (match?.id === daily.id) return <Mode icon="calendar" title="daily.title" href={hrefOf('game')}>{text('home.resume')}</Mode>;
  const onPlay = async () => {
    await useCurrentGame.getState().play(daily.start, text('game.me'));
    window.location.hash = hrefOf('game');
  };
  return <Mode icon="calendar" title="daily.title" disabled={!isReady} onClick={() => void onPlay()}>{text(`level.${daily.level}` as TextKey)}</Mode>;
}
