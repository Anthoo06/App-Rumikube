// La table en ligne ouverte dans l'application : le réseau, le chiffrement et la partie, reliés ensemble.
import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { useCurrentGame } from '../game/current';
import type { GameSetup, OnlineSeats } from '../game/match';
import type { GameSession } from '../game/session';
import { hrefOf, routeOf } from '../router';
import { useFriends } from './friends-store';
import { connectRelays, type Relay } from './relay';
import { Room, type RoomOptions } from './room';
import { newCode, seal, secretOf, unseal } from './secret';
import { startOnline } from './start';

interface OnlineStore {
  room: Room | null;
  create: (name: string) => void;
  join: (code: string, name: string) => void;
  /** Lance la partie avec les amis présents. Réservé à l'hôte. */
  start: (setup: GameSetup) => Promise<void>;
  leave: () => void;
  /** Sort d'une partie que les autres continuent. On peut y revenir par « Reprendre ». */
  quit: () => void;
}

const ID_KEY = 'rumikube.online';

/** Le même d'une fois sur l'autre : après une coupure, l'ami retrouve sa place. Ne dit rien de l'appareil. */
function myId(): string {
  try {
    const kept = localStorage.getItem(ID_KEY);
    if (kept) return kept;
    const id = crypto.randomUUID();
    localStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export const useOnline = create<OnlineStore>()((set, get) => {
  let connection: { wake: () => void; close: () => void } | null = null;

  function enter(options: Pick<RoomOptions, 'code' | 'isHost' | 'me' | 'name' | 'people' | 'bots'>): Room {
    get().leave();
    const { friends } = useFriends.getState();
    friends?.forgetInvited();
    const tag = friends?.view().tag;
    const secret = secretOf(options.code);
    let relay: Relay | null = null;
    // L'ordre doit rester celui de la partie, malgré le chiffrement.
    let sending: Promise<unknown> = secret;
    let reading: Promise<unknown> = secret;
    const isOpen = () => get().room === room;
    const room = new Room({
      ...options,
      ...(tag && { tag }),
      send: (message) => { sending = sending.then(async () => relay?.send(await seal(await secret, message))).catch(console.warn); },
      onRound: async (match) => { if (isOpen()) await useCurrentGame.getState().play(() => match, ''); },
    });
    set({ room });
    connection = {
      wake: () => relay?.wake(),
      // Le temps que l'au revoir parte.
      close: () => void sending.finally(() => setTimeout(() => relay?.close(), 300)),
    };
    void secret.then(({ topic, key }) => {
      if (!isOpen()) return;
      relay = connectRelays(
        topic,
        (payload) => { reading = reading.then(async () => { if (isOpen()) void room.receive(await unseal({ key }, payload)); }); },
        (isOnline) => { if (isOpen()) room.setOnline(isOnline); },
      );
    }).catch(console.error);
    return room;
  }

  /** La partie à l'écran a changé : elle est de cette table, d'une table à rouvrir, ou d'ailleurs. */
  function follow(session: GameSession | null) {
    const online = session?.view().match.online;
    const { room } = get();
    if (!session) return;
    if (!online) return get().leave();
    if (room?.view().code === online.code) return room.attach(session);
    reopen(online, session).attach(session);
  }

  function reopen({ code, me: seat, people }: OnlineSeats, session: GameSession): Room {
    const { seats } = session.view().state;
    const known = people.flatMap((id, i) => (id === null ? [] : [{ id, name: seats[i]!.name, isHere: true }]));
    return enter({ code, isHost: seat === 0, me: people[seat]!, name: seats[seat]!.name, people: known, bots: seats.length - known.length });
  }

  useCurrentGame.subscribe(({ session }, before) => { if (session !== before.session) follow(session); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    connection?.wake();
    get().room?.beat();
  });
  // Quitter l'écran sans partie en cours, c'est quitter la table.
  window.addEventListener('hashchange', () => {
    const { room } = get();
    if (room && !room.isPlaying() && !['online', 'game', 'rules'].includes(routeOf(window.location.hash))) get().leave();
  });

  return {
    room: null,
    create(name) { enter({ code: newCode(), isHost: true, me: myId(), name }); },
    join(code, name) { enter({ code, isHost: false, me: myId(), name }); },
    async start(setup) {
      const { room } = get();
      if (!room) return;
      const { code, people } = room.view();
      if (people.filter(({ isHere }) => isHere).length < 2) {
        window.location.hash = hrefOf('online');
        return;
      }
      await useCurrentGame.getState().play((core) => startOnline(core, setup, code, people, crypto.randomUUID()), '');
    },
    leave() {
      const { room } = get();
      if (!room) return;
      room.leave();
      set({ room: null });
      connection!.close();
      connection = null;
    },
    quit() {
      window.addEventListener('hashchange', () => {
        get().leave();
        useCurrentGame.getState().close();
      }, { once: true });
      window.location.hash = hrefOf('home');
    },
  };
});

const NEVER = () => () => {};
const NOTHING = () => null;
/** La table, mise à jour toute seule. */
export function useRoom() {
  const room = useOnline((online) => online.room);
  const view = useSyncExternalStore(room?.subscribe ?? NEVER, room?.view ?? NOTHING);
  return room && view ? { room, view } : null;
}
