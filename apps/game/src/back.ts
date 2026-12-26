// Le bouton retour d'Android. Laissé au système, il fermait parfois l'application au lieu de revenir en arrière.
import { exit, onBackButtonPress } from '@tauri-apps/api/app';
import { hrefOf, routeOf } from './router';

export function backAction(hash: string, hasDialog: boolean, historyLength: number): 'close-dialog' | 'back' | 'home' | 'exit' {
  if (hasDialog) return 'close-dialog';
  if (routeOf(hash) === 'home') return 'exit';
  return historyLength > 1 ? 'back' : 'home';
}

export function listenToBackButton(): void {
  onBackButtonPress(() => {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    const action = backAction(window.location.hash, dialog !== null, window.history.length);
    if (action === 'close-dialog') dialog!.close();
    else if (action === 'back') window.history.back();
    else if (action === 'home') window.location.replace(hrefOf('home'));
    else void exit(0);
  }).catch(console.warn); // Windows n'a pas ce bouton
}
