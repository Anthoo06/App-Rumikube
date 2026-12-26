// Ce que le bilan retient d'une partie.
import type { GameReview, MoveGrade, ReviewedTurn } from '@rumikube/bridge';
import { ME } from '../game/match';

/** De la meilleure à la pire. */
export const GRADES: readonly MoveGrade[] = ['brilliant', 'best', 'good', 'inaccuracy', 'mistake', 'blunder', 'missed-win'];
export const FAULTS: readonly MoveGrade[] = ['inaccuracy', 'mistake', 'blunder', 'missed-win'];

/** Une victoire manquée passe avant tout, un coup brillant après les fautes. */
const weightOf = ({ grade, loss }: ReviewedTurn): number =>
  (grade === 'missed-win' ? 2 : FAULTS.includes(grade) ? 1 : 0) + loss;

/** Les moments à revoir, dans l'ordre de la partie. */
export const keyMoments = ({ turns }: GameReview, count = 3): ReviewedTurn[] =>
  turns.filter(({ grade }) => grade === 'brilliant' || FAULTS.includes(grade))
    .sort((a, b) => weightOf(b) - weightOf(a))
    .slice(0, count)
    .sort((a, b) => a.actionIndex - b.actionIndex);

export interface CurvePoint { actionIndex: number; rate: number }

/**
 * Mes chances après chacun de mes tours, puis le résultat. `winRateCurve` donne aussi les tours des autres,
 * mais vus par eux, avec leur main : les mêler ferait des dents de scie.
 */
export function curveOf({ turns, winRateCurve }: GameReview): CurvePoint[] {
  const last = winRateCurve.length - 1;
  return [
    ...turns.filter(({ actionIndex }) => actionIndex < last).map(({ actionIndex, player, played }) => ({ actionIndex, rate: played.evaluation.winRate[player]! })),
    { actionIndex: last, rate: winRateCurve[last]![ME]! },
  ];
}

export const gradeCounts = ({ turns }: GameReview): [MoveGrade, number][] =>
  GRADES.map((grade): [MoveGrade, number] => [grade, turns.filter((turn) => turn.grade === grade).length]).filter(([, count]) => count > 0);

/** Les coups dont le moteur sait faire des exercices. */
export const hasMistakes = ({ turns }: GameReview): boolean =>
  turns.some(({ grade }) => grade === 'mistake' || grade === 'blunder' || grade === 'missed-win');
