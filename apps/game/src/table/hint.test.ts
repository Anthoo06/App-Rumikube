import { expect, test } from 'vitest';
import { tileId } from '@rumikube/bridge';
import { hintMessage, hintTiles, type Play } from './hint';

const [r5, r6, r7, r8] = [5, 6, 7, 8].map((n) => tileId('R', n)) as [number, number, number, number];
const [k8, b8] = [tileId('K', 8), tileId('B', 8)];
const table = [{ id: 'a', tiles: [r5, r6, r7, r8] }];
/** Prend le 8 de la suite pour faire un groupe avec deux tuiles de la main. */
const move: Play = {
  type: 'play',
  tiles: [k8, b8],
  table: [{ id: 'a', tiles: [r5, r6, r7] }, { id: 'n', tiles: [k8, b8, r8] }],
  steps: [{ tiles: [k8, b8], from: { kind: 'rack' }, to: { setId: 'n', index: 0 } }, { tiles: [r8], from: { kind: 'set', setId: 'a' }, to: { setId: 'n', index: 2 } }],
};
const toExisting: Play = { ...move, steps: [{ tiles: [r8], from: { kind: 'rack' }, to: { setId: 'a', index: 3 } }] };

test('chaque degré en montre un peu plus', () => {
  expect([...hintTiles({ move, degree: 1 }, table)]).toEqual([]);
  expect([...hintTiles({ move, degree: 2 }, table)].sort()).toEqual([k8, b8, r8].sort());
  expect([...hintTiles({ move, degree: 3 }, table)].sort()).toEqual([k8, b8].sort());
  expect([...hintTiles({ move, degree: 4 }, table)]).toEqual([]);
});

test('la première étape montre aussi la combinaison qui reçoit les tuiles', () => {
  const start = [{ id: 'a', tiles: [r5, r6, r7] }];
  expect([...hintTiles({ move: toExisting, degree: 3 }, start)].sort()).toEqual([r5, r6, r7, r8].sort());
});

test('les phrases', () => {
  expect(hintMessage('fr', { move, degree: 1 }, table)).toBe('Tu peux jouer. Touche encore Conseil pour voir quelles tuiles.');
  expect(hintMessage('fr', { move, degree: 3 }, table)).toBe('Commence par réunir 8 noir et 8 bleu.');
  expect(hintMessage('fr', { move: toExisting, degree: 3 }, [{ id: 'a', tiles: [r5, r6, r7] }])).toBe('Commence par ajouter 8 rouge à 5 rouge, 6 rouge et 7 rouge.');
  expect(hintMessage('en', { move, degree: 3 }, table)).toBe('Start by joining black 8 and blue 8.');
});
