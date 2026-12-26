import { useOnline } from '../online/store';
import { myName, useFriendsView } from '../online/friends-store';
import { hrefOf, useRoute } from '../router';
import { useSavedMatch } from '../storage/hooks';
import { useText } from '../useText';
import './FriendBanner.css';

/** Une invitation ou une demande d'ami, par-dessus n'importe quel écran. Une à la fois. */
export function FriendBanner() {
  const text = useText();
  const open = useFriendsView();
  const route = useRoute();
  const saved = useSavedMatch();
  if (!open) return null;
  const { friends, view: { invites, contacts } } = open;
  const invite = invites.at(-1);
  if (invite) {
    const onJoin = () => {
      friends.dismiss(invite.code);
      useOnline.getState().join(invite.code, myName());
      window.location.hash = hrefOf('online');
    };
    return (
      <aside className="friend-banner" role="status">
        <p><b>{text('friends.invites', { name: invite.name })}</b>{saved ? <> {text('new.replaces')}</> : null}</p>
        <button type="button" className="button" onClick={onJoin}>{text('online.join')}</button>
        <button type="button" className="button quiet" onClick={() => friends.dismiss(invite.code)}>{text('friends.later')}</button>
      </aside>
    );
  }
  const asked = route === 'friends' ? undefined : contacts.find(({ state }) => state === 'asked');
  if (!asked) return null;
  return (
    <aside className="friend-banner" role="status">
      <p><b>{text('friends.asks', { name: asked.name })}</b></p>
      <button type="button" className="button" onClick={() => friends.accept(asked.tag)}>{text('friends.accept')}</button>
      <button type="button" className="button quiet" onClick={() => friends.refuse(asked.tag)}>{text('friends.refuse')}</button>
    </aside>
  );
}
