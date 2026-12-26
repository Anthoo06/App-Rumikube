import { useEffect, type CSSProperties } from 'react';
import { kindOf } from '@rumikube/bridge';
import { feel } from '../feedback';
import { useCurrentGame } from '../game/current';
import { ME, isMatchOver, isSolo, totals, winnersOf } from '../game/match';
import type { SessionView } from '../game/session';
import { isAscent } from '../modes/ascent';
import { starsWon } from '../modes/stars';
import { isTournament } from '../modes/tournament';
import { useOnline } from '../online/store';
import { isRanked, poolOf, type Pool } from '../progress/progress';
import { earnedBetween } from '../progress/achievements';
import { useAchievements, useElo } from '../progress/useElo';
import { hrefOf } from '../router';
import { sortRack } from '../table/turn';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { signed } from '../ui/signed';
import { Stars } from '../ui/Stars';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';
import './Achievements.css';
import './GameOver.css';
import './ProgressScreen.css';

const CONFETTI = Array.from({ length: 24 }, (_, i): CSSProperties => ({
  left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.17) % 1.6}s`, animationDuration: `${2.6 + (i % 5) * 0.4}s`,
}));

export function GameOver({ view: { match, state } }: { view: SessionView }) {
  const text = useText();
  const { start, startNextRound } = useCurrentGame.getState();
  const result = state.result!;
  const total = totals(match);
  const isFinished = isMatchOver(match);
  const hasTotal = match.setup.format !== 'one';

  const winners = isFinished && hasTotal ? winnersOf(match) : result.ranks.flatMap((rank, i) => (rank === 1 ? [i] : []));
  const scope = isFinished ? 'match' : 'round';
  const solo = isSolo(match.record);
  const { online } = match;
  const me = online ? online.me : solo ? ME : null;
  const title = winners.length > 1 ? text(`over.${scope}Tied`)
    : me !== null && winners[0] === me ? text(`over.${scope}Won`)
    : text(`over.${scope}Lost`, { name: state.seats[winners[0]!]!.name });

  const isHappy = me !== null ? winners.includes(me) : !match.setup.watch;
  useEffect(() => feel(isHappy ? 'win' : 'lose'), [isHappy]);

  const stars = isFinished && winners.includes(ME) ? starsWon(match, result) : null;

  const players = state.seats.map((seat, i) => ({ seat, i })).sort((a, b) => result.ranks[a.i]! - result.ranks[b.i]!);

  return (
    <main className="page game-over">
      {isHappy ? <div className="confetti" aria-hidden="true">{CONFETTI.map((style, i) => <i key={i} style={style} />)}</div> : null}
      <div className="winners">{winners.map((i) => <Avatar key={i} face={faceOfPlayer(state.seats[i]!, i)} crowned />)}</div>
      <h1 tabIndex={-1}>{title}</h1>
      {stars ? <Stars count={stars} /> : null}
      {result.reason === 'blocked' ? <p>{text('over.blocked')}</p> : null}
      {solo ? <EloChange id={`${match.id}:${match.scores.length}`} isRanked={isRanked(match)} pool={poolOf(match)} /> : null}
      {solo && isRanked(match) ? <Earned /> : null}
      <ol>
        {players.map(({ seat, i }) => (
          <li key={i} className="card" value={result.ranks[i]}>
            <Avatar face={faceOfPlayer(seat, i)} />
            <b>{seat.name}</b>
            <span className="points" aria-label={text('over.points', { points: signed(result.points[i]!) })}>{signed(result.points[i]!)}</span>
            {hasTotal ? <span>{text('over.total', { points: signed(total[i]!) })}</span> : null}
            {state.racks[i]!.length > 0 ? (
              <div className="left" role="group" aria-label={text('over.rack', { name: seat.name })}>
                {sortRack(state.racks[i]!, 'color').map((tile) => <Tile key={tile} kind={kindOf(tile)} />)}
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      <nav>
        {isAscent(match.id) ? <a className="button" href={hrefOf('ascent')}>{text('over.next')}</a>
          : isTournament(match.id) ? <a className="button" href={hrefOf('tournament')}>{text('over.next')}</a>
          : online && online.me !== ME ? <p role="status">{text('online.waiting', { name: state.seats[ME]!.name })}</p>
          : online && isFinished ? <button type="button" className="button" onClick={() => void useOnline.getState().start(match.setup)}>{text('over.again')}</button>
          : isFinished ? <button type="button" className="button" onClick={() => void start(match.setup, state.seats[ME]!.name)}>{text('over.again')}</button>
          : <button type="button" className="button" onClick={() => void startNextRound()}>{text('over.nextRound')}</button>}
        {solo ? <a className="button quiet" href={hrefOf('review', { partie: `${match.id}:${match.scores.length}` })}>{text('review.title')}</a> : null}
        <a className="button quiet" href={hrefOf('home')}>{text('app.back')}</a>
      </nav>
    </main>
  );
}

/** Mon Elo après cette manche, qui vient d'être gardée. */
function EloChange({ id, isRanked, pool }: { id: string; isRanked: boolean; pool: Pool }) {
  const text = useText();
  const point = useElo()?.elo[pool].points.find((other) => other.id === id);
  if (!isRanked) return <p className="elo">{text('over.unranked')}</p>;
  if (!point) return null;
  const rating = Math.round(point.rating);
  const change = signed(rating - Math.round(point.rating - point.change));
  return <a className="elo card" href={hrefOf('progress')} aria-label={text('over.elo', { rating, change })}><Icon name="trophy" />{rating} <span>{change}</span></a>;
}

/** Les médailles que cette manche vient de donner. */
function Earned() {
  const text = useText();
  const found = useAchievements();
  const medals = found ? earnedBetween(found.before, found.now) : [];
  if (medals.length === 0) return null;
  return <ul className="earned" aria-label={text('achievements.title')}>{medals.map(({ id, goal }) => <li key={id}><Icon name="medal" />{text(`achievements.${id}`)} {goal}</li>)}</ul>;
}
