import { describe, expect, test } from 'vitest';
import { initCore } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { beginTurn, canMove, change, isPlaced, problemOf, rackOf, redo, reset, sortRack, undo, type TurnStart } from './turn';
import { show, showTable, table, tile, tiles } from './tiles.testkit';

const rules = await initCore(await readWasm());
const start = (changes: Partial<TurnStart> = {}): TurnStart => ({
  rack: tiles('K10 R10 B10 B1 J'),
  table: table('R5 R6 R7'),
  opened: true,
  openingPoints: 30,
  ...changes,
});

test('la main contient ce qui n’est pas sur la table', () => {
  const turn = change(beginTurn(start()), table('R5 R6 R7', 'K10 R10 B10'));
  expect(show(rackOf(turn))).toBe('B1 J');
  expect(isPlaced(turn, tile('K10'))).toBe(true);
  expect(isPlaced(turn, tile('R5'))).toBe(false);
  expect(isPlaced(turn, tile('B1'))).toBe(false);
});

test('annuler, rétablir et réinitialiser', () => {
  const zero = beginTurn(start());
  const one = change(zero, table('R5 R6 R7', 'K10'));
  const two = change(one, table('R5 R6 R7', 'K10 R10'));
  expect(undo(two).table).toEqual(one.table);
  expect(undo(undo(two)).table).toEqual(zero.table);
  expect(undo(zero)).toBe(zero);
  expect(redo(undo(two)).table).toEqual(two.table);
  expect(redo(two)).toBe(two);
  expect(reset(two).table).toEqual(zero.table);
  expect(undo(reset(two)).table).toEqual(two.table);
  expect(reset(zero)).toBe(zero);
});

test('un nouveau coup efface ce qui pouvait être rétabli', () => {
  const back = undo(change(beginTurn(start()), table('R5 R6 R7', 'K10')));
  const other = change(back, table('R5 R6 R7', 'B1'));
  expect(redo(other)).toBe(other);
});

describe('problemOf', () => {
  const problem = (sets: string[], changes?: Partial<TurnStart>) => problemOf(rules, change(beginTurn(start(changes)), table(...sets)));

  test('rien de posé', () => expect(problemOf(rules, beginTurn(start()))).toEqual({ code: 'nothing-played' }));

  test('réorganiser sans poser ne suffit pas', () => {
    expect(problem(['R7 R6 R5'])).toEqual({ code: 'nothing-played' });
  });

  test('compte les combinaisons à corriger', () => {
    expect(problem(['R5 R6', 'R7', 'K10 R10 B10'])).toEqual({ code: 'invalid-sets', count: 2 });
  });

  test('avant l’ouverture, indique les points qui manquent', () => {
    expect(problem(['R5 R6 R7', 'K10 R10 B10'], { opened: false })).toBeNull();
    expect(problem(['R5 R6 R7', 'K10 R10 B10'], { opened: false, openingPoints: 50 })).toEqual({ code: 'opening-too-low', missing: 20 });
  });

  test('tout est bon', () => expect(problem(['R5 R6 R7', 'K10 R10 B10'])).toBeNull());
});

test('avant l’ouverture, seules les tuiles de sa main bougent', () => {
  const closed = change(beginTurn(start({ opened: false })), table('R5 R6 R7', 'K10'));
  expect(canMove(closed, tiles('K10 B1'))).toBe(true);
  expect(canMove(closed, tiles('R7'))).toBe(false);
  expect(canMove(beginTurn(start()), tiles('R7'))).toBe(true);
});

test('le tri range par couleur ou par nombre, jokers à la fin', () => {
  const rack = tiles("J O3 K12 R3 K2 R3' B12");
  expect(show(sortRack(rack, 'color'))).toBe("K2 K12 R3 R3' B12 O3 J");
  expect(show(sortRack(rack, 'number'))).toBe("K2 R3 R3' O3 K12 B12 J");
  expect(show(rack)).toBe("J O3 K12 R3 K2 R3' B12");
});

test('le brouillon de départ ne change jamais', () => {
  const given = start();
  const copy = structuredClone(given);
  reset(change(beginTurn(given), table('K10')));
  expect(given).toEqual(copy);
  expect(showTable(given.table)).toEqual(['R5 R6 R7']);
});
