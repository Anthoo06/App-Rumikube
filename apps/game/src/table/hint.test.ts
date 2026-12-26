import { expect, test } from 'vitest';
import { tileId } from '@rumikube/bridge';
import { hintTiles, type Play } from './hint';

const [r5, r6, r7, r8] = [5, 6, 7, 8].map((n) => tileId('R', n)) as [number, number, number, number];
const [k8, b8] = [tileId('K', 8), tileId('B', 8)];
/** Prend le 8 de la suite pour faire un groupe avec deux tuiles de la main. */
const move: Play = {
  type: 'play',
  tiles: [k8, b8],
  table: [{ id: 'a', tiles: [r5, r6, r7] }, { id: 'n', tiles: [k8, b8, r8] }],
  steps: [{ tiles: [k8, b8], from: { kind: 'rack' }, to: { setId: 'n', index: 0 } }, { tiles: [r8], from: { kind: 'set', setId: 'a' }, to: { setId: 'n', index: 2 } }],
};

test('le conseil montre les tuiles de la main et celles à déplacer', () => {
  expect([...hintTiles(move)].sort()).toEqual([k8, b8, r8].sort());
});
