import { describe, expect, test } from 'vitest';
import { en } from './en';
import { fr } from './fr';
import { resolveLanguage, translate } from './index';

test('remplace les paramètres', () => {
  expect(translate('fr', 'tile.label', { number: 7, color: 'rouge' })).toBe('7 rouge');
  expect(translate('en', 'tile.label', { number: 7, color: 'red' })).toBe('red 7');
});

test('les deux langues ont les mêmes textes et les mêmes paramètres', () => {
  const params = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
  for (const key of Object.keys(fr) as (keyof typeof fr)[]) {
    expect(params(en[key]), key).toEqual(params(fr[key]));
    expect(en[key].trim(), key).not.toBe('');
  }
});

describe('langue automatique', () => {
  test('suit la première langue connue de l’appareil', () => {
    expect(resolveLanguage('auto', ['de-DE', 'en-US', 'fr'])).toBe('en');
    expect(resolveLanguage('auto', ['fr-CA'])).toBe('fr');
  });
  test('retombe sur le français', () => expect(resolveLanguage('auto', ['de'])).toBe('fr'));
  test('le choix du joueur gagne', () => expect(resolveLanguage('en', ['fr'])).toBe('en'));
});
