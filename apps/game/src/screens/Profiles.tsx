import { useState, type FormEvent } from 'react';
import { useCurrentGame } from '../game/current';
import { hrefOf } from '../router';
import { useActiveProfile, useProfiles } from '../storage/hooks';
import { storage, type Profile } from '../storage/storage';
import { Choice } from '../ui/Choice';
import { useText } from '../useText';
import './Profiles.css';

const MAX_NAME = 24;

export function Profiles() {
  const text = useText();
  const profiles = useProfiles();
  const active = useActiveProfile();
  const [newName, setNewName] = useState('');

  /** La partie ouverte appartient à l'ancien profil : elle est déjà enregistrée, on la ferme. */
  const change = (work: () => Promise<unknown>) => {
    useCurrentGame.getState().close();
    void work();
  };
  const onAdd = (event: FormEvent) => {
    event.preventDefault();
    if (!newName.trim()) return;
    change(() => storage.addProfile(newName));
    setNewName('');
  };

  return (
    <main className="page profiles">
      <nav><a className="button quiet" href={hrefOf('home')}>{text('app.back')}</a></nav>
      <h1 tabIndex={-1}>{text('profiles.title')}</h1>
      {profiles === null ? <p role="alert">{text('storage.error')}</p> : null}
      {profiles && active ? (
        <>
          <Choice
            name="profile"
            title={text('profiles.who')}
            value={active.id}
            options={profiles.map(({ id, name }) => ({ value: id, label: name || text('profiles.unnamed') }))}
            onChange={(id) => change(() => storage.selectProfile(id))}
          />
          <ActiveProfile key={active.id} profile={active} isLast={profiles.length === 1} onDelete={() => change(() => storage.deleteProfile(active.id))} />
          <form className="card" onSubmit={onAdd}>
            <label htmlFor="new-name">{text('profiles.new')}</label>
            <input id="new-name" type="text" maxLength={MAX_NAME} autoComplete="off" value={newName} onChange={(event) => setNewName(event.target.value)} />
            <button type="submit" className="button">{text('profiles.add')}</button>
          </form>
        </>
      ) : null}
    </main>
  );
}

function ActiveProfile({ profile, isLast, onDelete }: { profile: Profile; isLast: boolean; onDelete: () => void }) {
  const text = useText();
  const [name, setName] = useState(profile.name);
  const [isDeleting, setDeleting] = useState(false);
  return (
    <section className="card">
      <label htmlFor="name">{text('profiles.name')}</label>
      <input id="name" type="text" maxLength={MAX_NAME} autoComplete="off" value={name} onChange={(event) => {
        setName(event.target.value);
        void storage.renameProfile(profile.id, event.target.value);
      }} />
      {isLast ? null : isDeleting ? (
        <div role="group" className="sure">
          <p>{text('profiles.deleteSure', { name: profile.name || text('profiles.unnamed') })}</p>
          <button type="button" className="button" onClick={onDelete}>{text('profiles.deleteYes')}</button>
          <button type="button" className="button quiet" autoFocus onClick={() => setDeleting(false)}>{text('profiles.deleteNo')}</button>
        </div>
      ) : <button type="button" className="button quiet" onClick={() => setDeleting(true)}>{text('profiles.delete')}</button>}
    </section>
  );
}
