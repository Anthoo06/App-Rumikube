import { expect, test } from 'vitest';
import { initCore } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { ascentMatch, ascentOf } from './ascent';

const core = await initCore(await readWasm());
let clock = 0;
const played = (level: number, won: 0 | 1) => ({ matchId: ascentMatch(core, level, 'Moi').id, won, finishedAt: ++clock });

test('on monte après deux victoires, et deux défaites font recommencer la série', () => {
  expect(ascentOf([])).toEqual({ level: 0, won: 0, lost: 0 });
  expect(ascentOf([played(0, 1), played(0, 0)])).toEqual({ level: 0, won: 1, lost: 1 });
  expect(ascentOf([played(0, 1), played(0, 0), played(0, 1)])).toEqual({ level: 1, won: 0, lost: 0 });
  expect(ascentOf([played(0, 0), played(0, 1), played(0, 0)])).toEqual({ level: 0, won: 0, lost: 0 });
});

test('les parties se lisent dans l’ordre des dates, et les autres ne comptent pas', () => {
  const [a, b, c] = [played(0, 1), played(0, 1), played(1, 1)];
  expect(ascentOf([c, b, { matchId: 'une-autre', won: 1, finishedAt: 0 }, a])).toEqual({ level: 1, won: 1, lost: 0 });
});

test('après le niveau 20, plus rien à battre', () => {
  const all = Array.from({ length: 21 }, (_, level) => [played(level, 1), played(level, 1)]).flat();
  expect(ascentOf(all).level).toBe(21);
});

test('un duel aux règles classées, sans aide', () => {
  const { setup, record, assisted } = ascentMatch(core, 7, 'Moi');
  expect(record.initial.seats).toMatchObject([{ kind: 'human', name: 'Moi' }, { kind: 'bot', level: 7 }]);
  expect(setup).toMatchObject({ hints: false, undo: false, format: 'one' });
  expect(assisted).toBe(false);
});
