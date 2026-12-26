import { useState } from 'react';
import { useCurrentGame } from '../game/current';
import type { TextKey } from '../i18n';
import { bracketOf, isTournament, latestTournament, nearestLevel, newTournament, sizeOf, tournamentMatch, type Player, type Size } from '../modes/tournament';
import { useElo } from '../progress/useElo';
import { hrefOf } from '../router';
import { useSavedMatch } from '../storage/hooks';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Choice } from '../ui/Choice';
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
  const [size, setSize] = useState<Size>(8);
  if (found === undefined || match === undefined) return null;
  if (found === null) return <main className="page tournament"><PageHeader title={text('tournament.title')} back="modes" /><p role="alert">{text('storage.error')}</p></main>;

  const { progress, elo, eloOfLevel } = found;
  const latest = latestTournament(progress.games, match?.id);
  const { id, results } = latest && !isNew ? latest : { id: newTournament(nearestLevel(elo.duo.now.rating, eloOfLevel), next, size), results: [] };
  const last = Math.log2(sizeOf(id));
  // Quatre colonnes au plus. À seize, les huitièmes se montrent seulement tant qu'ils ne sont pas joués.
  const first = last === 4 && results.length > 0 ? 1 : 0;
  const { rounds, opponent } = bracketOf(id, eloOfLevel, results);

  const onPlay = async () => {
    await useCurrentGame.getState().play((core, name) => tournamentMatch(core, id, results.length + 1, opponent!, name), text('game.me'));
    window.location.hash = hrefOf('game');
  };
  const nameOf = ({ name, level }: Player) => (level === null ? text('game.me') : name);
  return (
    <main className="page tournament">
      <PageHeader title={text('tournament.title')} back="modes" />
      {latest && !isNew ? null : (
        <Choice name="size" title={text('tournament.size')} isTitleHidden value={String(size)} options={[{ value: '8', label: '8' }, { value: '16', label: '16' }]} onChange={(value) => setSize(value === '16' ? 16 : 8)} />
      )}
      <ol className="card bracket" data-pairs={(last === 4 && first === 0) || undefined}>
        {[first, first + 1, first + 2, first + 3].map((round) => (
          <li key={round}>
            <ol aria-label={text(`tournament.round.${round + 3 - last}` as TextKey)}>
              {Array.from({ length: 2 ** (last - round) }, (_, i) => {
                const player = rounds[round]?.[i];
                if (!player) return <li key={i} aria-hidden="true"><span className="empty" /></li>;
                const isOut = rounds[round + 1] !== undefined && !rounds[round + 1]!.some(({ name }) => name === player.name);
                return (
                  <li key={i} data-out={isOut || undefined} title={player.level === null ? undefined : text(`level.${player.level}` as TextKey)}>
                    <Avatar face={faceOfPlayer({ kind: player.level === null ? 'human' : 'bot', name: player.name })} crowned={round === last} />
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
