import type { CSSProperties } from 'react';
import type { ReviewedTurn } from '@rumikube/bridge';
import { useText } from '../useText';
import { GradeSign } from './Grade';
import type { CurvePoint } from './review';

const percent = (rate: number) => Math.round(rate * 100);

/** Mes chances après chacun de mes tours. On la parcourt au doigt, à la souris ou au clavier. */
export function Curve({ points, moments, index, onIndex }: { points: readonly CurvePoint[]; moments: readonly ReviewedTurn[]; index: number; onIndex: (index: number) => void }) {
  const text = useText();
  const last = Math.max(points.length - 1, 1);
  const x = (i: number) => (i / last) * 100;
  const y = (i: number) => (1 - points[i]!.rate) * 100;
  const line = points.map((_, i) => `${x(i)},${y(i)}`).join(' ');
  const at = (i: number) => ({ left: `${x(i)}%`, top: `${y(i)}%` }) as CSSProperties;
  return (
    <figure className="curve" aria-label={text('review.curve')}>
      <div className="scale" aria-hidden="true"><span>100 %</span><span>50</span><span>0</span></div>
      <div className="plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {[0, 50, 100].map((height) => <path key={height} className="grid" d={`M0 ${height}H100`} />)}
          <polygon points={`0,100 ${line} 100,100`} />
          <polyline points={line} />
        </svg>
        <i className="cursor" style={{ left: `${x(index)}%` }} />
        {moments.map(({ actionIndex, grade }) => <span key={actionIndex} className="mark" style={at(points.findIndex((point) => point.actionIndex === actionIndex))} aria-hidden="true"><GradeSign grade={grade} /></span>)}
        <i className="dot" style={at(index)} />
        <input
          type="range" min={0} max={points.length - 1} value={index}
          aria-label={text('analysis.turn.pick')}
          aria-valuetext={text('review.turn', { turn: points[index]!.actionIndex + 1, percent: percent(points[index]!.rate) })}
          onChange={(event) => onIndex(event.target.valueAsNumber)}
        />
      </div>
    </figure>
  );
}
