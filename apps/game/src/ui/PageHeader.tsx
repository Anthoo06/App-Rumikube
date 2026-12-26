import type { ReactNode } from 'react';
import type { TextKey } from '../i18n';
import { hrefOf, type Route } from '../router';
import { useText } from '../useText';
import { Icon } from './Icon';

const BACK = { home: 'app.back', history: 'history.title', training: 'training.title', lessons: 'home.lessons', position: 'editor.title', progress: 'progress.title', modes: 'modes.title', game: 'home.resume', online: 'online.title' } as const satisfies Partial<Record<Route, TextKey>>;

export function PageHeader({ title, back = 'home', children }: { title: string; back?: keyof typeof BACK; children?: ReactNode }) {
  const text = useText();
  return (
    <header className="page-header">
      <a className="round" href={hrefOf(back)} aria-label={text(BACK[back])}><Icon name="back" /></a>
      <h1 tabIndex={-1}>{title}</h1>
      {children}
    </header>
  );
}
