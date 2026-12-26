import { expect, test } from 'vitest';
import { backAction } from './back';

test('le bouton retour d’Android ferme la fenêtre, revient, et ne quitte que depuis l’accueil', () => {
  expect(backAction('#/reglages', false, 2)).toBe('back');
  expect(backAction('#/partie', true, 5)).toBe('close-dialog');
  expect(backAction('#/', false, 9)).toBe('exit');
  expect(backAction('', false, 1)).toBe('exit');
  // Ouvert directement sur un écran : il n'y a pas de page d'avant.
  expect(backAction('#/analyse?partie=a%3A1', false, 1)).toBe('home');
});
