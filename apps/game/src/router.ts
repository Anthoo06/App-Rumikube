import { useSyncExternalStore } from 'react';

const PATHS = { home: '#/', new: '#/nouvelle-partie', game: '#/partie', table: '#/gestes', history: '#/historique', profiles: '#/profils', settings: '#/reglages' } as const;
export type Route = keyof typeof PATHS;

export const hrefOf = (route: Route): string => PATHS[route];

export function routeOf(hash: string): Route {
  const routes = Object.keys(PATHS) as Route[];
  return routes.find((route) => PATHS[route] === hash) ?? 'home';
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/** L'adresse porte l'écran affiché : le bouton retour d'Android et du navigateur fonctionnent seuls. */
export const useRoute = (): Route => useSyncExternalStore(subscribe, () => routeOf(window.location.hash));
