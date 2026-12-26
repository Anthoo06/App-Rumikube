import type { ReactNode } from 'react';
import { faceOf, type Color, type TileId, type TileKind } from '@rumikube/bridge';
import { translate, type Language } from '../i18n';
import { useLanguage } from '../useText';
import './Tile.css';

/** Un symbole par couleur : la couleur seule ne suffit jamais. */
const SYMBOLS: Record<Color, ReactNode> = {
  K: <rect x="2" y="2" width="16" height="16" />,
  R: <circle cx="10" cy="10" r="9" />,
  B: <path d="M10 1 19 18H1z" />,
  O: <path d="M10 0 20 10 10 20 0 10z" />,
};
const STAR = <path d="M10 0l2.6 6.600 7.400.6-5.600 4.700L16.200 19 10 15.200 3.800 19l1.800-7.100L0 7.200l7.400-.6z" />;

export function tileName(language: Language, kind: TileKind): string {
  const face = faceOf(kind);
  if (face.joker) return translate(language, 'tile.joker');
  return translate(language, 'tile.label', { number: face.number, color: translate(language, `color.${face.color}`) });
}

export type TileMark = 'new' | 'last' | 'drawn';

interface TileProps {
  kind: TileKind;
  /** Rend la tuile touchable. Le geste est traité par la table, grâce à `data-tile`. */
  id?: TileId;
  selected?: boolean;
  held?: boolean;
  mark?: TileMark | undefined;
}

export function Tile({ kind, id, selected = false, held = false, mark }: TileProps) {
  const language = useLanguage();
  const plain = tileName(language, kind);
  const name = mark ? translate(language, `table.mark.${mark}`, { tile: plain }) : plain;
  const face = faceOf(kind);
  const className = `tile tile-${face.joker ? 'J' : face.color}`;
  const content = (
    <>
      {face.joker ? null : <span aria-hidden="true">{face.number}</span>}
      <svg viewBox="0 0 20 20" aria-hidden="true">{face.joker ? STAR : SYMBOLS[face.color]}</svg>
    </>
  );
  if (id === undefined) return <span role="img" aria-label={name} className={className}>{content}</span>;
  return (
    <button type="button" aria-pressed={selected} aria-label={name} className={className} data-tile={id} data-mark={mark} data-held={held || undefined}>
      {content}
    </button>
  );
}
