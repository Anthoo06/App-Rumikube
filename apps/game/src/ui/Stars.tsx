import { useText } from '../useText';
import './Stars.css';

/** Une victoire vaut plus d'étoiles avec moins d'aide. */
export function Stars({ count }: { count: number }) {
  const text = useText();
  return (
    <span className="stars" role="img" aria-label={text('stars', { count })}>
      {[1, 2, 3].map((star) => (
        <svg key={star} viewBox="0 0 24 24" aria-hidden="true" data-on={star <= count || undefined}><path d="M12 3l2.7 5.9 6.3.7-4.7 4.3 1.3 6.3L12 17l-5.6 3.2 1.3-6.3L3 9.6l6.3-.7z" /></svg>
      ))}
    </span>
  );
}
