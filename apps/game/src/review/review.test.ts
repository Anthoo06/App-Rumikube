import { expect, test } from 'vitest';
import type { GameReview, MoveGrade, ReviewedTurn } from '@rumikube/bridge';
import { curveOf, gradeCounts, keyMoments } from './review';

const turn = (actionIndex: number, grade: MoveGrade, loss = 0) => ({ actionIndex, player: 0, grade, loss }) as ReviewedTurn;
const review = (...turns: ReviewedTurn[]): GameReview => ({ turns, accuracy: [80, 100], winRateCurve: [], luck: [0, 0] });

test('les moments clés sont les trois plus coûteux, dans l’ordre de la partie', () => {
  const found = keyMoments(review(turn(0, 'inaccuracy', 0.04), turn(2, 'blunder', 0.3), turn(4, 'mistake', 0.1), turn(6, 'best'), turn(8, 'mistake', 0.12)));
  expect(found.map(({ actionIndex }) => actionIndex)).toEqual([2, 4, 8]);
});

test('une victoire manquée passe avant tout, un coup brillant après les erreurs', () => {
  const found = keyMoments(review(turn(0, 'brilliant'), turn(2, 'mistake', 0.1), turn(4, 'inaccuracy', 0.05), turn(6, 'missed-win', 0.01)));
  expect(found.map(({ actionIndex }) => actionIndex)).toEqual([2, 4, 6]);
  expect(keyMoments(review(turn(0, 'brilliant'), turn(2, 'best')))).toHaveLength(1);
});

test('une partie sans faute n’a aucun moment à revoir', () => {
  expect(keyMoments(review(turn(0, 'best'), turn(2, 'good', 0.01)))).toEqual([]);
});

test('les catégories vont de la meilleure à la pire, sans les absentes', () => {
  expect(gradeCounts(review(turn(0, 'blunder', 0.2), turn(2, 'best'), turn(4, 'best')))).toEqual([['best', 2], ['blunder', 1]]);
});

test('la courbe suit mes tours, vus par moi, puis le résultat', () => {
  const mine = (actionIndex: number, rate: number) => ({ actionIndex, player: 0, played: { evaluation: { winRate: [rate, 1 - rate] } } }) as ReviewedTurn;
  const found = curveOf({ ...review(mine(0, 0.5), mine(3, 0.7)), winRateCurve: [[0.5, 0.5], [0.1, 0.9], [0.2, 0.8], [0.7, 0.3], [0, 1]] });
  expect(found).toEqual([{ actionIndex: 0, rate: 0.5 }, { actionIndex: 3, rate: 0.7 }, { actionIndex: 4, rate: 0 }]);
  // Si je finis moi-même la partie, le résultat remplace l'estimation.
  expect(curveOf({ ...review(mine(0, 0.5), mine(1, 0.9)), winRateCurve: [[0.5, 0.5], [1, 0]] })).toEqual([{ actionIndex: 0, rate: 0.5 }, { actionIndex: 1, rate: 1 }]);
});
