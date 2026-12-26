// Le rappel quotidien, sur Android seulement : ailleurs, rien ne peut prévenir quand le jeu est fermé.
import { isTauri } from '@tauri-apps/api/core';
import { cancel, isPermissionGranted, requestPermission, Schedule, sendNotification } from '@tauri-apps/plugin-notification';

/** Toujours le même numéro : un nouveau rappel remplace l'ancien. */
const ID = 1;
const HOUR = 19;

export const canRemind = (): boolean => isTauri() && /Android/.test(navigator.userAgent);

/** Rend faux si le joueur refuse les notifications. */
export async function remindEveryDay(body: string): Promise<boolean> {
  if (!(await isPermissionGranted()) && await requestPermission() !== 'granted') return false;
  sendNotification({ id: ID, title: 'Rumikube', body, schedule: Schedule.interval({ hour: HOUR, minute: 0, second: 0 }) });
  return true;
}

export const stopReminder = (): Promise<void> => cancel([ID]);
