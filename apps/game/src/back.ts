// Le bouton retour d'Android. Laissé au système, il fermait parfois l'application au lieu de revenir en arrière.
import { exit, onBackButtonPress } from '@tauri-apps/api/app';
import { hrefOf, routeOf } from './router';

/** Un deuxième retour aussi proche du premier est un doublon ou un accident : il ne doit pas quitter le jeu. */
const TOO_SOON = 700;

/** `sinceLast` : millisecondes depuis le retour précédent. */
export function backAction(hash: string, hasDialog: boolean, historyLength: number, sinceLast: number): 'close-dialog' | 'back' | 'home' | 'exit' | 'ignore' {
  if (sinceLast < TOO_SOON) return 'ignore';
  if (hasDialog) return 'close-dialog';
  if (routeOf(hash) === 'home') return 'exit';
  return historyLength > 1 ? 'back' : 'home';
}

export function listenToBackButton(): void {
  let last = -Infinity;
  onBackButtonPress(() => {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    const action = backAction(window.location.hash, dialog !== null, window.history.length, performance.now() - last);
    last = performance.now();
    if (action === 'close-dialog') dialog!.close();
    else if (action === 'back') window.history.back();
    else if (action === 'home') window.location.replace(hrefOf('home'));
    else if (action === 'exit') void exit(0);
  }).catch(console.warn); // Windows n'a pas ce bouton
}
