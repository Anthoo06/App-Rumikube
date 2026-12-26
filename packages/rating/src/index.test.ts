import { describe, expect, test } from 'vitest';
import { INITIAL_RATING, isProvisional, updateGame, updatePuzzle, titleOf } from './index';

const player = (rating: number, games = 30) => ({ rating, games });

describe('updateGame à 2 joueurs', () => {
  test('à force égale, le gagnant prend la moitié de K', () => {
    expect(updateGame(player(1000), [1000], 1, [2])).toEqual({ rating: 1010, games: 31 });
    expect(updateGame(player(1000), [1000], 2, [1])).toEqual({ rating: 990, games: 31 });
  });

  test('une égalité à force égale ne change rien', () => {
    expect(updateGame(player(1000), [1000], 1, [1]).rating).toBe(1000);
  });

  test('battre un joueur 400 points plus fort rapporte 10/11 de K', () => {
    expect(updateGame(player(1000), [1400], 1, [2]).rating).toBeCloseTo(1000 + (20 * 10) / 11, 9);
  });

  test('battre un joueur 400 points plus faible rapporte 1/11 de K', () => {
    expect(updateGame(player(1400), [1000], 1, [2]).rating).toBeCloseTo(1400 + 20 / 11, 9);
  });
});

describe('updateGame à 3 et 4 joueurs', () => {
  test('à 3, finir deuxième à force égale ne change rien', () => {
    expect(updateGame(player(1000), [1000, 1000], 2, [1, 3]).rating).toBe(1000);
  });

  test('à 4, gagner rapporte autant qu’un duel gagné, pas trois fois plus', () => {
    expect(updateGame(player(1000), [1000, 1000, 1000], 1, [2, 3, 4]).rating).toBeCloseTo(1010, 9);
  });

  test('à 4, une égalité avec un adversaire compte pour un demi-point', () => {
    // Devant un joueur, à égalité avec un autre, derrière le dernier.
    expect(updateGame(player(1000), [1000, 1000, 1000], 2, [1, 2, 4]).rating).toBeCloseTo(1000, 9);
    // Devant deux joueurs, à égalité avec le troisième : 2,5 points pour 1,5 attendu.
    expect(updateGame(player(1000), [1000, 1000, 1000], 1, [1, 3, 4]).rating).toBeCloseTo(1000 + 20 / 3, 9);
  });

  test('l’écart avec chaque adversaire compte', () => {
    // Deuxième sur trois : 1 point obtenu pour 1/11 + 1/2 attendus.
    const expected = 1000 + 10 * (1 - (1 / 11 + 1 / 2));
    expect(updateGame(player(1000), [1400, 1000], 2, [1, 3]).rating).toBeCloseTo(expected, 9);
  });
});

describe('coefficient K', () => {
  const gain = (rating: number, games: number) =>
    updateGame({ rating, games }, [rating], 1, [2]).rating - rating;

  test('40 pendant les 20 premières parties, puis 20', () => {
    expect(gain(1000, 0)).toBe(20);
    expect(gain(1000, 19)).toBe(20);
    expect(gain(1000, 20)).toBe(10);
  });

  test('10 strictement au-dessus de 1800', () => {
    expect(gain(1800, 20)).toBe(10);
    expect(gain(1801, 20)).toBe(5);
  });

  test('les 20 premières parties gardent 40, même au-dessus de 1800', () => {
    expect(gain(1900, 5)).toBe(20);
  });
});

describe('updatePuzzle', () => {
  test('sans aide, un exercice se calcule comme un duel', () => {
    expect(updatePuzzle(player(1000), 1000, true, 0)).toEqual({ rating: 1010, games: 31 });
    expect(updatePuzzle(player(1000), 1000, false, 0)).toEqual({ rating: 990, games: 31 });
  });

  test('chaque aide retire un quart du gain', () => {
    expect(updatePuzzle(player(1000), 1000, true, 1).rating).toBe(1007.5);
    expect(updatePuzzle(player(1000), 1000, true, 2).rating).toBe(1005);
    expect(updatePuzzle(player(1000), 1000, true, 3).rating).toBe(1002.5);
  });

  test('les aides n’adoucissent pas un échec', () => {
    expect(updatePuzzle(player(1000), 1000, false, 3).rating).toBe(990);
  });
});

describe('état et entrées', () => {
  test('provisoire pendant les 20 premières parties', () => {
    expect(isProvisional({ rating: INITIAL_RATING, games: 19 })).toBe(true);
    expect(isProvisional({ rating: INITIAL_RATING, games: 20 })).toBe(false);
  });

  test('le départ est à 1000', () => expect(INITIAL_RATING).toBe(1000));

  test('l’état reçu n’est pas modifié', () => {
    const me = Object.freeze(player(1000));
    updateGame(me, [1000], 1, [2]);
    updatePuzzle(me, 1000, true, 0);
    expect(me).toEqual({ rating: 1000, games: 30 });
  });

  test('refuse une partie sans adversaire ou des listes de tailles différentes', () => {
    expect(() => updateGame(player(1000), [], 1, [])).toThrow(RangeError);
    expect(() => updateGame(player(1000), [1000, 1000], 1, [2])).toThrow(RangeError);
  });
});

test('le titre suit l’Elo, avec le chemin jusqu’au suivant', () => {
  expect(titleOf(INITIAL_RATING)).toEqual({ title: 'amateur', next: 1050, progress: 0.75 });
  expect(titleOf(0)).toEqual({ title: 'novice', next: 850, progress: 0 });
  expect(titleOf(849.9).title).toBe('novice');
  expect(titleOf(850)).toMatchObject({ title: 'amateur', progress: 0 });
  expect(titleOf(1050).title).toBe('player');
  expect(titleOf(2600)).toEqual({ title: 'grandmaster', next: null, progress: 1 });
  expect(titleOf(-50).progress).toBe(0);
});
