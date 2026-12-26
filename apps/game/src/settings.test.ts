import { describe, expect, test } from 'vitest';
import { appearanceOf, DEFAULT_SETTINGS, readSettings } from './settings';

describe('readSettings', () => {
  test('relit des réglages valides', () => {
    const saved = { ...DEFAULT_SETTINGS, theme: 'night', tileSize: 'large' };
    expect(readSettings(JSON.stringify(saved))).toEqual(saved);
  });

  test('rien d’enregistré ou un texte abîmé donne les réglages par défaut', () => {
    for (const text of [null, '', '{', 'null', '[]', '3']) expect(readSettings(text)).toEqual(DEFAULT_SETTINGS);
  });

  test('une valeur inconnue est remplacée sans perdre les autres', () => {
    expect(readSettings('{"theme":"rose","language":"en","extra":1}')).toEqual({ ...DEFAULT_SETTINGS, language: 'en' });
  });
});

describe('appearanceOf', () => {
  test('le thème automatique suit l’appareil', () => {
    const auto = { ...DEFAULT_SETTINGS, theme: 'auto' as const };
    expect(appearanceOf(auto, true).theme).toBe('night');
    expect(appearanceOf(auto, false).theme).toBe('flat');
  });

  test('les tuiles suivent le thème, sauf choix contraire', () => {
    expect(appearanceOf({ ...DEFAULT_SETTINGS, theme: 'wood' }, false).tiles).toBe('ivory');
    expect(appearanceOf({ ...DEFAULT_SETTINGS, theme: 'wood', tiles: 'solid' }, false).tiles).toBe('solid');
  });
});
