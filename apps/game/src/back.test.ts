import { afterEach, expect, test, vi } from 'vitest';
import { backAction, listenToBackButton } from './back';

afterEach(() => vi.unstubAllGlobals());

test('le bouton retour d’Android ferme la fenêtre, revient, et ne quitte que depuis l’accueil', () => {
  expect(backAction('#/reglages', false, 2)).toBe('back');
  expect(backAction('#/partie', true, 5)).toBe('close-dialog');
  // Pas sur « Nouvelle partie », qui est juste derrière.
  expect(backAction('#/partie', false, 5)).toBe('home');
  expect(backAction('#/', false, 9)).toBe('exit');
  expect(backAction('', false, 1)).toBe('exit');
  // Ouvert directement sur un écran : il n'y a pas de page d'avant.
  expect(backAction('#/analyse?partie=a%3A1', false, 1)).toBe('home');
});

test('MainActivity.kt appelle rumikubeBack, qui rend faux quand il faut quitter', () => {
  const back = vi.fn();
  const page = { location: { hash: '#/reglages' }, history: { length: 2, back } } as unknown as Window & typeof globalThis;
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', { querySelector: () => null });
  listenToBackButton();
  expect(page.rumikubeBack!()).toBe(true);
  expect(back).toHaveBeenCalledOnce();
  page.location.hash = '#/';
  expect(page.rumikubeBack!()).toBe(false);
});
