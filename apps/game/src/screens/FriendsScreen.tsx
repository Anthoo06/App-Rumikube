import { useEffect, useState, type FormEvent } from 'react';
import type { Contact } from '../online/friends';
import { openFriends, useFriendsView } from '../online/friends-store';
import { readTag, showTag } from '../online/identity';
import { showCode } from '../online/secret';
import { hrefOf, useParams } from '../router';
import { Icon } from '../ui/Icon';
import { MyName, useMyName } from '../ui/MyName';
import { PageHeader } from '../ui/PageHeader';
import { ShareText } from '../ui/ShareText';
import { useText } from '../useText';
import './OnlineScreen.css';

const ORDER = { asked: 0, friend: 1, sent: 2, refused: 3 };

/** Mon tag, et ceux que je connais. */
export function FriendsScreen() {
  const text = useText();
  const me = useMyName();
  const open = useFriendsView();
  const asked = useParams().get('tag') ?? '';
  const [typed, setTyped] = useState(asked);
  useEffect(() => void openFriends(), []);
  const tag = readTag(typed);
  const isMine = tag !== null && tag === open?.view.tag;

  const onAdd = (event: FormEvent) => {
    event.preventDefault();
    if (!tag || !open || isMine) return;
    me.keep();
    open.friends.add(tag, typed.includes('#') ? typed.slice(0, typed.lastIndexOf('#')) : showCode(tag));
    setTyped('');
  };

  const shown = open ? showTag(me.name, open.view.tag) : '';
  const contacts = (open?.view.contacts ?? []).filter(({ state }) => state !== 'refused')
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || Number(open!.view.online.has(b.tag)) - Number(open!.view.online.has(a.tag)) || a.name.localeCompare(b.name));
  return (
    <main className="page online">
      <PageHeader title={text('friends.title')} back="online" />
      <MyName {...me} />
      {open && me.name ? <><p className="code tag" aria-label={text('friends.mine')}>{shown}</p><ShareText shown={shown} href={hrefOf('friends', { tag: shown })} message="friends.share" /></> : null}
      <form className="card" onSubmit={onAdd}>
        <label className="named">{text('friends.tag')}
          <input type="text" className="tag" value={typed} placeholder="Ana#ABCD-EFGH" maxLength={40} autoComplete="off" spellCheck={false} aria-invalid={isMine} onChange={(event) => setTyped(event.target.value)} />
        </label>
        {isMine ? <p role="alert">{text('friends.isMine')}</p> : null}
        <button type="submit" className="button" disabled={!tag || isMine || !open || !me.name}>{text('friends.add')}</button>
      </form>
      {contacts.length === 0 ? null : (
        <ul className="friends" aria-label={text('friends.title')}>
          {contacts.map((contact) => <Row key={contact.tag} contact={contact} isHere={open!.view.online.has(contact.tag)} />)}
        </ul>
      )}
    </main>
  );
}

function Row({ contact: { tag, name, state }, isHere }: { contact: Contact; isHere: boolean }) {
  const text = useText();
  const { friends } = useFriendsView()!;
  const [isRemoving, setRemoving] = useState(false);
  return (
    <li className="card">
      <span className="who"><b>{name}</b> <small>{text(state === 'asked' ? 'friends.asked' : state === 'sent' ? 'friends.sent' : isHere ? 'friends.here' : 'friends.away')}</small></span>
      {state === 'asked' ? (
        <>
          <button type="button" className="button" onClick={() => friends.accept(tag)}>{text('friends.accept')}</button>
          <button type="button" className="button quiet" onClick={() => friends.refuse(tag)}>{text('friends.refuse')}</button>
        </>
      ) : isRemoving ? (
        <>
          <button type="button" className="button" onClick={() => friends.remove(tag)}>{text('friends.remove')}</button>
          <button type="button" className="button quiet" onClick={() => setRemoving(false)}>{text('friends.keep')}</button>
        </>
      ) : <button type="button" className="icon" aria-label={text('friends.removeName', { name })} title={text('friends.remove')} onClick={() => setRemoving(true)}><Icon name="trash" /></button>}
    </li>
  );
}
