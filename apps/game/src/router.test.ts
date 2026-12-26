import { expect, test } from 'vitest';
import { hrefOf, paramsOf, routeOf } from './router';

test('chaque écran a une adresse qui le rouvre', () => {
  for (const route of ['home', 'settings', 'new', 'game', 'table', 'history', 'profiles', 'analysis'] as const) expect(routeOf(hrefOf(route))).toBe(route);
  expect(hrefOf('home')).not.toBe(hrefOf('settings'));
});

test('une adresse vide ou inconnue ouvre l’accueil', () => {
  expect(routeOf('')).toBe('home');
  expect(routeOf('#/nimporte')).toBe('home');
  expect(routeOf('#/toString')).toBe('home');
});

test('une adresse porte aussi ce qu’il faut montrer', () => {
  const href = hrefOf('analysis', { partie: 'a:1', coup: 12 });
  expect(routeOf(href)).toBe('analysis');
  expect(Object.fromEntries(paramsOf(href))).toEqual({ partie: 'a:1', coup: '12' });
});
