import { expect, test } from 'vitest';
import { backAction } from './back';

test('le bouton retour d’Android ferme la fenêtre, revient, et ne quitte que depuis l’accueil', () => {
  expect(backAction('#/reglages', false, 2, 5000)).toBe('back');
  expect(backAction('#/partie', true, 5, 5000)).toBe('close-dialog');
  expect(backAction('#/', false, 9, 5000)).toBe('exit');
  expect(backAction('', false, 1, 5000)).toBe('exit');
  // Ouvert directement sur un écran : il n'y a pas de page d'avant.
  expect(backAction('#/analyse?partie=a%3A1', false, 1, 5000)).toBe('home');
});

test('un deuxième retour trop proche ne ferme pas le jeu', () => {
  expect(backAction('#/', false, 2, 50)).toBe('ignore');
  expect(backAction('#/', false, 2, 1500)).toBe('exit');
});
