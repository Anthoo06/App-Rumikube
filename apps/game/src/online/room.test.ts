import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { initCore, kindOf, type EngineMove, type PlayerView, type TableSet } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { DEFAULT_SETUP } from '../game/setup';
import { isMatchOver, nextRound, type GameSetup } from '../game/match';
import type { Places } from '../table/places';
import { GameSession } from '../game/session';
import { startOnline } from './start';
import { Room } from './room';

const core = await initCore(await readWasm());
const setup: GameSetup = { ...DEFAULT_SETUP, hints: false };
const engine = {
  botMove: async (view: PlayerView): Promise<EngineMove> => ({ type: view.poolCount > 0 ? 'draw' : 'pass' }),
  bestPlay: async () => null,
};

type Wire = { from: string; type: string };
let tables: Table[];
/** Vrai : le message se perd en route. */
let isLost: (message: Wire, to: string) => boolean;

/** Un appareil : sa table et sa partie. */
class Table {
  session: GameSession | null = null;
  readonly room: Room;
  constructor(readonly id: string, isHost = false) {
    this.room = new Room({
      code: 'ABCDEFGH', isHost, me: id, name: id.toUpperCase(),
      // Un vrai trajet : le message devient du texte, et passe par deux relais.
      send: (message) => {
        const text = JSON.stringify(message);
        for (const other of tables) for (let relay = 0; relay < 2; relay++) if (other !== this && !isLost(message as Wire, other.id)) void other.room.receive(JSON.parse(text));
      },
      onRound: async (match) => this.open(match),
    });
    tables.push(this);
    this.room.setOnline(true);
  }
  open(match: Parameters<typeof nextRound>[1]) {
    this.session?.dispose();
    this.session = new GameSession({ core, engine, match, pause: async () => {}, onChange: () => {} });
    this.room.attach(this.session);
    this.session.start();
  }
  start(bots = 0, changes: Partial<GameSetup> = {}) {
    const { people } = this.room.view();
    this.open(startOnline(core, { ...setup, ...changes, bots: Array.from({ length: bots }, () => ({ level: 3, persona: 'balanced' as const })) }, 'ABCDEFGH', people, `m${tables.length}${bots}`));
  }
  get state() { return this.session!.view().state; }
}

const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
beforeEach(() => {
  vi.useFakeTimers();
  tables = [];
  isLost = () => false;
});
afterEach(() => {
  for (const table of tables) { table.room.close(); table.session?.dispose(); }
  vi.useRealTimers();
});

const expectSame = () => { for (const { state } of tables) expect(state).toEqual(tables[0]!.state); };

/** Chacun pioche à son tour, sur son propre appareil. */
async function playOn(turns: number) {
  for (let i = 0; i < turns && !tables[0]!.state.result; i++) {
    const table = tables.find(({ session }) => session?.view().phase === 'human');
    table?.session!.draw();
    await settle(table ? 0 : 4000);
  }
}

test('on se retrouve à la table, chacun voit sa main, et la partie va au bout', async () => {
  const [host, guest] = [new Table('ana', true), new Table('tom')];
  await settle();
  expect(guest.room.view().people.map(({ name }) => name)).toEqual(['ANA', 'TOM']);
  expect(host.room.view().people).toEqual(guest.room.view().people);

  host.start();
  await settle();
  expect(guest.session!.view().match.online!.me).toBe(1);
  expect(tables.filter(({ session }) => session!.view().phase === 'human')).toHaveLength(1);
  await playOn(400);
  expect(host.state.result!.reason).toBe('blocked');
  expectSame();
  expect(guest.session!.view().match.scores).toEqual(host.session!.view().match.scores);
});

test('à quatre avec un bot : seul l’hôte le fait jouer', async () => {
  const host = new Table('ana', true);
  new Table('tom');
  new Table('eva');
  await settle();
  const thinks = vi.spyOn(engine, 'botMove');
  host.start(1);
  await playOn(20);
  await settle(4000);
  expect(host.state.turn).toBeGreaterThan(15);
  expectSame();
  expect(thinks.mock.calls.length).toBe(host.session!.view().history.filter(({ player }) => player === 3).length);
  thinks.mockRestore();
});

test('un tiers des messages perdus n’arrête pas la partie', async () => {
  const [host] = [new Table('ana', true), new Table('tom'), new Table('eva')];
  let seed = 7;
  isLost = () => (seed = (seed * 16807) % 2147483647) % 3 === 0;
  await settle(30_000);
  host.start();
  await settle(20_000);
  for (let i = 0; i < 40; i++) {
    tables.find(({ session }) => session?.view().phase === 'human')?.session!.draw();
    await settle(4000);
  }
  isLost = () => false;
  await settle(12_000);
  expect(host.state.turn).toBeGreaterThan(20);
  expectSame();
});

test('un ami coupé un moment rattrape la partie, même longue', async () => {
  const [host, guest] = [new Table('ana', true), new Table('tom'), new Table('eva')];
  await settle();
  host.start();
  await settle();
  await playOn(50);
  isLost = (message, to) => to === 'tom' || message.from === 'tom';
  await settle(16_000);
  expect(host.room.view().people.find(({ id }) => id === 'tom')!.isHere).toBe(false);
  expect(guest!.room.view().people[0]!.isHere).toBe(false);
  // L'hôte met un bot à sa place : la partie avance sans lui.
  host.room.replace('tom');
  await playOn(10);
  const { turn } = host.state;
  expect(guest!.state.turn).toBeLessThan(turn);
  isLost = () => false;
  await settle(12_000);
  expectSame();
  // De retour, il rejoue lui-même.
  await playOn(6);
  expectSame();
  expect(guest!.session!.view().history.filter(({ player }) => player === 1).length).toBeGreaterThan(0);
});

test('l’application rouverte retrouve la partie, chez l’invité comme chez l’hôte', async () => {
  const [host, guest] = [new Table('ana', true), new Table('tom')];
  await settle();
  host.start();
  await playOn(8);
  guest.room.close();
  tables = tables.filter((table) => table !== guest);
  await settle(5000);
  const back = new Table('tom');
  await settle(5000);
  expect(back.state).toEqual(host.state);
  expectSame();
});

test('un coup refusé par l’hôte est repris', async () => {
  const [host, guest] = [new Table('ana', true), new Table('tom')];
  await settle();
  host.start();
  await playOn(3);
  // L'invité joue alors que ce n'est pas son tour, par un message fabriqué.
  const count = host.session!.view().match.record.actions.length;
  if (host.state.current === 1) await playOn(1);
  const { match } = host.session!.view();
  await host.room.receive({ type: 'actions', key: match.record.initial.seed, start: match.record.actions.length, actions: [{ type: 'draw' }], n: Date.now() + 50, from: 'tom' });
  await settle(4000);
  expect(host.session!.view().match.record.actions.length).toBeLessThanOrEqual(count + 1);
  expect(guest.state).toEqual(host.state);
});

test('complet ou commencé : on n’entre pas ; partie finie, on peut', async () => {
  const host = new Table('ana', true);
  const [tom] = [new Table('tom'), new Table('eva'), new Table('max')];
  await settle();
  const late = new Table('zoe');
  await settle();
  expect(late.room.view().refused).toBe('full');
  tables = tables.filter((table) => table !== late);
  late.room.close();

  tom!.room.leave();
  tables = tables.filter((table) => table !== tom);
  await settle();
  expect(host.room.view().people).toHaveLength(3);
  host.start();
  await settle();
  const other = new Table('lou');
  await settle();
  expect(other.room.view().refused).toBe('started');
  tables = tables.filter((table) => table !== other);
  other.room.close();

  host.session!.resign();
  await settle();
  expect(isMatchOver(tables[1]!.session!.view().match)).toBe(true);
  const again = new Table('leo');
  await settle();
  expect(again.room.view().refused).toBe(null);
  expect(host.room.view().people).toHaveLength(4);
  host.start(0, { format: 'three' });
  await settle();
  expectSame();
});

test('manche suivante : tout le monde suit, avec les scores', async () => {
  const [host, guest] = [new Table('ana', true), new Table('tom')];
  await settle();
  host.start(0, { format: 'three' });
  await playOn(400);
  expect(host.state.result).not.toBe(null);
  host.open(nextRound(core, host.session!.view().match));
  await settle();
  expect(guest.state.result).toBe(null);
  expect(guest.session!.view().match.scores).toEqual(host.session!.view().match.scores);
  expectSame();
});

test('partir en pleine partie laisse la place à un bot ; l’hôte parti ferme la table', async () => {
  const [host, tom, eva] = [new Table('ana', true), new Table('tom'), new Table('eva')];
  await settle();
  host.start();
  await settle();
  tom!.room.leave();
  tables = tables.filter((table) => table !== tom);
  await playOn(9);
  expect(host.state.turn).toBeGreaterThan(8);
  expectSame();
  host.room.leave();
  await settle();
  expect(eva!.room.view().refused).toBe('closed');
});

test('un message abîmé est ignoré', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const [host, guest] = [new Table('ana', true), new Table('tom')];
  await settle();
  for (const { room } of tables) for (const bad of [null, 3, {}, { from: 'x', n: 1 }, { from: 'ana', n: 1e15, type: 'round' }, { from: 'tom', n: 1e13, type: 'actions', key: 'x' }]) await room.receive(bad);
  expect(host.room.view().people).toHaveLength(2);
  expect(guest.room.view().refused).toBe(null);
  warn.mockRestore();
});

/** Une tuile de sa main, posée à part. */
const arrange = (table: Table, sets: TableSet[], places: Places = {}) => table.room.arrange(sets, places, true);
const alone = ({ state }: Table) => [...state.table, { id: 'essai', tiles: [state.racks[state.current]![0]!] }];

test('la table que quelqu’un arrange se voit aussitôt chez les autres, sans rien jouer', async () => {
  new Table('ana', true);
  new Table('tom');
  new Table('eva');
  await settle();
  tables[0]!.start();
  await settle();
  // Chacun à son tour, hôte comme invités.
  for (let turn = 0; turn < 3; turn++) {
    const active = tables.find(({ session }) => session!.view().phase === 'human')!;
    const others = tables.filter((table) => table !== active);
    const before = active.state;
    const draft = alone(active);
    arrange(active, draft);
    await settle();
    for (const { session } of others) expect(session!.view()).toMatchObject({ phase: 'thinking', table: draft });
    // Il change d'avis, et reprend sa tuile.
    arrange(active, before.table);
    await settle();
    for (const { session } of others) expect(session!.view().table).toEqual(before.table);
    // Le brouillon perdu est redit, puis la pioche l'efface.
    isLost = ({ type }) => type === 'draft';
    arrange(active, draft);
    await settle();
    isLost = () => false;
    for (const { session } of others) expect(session!.view().table).toEqual(before.table);
    await settle(4000);
    for (const { session } of others) expect(session!.view().table).toEqual(draft);
    expectSame();
    active.session!.draw();
    await settle(4000);
    for (const { session } of tables) expect(session!.view().table).toEqual(before.table);
    expectSame();
  }
});

test('un brouillon faux, ou de quelqu’un dont ce n’est pas le tour, est ignoré', async () => {
  const [host] = [new Table('ana', true), new Table('tom'), new Table('eva')];
  await settle();
  host.start();
  await settle();
  const active = tables.find(({ session }) => session!.view().phase === 'human')!;
  const [watcher, other] = tables.filter((table) => table !== active) as [Table, Table];
  const { match, state } = watcher.session!.view();
  let number = Date.now() + 1e9;
  const real = { key: match.record.initial.seed, count: match.record.actions.length, type: 'draft' };
  const say = (from: Table, message: object) => watcher.room.receive({ ...real, from: from.id, n: number++, ...message });
  const [mine] = state.racks[state.current]!;
  const hidden = state.pool[0]!;
  const bad = [null, 3, [null], [{ id: 'x' }], [{ id: 'x', tiles: [] }], [{ id: 'x', tiles: [mine, mine] }], [{ id: 'x', tiles: [hidden] }], [{ id: 'x', tiles: [mine] }, { id: 'x', tiles: [state.racks[state.current]![1]] }]];
  for (const table of bad) await say(active, { table });
  await say(active, { table: alone(active), count: 9 });
  if (other !== host) await say(other, { table: alone(active) });
  expect(watcher.session!.view().table).toEqual([]);
  await say(active, { table: alone(active) });
  expect(watcher.session!.view().table).toEqual(alone(active));
});

test('le bot de l’hôte pose ses tuiles une à une chez les invités aussi', async () => {
  const [host, guest] = [new Table('ana', true), new Table('tom')];
  await settle();
  // Une donne où le bot tient trois mêmes nombres.
  const rules = { ...setup, openingPoints: 0 as const, openingRun: 'none' as const, bots: [{ level: 3, persona: 'balanced' as const }] };
  let group: number[] = [];
  let match = startOnline(core, rules, 'ABCDEFGH', host.room.view().people, 'b0');
  for (let i = 1; group.length < 3 || match.record.initial.current !== 0; i++) {
    match = startOnline(core, rules, 'ABCDEFGH', host.room.view().people, `b${i}`);
    const hand = match.record.initial.racks[2]!.filter((tile) => kindOf(tile) < 52);
    group = Array.from({ length: 13 }, (_, n) => [0, 1, 2].flatMap((color) => hand.find((tile) => kindOf(tile) === color * 13 + n) ?? [])).find(({ length }) => length === 3) ?? [];
  }
  const [a, b, c] = group as [number, number, number];
  const steps = [a, b, c].map((tile, index) => ({ tiles: [tile], from: { kind: 'rack' as const }, to: { setId: 'bot', index } }));
  const thinks = vi.spyOn(engine, 'botMove').mockResolvedValue({ type: 'play', tiles: [a, b, c], table: [{ id: 'bot', tiles: [a, b, c] }], steps });
  host.open(match);
  await settle();
  const seen: number[] = [];
  guest.session!.subscribe(() => seen.push(guest.session!.view().table.flatMap(({ tiles }) => tiles).length));
  await playOn(2);
  await settle(4000);
  thinks.mockRestore();
  expect(seen.filter((count, at) => count !== seen[at - 1])).toEqual(expect.arrayContaining([1, 2, 3]));
  expect(guest.state.table).toEqual([{ id: 'bot', tiles: [a, b, c] }]);
  expectSame();
});

test('une combinaison déplacée bouge chez tous, à son tour ou non, même si un message se perd', async () => {
  const [host] = [new Table('ana', true), new Table('tom'), new Table('eva')];
  await settle();
  host.start();
  await settle();
  const active = tables.find(({ session }) => session!.view().phase === 'human')!;
  const draft = alone(active);
  arrange(active, draft, { essai: { x: 2, y: 3 } });
  await settle();
  const places = () => tables.map(({ room }) => { const { x, y } = room.view().layout.essai!; return [x, y]; });
  expect(places()).toEqual([[2, 3], [2, 3], [2, 3]]);
  // Un autre la pousse, sans que le brouillon change.
  const other = tables.find((table) => table !== active && table !== host) ?? host;
  isLost = () => true;
  arrange(other, draft, { essai: { x: 5, y: 1 } });
  await settle();
  isLost = () => false;
  await settle(4000);
  expect(places()).toEqual([[5, 1], [5, 1], [5, 1]]);
  for (const { session } of tables) if (session !== active.session) expect(session!.view().table).toEqual(draft);
  // Un écran qui n'a fait que ranger tout seul ne déplace rien chez les autres.
  other.room.arrange(draft, { essai: { x: 8, y: 8 } }, other === host);
  await settle(4000);
  if (other !== host) expect(places()).toEqual([[5, 1], [5, 1], [5, 1]]);
});
