import { useState } from 'react';
import { useCurrentGame } from '../game/current';
import type { TextKey } from '../i18n';
import { TOURNAMENT_ROUNDS, bracketOf, isTournament, latestTournament, nearestLevel, newTournament, tournamentMatch, type Player } from '../modes/tournament';
import { useElo } from '../progress/useElo';
import { hrefOf } from '../router';
import { useSavedMatch } from '../storage/hooks';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';
import './Modes.css';

export function TournamentScreen() {
  const text = useText();
  const found = useElo();
  const match = useSavedMatch();
  // Le prochain tournoi se montre avant de commencer ; il n'est gardé qu'une fois joué.
  const [next] = useState<string>(() => crypto.randomUUID());
  const [isNew, setNew] = useState(false);
  if (found === undefined || match === undefined) return null;
  if (found === null) return <main className="page tournament"><PageHeader title={text('tournament.title')} back="modes" /><p role="alert">{text('storage.error')}</p></main>;

  const { progress, elo, eloOfLevel } = found;
  const latest = latestTournament(progress.games, match?.id);
  const { id, results } = latest && !isNew ? latest : { id: newTournament(nearestLevel(elo.duo.now.rating, eloOfLevel), next), results: [] };
  const { rounds, opponent } = bracketOf(id, eloOfLevel, results);

  const onPlay = async () => {
    await useCurrentGame.getState().play((core, name) => tournamentMatch(core, id, results.length + 1, opponent!, name), text('game.me'));
    window.location.hash = hrefOf('game');
  };
  const nameOf = ({ name, level }: Player) => (level === null ? text('game.me') : name);
  return (
    <main className="page tournament">
      <PageHeader title={text('tournament.title')} back="modes" />
      <ol className="card bracket">
        {Array.from({ length: TOURNAMENT_ROUNDS + 1 }, (_, round) => (
          <li key={round}>
            <ol aria-label={text(`tournament.round.${round}` as TextKey)}>
              {Array.from({ length: 2 ** (TOURNAMENT_ROUNDS - round) }, (_, i) => {
                const player = rounds[round]?.[i];
                if (!player) return <li key={i} aria-hidden="true"><span className="empty" /></li>;
                const isOut = rounds[round + 1] !== undefined && !rounds[round + 1]!.some(({ name }) => name === player.name);
                return (
                  <li key={i} data-out={isOut || undefined} title={player.level === null ? undefined : text(`level.${player.level}` as TextKey)}>
                    <Avatar face={faceOfPlayer({ kind: player.level === null ? 'human' : 'bot', name: player.name })} crowned={round === TOURNAMENT_ROUNDS} />
                    {nameOf(player)}
                  </li>
                );
              })}
            </ol>
          </li>
        ))}
      </ol>
      {match && isTournament(match.id) ? <a className="button" href={hrefOf('game')}>{text('home.resume')}</a>
        : opponent ? <button type="button" className="button" onClick={() => void onPlay()}>{text('home.play')}</button>
        : <button type="button" className="button" onClick={() => setNew(true)}>{text('tournament.new')}</button>}
    </main>
  );
}
