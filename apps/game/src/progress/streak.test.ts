import { expect, test } from 'vitest';
import { dayOf, streakOf } from './streak';

test('la série compte les jours joués, avec un repos permis par semaine', () => {
  expect(streakOf([], 10)).toEqual({ now: 0, best: 0 });
  expect(streakOf([10], 10)).toEqual({ now: 1, best: 1 });
  expect(streakOf([8, 9, 9, 10], 10)).toEqual({ now: 3, best: 3 }); // deux parties le même jour
  expect(streakOf([8, 9], 10)).toEqual({ now: 2, best: 2 }); // rien encore aujourd'hui : elle tient
  // Un jour manqué ne compte pas, mais ne casse rien.
  expect(streakOf([5, 6, 8, 9], 9)).toEqual({ now: 4, best: 4 });
  expect(streakOf([8, 9], 11)).toEqual({ now: 2, best: 2 });
  // Deux jours de suite manqués, ou deux repos en moins d'une semaine : on repart.
  expect(streakOf([5, 6, 9], 9)).toEqual({ now: 1, best: 2 });
  expect(streakOf([5, 6], 9)).toEqual({ now: 0, best: 2 });
  expect(streakOf([1, 3, 5], 5)).toEqual({ now: 1, best: 2 });
  expect(streakOf([1, 3], 5)).toEqual({ now: 0, best: 2 });
  // Une semaine plus tard, le repos est de nouveau permis.
  expect(streakOf([1, 3, 4, 5, 6, 7, 8, 10], 10)).toEqual({ now: 8, best: 8 });
});

test('un jour est celui de l’appareil', () => {
  const at = (hour: number, day = 5) => new Date(2026, 2, day, hour).getTime();
  expect(dayOf(at(0))).toBe(dayOf(at(23)));
  expect(dayOf(at(1, 6)) - dayOf(at(23))).toBe(1);
  // Changement d'heure : toujours un seul jour d'écart.
  for (let day = 1; day < 60; day++) expect(dayOf(at(12, day + 1)) - dayOf(at(12, day))).toBe(1);
});
