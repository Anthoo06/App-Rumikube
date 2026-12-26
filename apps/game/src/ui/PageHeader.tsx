import type { ReactNode } from 'react';
import { hrefOf, type Route } from '../router';
import { useText } from '../useText';
import { Icon } from './Icon';

export function PageHeader({ title, back = 'home', children }: { title: string; back?: Route; children?: ReactNode }) {
  const text = useText();
  return (
    <header className="page-header">
      <a className="round" href={hrefOf(back)} aria-label={text(back === 'home' ? 'app.back' : 'history.title')}><Icon name="back" /></a>
      <h1 tabIndex={-1}>{title}</h1>
      {children}
    </header>
  );
}
