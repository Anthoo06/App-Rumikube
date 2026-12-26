import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { BOT_NAMES } from '../game/match';
import { TOURNAMENT_NAMES } from '../modes/tournament';
import { Avatar, faceOfPlayer } from './Avatar';

test('chaque joueur a son personnage, toujours le même', () => {
  const faces = [faceOfPlayer({ kind: 'human', name: 'Léo' }), ...BOT_NAMES.map((name) => faceOfPlayer({ kind: 'bot', name }))];
  expect(new Set(faces).size).toBe(4);
  expect(new Set(TOURNAMENT_NAMES.map((name) => faceOfPlayer({ kind: 'bot', name }))).size).toBe(7);
  expect(new Set([0, 1, 2, 3].map((index) => faceOfPlayer({ kind: 'human', name: 'Ana' }, index))).size).toBe(4);
  expect(new Set(faces.map((face) => renderToStaticMarkup(<Avatar face={face} />))).size).toBe(4);
});

test('la couronne ne va qu’au gagnant', () => {
  expect(renderToStaticMarkup(<Avatar face="cat" crowned />)).not.toBe(renderToStaticMarkup(<Avatar face="cat" />));
});
