import { useState, type FormEvent } from 'react';
import type { TextKey } from '../i18n';
import { useCurrentGame } from '../game/current';
import { BOT_NAMES, isDefaultRules, rulesOf, type BotSetup, type GameSetup } from '../game/match';
import { DEFAULT_SETUP, MAX_LEVEL, PERSONAS, RULE_VALUES, loadSetup, saveSetup } from '../game/setup';
import { hrefOf } from '../router';
import { useSavedMatch } from '../storage/hooks';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Choice } from '../ui/Choice';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';
import './NewGame.css';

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
        {current ? <p>{text('new.replaces')}</p> : null}
        <button type="submit" className="button" disabled={starting}>{text('new.start')}</button>
      </form>
    </main>
  );
}
