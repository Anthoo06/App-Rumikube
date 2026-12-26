import { expect, test } from 'vitest';
import { hrefOf, routeOf } from './router';

test('chaque écran a une adresse qui le rouvre', () => {
  expect(routeOf(hrefOf('home'))).toBe('home');
  expect(routeOf(hrefOf('settings'))).toBe('settings');
  expect(routeOf(hrefOf('table'))).toBe('table');
  expect(hrefOf('home')).not.toBe(hrefOf('settings'));
});

test('une adresse vide ou inconnue ouvre l’accueil', () => {
  expect(routeOf('')).toBe('home');
  expect(routeOf('#/nimporte')).toBe('home');
  expect(routeOf('#/toString')).toBe('home');
});
