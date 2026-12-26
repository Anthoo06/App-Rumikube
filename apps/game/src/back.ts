// Le bouton retour d'Android. scripts/prepare-android.py écrit la partie Android, qui appelle `rumikubeBack`.
import { hrefOf, routeOf } from './router';

declare global {
  interface Window {
    /** Rend faux s'il n'y a plus rien derrière : Android met alors le jeu de côté. */
    rumikubeBack?: () => boolean;
  }
}

export function backAction(hash: string, hasDialog: boolean, historyLength: number): 'close-dialog' | 'back' | 'home' | 'exit' {
  if (hasDialog) return 'close-dialog';
  if (routeOf(hash) === 'home') return 'exit';
  return historyLength > 1 ? 'back' : 'home';
}

export function listenToBackButton(): void {
  window.rumikubeBack = () => {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    const action = backAction(window.location.hash, dialog !== null, window.history.length);
    if (action === 'close-dialog') dialog!.close();
    else if (action === 'back') window.history.back();
    else if (action === 'home') window.location.replace(hrefOf('home'));
    return action !== 'exit';
  };
}
