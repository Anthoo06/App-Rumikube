import { useEffect, useRef, useState } from 'react';
import { useActiveProfile } from '../storage/hooks';
import { storage } from '../storage/storage';
import { useText } from '../useText';

/** Le nom que les autres verront : celui du profil. `keep` l'enregistre. */
export function useMyName() {
  const profile = useActiveProfile();
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? profile?.name ?? '';
  const name = value.trim();
  const keep = () => { if (profile && name && profile.name !== name) storage.renameProfile(profile.id, name).catch(console.warn); };
  return { value, name, setTyped, keep };
}

export function MyName({ value, setTyped, keep }: ReturnType<typeof useMyName>) {
  const text = useText();
  // En quittant l'écran sans sortir du champ, le nom tapé reste aussi.
  const latest = useRef(keep);
  latest.current = keep;
  useEffect(() => () => latest.current(), []);
  return (
    <label className="named">{text('online.name')}
      <input type="text" value={value} maxLength={20} autoComplete="off" onChange={(event) => setTyped(event.target.value)} onBlur={keep} />
    </label>
  );
}
