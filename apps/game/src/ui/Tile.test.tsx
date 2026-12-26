import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { JOKER_KIND, kindOf, tileId, type Color } from '@rumikube/bridge';
import { Tile, tileName } from './Tile';

vi.stubGlobal('navigator', { languages: ['fr-FR'] });

const COLORS: Color[] = ['K', 'R', 'B', 'O'];
const kind = (color: Color, number: number) => kindOf(tileId(color, number));

test('chaque tuile a un nom lisible, différent des autres', () => {
  expect(tileName('fr', kind('R', 7))).toBe('7 rouge');
  expect(tileName('fr', kind('K', 13))).toBe('13 noir');
  expect(tileName('en', kind('B', 1))).toBe('blue 1');
  expect(tileName('fr', JOKER_KIND)).toBe('Joker');
  const names = Array.from({ length: 53 }, (_, k) => tileName('fr', k));
  expect(new Set(names).size).toBe(53);
});

test('les quatre couleurs se distinguent par leur symbole', () => {
  const symbols = COLORS.map((c) => /<svg.*<\/svg>/.exec(renderToStaticMarkup(<Tile kind={kind(c, 5)} />))?.[0]);
  expect(symbols.every(Boolean)).toBe(true);
  expect(new Set(symbols).size).toBe(4);
});

test('une tuile est une image nommée, ou un bouton si on peut la toucher', () => {
  expect(renderToStaticMarkup(<Tile kind={kind('R', 7)} />)).toMatch(/^<span role="img" aria-label="7 rouge"/);
  const button = renderToStaticMarkup(<Tile kind={kind('R', 7)} selected onClick={() => {}} />);
  expect(button).toMatch(/^<button type="button" aria-pressed="true" aria-label="7 rouge"/);
});
