import { useState, type FormEvent } from 'react';
import type { TextKey } from '../i18n';
import { useCurrentGame } from '../game/current';
import { dailyOf } from '../game/daily';
import { BOT_NAMES, isDefaultRules, rulesOf, type BotSetup, type GameSetup } from '../game/match';
import { DEFAULT_SETUP, MAX_LEVEL, PERSONAS, RULE_VALUES, loadSetup, saveSetup } from '../game/setup';
import { hrefOf } from '../router';
import { useActiveProfile, useSavedGame, useSavedMatch } from '../storage/hooks';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Choice } from '../ui/Choice';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';
import { outcomeOf } from './History';
import './NewGame.css';

/** Le défi du jour : à jouer, à reprendre, ou son résultat. */
function DailyGame() {
  const text = useText();
  const profile = useActiveProfile();
  const daily = dailyOf(new Date(), profile?.id ?? '');
  const done = useSavedGame(`${daily.id}:1`);
  const match = useSavedMatch();
  const label = <><Icon name="calendar" /><b>{text('daily.title')}</b></>;
  if (profile === undefined || done === undefined || match === undefined) return null;
  if (done) return <a className="card daily-game" href={hrefOf('review', { partie: done.id })}>{label}<span>{text(`history.${outcomeOf(done.result)}`)}</span></a>;
  if (match?.id === daily.id) return <a className="card daily-game" href={hrefOf('game')}>{label}<span>{text('home.resume')}</span></a>;
  const onPlay = async () => {
    await useCurrentGame.getState().play(daily.start, text('game.me'));
    window.location.hash = hrefOf('game');
  };
  return <button type="button" className="card daily-game" onClick={() => void onPlay()}>{label}<span>{text(`level.${daily.level}` as TextKey)}</span></button>;
}

export function NewGame() {
  const text = useText();
  const start = useCurrentGame((game) => game.start);
  const [setup, setSetup] = useState<GameSetup>(loadSetup);
  const current = useSavedMatch();
  const [starting, setStarting] = useState(false);

  const setCount = (count: number) =>
    setSetup({ ...setup, bots: Array.from({ length: count }, (_, i) => setup.bots[i] ?? setup.bots.at(-1) ?? DEFAULT_SETUP.bots[0]!) });
  const setBot = (index: number, changes: Partial<BotSetup>) =>
    setSetup({ ...setup, bots: setup.bots.map((bot, i) => (i === index ? { ...bot, ...changes } : bot)) });

  const rule = <Name extends keyof typeof RULE_VALUES>(name: Name, title: TextKey, label: (value: GameSetup[Name]) => string) => (
    <Choice
      name={name}
      title={text(title)}
      value={String(setup[name])}
      options={(RULE_VALUES[name] as readonly unknown[] as readonly GameSetup[Name][]).map((value) => ({ value: String(value), label: label(value) }))}
      onChange={(chosen) => setSetup({ ...setup, [name]: RULE_VALUES[name].find((value) => String(value) === chosen) })}
    />
  );

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setStarting(true);
    saveSetup(setup);
    await start(setup, text('game.me'));
    window.location.hash = hrefOf('game');
  };

  return (
    <main className="page">
      <PageHeader title={text('new.title')} />
      {current ? <p>{text('new.replaces')}</p> : null}
      <DailyGame />
      <form className="new-game" onSubmit={onSubmit}>
        <Choice
          name="count"
          title={text('new.opponents')}
          value={String(setup.bots.length)}
          options={['1', '2', '3'].map((value) => ({ value, label: value }))}
          onChange={(value) => setCount(Number(value))}
        />
        <div className="bots">
          {setup.bots.map((bot, i) => (
            <fieldset key={i} className="bot card">
              <legend><Avatar face={faceOfPlayer({ kind: 'bot', name: BOT_NAMES[i]! })} /> {BOT_NAMES[i]}</legend>
              <label htmlFor={`level-${i}`}>{text(`level.${bot.level}` as TextKey)}</label>
              <input id={`level-${i}`} type="range" min={0} max={MAX_LEVEL} value={bot.level} onChange={(e) => setBot(i, { level: Number(e.target.value) })} />
            </fieldset>
          ))}
        </div>
        <details>
          <summary>{text('new.options')}</summary>
          {setup.bots.map((bot, i) => (
            <p key={i} className="persona">
              <label htmlFor={`persona-${i}`}>{BOT_NAMES[i]}</label>
              <select id={`persona-${i}`} value={bot.persona} onChange={(e) => setBot(i, { persona: PERSONAS[e.target.selectedIndex]! })}>
                {PERSONAS.map((persona) => <option key={persona} value={persona}>{text(`persona.${persona}`)}</option>)}
              </select>
            </p>
          ))}
          {rule('format', 'new.format', (value) => text(`new.format.${value}`))}
          {rule('openingPoints', 'new.opening', String)}
          {rule('openingRun', 'new.run', (value) => text(`new.run.${value ?? 'none'}`))}
          {rule('playAfterDraw', 'new.afterDraw', (value) => text(`new.afterDraw.${value ?? false}`))}
          {rule('turnSeconds', 'new.time', (seconds) => (seconds === null ? text('new.time.none') : text('new.time.seconds', { seconds })))}
          {setup.turnSeconds === null ? null : rule('timeoutDraw', 'new.penalty', String)}
          {rule('hints', 'new.hints', (value) => text(`new.hints.${value ?? true}`))}
        </details>
        {isDefaultRules(rulesOf(setup)) ? null : <p>{text('over.unranked')}</p>}
        <button type="submit" className="button" disabled={starting}>{text('new.start')}</button>
      </form>
    </main>
  );
}
