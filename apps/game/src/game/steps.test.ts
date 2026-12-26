import { expect, test } from 'vitest';
import type { MoveStep } from '@rumikube/bridge';
import { showTable, table, tiles } from '../table/tiles.testkit';
import { applyStep } from './steps';

const step = (text: string, from: MoveStep['from'], setId: string, index: number): MoveStep => ({ tiles: tiles(text), from, to: { setId, index } });
const rack = { kind: 'rack' } as const;

test('de la main vers une combinaison, ou vers une nouvelle', () => {
  const start = table('R5 R6 R7');
  expect(showTable(applyStep(start, step('R4', rack, 's0', 0)))).toEqual(['R4 R5 R6 R7']);
  expect(applyStep(start, step('K1', rack, 'x', 0))).toEqual([...start, { id: 'x', tiles: tiles('K1') }]);
  expect(showTable(start)).toEqual(['R5 R6 R7']);
});

test('d’une combinaison à une autre ; une combinaison vidée disparaît', () => {
  const start = table('R5 R6 R7 R8', 'K8 B8');
  const one = applyStep(start, step('R8', { kind: 'set', setId: 's0' }, 's1', 1));
  expect(showTable(one)).toEqual(['R5 R6 R7', 'K8 R8 B8']);
  expect(showTable(applyStep(one, step('R5 R6 R7', { kind: 'set', setId: 's0' }, 'n', 0)))).toEqual(['K8 R8 B8', 'R5 R6 R7']);
});

test('dans la même combinaison, la place se compte après le retrait', () => {
  expect(showTable(applyStep(table('J R5 R6'), step('J', { kind: 'set', setId: 's0' }, 's0', 2)))).toEqual(['R5 R6 J']);
});
