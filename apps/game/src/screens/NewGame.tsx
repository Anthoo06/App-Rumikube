import { useState, type FormEvent } from 'react';
import type { TextKey } from '../i18n';
import { useCurrentGame } from '../game/current';
import { BOT_NAMES, isDefaultRules, rulesOf, type BotSetup, type GameSetup } from '../game/match';
import { DEFAULT_SETUP, MAX_LEVEL, PERSONAS, RULE_VALUES, loadSetup, saveSetup } from '../game/setup';
import { hrefOf, useParams } from '../router';
import { useActiveProfile, useSavedMatch } from '../storage/hooks';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Choice } from '../ui/Choice';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';
import './NewGame.css';

/** `mode` : regarder les bots, ou jouer à plusieurs sur le même appareil. Sinon, moi contre des bots. */
export function NewGame() {
  const text = useText();
  const mode = useParams().get('mode');
  const isWatching = mode === 'regarder';
  const isShared = mode === 'plusieurs';
  const start = useCurrentGame((game) => game.start);
  const profile = useActiveProfile();
  const [setup, setSetup] = useState<GameSetup>(() => {
    const saved = loadSetup();
    return isWatching && saved.bots.length < 2 ? { ...saved, bots: [saved.bots[0]!, saved.bots[0]!] } : saved;
  });
  const [names, setNames] = useState<string[]>(['', '']);
  const nameOf = (index: number) => names[index]!.trim() || (index === 0 && profile?.name) || text('new.player', { index: index + 1 });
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
    if (isWatching) await start({ ...setup, watch: true }, '');
    else if (isShared) await start({ ...setup, players: names.map((_, i) => nameOf(i)) }, '');
    else {
      saveSetup(setup);
      await start(setup, text('game.me'));
    }
    window.location.hash = hrefOf('game');
  };

  return (
    <main className="page">
      <PageHeader title={text(isWatching ? 'modes.watch' : isShared ? 'modes.shared' : 'new.title')} back={isWatching || isShared ? 'modes' : 'home'}>
        <a className="icon help" href={hrefOf('rules')} aria-label={text('rules.title')} title={text('rules.title')}><b aria-hidden="true">?</b></a>
      </PageHeader>
      {current ? <p>{text('new.replaces')}</p> : null}
      <form className="new-game" onSubmit={onSubmit}>
        <Choice
          name="count"
          title={text(isWatching || isShared ? 'new.players' : 'new.opponents')}
          value={String(isShared ? names.length : setup.bots.length)}
          options={(isShared ? ['2', '3', '4'] : isWatching ? ['2', '3'] : ['1', '2', '3']).map((value) => ({ value, label: value }))}
          onChange={(value) => (isShared ? setNames(Array.from({ length: Number(value) }, (_, i) => names[i] ?? '')) : setCount(Number(value)))}
        />
        <div className="bots">
          {isShared ? names.map((name, i) => (
            <label key={i} className="person card">
              <Avatar face={faceOfPlayer({ kind: 'human', name }, i)} />
              <input type="text" value={name} placeholder={nameOf(i)} aria-label={text('new.player', { index: i + 1 })} maxLength={20} autoComplete="off"
                onChange={(e) => setNames(names.map((other, j) => (j === i ? e.target.value : other)))} />
            </label>
          )) : setup.bots.map((bot, i) => (
            <fieldset key={i} className="bot card">
              <legend><Avatar face={faceOfPlayer({ kind: 'bot', name: BOT_NAMES[i]! })} /> {BOT_NAMES[i]}</legend>
              <label htmlFor={`level-${i}`}>{text(`level.${bot.level}` as TextKey)}</label>
              <input id={`level-${i}`} type="range" min={0} max={MAX_LEVEL} value={bot.level} onChange={(e) => setBot(i, { level: Number(e.target.value) })} />
            </fieldset>
          ))}
        </div>
        <details>
          <summary>{text('new.options')}</summary>
          {isShared ? null : setup.bots.map((bot, i) => (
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
          {isWatching ? null : rule('hints', 'new.hints', (value) => text(`new.hints.${value ?? true}`))}
          {isWatching || isShared ? null : rule('guided', 'new.guided', (value) => text(`new.hints.${value ?? false}`))}
        </details>
        {isWatching || isShared || (isDefaultRules(rulesOf(setup)) && !setup.guided) ? null : <p>{text('over.unranked')}</p>}
        <button type="submit" className="button" disabled={starting}>{text('new.start')}</button>
      </form>
    </main>
  );
}
