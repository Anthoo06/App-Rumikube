import type { ReactNode } from 'react';
import { MAX_LEVEL } from '../game/setup';
import type { TextKey } from '../i18n';
import { ascentOf } from '../modes/ascent';
import { hrefOf } from '../router';
import { useProgress } from '../storage/hooks';
import { Icon, type IconName } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';
import './Modes.css';

export function Modes() {
  const text = useText();
  const progress = useProgress();
  const ascent = progress ? Math.min(ascentOf(progress.games).level, MAX_LEVEL) : 0;
  return (
    <main className="page modes">
      <PageHeader title={text('modes.title')} />
      <nav>
        <Mode icon="climb" title="ascent.title" href={hrefOf('ascent')}>{text(`level.${ascent}` as TextKey)}</Mode>
        <Mode icon="trophy" title="tournament.title" href={hrefOf('tournament')} />
        <Mode icon="eye" title="modes.watch" href={hrefOf('new', { mode: 'regarder' })} />
        <Mode icon="sandbox" title="modes.sandbox" href={hrefOf('sandbox')} />
        <Mode icon="position" title="home.position" href={hrefOf('position')} />
      </nav>
    </main>
  );
}

function Mode({ icon, title, href, children }: { icon: IconName; title: TextKey; href: string; children?: ReactNode }) {
  const text = useText();
  return <a className="card" href={href}><Icon name={icon} /><b>{text(title)}</b> {children ? <small>{children}</small> : null}</a>;
}
