import { expect, test } from 'vitest';
import { initCore } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { dailyOf } from './daily';
import { DEFAULT_RULES, isDefaultRules, repeatGame, startMatch } from './match';

const core = await initCore(await readWasm());
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour);

test('le défi du jour est la même donne pour tous, et change chaque jour', () => {
  const deal = (date: Date, profile: string) => dailyOf(date, profile).start(core, 'Moi').record.initial;
  expect(deal(at(26, 0), 'a')).toEqual(deal(at(26, 23), 'b'));
  expect(deal(at(26), 'a').racks).not.toEqual(deal(at(27), 'a').racks);
  // Chaque joueur de l'appareil a le sien.
  expect(dailyOf(at(26), 'a').id).not.toBe(dailyOf(at(26), 'b').id);
  expect(dailyOf(at(26), 'a').start(core, 'Moi')).toMatchObject({ id: dailyOf(at(26), 'a').id, assisted: false, setup: { format: 'one' } });
});

test('le défi est facile le lundi, difficile le dimanche', () => {
  const levels = [21, 22, 23, 24, 25, 26, 27].map((day) => dailyOf(at(day), 'a').level); // du lundi au dimanche
  expect(levels).toEqual([...levels].sort((a, b) => a - b));
  expect(new Set(levels).size).toBe(7);
  expect(isDefaultRules(dailyOf(at(21), 'a').start(core, 'Moi').record.initial.config)).toBe(true);
});

test('rejouer une donne : les mêmes tuiles, les mêmes joueurs, hors classement', () => {
  const setup = { ...DEFAULT_RULES, openingPoints: 50 as const, format: 'three' as const, bots: [{ level: 4, persona: 'rusher' as const }] };
  const { record } = startMatch(core, setup, 'Moi', 'x');
  const again = repeatGame({ ...record, actions: [{ type: 'draw' }] }, 'y');
  expect(again).toEqual({ version: 1, id: 'y', setup: { ...setup, format: 'one' }, scores: [], record: { version: 1, initial: record.initial, actions: [] }, assisted: true });
});
