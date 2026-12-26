import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS, readSettings } from './settings';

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

test('par défaut, ce sont les nombres qui sont colorés', () => {
  expect(DEFAULT_SETTINGS.tiles).toBe('numbers');
});

test('un ancien thème redonne celui par défaut', () => {
  expect(readSettings('{"theme":"night","tiles":"dark"}')).toEqual(DEFAULT_SETTINGS);
});
