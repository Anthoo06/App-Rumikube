import { expect, test } from 'vitest';
import { isInside } from './lasso';

const loop = [[0, 0], [10, 0], [10, 10], [0, 10]].map(([x, y]) => ({ x: x!, y: y! }));

test('un point entouré est dedans, les autres non', () => {
  expect(isInside(loop, { x: 5, y: 5 })).toBe(true);
  expect(isInside(loop, { x: 15, y: 5 })).toBe(false);
  expect(isInside(loop, { x: 5, y: -1 })).toBe(false);
});

test('le creux d’un tracé en U n’est pas dedans', () => {
  const u = [[0, 0], [3, 0], [3, 7], [7, 7], [7, 0], [10, 0], [10, 10], [0, 10]].map(([x, y]) => ({ x: x!, y: y! }));
  expect(isInside(u, { x: 5, y: 3 })).toBe(false);
  expect(isInside(u, { x: 5, y: 9 })).toBe(true);
});

test('un simple trait n’entoure rien', () => {
  expect(isInside([{ x: 0, y: 0 }, { x: 10, y: 0 }], { x: 5, y: 0 })).toBe(false);
});
