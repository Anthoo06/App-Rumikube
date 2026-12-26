import { expect, test } from 'vitest';
import { DEFAULT_SETUP, readSetup } from './setup';

test('relit les derniers choix', () => {
  const saved = { ...DEFAULT_SETUP, bots: [{ level: 20, persona: 'careful' as const }], format: 'five' as const, turnSeconds: 60 as const };
  expect(readSetup(JSON.stringify(saved))).toEqual(saved);
});

test('remplace seulement ce qui est abîmé', () => {
  for (const text of [null, '{', '[]', 'null', '"x"']) expect(readSetup(text)).toEqual(DEFAULT_SETUP);
  expect(readSetup(JSON.stringify({ ...DEFAULT_SETUP, openingPoints: 31, turnSeconds: null, format: 'five' }))).toEqual({ ...DEFAULT_SETUP, format: 'five' });
  for (const bots of [[], [{}, {}, {}, {}], [{ level: 21, persona: 'balanced' }], [{ level: 1.5, persona: 'balanced' }], [{ level: 3, persona: 'x' }], 'x']) {
    expect(readSetup(JSON.stringify({ ...DEFAULT_SETUP, bots })).bots).toEqual(DEFAULT_SETUP.bots);
  }
});

test('par défaut : 30 points, tierce franche, et la pioche termine le tour', () => {
  expect(DEFAULT_SETUP).toMatchObject({ openingPoints: 30, openingRun: 'pure', playAfterDraw: false });
  // Des choix gardés avant ces règles prennent les nouvelles valeurs par défaut.
  expect(readSetup(JSON.stringify({ ...DEFAULT_SETUP, openingRun: undefined, playAfterDraw: undefined }))).toEqual(DEFAULT_SETUP);
  const other = { ...DEFAULT_SETUP, openingRun: 'any' as const, playAfterDraw: true };
  expect(readSetup(JSON.stringify(other))).toEqual(other);
});
