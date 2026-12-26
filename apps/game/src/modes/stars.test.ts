import type { GameResult } from '@rumikube/bridge';
import { expect, test } from 'vitest';
import type { Match } from '../game/match';
import { DEFAULT_SETUP } from '../game/setup';
import { starsWon } from './stars';

const [me, bot] = [{ kind: 'human' }, { kind: 'bot' }];
const match = (setup: object, id = 'x', seats: object[] = [me, bot]) => ({ id, setup: { ...DEFAULT_SETUP, ...setup }, record: { initial: { seats } } }) as unknown as Match;
const result = (...ranks: number[]) => ({ ranks }) as GameResult;
const won = result(1, 2);

test('moins d’aide, plus d’étoiles', () => {
  expect([{ hints: false }, { hints: 1 }, { hints: true }].map((setup) => starsWon(match(setup), won))).toEqual([3, 2, 1]);
  // Des coups commentés aident autant.
  expect(starsWon(match({ hints: false, guided: true }), won)).toBe(1);
});

test('pas d’étoiles sans victoire, dans les autres modes, ni pour une ancienne partie', () => {
  expect(starsWon(match({ hints: false }), result(2, 1))).toBeNull();
  expect(starsWon(match({ hints: false }, 'x', [me, me]), won)).toBeNull();
  expect(starsWon(match({ hints: undefined }), won)).toBeNull();
  for (const id of ['ascension-3-a', 'tournoi-3-a-1']) expect(starsWon(match({ hints: false }, id), won)).toBeNull();
});
