import { useEffect, useState, type FormEvent } from 'react';
import type { TextKey } from '../i18n';
import { useCurrentGame } from '../game/current';
import { BOT_NAMES } from '../game/match';
import { MAX_LEVEL, loadSetup, saveSetup } from '../game/setup';
import { openFriends, useFriendsView } from '../online/friends-store';
import { MAX_PEOPLE, type Person, type RoomView } from '../online/room';
import { readCode, showCode } from '../online/secret';
import { useOnline, useRoom } from '../online/store';
import { hrefOf, useParams } from '../router';
import { useSavedMatch } from '../storage/hooks';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Choice } from '../ui/Choice';
import { MyName, useMyName } from '../ui/MyName';
import { PageHeader } from '../ui/PageHeader';
import { RuleChoices } from '../ui/RuleChoices';
import { ShareText } from '../ui/ShareText';
import { useText } from '../useText';
import './OnlineScreen.css';

/** Jouer avec des amis, chacun chez soi. */
export function OnlineScreen() {
  const text = useText();
  const open = useRoom();
  const session = useCurrentGame((game) => game.session);
  const code = open?.view.code;
  // Mon tag, pour ceux de la table qui voudraient m'ajouter.
  useEffect(() => void openFriends(), []);
  // Dès que la partie commence, elle prend la place de cet écran.
  useEffect(() => {
    if (code && session?.view().match.online?.code === code && session.view().phase !== 'over') window.location.replace(hrefOf('game'));
  }, [session, code]);
  return (
    <main className="page online">
      <PageHeader title={text('online.title')} />
      {!open ? <Door /> : open.view.refused ? <Refused view={open.view} /> : open.view.people.length === 0 ? <Search view={open.view} /> : <Lobby view={open.view} />}
    </main>
  );
}

/** Créer une table, ou entrer dans celle d'un ami. */
function Door() {
  const text = useText();
  const saved = useSavedMatch();
  const me = useMyName();
  const { name } = me;
  const [typedCode, setTypedCode] = useState(useParams().get('code') ?? '');
  const code = readCode(typedCode);

  const onCreate = () => { me.keep(); useOnline.getState().create(name); };
  const onJoin = (event: FormEvent) => {
    event.preventDefault();
    if (!code || !name) return;
    me.keep();
    useOnline.getState().join(code, name);
  };

  return (
    <>
      {saved ? <p>{text('new.replaces')}</p> : null}
      <MyName {...me} />
      <button type="button" className="button" disabled={!name} onClick={onCreate}>{text('online.create')}</button>
      <form className="card" onSubmit={onJoin}>
        <label className="named">{text('online.code')}
          <input type="text" className="code" value={typedCode} placeholder="ABCD-EFGH" maxLength={12} autoComplete="off" autoCapitalize="characters" spellCheck={false}
            aria-invalid={typedCode.replace(/[\s-]/g, '').length >= 8 && !code} onChange={(event) => setTypedCode(event.target.value)} />
        </label>
        <button type="submit" className="button" disabled={!name || !code}>{text('online.join')}</button>
      </form>
      <a className="button quiet" href={hrefOf('new', { mode: 'plusieurs' })}>{text('modes.shared')}</a>
      <a className="button quiet" href={hrefOf('friends')}>{text('friends.title')}</a>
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
      <ShareText shown={showCode(code)} href={hrefOf('online', { code: showCode(code) })} message="online.invite" />
      {isOnline ? null : <p role="status">{text('online.connecting')}</p>}
      <ul className="people" aria-label={text('new.players')}>
        {people.map((person, i) => (
          <li key={person.id} className="card" data-away={!person.isHere || undefined}><Avatar face={faceOfPlayer({ kind: 'human', name: person.name }, i)} /><span>{person.name}</span><AddPerson person={person} /></li>
        ))}
        {Array.from({ length: Math.min(bots, MAX_PEOPLE - people.length) }, (_, i) => (
          <li key={`bot-${i}`} className="card"><Avatar face={faceOfPlayer({ kind: 'bot', name: BOT_NAMES[i]! })} />{BOT_NAMES[i]}</li>
        ))}
      </ul>
      <InviteFriends code={code} people={people} />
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

/** Chacun à la table peut inviter ses propres amis, pas seulement l'hôte. */
function InviteFriends({ code, people }: { code: string; people: readonly Person[] }) {
  const text = useText();
  const open = useFriendsView();
  if (!open || people.length >= MAX_PEOPLE) return null;
  const { friends, view: { contacts, online, invited } } = open;
  const seated = new Set(people.map(({ tag }) => tag));
  const shown = contacts.filter(({ tag, state }) => state === 'friend' && !seated.has(tag)).sort((a, b) => Number(online.has(b.tag)) - Number(online.has(a.tag)) || a.name.localeCompare(b.name));
  if (shown.length === 0) return null;
  return (
    <ul className="friends" aria-label={text('friends.title')}>
      {shown.map(({ tag, name }) => (
        <li key={tag} className="card">
          <span className="who"><b>{name}</b> <small>{text(online.has(tag) ? 'friends.here' : 'friends.away')}</small></span>
          {!online.has(tag) ? null : invited.has(tag) ? <span role="status">{text('friends.invited')}</span>
            : <button type="button" className="button" aria-label={text('friends.inviteName', { name })} onClick={() => friends.invite(tag, code)}>{text('friends.invite')}</button>}
        </li>
      ))}
    </ul>
  );
}

/** Ajouter en ami quelqu'un de la table, sans taper son tag. */
function AddPerson({ person: { tag, name } }: { person: Person }) {
  const text = useText();
  const open = useFriendsView();
  if (!open || !tag || readCode(tag) !== tag || tag === open.view.tag) return null;
  const state = open.view.contacts.find((contact) => contact.tag === tag)?.state;
  if (state === 'friend') return null;
  if (state === 'sent') return <small>{text('friends.sent')}</small>;
  return <button type="button" className="button quiet" aria-label={text('friends.addName', { name })} onClick={() => open.friends.add(tag, name)}>{text('friends.add')}</button>;
}
