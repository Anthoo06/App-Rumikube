import { expect, test } from 'vitest';
import { mergeLayout, stampMoves } from './layout';

test('seules les places changées sont datées, après tout ce que l’on a vu', () => {
  const first = stampMoves({}, ['a', 'b'], { a: { x: 1, y: 2 }, b: { x: 3, y: 4 } }, 'ana')!;
  expect(first).toEqual({ a: { x: 1, y: 2, at: 1, by: 'ana' }, b: { x: 3, y: 4, at: 1, by: 'ana' } });
  expect(stampMoves(first, ['a', 'b'], first, 'tom')).toBeNull();
  expect(stampMoves(first, ['a', 'b'], { ...first, b: { x: 9, y: 4 } }, 'tom')).toEqual({ b: { x: 9, y: 4, at: 2, by: 'tom' } });
});

test('deux gestes en même temps finissent pareil chez tous, dans n’importe quel ordre', () => {
  const ana = { a: { x: 1, y: 1, at: 5, by: 'ana' } };
  const tom = { a: { x: 2, y: 2, at: 5, by: 'tom' } };
  expect(mergeLayout(ana, tom)).toEqual(mergeLayout(tom, ana));
  const later = { a: { x: 3, y: 3, at: 6, by: 'ana' } };
  expect(mergeLayout(later, tom)).toBe(later);
});

test('une place abîmée est ignorée', () => {
  const kept = { a: { x: 1, y: 1, at: 1, by: 'ana' } };
  for (const bad of [null, 3, { a: null }, { a: { x: 1e9, y: 0, at: 9, by: 'x' } }, { a: { x: null, y: 0, at: 9 } }, { a: { x: 'n', y: 0, at: 9, by: 'x' } }]) expect(mergeLayout(kept, bad)).toBe(kept);
});
