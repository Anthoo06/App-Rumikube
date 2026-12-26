import { describe, expect, test } from 'vitest';
import { findTarget, type Box, type DropScene } from './drop';

const box = (left: number, top: number, width = 30, height = 40): Box => ({ left, top, right: left + width, bottom: top + height });
const row = (left: number, top: number, count: number) => Array.from({ length: count }, (_, i) => box(left + i * 32, top));

// Deux combinaisons sur la première ligne, une sur la deuxième.
const scene = (changes: Partial<DropScene> = {}): DropScene => ({
  ghost: box(0, 0),
  sets: [
    { id: 'a', tiles: row(20, 20, 3) },
    { id: 'b', tiles: row(180, 20, 3) },
    { id: 'c', tiles: row(20, 100, 3) },
  ],
  board: box(0, 0, 360, 400),
  rack: box(0, 400, 360, 150),
  tileWidth: 30,
  canGlue: () => true,
  ...changes,
});

describe('aimant', () => {
  test('attire près d’une combinaison, sans la toucher', () => {
    expect(findTarget(scene({ ghost: box(124, 22) }))).toEqual({ to: 'set', id: 'a', at: 3 });
  });

  test('compte les tuiles à gauche de l’endroit visé', () => {
    expect(findTarget(scene({ ghost: box(40, 24) }))).toEqual({ to: 'set', id: 'a', at: 1 });
    expect(findTarget(scene({ ghost: box(150, 24) }))).toMatchObject({ id: 'b', at: 0 });
  });

  test('ignore une combinaison qui ne va pas et prend la voisine si elle est à portée', () => {
    const between = { ghost: box(120, 22, 56) };
    expect(findTarget(scene({ ...between, canGlue: (id) => id === 'b' }))).toMatchObject({ to: 'set', id: 'b' });
  });

  test('trop loin, il ne se déclenche pas', () => {
    expect(findTarget(scene({ ghost: box(60, 250) }))).toEqual({ to: 'new', index: 3 });
  });
});

describe('espace vide', () => {
  const alone = { canGlue: () => false };
  test('la nouvelle combinaison suit l’ordre de lecture', () => {
    expect(findTarget(scene({ ...alone, ghost: box(2, 22) }))).toEqual({ to: 'new', index: 0 });
    expect(findTarget(scene({ ...alone, ghost: box(140, 22) }))).toEqual({ to: 'new', index: 1 });
    expect(findTarget(scene({ ...alone, ghost: box(300, 22) }))).toEqual({ to: 'new', index: 2 });
    expect(findTarget(scene({ ...alone, ghost: box(300, 102) }))).toEqual({ to: 'new', index: 3 });
  });
});

test('un long morceau qui dépasse sur le côté reste sur la table', () => {
  expect(findTarget(scene({ ghost: box(330, 250, 90) }))).toEqual({ to: 'new', index: 3 });
  expect(findTarget(scene({ ghost: box(330, 450, 90) }))).toEqual({ to: 'rack' });
});

test('au-dessus de la main, les tuiles y reviennent', () => {
  expect(findTarget(scene({ ghost: box(100, 450) }))).toEqual({ to: 'rack' });
});

test('hors de la table et de la main, rien ne bouge', () => {
  expect(findTarget(scene({ ghost: box(100, -80) }))).toBeNull();
});
