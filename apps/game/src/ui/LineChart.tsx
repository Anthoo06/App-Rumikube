import type { CSSProperties, ReactNode } from 'react';
import './LineChart.css';

interface LineChartProps {
  label: string;
  /** De haut en bas. */
  scale: readonly string[];
  /** Hauteur de chaque point, de 0 à 1. */
  values: readonly number[];
  index: number;
  onIndex: (index: number) => void;
  pickLabel: string;
  valueText: string;
  /** Des signes posés au-dessus de certains points. */
  marks?: readonly { index: number; sign: ReactNode }[];
}

/** Une courbe que l'on parcourt au doigt, à la souris ou au clavier. */
export function LineChart({ label, scale, values, index, onIndex, pickLabel, valueText, marks = [] }: LineChartProps) {
  const last = Math.max(values.length - 1, 1);
  const x = (i: number) => (i / last) * 100;
  const y = (i: number) => (1 - values[i]!) * 100;
  const line = values.map((_, i) => `${x(i)},${y(i)}`).join(' ');
  const at = (i: number) => ({ left: `${x(i)}%`, top: `${y(i)}%` }) as CSSProperties;
  return (
    <figure className="curve" aria-label={label}>
      <div className="scale" aria-hidden="true">{scale.map((step) => <span key={step}>{step}</span>)}</div>
      <div className="plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {[0, 50, 100].map((height) => <path key={height} className="grid" d={`M0 ${height}H100`} />)}
          <polygon points={`0,100 ${line} 100,100`} />
          <polyline points={line} />
        </svg>
        <i className="cursor" style={{ left: `${x(index)}%` }} />
        {marks.map((mark) => <span key={mark.index} className="mark" style={at(mark.index)} aria-hidden="true">{mark.sign}</span>)}
        <i className="dot" style={at(index)} />
        <input type="range" min={0} max={values.length - 1} value={index} aria-label={pickLabel} aria-valuetext={valueText} onChange={(event) => onIndex(event.target.valueAsNumber)} />
      </div>
    </figure>
  );
}
