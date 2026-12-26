import { beforeEach, expect, test, vi } from 'vitest';

const plugin = vi.hoisted(() => ({
  isPermissionGranted: vi.fn(async () => false),
  requestPermission: vi.fn(async () => 'granted'),
  sendNotification: vi.fn(),
  cancel: vi.fn(async () => {}),
  Schedule: { interval: (interval: object) => ({ interval }) },
}));
vi.mock('@tauri-apps/plugin-notification', () => plugin);
import { remindEveryDay, stopReminder } from './reminder';

beforeEach(() => vi.clearAllMocks());

test('avec l’accord du joueur, un seul rappel par jour, à 19 h', async () => {
  expect(await remindEveryDay('Le défi du jour est prêt')).toBe(true);
  expect(plugin.sendNotification).toHaveBeenCalledExactlyOnceWith({
    id: 1, title: 'Rumikube', body: 'Le défi du jour est prêt', icon: 'rappel', schedule: { interval: { hour: 19, minute: 0, second: 0 } },
  });
  // Le même numéro remplace le rappel d'avant.
  await remindEveryDay('The daily challenge is ready');
  expect(plugin.sendNotification.mock.calls.map(([{ id }]) => id)).toEqual([1, 1]);
});

test('sans accord, rien n’est programmé', async () => {
  plugin.requestPermission.mockResolvedValueOnce('denied');
  expect(await remindEveryDay('…')).toBe(false);
  expect(plugin.sendNotification).not.toHaveBeenCalled();
});

test('déjà accordé, on ne redemande pas ; et le rappel s’arrête', async () => {
  plugin.isPermissionGranted.mockResolvedValueOnce(true);
  await remindEveryDay('…');
  expect(plugin.requestPermission).not.toHaveBeenCalled();
  await stopReminder();
  expect(plugin.cancel).toHaveBeenCalledWith([1]);
});
