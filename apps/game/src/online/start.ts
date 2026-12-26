// Prépare une partie en ligne : les amis présents, puis les bots.
import type { CoreApi, Seat } from '@rumikube/bridge';
import { BOT_NAMES, ME, rulesOf, type GameSetup, type Match } from '../game/match';
import type { Person } from './room';

/** L'hôte a la première place. Aucun conseil en ligne : la partie se joue à armes égales. */
export function startOnline(core: CoreApi, setup: GameSetup, code: string, people: readonly Person[], id: string): Match {
  const here = people.filter(({ isHere }) => isHere);
  const bots = setup.bots.slice(0, 4 - here.length);
  const seats: Seat[] = [
    ...here.map(({ name }): Seat => ({ kind: 'human', name })),
    ...bots.map((bot, i): Seat => ({ kind: 'bot', name: BOT_NAMES[i]!, ...bot })),
  ];
  const online = { code, me: ME, people: [...here.map((person) => person.id), ...bots.map(() => null)] };
  const { guided: _, players: _players, watch: _watch, ...rules } = setup;
  const fair: GameSetup = { ...rules, bots, hints: false, undo: false };
  return {
    version: 1, id, setup: fair, scores: [], assisted: true, online,
    record: { version: 1, initial: core.createGame(`${id}:1`, seats, rulesOf(fair)), actions: [] },
  };
}
