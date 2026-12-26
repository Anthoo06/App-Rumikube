import type { MoveGrade } from '@rumikube/bridge';
import { useText } from '../useText';

const SIGNS: Record<MoveGrade, string> = { brilliant: '!!', best: '★', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??', 'missed-win': '✕' };

/** Le signe d'une catégorie, comme aux échecs. Son nom est lu par le lecteur d'écran. */
export function GradeSign({ grade }: { grade: MoveGrade }) {
  const text = useText();
  return <span className={`grade grade-${grade}`} role="img" aria-label={text(`grade.${grade}`)}>{SIGNS[grade]}</span>;
}
