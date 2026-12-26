import { useState } from 'react';
import type { GameResult } from '@rumikube/bridge';
import { ME } from '../game/match';
import { hrefOf } from '../router';
import { useSavedGames } from '../storage/hooks';
import { storage, type GameFilter, type SavedGame } from '../storage/storage';
import { Avatar, faceOfPlayer, type Face } from '../ui/Avatar';
import { Choice } from '../ui/Choice';
import { signed } from '../ui/signed';
import { useLanguage, useText } from '../useText';
import './History.css';

const FILTERS: readonly GameFilter[] = ['all', 'won', 'lost', 'favorite'];
const PAGE = 30;

function outcomeOf({ ranks }: GameResult): 'won' | 'lost' | 'tied' {
  if (ranks[ME] !== 1) return 'lost';
  return ranks.filter((rank) => rank === 1).length > 1 ? 'tied' : 'won';
}

/** Le personnage du premier gagnant, avec la couronne si c'est moi. */
function winnerOf({ result, record }: SavedGame): { face: Face; crowned: boolean } {
  const winner = result.ranks[ME] === 1 ? ME : result.ranks.indexOf(1);
  return { face: faceOfPlayer(record.initial.seats[winner]!), crowned: winner === ME };
}

export function History() {
  const text = useText();
  const language = useLanguage();
  const [filter, setFilter] = useState<GameFilter>('all');
  const [limit, setLimit] = useState(PAGE);
  // Une de plus que demandé : on sait ainsi s'il en reste.
  const games = useSavedGames(filter, limit + 1);
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <main className="page history">
      <nav><a className="button quiet" href={hrefOf('home')}>{text('app.back')}</a></nav>
      <h1 tabIndex={-1}>{text('history.title')}</h1>
      <Choice
        name="filter"
        title={text('history.filter')}
        value={filter}
        options={FILTERS.map((value) => ({ value, label: text(`history.filter.${value}`) }))}
        onChange={(value) => { setFilter(value); setLimit(PAGE); }}
      />
      {games?.length === 0 ? <p>{text('history.empty')}</p> : null}
      <ul>
        {games?.slice(0, limit).map((game) => (
          <li key={game.id} className="card">
            <Avatar {...winnerOf(game)} />
            <div>
              <b>{text(`history.${outcomeOf(game.result)}`)}</b> {text('over.points', { points: signed(game.result.points[ME]!) })}
              <p>{game.record.initial.seats.flatMap((seat) => (seat.kind === 'bot' ? [text('history.opponent', { name: seat.name, level: seat.level })] : [])).join(', ')}</p>
              <small>
                {[
                  date.format(game.finishedAt),
                  ...(game.format === 'one' ? [] : [text('history.round', { round: game.round })]),
                  ...(game.assisted ? [text('history.assisted')] : []),
                ].join(' · ')}
              </small>
            </div>
            <a className="button quiet" href={hrefOf('analysis', { partie: game.id })}>{text('analysis.open')}</a>
            <button type="button" className="favorite" aria-label={text('history.favorite')} aria-pressed={game.favorite === 1} onClick={() => void storage.setFavorite(game.id, game.favorite === 0)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.9 6.3.7-4.7 4.3 1.3 6.3L12 17l-5.6 3.2 1.3-6.3L3 9.6l6.3-.7z" /></svg>
            </button>
          </li>
        ))}
      </ul>
      {games && games.length > limit ? <button type="button" className="button quiet" onClick={() => setLimit(limit + PAGE)}>{text('history.more')}</button> : null}
    </main>
  );
}
