import type { ReviewedTurn } from '@rumikube/bridge';
import { LineChart } from '../ui/LineChart';
import { useText } from '../useText';
import { GradeSign } from './Grade';
import type { CurvePoint } from './review';

/** Mes chances après chacun de mes tours. */
export function Curve({ points, moments, index, onIndex }: { points: readonly CurvePoint[]; moments: readonly ReviewedTurn[]; index: number; onIndex: (index: number) => void }) {
  const text = useText();
  return (
    <LineChart
      label={text('review.curve')}
      scale={['100 %', '50', '0']}
      values={points.map(({ rate }) => rate)}
      index={index}
      onIndex={onIndex}
      pickLabel={text('analysis.turn.pick')}
      valueText={text('review.turn', { turn: points[index]!.actionIndex + 1, percent: Math.round(points[index]!.rate * 100) })}
      marks={moments.map(({ actionIndex, grade }) => ({ index: points.findIndex((point) => point.actionIndex === actionIndex), sign: <GradeSign grade={grade} /> }))}
    />
  );
}
