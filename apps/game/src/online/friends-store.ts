// Mes amis dans l'application. La connexion n'existe que si elle sert : au moins un ami, ou un écran en ligne ouvert.
import { useSyncExternalStore } from 'react';
import { liveQuery } from 'dexie';
import { create } from 'zustand';
import { storage } from '../storage/storage';
import { Friends, type Contact } from './friends';
import { newIdentity, tagOf, type Identity } from './identity';
import { connectRelays, type Relay } from './relay';

export interface SavedFriends { identity: Identity; contacts: Contact[] }

const KEY = 'rumikube.friends';
const STATES = ['sent', 'asked', 'friend', 'refused'];

async function readSaved(value: unknown): Promise<SavedFriends | null> {
  try {
    const { identity, contacts } = value as SavedFriends;
    if (typeof identity.privateKey !== 'object' || await tagOf(identity.publicKey) !== identity.tag) return null;
    return { identity, contacts: contacts.filter(({ tag, name, state, publicKey }) => typeof tag === 'string' && typeof name === 'string' && STATES.includes(state) && (state === 'sent' || typeof publicKey === 'string')) };
  } catch {
    return null;
  }
}

function load(): unknown {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

function save(saved: SavedFriends): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch (error) {
    console.warn(error);
  }
}

let name = '';
export const myName = (): string => name || 'Joueur';

let relay: Relay | null = null;
let opening: Promise<void> | null = null;

export const useFriends = create<{ friends: Friends | null }>()(() => ({ friends: null }));

/** Sans effet si c'est déjà fait. */
export function openFriends(): Promise<void> {
  return opening ??= (async () => {
    const saved = await readSaved(load()) ?? { identity: await newIdentity(), contacts: [] };
    save(saved);
    const { identity, contacts } = saved;
    name = (await storage.activeProfile().catch(() => undefined))?.name ?? '';
    liveQuery(() => storage.activeProfile()).subscribe({ next: (profile) => { name = profile?.name ?? ''; }, error: console.warn });
    const friends = new Friends({
      identity, contacts, name: myName,
      send: (payload, topic) => relay?.send(payload, topic),
      onContacts: (next) => save({ identity, contacts: [...next] }),
    });
    relay = connectRelays(await friends.topic(), (payload) => void friends.receive(payload), (isOnline) => { if (isOnline) friends.beat(true); });
    useFriends.setState({ friends });
  })().catch((error: unknown) => {
    // Un vieil appareil sans ces outils joue quand même.
    console.error(error);
    opening = null;
  });
}

/** Au démarrage : seulement si j'ai déjà quelqu'un dans ma liste. */
export function openFriendsIfAny(): void {
  if ((load() as Partial<SavedFriends> | null)?.contacts?.length) void openFriends();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  relay?.wake();
  useFriends.getState().friends?.beat(true);
});

/** Pour la sauvegarde : mon tag et mes amis suivent mes parties. */
export const friendsBackup = (): unknown => load();

/** Reprend le tag et les amis d'un fichier, si cet appareil n'a encore personne. */
export async function restoreFriends(value: unknown): Promise<void> {
  const saved = await readSaved(value);
  if (!saved || (await readSaved(load()))?.contacts.length) return;
  save(saved);
  relay?.close();
  relay = null;
  useFriends.getState().friends?.close();
  useFriends.setState({ friends: null });
  opening = null;
  openFriendsIfAny();
}

const NEVER = () => () => {};
const NOTHING = () => null;
export function useFriendsView() {
  const friends = useFriends((store) => store.friends);
  const view = useSyncExternalStore(friends?.subscribe ?? NEVER, friends?.view ?? NOTHING);
  return friends && view ? { friends, view } : null;
}
