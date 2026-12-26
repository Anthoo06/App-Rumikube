import { describe, expect, test } from 'vitest';
import { appearanceOf, DEFAULT_SETTINGS, readSettings } from './settings';

describe('readSettings', () => {
  test('relit des réglages valides', () => {
    const saved = { ...DEFAULT_SETTINGS, theme: 'papier', tileSize: 'large' };
    expect(readSettings(JSON.stringify(saved))).toEqual(saved);
  });

  test('rien d’enregistré ou un texte abîmé donne les réglages par défaut', () => {
    for (const text of [null, '', '{', 'null', '[]', '3']) expect(readSettings(text)).toEqual(DEFAULT_SETTINGS);
  });

  test('une valeur inconnue est remplacée sans perdre les autres', () => {
    expect(readSettings('{"theme":"rose","language":"en","extra":1}')).toEqual({ ...DEFAULT_SETTINGS, language: 'en' });
  });
});

test('les tuiles suivent le thème, sauf choix contraire', () => {
  expect(appearanceOf(DEFAULT_SETTINGS)).toEqual({ theme: 'cafe', tiles: 'ivory' });
  expect(appearanceOf({ ...DEFAULT_SETTINGS, theme: 'papier' }).tiles).toBe('paper');
  expect(appearanceOf({ ...DEFAULT_SETTINGS, theme: 'papier', tiles: 'candy' }).tiles).toBe('candy');
});

test('un ancien thème redonne celui par défaut', () => {
  expect(readSettings('{"theme":"night","tiles":"dark"}')).toEqual(DEFAULT_SETTINGS);
});
