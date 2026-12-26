import 'fake-indexeddb/auto';
import { afterEach, expect, test, vi } from 'vitest';
import { initCore } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { useSettings } from '../settings';
import { storage } from '../storage/storage';
import { useCurrentGame } from './current';
import { DEFAULT_SETUP } from './setup';

const engine = vi.hoisted(() => ({ botMove: vi.fn(() => new Promise<never>(() => {})), bestPlay: vi.fn() }));
vi.mock('./engine', () => ({ getEngine: () => Promise.resolve(engine) }));

await initCore(await readWasm());
const game = useCurrentGame.getState;
const saved = async () => storage.currentMatch((await storage.ensureProfile()).id);

afterEach(() => game().close());

test('deux parties demandées coup sur coup : seule la dernière s’ouvre et se garde', async () => {
  useSettings.setState({ botSpeed: 'instant' });
  const opened: unknown[] = [];
  const stop = useCurrentGame.subscribe(({ session }) => { if (session) opened.push(session); });
  await Promise.all([game().start(DEFAULT_SETUP, 'Un'), game().start(DEFAULT_SETUP, 'Deux')]);
  stop();
  expect(new Set(opened).size).toBe(1);
  await vi.waitFor(async () => expect((await saved())?.id).toBe(game().session!.view().match.id));
});

test('fermer pendant l’ouverture ne rouvre rien', async () => {
  const opening = game().start(DEFAULT_SETUP, 'Un');
  game().close();
  await opening;
  expect(game().session).toBeNull();
});
