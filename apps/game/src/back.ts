// Le bouton retour d'Android. MainActivity (scripts/prepare-android.py) appelle `rumikubeBack` à chaque retour.
// L'écoute de Tauri ne suffit pas : elle reste liée à la première fenêtre, qu'Android peut recréer à tout moment.
import { hrefOf, routeOf } from './router';

declare global {
  interface Window { rumikubeBack?: () => boolean }
}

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
  /** Rend `false` quand il faut quitter le jeu. */
  window.rumikubeBack = () => {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    const action = backAction(window.location.hash, dialog !== null, window.history.length, performance.now() - last);
    last = performance.now();
    if (action === 'close-dialog') dialog!.close();
    else if (action === 'back') window.history.back();
    else if (action === 'home') window.location.replace(hrefOf('home'));
    return action !== 'exit';
  };
}
