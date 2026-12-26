import { beforeEach, expect, test, vi } from 'vitest';

const plugin = vi.hoisted(() => ({
  isPermissionGranted: vi.fn(async () => false),
  requestPermission: vi.fn(async () => 'granted'),
  cancel: vi.fn(async () => {}),
  Schedule: { interval: (interval: object) => ({ interval }) },
}));
const invoke = vi.hoisted(() => vi.fn(async (_command: string, _args: { options: { id: number } }) => {}));
vi.mock('@tauri-apps/plugin-notification', () => plugin);
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => true }));
import { remindEveryDay, stopReminder } from './reminder';

beforeEach(() => vi.clearAllMocks());

test('avec l’accord du joueur, un seul rappel par jour, à 19 h', async () => {
  expect(await remindEveryDay('Le défi du jour est prêt')).toBe(true);
  expect(invoke).toHaveBeenCalledExactlyOnceWith('plugin:notification|notify', { options: {
    id: 1, title: 'Rumikube', body: 'Le défi du jour est prêt', icon: 'rappel', schedule: { interval: { hour: 19, minute: 0, second: 0 } },
  } });
  // Le même numéro remplace le rappel d'avant.
  await remindEveryDay('The daily challenge is ready');
  expect(invoke.mock.calls.map(([, { options }]) => options.id)).toEqual([1, 1]);
});

test('sans accord, rien n’est programmé', async () => {
  plugin.requestPermission.mockResolvedValueOnce('denied');
  expect(await remindEveryDay('…')).toBe(false);
  expect(invoke).not.toHaveBeenCalled();
});

test('déjà accordé, on ne redemande pas ; et le rappel s’arrête', async () => {
  plugin.isPermissionGranted.mockResolvedValueOnce(true);
  await remindEveryDay('…');
  expect(plugin.requestPermission).not.toHaveBeenCalled();
  await stopReminder();
  expect(plugin.cancel).toHaveBeenCalledWith([1]);
});

test('si Android refuse de programmer le rappel, l’erreur remonte', async () => {
  invoke.mockRejectedValueOnce(new Error('heure illisible'));
  await expect(remindEveryDay('…')).rejects.toThrow('heure illisible');
});
