import { useMemo, useSyncExternalStore } from 'react';

const PATHS = {
  home: '#/', new: '#/nouvelle-partie', game: '#/partie', table: '#/gestes', history: '#/historique', profiles: '#/profils', settings: '#/reglages', analysis: '#/analyse', position: '#/position', review: '#/bilan', training: '#/entrainement', exercise: '#/exercice', lessons: '#/lecons', lesson: '#/lecon', progress: '#/progres', achievements: '#/succes', modes: '#/modes', ascent: '#/ascension', tournament: '#/tournoi', sandbox: '#/bac-a-sable', rules: '#/regles', online: '#/en-ligne', friends: '#/amis',
} as const;
export type Route = keyof typeof PATHS;

export const hrefOf = (route: Route, params: Record<string, string | number> = {}): string => {
  const query = new URLSearchParams(Object.entries(params).map(([name, value]) => [name, String(value)])).toString();
  return PATHS[route] + (query && `?${query}`);
};

export function routeOf(hash: string): Route {
  const routes = Object.keys(PATHS) as Route[];
  return routes.find((route) => PATHS[route] === hash.split('?')[0]) ?? 'home';
}

/** Ce que l'adresse demande de montrer, après le « ? ». */
export const paramsOf = (hash: string): URLSearchParams => new URLSearchParams(hash.split('?')[1]);

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/** L'adresse porte l'écran affiché : le bouton retour d'Android et du navigateur fonctionnent seuls. */
export const useRoute = (): Route => useSyncExternalStore(subscribe, () => routeOf(window.location.hash));

export function useParams(): URLSearchParams {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return useMemo(() => paramsOf(hash), [hash]);
}
