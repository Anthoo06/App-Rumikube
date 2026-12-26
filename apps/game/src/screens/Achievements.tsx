import { JOKER_KIND, kindOf, tileId } from '@rumikube/bridge';
import { ACHIEVEMENTS, REWARDS, medalsOf } from '../progress/achievements';
import { useAchievements } from '../progress/useElo';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';
import './Achievements.css';

const SAMPLE = [kindOf(tileId('K', 7)), kindOf(tileId('R', 7)), JOKER_KIND];
const TOTAL = ACHIEVEMENTS.reduce((sum, { goals }) => sum + goals.length, 0);

export function Achievements() {
  const text = useText();
  const found = useAchievements();
  if (found === undefined) return null;
  if (found === null) {
    return (
      <main className="page">
        <PageHeader title={text('achievements.title')} back="progress" />
        <p role="alert">{text('storage.error')}</p>
      </main>
    );
  }
  const values = found.now;
  const medals = medalsOf(values);
  return (
    <main className="page achievements">
      <PageHeader title={text('achievements.title')} back="progress"><b className="medals" aria-label={text('progress.score', { won: medals, played: TOTAL })}><Icon name="medal" />{medals}<small>/{TOTAL}</small></b></PageHeader>
      <ul className="rewards" aria-label={text('achievements.rewards')}>
        {REWARDS.map(({ tiles, medals: needed }) => (
          <li key={tiles} className="card" data-locked={medals < needed || undefined}>
            <span className="sample" data-tiles={tiles} aria-hidden="true">{SAMPLE.map((kind) => <Tile key={kind} kind={kind} />)}</span>
            <b>{text(`settings.tiles.${tiles}`)}</b>
            {medals < needed ? <span className="price"><Icon name="medal" />{needed}</span> : <Icon name="right" />}
          </li>
        ))}
      </ul>
      <ul className="card families">
        {ACHIEVEMENTS.map(({ id, goals }) => {
          const value = values[id];
          const next = goals.find((goal) => value < goal);
          const last = goals.at(-1)!;
          return (
            <li key={id}>
              <span>{text(`achievements.${id}`)}</span>
              <b aria-label={text('progress.score', { won: value, played: next ?? last })}>{value}{next === undefined ? null : <small>/{next}</small>}</b>
              <span className="steps" aria-hidden="true">{goals.map((goal) => <i key={goal} data-done={value >= goal || undefined} />)}</span>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
