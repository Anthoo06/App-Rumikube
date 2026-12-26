import { hrefOf, type Route } from '../router';
import { useText } from '../useText';
import { Icon } from './Icon';

export function PageHeader({ title, back = 'home' }: { title: string; back?: Route }) {
  const text = useText();
  return (
    <header className="page-header">
      <a className="round" href={hrefOf(back)} aria-label={text('app.back')}><Icon name="back" /></a>
      <h1 tabIndex={-1}>{title}</h1>
    </header>
  );
}
