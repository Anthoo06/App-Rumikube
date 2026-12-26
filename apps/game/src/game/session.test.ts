import { afterEach, expect, test, vi } from 'vitest';
import { initCore, type Action, type CoreApi, type EngineApi, type EngineMove, type GameState, type PlayerView, type TableSet } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { nextRound, startMatch, type GameSetup, type Match } from './match';
import { GameSession, type SessionOptions } from './session';
import { applyStep } from './steps';

const core = await initCore(await readWasm());

const setup = (bots: number, changes: Partial<GameSetup> = {}): GameSetup => ({
  bots: Array.from({ length: bots }, () => ({ level: 3, persona: 'balanced' as const })),
  openingPoints: 30, turnSeconds: null, timeoutDraw: 1, format: 'one', ...changes,
});
const engine = (
  botMove: (view: PlayerView, signal?: AbortSignal) => Promise<EngineMove>,
  bestPlay: EngineApi['bestPlay'] = async () => null,
): Pick<EngineApi, 'botMove' | 'bestPlay'> => ({ botMove: (view, _level, _persona, _seed, signal) => botMove(view, signal), bestPlay });
const passive = engine(async (view) => ({ type: view.poolCount > 0 ? 'draw' : 'pass' }));

const sessions: GameSession[] = [];
afterEach(() => { for (const session of sessions.splice(0)) session.dispose(); });

/** `first` : joueur qui commence. */
function open(first: number, options: Partial<SessionOptions> = {}, bots = 1, rules: CoreApi = core) {
  const seed = Array.from({ length: 200 }, (_, i) => `t${i}`).find((s) => startMatch(core, setup(bots), 'Moi', s).record.initial.current === first)!;
  const session = new GameSession({ core: rules, engine: passive, match: startMatch(core, setup(bots), 'Moi', seed), pause: async () => {}, onChange: () => {}, ...options });
  sessions.push(session);
  session.start();
  return session;
}
const until = (session: GameSession, test: (s: ReturnType<GameSession['view']>) => boolean) =>
  vi.waitFor(() => { if (!test(session.view())) throw new Error(`toujours ${session.view().phase}`); }, { timeout: 5000, interval: 1 });

for (const bots of [1, 2, 3]) {
  test(`une partie complète contre ${bots} bot(s)`, async () => {
    const quick = open(0, {}, bots);
    while (quick.view().phase !== 'over') {
      await until(quick, (s) => s.phase !== 'thinking' && s.phase !== 'moving');
      if (quick.view().phase === 'human') quick.draw();
    }
    const { state, match } = quick.view();
    expect(state.result!.reason).toBe('blocked');
    expect(match.scores).toEqual([state.result!.points]);
    expect(core.replay(match.record).state).toEqual(state);
  }, 20_000);
}

test('le bot joue seul puis rend la main', async () => {
  const session = open(1);
  expect(session.view().phase).toBe('thinking');
  await until(session, (s) => s.phase === 'human');
  expect(session.view().history).toEqual([{ type: 'drew', player: 1, count: 1 }]);
});

test('un bot ne reçoit jamais les mains adverses', async () => {
  let seen: PlayerView | undefined;
  const session = open(1, { engine: engine(async (view) => { seen = view; return { type: 'draw' }; }) });
  await until(session, (s) => s.phase === 'human');
  expect(seen!.me).toBe(1);
  expect(JSON.stringify(seen)).not.toContain('racks');
});

test('un coup de bot se montre étape par étape', async () => {
  // Le bot pose trois tuiles quelconques : les règles sont remplacées pour les accepter.
  const session = open(1, {}, 1);
  session.dispose();
  const seen: string[][] = [];
  const state = session.view().state;
  const rack = state.racks[1]!;
  const [a, b, c] = rack as [number, number, number];
  const finalTable = [{ id: 'n', tiles: [a, b, c] }];
  const rules: CoreApi = {
    ...core,
    applyAction: (from: GameState, action: Action) => {
      if (action.type !== 'play') return core.applyAction(from, action);
      const racks = from.racks.map((r, i) => (i === 1 ? r.filter((t) => ![a, b, c].includes(t)) : r));
      return { ok: true, state: { ...from, racks, table: action.table, current: 0, turn: from.turn + 1 }, events: [{ type: 'played', player: 1, tiles: [a, b, c], table: action.table }] };
    },
  };
  const steps = [a, b, c].map((tile, index) => ({ tiles: [tile], from: { kind: 'rack' as const }, to: { setId: 'n', index } }));
  const player = new GameSession({
    core: rules, match: session.view().match, pause: async () => {}, onChange: () => {},
    engine: engine(async () => ({ type: 'play', tiles: [a, b, c], table: finalTable, steps })),
  });
  sessions.push(player);
  player.subscribe(() => seen.push(player.view().table.map((set) => String(set.tiles.length))));
  player.start();
  await until(player, (s) => s.phase === 'human');
  expect(seen).toEqual(expect.arrayContaining([['1'], ['2'], ['3']]));
  expect(player.view().lastTiles).toEqual([a, b, c]);
});

test('un bot en panne ou qui triche pioche, la partie continue', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const broken of [async () => { throw new Error('panne'); }, async () => ({ type: 'play' as const, tiles: [1], table: [{ id: 'x', tiles: [1] }], steps: [] })]) {
    const session = open(1, { engine: engine(broken) });
    await until(session, (s) => s.phase === 'human');
    expect(session.view().history).toEqual([{ type: 'drew', player: 1, count: 1 }]);
  }
  expect(log).toHaveBeenCalledTimes(2);
  log.mockRestore();
});

test('piocher indique la tuile reçue', async () => {
  const session = open(0);
  const before = session.view().state.racks[0]!;
  session.draw();
  await until(session, (s) => s.phase === 'human');
  const { drawn, state } = session.view();
  expect(drawn).toHaveLength(1);
  expect(before).not.toContain(drawn[0]);
  expect(state.racks[0]).toContain(drawn[0]);
});

test('annuler le dernier tour revient avant mon dernier coup', async () => {
  const session = open(0);
  expect(session.canTakeBack()).toBe(false);
  const before = session.view().state;
  session.draw();
  await until(session, (s) => s.phase === 'human');
  expect(session.canTakeBack()).toBe(true);
  session.takeBack();
  expect(session.view().state).toEqual(before);
  expect(session.view().phase).toBe('human');
  expect(session.view().match.assisted).toBe(true);
});

test('abandonner pendant que le bot réfléchit termine la partie', async () => {
  let aborted = false;
  const slow = engine((_view, signal) => new Promise((_, reject) => signal!.addEventListener('abort', () => { aborted = true; reject(signal!.reason); })));
  const session = open(1, { engine: slow });
  session.resign();
  expect(session.view().phase).toBe('over');
  expect(session.view().state.result).toMatchObject({ reason: 'resign', ranks: [2, 1] });
  expect(aborted).toBe(true);
});

test('un coup refusé par les règles ne change rien', () => {
  const session = open(0);
  const before = session.view();
  const tile = before.state.racks[0]![0]!;
  expect(session.play([{ id: 'x', tiles: [tile] }])).toMatchObject({ code: 'invalid-set' });
  expect(session.view()).toBe(before);
});

test('temps écoulé : la partie continue sans moi', async () => {
  const session = open(0);
  session.timeout();
  await until(session, (s) => s.phase === 'human');
  expect(session.view().history.map((event) => event.type)).toEqual(['drew', 'drew']);
});

test('chaque action est signalée pour la sauvegarde', async () => {
  const saved: number[] = [];
  const session = open(0, { onChange: (match) => saved.push(match.record.actions.length) });
  session.draw();
  await until(session, (s) => s.phase === 'human');
  expect(saved).toEqual([1, 2]);
});

test('une partie fermée ne joue plus', async () => {
  const session = open(1);
  session.dispose();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(session.view().history).toEqual([]);
});

test('les places du plateau sont sauvegardées avec la partie, et gardées après un coup', async () => {
  const saved: Match[] = [];
  const session = open(0, { onChange: (match) => saved.push(match) });
  const places = { a: { x: 1, y: 2 } };
  session.keepPlaces(places);
  expect(session.places()).toEqual(places);
  expect(saved.at(-1)!.places).toEqual(places);
  session.draw();
  expect(saved.at(-1)!.places).toEqual(places);
  await until(session, (s) => s.phase === 'human');

  const again = new GameSession({ core, engine: passive, match: saved.at(-1)!, pause: async () => {}, onChange: () => {} });
  expect(again.places()).toEqual(places);
  expect(nextRound(core, saved.at(-1)!).places).toBeUndefined();
});

test('les étapes d’un vrai bot mènent exactement à sa table, avec les mêmes identifiants', async () => {
  const { createEngine } = await import('@rumikube/bridge');
  const bots = await createEngine({ wasmBytes: await readWasm() });
  let played = 0;
  for (const seed of ['a', 'b', 'c']) {
    let { state } = core.replay(startMatch(core, setup(3), 'Moi', seed).record);
    for (let i = 0; i < 80 && !state.result; i++) {
      const move = await bots.botMove(core.viewFor(state, state.current, []), 12, 'balanced', `${seed}${i}`);
      if (move.type === 'play') {
        played++;
        const byId = (table: TableSet[]) => Object.fromEntries(table.map((set) => [set.id, set.tiles]));
        expect(byId(move.steps.reduce<TableSet[]>(applyStep, state.table))).toEqual(byId(move.table));
      }
      const applied = core.applyAction(state, move.type === 'play' ? { type: 'play', table: move.table } : move);
      if (!applied.ok) throw new Error(applied.error.code);
      expect(applied.state.table.map((set) => set.id).sort()).toEqual((move.type === 'play' ? move.table : state.table).map((set) => set.id).sort());
      state = applied.state;
    }
  }
  expect(played).toBeGreaterThan(20);
}, 20_000);

test('un conseil se calcule une fois par tour, avec ma seule vue, et la partie ne compte plus', async () => {
  const asked: PlayerView[] = [];
  const saved: Match[] = [];
  const session = open(0, {
    engine: engine(async () => ({ type: 'draw' }), async (view) => { asked.push(view); return null; }),
    onChange: (match) => saved.push(match),
  });
  const { state, history } = session.view();
  expect(await session.hint()).toBeNull();
  expect(await session.hint()).toBeNull();
  expect(asked).toEqual([core.viewFor(state, 0, history)]);
  expect(saved.at(-1)!.assisted).toBe(true);
  expect(session.view().state).toBe(state);

  session.draw();
  await until(session, (s) => s.phase === 'human');
  await session.hint();
  expect(asked).toHaveLength(2);
});

test('un conseil raté se redemande', async () => {
  let calls = 0;
  const session = open(0, { engine: engine(async () => ({ type: 'draw' }), async () => { if (++calls === 1) throw new Error('panne'); return null; }) });
  await expect(session.hint()).rejects.toThrow('panne');
  expect(await session.hint()).toBeNull();
});

test('un seul indice : il se revoit au même moment, puis il est refusé, même après un rechargement', async () => {
  let calls = 0;
  const saved: Match[] = [];
  const one = { engine: engine(async () => ({ type: 'draw' as const }), async () => { calls++; return null; }), onChange: (match: Match) => void saved.push(match) };
  const rules = setup(1, { hints: 1 });
  const seed = Array.from({ length: 200 }, (_, i) => `t${i}`).find((s) => startMatch(core, rules, 'Moi', s).record.initial.current === 0)!;
  const session = open(0, { ...one, match: startMatch(core, rules, 'Moi', seed) });
  expect(session.canHint()).toBe(true);
  await session.hint();
  expect(session.canHint()).toBe(true);
  expect(open(0, { ...one, match: saved.at(-1)! }).canHint()).toBe(true);
  session.draw();
  await until(session, (s) => s.phase === 'human');
  expect(session.canHint()).toBe(false);
  expect(open(0, { ...one, match: saved.at(-1)! }).canHint()).toBe(false);
  expect(await session.hint()).toBeNull();
  expect(calls).toBe(1);
});

test('un seul indice, raté : il n’est pas perdu', async () => {
  const session = open(0, { engine: engine(async () => ({ type: 'draw' }), async () => { throw new Error('panne'); }), match: startMatch(core, setup(1, { hints: 1 }), 'Moi', 'a') });
  await expect(session.hint()).rejects.toThrow('panne');
  expect(session.view().match.hintAt).toBeUndefined();
});

test('en ligne ou interdits, jamais d’indice', () => {
  const online = { code: 'x', me: 0 as const, people: ['a', null] };
  expect(open(0, { match: { ...startMatch(core, setup(1, { hints: true }), 'Moi', 'a'), online } }).canHint()).toBe(false);
  expect(open(0, { match: startMatch(core, setup(1, { hints: false }), 'Moi', 'a') }).canHint()).toBe(false);
});

test('toutes les règles choisies arrivent au moteur', () => {
  const chosen = { openingPoints: 50, openingRun: 'any', playAfterDraw: true, turnSeconds: 60, timeoutDraw: 3 } as const;
  const match = startMatch(core, setup(1, chosen), 'Moi', 'x');
  expect(match.record.initial.config).toEqual(chosen);
  expect(nextRound(core, match).record.initial.config).toEqual(chosen);
});

test('jouer après avoir pioché : le tour continue, puis se termine', async () => {
  const rules = setup(1, { playAfterDraw: true });
  const seed = Array.from({ length: 200 }, (_, i) => `t${i}`).find((s) => startMatch(core, rules, 'Moi', s).record.initial.current === 0)!;
  // Un bot qui pioche, puis finit son tour.
  const bot = engine(async (view) => ({ type: view.hasDrawn || view.poolCount === 0 ? 'pass' : 'draw' }));
  const session = open(0, { engine: bot, match: startMatch(core, rules, 'Moi', seed) });
  expect(session.draw()).toBeNull();
  expect(session.view()).toMatchObject({ phase: 'human', state: { current: 0, hasDrawn: true } });
  expect(session.view().drawn).toHaveLength(1);
  expect(session.view().state.racks[0]).toHaveLength(15);
  // Le même bouton finit alors le tour.
  expect(session.draw()).toBeNull();
  expect(session.view().state.current).toBe(1);
  await until(session, (s) => s.phase === 'human');
  expect(session.view().state.racks.map((rack) => rack.length)).toEqual([15, 15]);
  // Annuler reprend tout le tour, pioche comprise.
  session.takeBack();
  expect(session.view()).toMatchObject({ phase: 'human', state: { hasDrawn: false } });
  expect(session.view().state.racks[0]).toHaveLength(14);
});

// Sans moi au centre

const openWith = (changes: Partial<GameSetup>, options: Partial<SessionOptions> = {}) => {
  const session = new GameSession({ core, engine: passive, match: startMatch(core, setup(2, changes), 'Moi', 'a'), pause: async () => {}, onChange: () => {}, ...options });
  sessions.push(session);
  return session;
};

test('à plusieurs, chacun joue à son tour et voit sa pioche', () => {
  const session = openWith({ players: ['Ana', 'Tom', 'Zoé'] });
  session.start();
  for (let turn = 0; turn < 4; turn++) {
    const { state, phase } = session.view();
    expect(phase).toBe('human');
    const player = state.current;
    expect(session.draw()).toBeNull();
    const after = session.view();
    expect(after.drawn).toHaveLength(1);
    expect(after.state.racks[player]).toContain(after.drawn[0]);
    expect(after.state.current).toBe((player + 1) % 3);
  }
  expect(session.canTakeBack()).toBe(false);
});

test('à plusieurs, le conseil et l’abandon sont pour celui qui joue', async () => {
  const seen: number[] = [];
  const session = openWith({ players: ['Ana', 'Tom'] }, { engine: engine(async () => ({ type: 'draw' }), async (view) => { seen.push(view.me); return null; }) });
  const first = session.view().state.current;
  await session.hint();
  session.draw();
  await session.hint();
  expect(seen).toEqual([first, 1 - first]);
  session.resign();
  expect(session.view().state.result!.ranks[first]).toBe(1);
});

test('les bots jouent entre eux, et la pause remet la table en ordre', async () => {
  let release = () => {};
  const session = openWith({ watch: true }, { pause: (_moment, signal) => new Promise((resolve, reject) => { release = resolve; signal.addEventListener('abort', () => reject(signal.reason)); }) });
  session.start();
  await vi.waitFor(() => { release(); if (session.view().history.length < 3) throw new Error('trop tôt'); });
  session.pause();
  const { state, table, phase, history } = session.view();
  expect(phase).toBe('thinking');
  expect(table).toEqual(state.table);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(session.view().history).toBe(history);
  session.start();
  await vi.waitFor(() => { release(); if (session.view().history.length <= history.length) throw new Error('arrêté'); });
});

test('retient mon dernier coup avec la position d’avant, pour le commenter', async () => {
  const session = open(0);
  const before = session.view().state;
  session.draw();
  expect(session.view().lastMove).toEqual({ state: before, action: { type: 'draw' } });
  await until(session, (s) => s.phase === 'human');
  expect(session.view().lastMove!.state).toBe(before);
});

test('un mode peut interdire d’annuler', async () => {
  const session = openWith({ undo: false, bots: [{ level: 3, persona: 'balanced' }] });
  session.start();
  await until(session, (s) => s.phase === 'human');
  session.draw();
  await until(session, (s) => s.phase === 'human');
  expect(session.canTakeBack()).toBe(false);
});
