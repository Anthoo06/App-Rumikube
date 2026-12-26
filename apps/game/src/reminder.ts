// Le rappel quotidien, sur Android seulement : ailleurs, rien ne peut prévenir quand le jeu est fermé.
import { invoke, isTauri } from '@tauri-apps/api/core';
import { cancel, isPermissionGranted, requestPermission, Schedule } from '@tauri-apps/plugin-notification';

/** Toujours le même numéro : un nouveau rappel remplace l'ancien. */
const ID = 1;
const HOUR = 19;
/** Dessinée par scripts/prepare-android.py. À donner ici : le module refuse tout réglage dans tauri.conf.json et l'application ne démarre plus. */
const ICON = 'rappel';

export const canRemind = (): boolean => isTauri() && /Android/.test(navigator.userAgent);

/** Rend faux si le joueur refuse les notifications. */
export async function remindEveryDay(body: string): Promise<boolean> {
  if (!(await isPermissionGranted()) && await requestPermission() !== 'granted') return false;
  // `sendNotification` ferait pareil, mais sans jamais dire si Android a refusé.
  await invoke('plugin:notification|notify', { options: { id: ID, title: 'Rumikube', body, icon: ICON, schedule: Schedule.interval({ hour: HOUR, minute: 0, second: 0 }) } });
  return true;
}

export const stopReminder = (): Promise<void> => cancel([ID]);
