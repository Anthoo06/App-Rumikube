import { describe, expect, test } from 'vitest';
import { STEP, boundsOf, moveSets, rectOf, settle, tidy, type Places, type Rect } from './places';
import { table, tiles } from './tiles.testkit';

const VIEW: Rect = { left: 0, top: 0, right: 20, bottom: 12 };

const overlaps = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
function expectApart(sets: ReturnType<typeof table>, places: Places) {
  const rects = sets.map((set) => rectOf(set.tiles.length, places[set.id]!));
  rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)));
}
const start = table('R3 R4 R5 R6 R7', 'K9 B9 O9');
const places: Places = { s0: { x: 1, y: 1 }, s1: { x: 1, y: 6 } };
const before = { table: start, places };

test('des combinaisons sans place se rangent dans la vue, sans se toucher', () => {
  const sets = table('R3 R4 R5 R6 R7', 'K9 B9 O9', 'B1 B2 B3 B4', 'O10 O11 O12 O13');
  const found = settle({ before: { table: [], places: {} }, table: sets, view: VIEW });
  expect(Object.keys(found)).toEqual(['s0', 's1', 's2', 's3']);
  expectApart(sets, found);
  const all = boundsOf(sets, found)!;
  expect(all.left).toBeGreaterThanOrEqual(VIEW.left);
  expect(all.right).toBeLessThanOrEqual(VIEW.right);
  expect(all.bottom).toBeLessThanOrEqual(VIEW.bottom);
});

test('sans changement, aucune place ne change', () => {
  expect(settle({ before, table: table('R3 R4 R5 R6 R7', 'K9 B9 O9'), view: VIEW })).toEqual(places);
});

describe('ce que l’on lâche', () => {
  test('reste exactement là où on le lâche', () => {
    const sets = [...start, { id: 'p1', tiles: tiles('B1') }];
    const next = settle({ before, table: sets, drop: { tiles: tiles('B1'), at: { x: 12, y: 9 } }, view: VIEW });
    const { left, right, top, bottom } = rectOf(1, next.p1!);
    expect([(left + right) / 2, (top + bottom) / 2]).toEqual([expect.closeTo(12), expect.closeTo(9)]);
    expect(next).toMatchObject(places);
  });

  test('s’écarte juste assez d’une voisine', () => {
    const sets = [...start, { id: 'p1', tiles: tiles('B1') }];
    const at = { x: 2, y: 7.8 }; // déborde un peu sous K9 B9 O9
    const next = settle({ before, table: sets, drop: { tiles: tiles('B1'), at }, view: VIEW });
    expectApart(sets, next);
    expect(next).toMatchObject(places);
    const { left, right, top, bottom } = rectOf(1, next.p1!);
    expect(Math.hypot((left + right) / 2 - at.x, (top + bottom) / 2 - at.y)).toBeLessThan(1.5);
  });

  test('déplacer toute une combinaison ne bouge qu’elle', () => {
    const next = settle({ before, table: start, drop: { tiles: start[1]!.tiles, at: { x: 15, y: 10 } }, view: VIEW });
    expect(next.s0).toEqual(places.s0);
    expect(next.s1!.x).toBeGreaterThan(10);
  });
});

describe('couper et coller', () => {
  test('en retirant le milieu, le début reste et la fin s’écarte à peine', () => {
    const sets = table('R3 R4', 'K9 B9 O9').concat({ id: 'p1', tiles: tiles('R6 R7') });
    const next = settle({ before, table: sets, view: VIEW });
    expect(next.s0).toEqual(places.s0);
    expect(next.p1!.y).toBe(1);
    expect(Math.abs(next.p1!.x - (1 + 3 * STEP))).toBeLessThan(1);
    expectApart(sets, next);
  });

  test('retirer la première tuile laisse les autres sur place', () => {
    const next = settle({ before, table: table('R4 R5 R6 R7', 'K9 B9 O9'), view: VIEW });
    expect(next.s0).toEqual({ x: 1 + STEP, y: 1 });
  });

  test('coller à gauche agrandit vers la gauche', () => {
    const far = { table: start, places: { ...places, s0: { x: 5, y: 1 } } };
    const next = settle({ before: far, table: table('R2 R3 R4 R5 R6 R7', 'K9 B9 O9'), drop: { tiles: tiles('R2'), at: { x: 5, y: 2 } }, view: VIEW });
    expect(next.s0).toEqual({ x: 5 - STEP, y: 1 });
  });

  test('une combinaison qui grandit contourne sa voisine, qui ne bouge pas', () => {
    const tight = { table: start, places: { s0: { x: 5, y: 1 }, s1: { x: 1, y: 1 } } };
    const sets = table('R3 R4 R5 R6 R7', 'K9 B9 O9 R9');
    const next = settle({ before: tight, table: sets, view: VIEW });
    expect(next.s0).toEqual({ x: 5, y: 1 });
    expectApart(sets, next);
  });
});

describe('s’écarter avec la vue en tête', () => {
  const sets = table('K9 B9 O9', 'B1 B2 B3', 'O1 O2 O3');
  const grown = table('K9 B9 O9', 'B1 B2 B3 B4', 'O1 O2 O3');
  const view: Rect = { left: 0, top: 0, right: 24, bottom: 2.2 };

  test('plutôt à côté dans la vue qu’au-dessus, hors de l’écran', () => {
    const next = settle({ before: { table: sets, places: { s0: { x: 1, y: 0.2 }, s1: { x: 5, y: 0.2 }, s2: { x: 9, y: 0.2 } } }, table: grown, view });
    expectApart(grown, next);
    expect(next.s1!.y).toBe(0.2);
    expect(next.s1!.x).toBeGreaterThan(9);
  });

  test('dépasser à peine vaut mieux que traverser le plateau', () => {
    const next = settle({ before: { table: sets, places: { s0: { x: 14, y: 0.2 }, s1: { x: 0.2, y: 0.2 }, s2: { x: 4.6, y: 0.2 } } }, table: grown, view });
    expect(Math.abs(next.s1!.x)).toBeLessThan(1);
  });
});

test('une nouvelle combinaison d’un bot va dans un vide de la vue', () => {
  const sets = [...start, { id: 'b1', tiles: tiles('B1 B2 B3') }];
  const next = settle({ before, table: sets, view: { left: 0, top: 0, right: 12, bottom: 9 } });
  expect(next).toMatchObject(places);
  expectApart(sets, next);
  const rect = rectOf(3, next.b1!);
  expect(rect.right).toBeLessThanOrEqual(12);
  expect(rect.bottom).toBeLessThanOrEqual(9);
});

test('vue pleine : la nouvelle combinaison trouve quand même une place', () => {
  const sets = [...start, { id: 'b1', tiles: tiles('B1 B2 B3') }];
  const next = settle({ before, table: sets, view: { left: 0, top: 0, right: 2, bottom: 2 } });
  expectApart(sets, next);
});

test('déplacer plusieurs combinaisons garde leur disposition, sans toucher les autres', () => {
  const sets = table('R3 R4 R5', 'K9 B9 O9', 'B1 B2 B3');
  const draft = { table: sets, places: { s0: { x: 0, y: 0 }, s1: { x: 6, y: 1 }, s2: { x: 0, y: 8 } } };
  expect(moveSets(draft, ['s0', 's1'], { x: 10, y: 3 })).toEqual({ s0: { x: 10, y: 3 }, s1: { x: 16, y: 4 }, s2: { x: 0, y: 8 } });
  expectApart(sets, moveSets(draft, ['s0', 's1'], { x: 0, y: 7 }));
});

test('ranger aligne tout dans l’ordre où on le lit', () => {
  const sets = table('R3 R4 R5 R6 R7', 'K9 B9 O9', 'B1 B2 B3 B4');
  const messy: Places = { s0: { x: 40, y: 30 }, s1: { x: -8, y: -3.3 }, s2: { x: 3, y: -3.1 } };
  const neat = tidy(sets, messy, 3);
  expectApart(sets, neat);
  expect(neat.s1).toEqual({ x: 0, y: 0 });
  expect(neat.s2!.y).toBe(0);
  expect(neat.s2!.x).toBeGreaterThan(0);
  expect(neat.s0!.y).toBeGreaterThan(0);
  const { left, right, top, bottom } = boundsOf(sets, neat)!;
  expect((right - left) / (bottom - top)).toBeGreaterThan(1);
});

test('ranger profite de la forme de l’écran', () => {
  const sets = table('R3 R4 R5 R6 R7', 'K9 B9 O9', 'B1 B2 B3 B4', 'O10 O11 O12 O13', "K4 R4' O4", 'K6 K7 K8');
  const spread = settle({ before: { table: [], places: {} }, table: sets, view: VIEW });
  const rows = (aspect: number) => new Set(Object.values(tidy(sets, spread, aspect)).map(({ y }) => y)).size;
  expect(rows(0.8)).toBeLessThan(6);
  expect(rows(4)).toBeLessThan(rows(0.8));
});

test('une table vide n’a pas d’étendue', () => expect(boundsOf([], {})).toBeNull());

test('ranger un plateau vide ne fait rien', () => expect(tidy([], {}, 1.5)).toEqual({}));
