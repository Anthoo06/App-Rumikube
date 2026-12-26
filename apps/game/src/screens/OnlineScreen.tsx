import { useEffect, useState, type FormEvent } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import type { TextKey } from '../i18n';
import { useCurrentGame } from '../game/current';
import { BOT_NAMES } from '../game/match';
import { MAX_LEVEL, loadSetup, saveSetup } from '../game/setup';
import { MAX_PEOPLE, type RoomView } from '../online/room';
import { readCode, showCode } from '../online/secret';
import { useOnline, useRoom } from '../online/store';
import { hrefOf, useParams } from '../router';
import { useActiveProfile, useSavedMatch } from '../storage/hooks';
import { storage } from '../storage/storage';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Choice } from '../ui/Choice';
import { PageHeader } from '../ui/PageHeader';
import { RuleChoices } from '../ui/RuleChoices';
import { useText } from '../useText';
import './OnlineScreen.css';

/** Jouer avec des amis, chacun chez soi. */
export function OnlineScreen() {
  const text = useText();
  const open = useRoom();
  const session = useCurrentGame((game) => game.session);
  const code = open?.view.code;
  // Dès que la partie commence, elle prend la place de cet écran.
  useEffect(() => {
    if (code && session?.view().match.online?.code === code && session.view().phase !== 'over') window.location.replace(hrefOf('game'));
  }, [session, code]);
  return (
    <main className="page online">
      <PageHeader title={text('online.title')} back="modes" />
      {!open ? <Door /> : open.view.refused ? <Refused view={open.view} /> : open.view.people.length === 0 ? <Search view={open.view} /> : <Lobby view={open.view} />}
    </main>
  );
}

/** Créer une table, ou entrer dans celle d'un ami. */
function Door() {
  const text = useText();
  const profile = useActiveProfile();
  const saved = useSavedMatch();
  const asked = useParams().get('code') ?? '';
  const [typedName, setTypedName] = useState<string | null>(null);
  const [typedCode, setTypedCode] = useState(asked);
  const name = (typedName ?? profile?.name ?? '').trim();
  const code = readCode(typedCode);

  /** Le nom choisi ici devient celui du profil, s'il n'en avait pas. */
  const keepName = () => { if (profile && !profile.name) storage.renameProfile(profile.id, name).catch(console.warn); };
  const onCreate = () => { keepName(); useOnline.getState().create(name); };
  const onJoin = (event: FormEvent) => {
    event.preventDefault();
    if (!code || !name) return;
    keepName();
    useOnline.getState().join(code, name);
  };

  return (
    <>
      {saved ? <p>{text('new.replaces')}</p> : null}
      <label className="named">{text('online.name')}
        <input type="text" value={typedName ?? profile?.name ?? ''} maxLength={20} autoComplete="off" onChange={(event) => setTypedName(event.target.value)} />
      </label>
      <button type="button" className="button" disabled={!name} onClick={onCreate}>{text('online.create')}</button>
      <form className="card" onSubmit={onJoin}>
        <label className="named">{text('online.code')}
          <input type="text" className="code" value={typedCode} placeholder="ABCD-EFGH" maxLength={12} autoComplete="off" autoCapitalize="characters" spellCheck={false}
            aria-invalid={typedCode.replace(/[\s-]/g, '').length >= 8 && !code} onChange={(event) => setTypedCode(event.target.value)} />
        </label>
        <button type="submit" className="button" disabled={!name || !code}>{text('online.join')}</button>
      </form>
    </>
  );
}

const Leave = () => {
  const text = useText();
  return <button type="button" className="button quiet" onClick={() => useOnline.getState().leave()}>{text('online.leave')}</button>;
};

function Refused({ view: { refused, people } }: { view: RoomView }) {
  const text = useText();
  return <><p role="alert">{text(`online.refused.${refused!}`, { name: people[0]?.name ?? '' })}</p><Leave /></>;
}

const PATIENCE = 12_000;

function Search({ view: { code, isOnline } }: { view: RoomView }) {
  const text = useText();
  const [isLong, setLong] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), PATIENCE);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <p className="code">{showCode(code)}</p>
      <p role="status">{text(!isLong ? 'online.connecting' : isOnline ? 'online.nobody' : 'online.offline')}</p>
      <Leave />
    </>
  );
}

function Lobby({ view: { code, isHost, isOnline, people, bots } }: { view: RoomView }) {
  const text = useText();
  const room = useOnline((online) => online.room)!;
  const [setup, setSetup] = useState(loadSetup);
  const [isStarting, setStarting] = useState(false);
  const here = people.filter((person) => person.isHere).length;
  const level = setup.bots[0]!.level;

  const onStart = async () => {
    setStarting(true);
    // Le nombre de bots choisi pour jouer seul ne change pas.
    saveSetup(setup);
    try {
      await useOnline.getState().start({ ...setup, bots: Array.from({ length: bots }, () => setup.bots[0]!) });
    } finally {
      setStarting(false);
    }
  };

  return (
    <>
      <p className="code">{showCode(code)}</p>
      <ShareCode code={code} />
      {isOnline ? null : <p role="status">{text('online.connecting')}</p>}
      <ul className="people" aria-label={text('new.players')}>
        {people.map(({ id, name, isHere }, i) => (
          <li key={id} className="card" data-away={!isHere || undefined}><Avatar face={faceOfPlayer({ kind: 'human', name }, i)} />{name}</li>
        ))}
        {Array.from({ length: Math.min(bots, MAX_PEOPLE - people.length) }, (_, i) => (
          <li key={`bot-${i}`} className="card"><Avatar face={faceOfPlayer({ kind: 'bot', name: BOT_NAMES[i]! })} />{BOT_NAMES[i]}</li>
        ))}
      </ul>
      {isHost ? (
        <>
          {people.length === MAX_PEOPLE ? null : (
            <Choice name="bots" title={text('online.bots')} value={String(bots)} onChange={(value) => room.setBots(Number(value))}
              options={Array.from({ length: MAX_PEOPLE - people.length + 1 }, (_, i) => ({ value: String(i), label: String(i) }))} />
          )}
          {bots === 0 ? null : (
            <label className="named">{text(`level.${level}` as TextKey)}
              <input type="range" min={0} max={MAX_LEVEL} value={level} onChange={(event) => setSetup({ ...setup, bots: setup.bots.map((bot) => ({ ...bot, level: Number(event.target.value) })) })} />
            </label>
          )}
          <details><summary>{text('new.options')}</summary><RuleChoices setup={setup} onChange={setSetup} /></details>
          <button type="button" className="button" disabled={here < 2 || isStarting} onClick={() => void onStart()}>{text('new.start')}</button>
        </>
      ) : <p role="status">{text('online.waiting', { name: people[0]!.name })}</p>}
      <Leave />
    </>
  );
}

function ShareCode({ code }: { code: string }) {
  const text = useText();
  const [isCopied, setCopied] = useState(false);
  // L'application installée n'a pas d'adresse : le code seul.
  const shown = showCode(code);
  const content = isTauri() ? shown : window.location.href.split('#')[0] + hrefOf('online', { code: shown });
  return (
    <div className="share-code">
      <button type="button" className="button quiet" onClick={() => void navigator.clipboard.writeText(content).then(() => setCopied(true), () => setCopied(false))}>{text(isCopied ? 'editor.copied' : 'editor.copy')}</button>
      {'share' in navigator ? <button type="button" className="button quiet" onClick={() => void navigator.share({ text: text('online.invite', { code: content }) }).catch(() => {})}>{text('editor.send')}</button> : null}
    </div>
  );
}
