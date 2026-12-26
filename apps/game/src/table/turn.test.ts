import { describe, expect, test } from 'vitest';
import { initCore } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { beginTurn, canMove, change, isPlaced, nextTurn, problemOf, rackOf, redo, reset, sortRack, undo, type TurnStart } from './turn';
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

  test('une table à réparer se valide sans rien poser', () => {
    const broken = beginTurn(start({ rack: [], table: table('R5 R6', 'R7'), repair: true }));
    expect(problemOf(rules, broken)).toEqual({ code: 'invalid-sets', count: 2 });
    expect(problemOf(rules, change(broken, table('R5 R6 R7')))).toBeNull();
  });

  test('compte les combinaisons à corriger', () => {
    expect(problem(['R5 R6', 'R7', 'K10 R10 B10'])).toEqual({ code: 'invalid-sets', count: 2 });
  });

  test('l’ouverture peut exiger une suite, avec ou sans joker', () => {
    const opening = (openingRun: TurnStart['openingRun'], ...sets: string[]) =>
      problemOf(rules, change(beginTurn(start({ rack: tiles('R9 R10 R11 K10 R10\' B10 K12 J B12'), table: [], opened: false, openingRun })), table(...sets)));
    const groups = ['K10 R10\' B10', 'K12 J B12'];
    expect(opening('none', ...groups)).toBeNull();
    expect(opening('any', ...groups)).toEqual({ code: 'opening-needs-run', pure: false });
    expect(opening('pure', ...groups)).toEqual({ code: 'opening-needs-run', pure: true });
    expect(opening('any', 'R9 R10 J')).toBeNull();
    expect(opening('pure', 'R9 R10 J')).toEqual({ code: 'opening-needs-run', pure: true });
    expect(opening('pure', 'R9 R10 R11')).toBeNull();
    // Une seule suite franche suffit : le reste peut contenir un joker.
    expect(opening('pure', 'R9 R10 R11', 'K12 J B12')).toBeNull();
    // Les points d'abord, comme le moteur.
    expect(problemOf(rules, change(beginTurn(start({ rack: tiles('K1 R1 B1'), table: [], opened: false, openingRun: 'pure' })), table('K1 R1 B1')))).toEqual({ code: 'opening-too-low', missing: 27 });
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

describe('places des combinaisons', () => {
  const [here, there] = [{ s0: { x: 0, y: 0 } }, { s0: { x: 5, y: 2 } }];

  test('elles s’annulent et se rétablissent avec les tuiles', () => {
    const zero = beginTurn(start(), here);
    const moved = change(zero, zero.table, there);
    expect(moved.places).toEqual(there);
    expect(undo(moved).places).toEqual(here);
    expect(redo(undo(moved)).places).toEqual(there);
  });

  test('réinitialiser remet aussi les places du début du tour', () => {
    const played = change(beginTurn(start(), here), table('R5 R6 R7', 'K10'), { ...there, s1: { x: 9, y: 9 } });
    expect(reset(played).places).toEqual(here);
  });

  test('déplacer sans rien jouer n’est pas jouer', () => {
    const zero = beginTurn(start(), here);
    expect(problemOf(rules, change(zero, zero.table, there))).toEqual({ code: 'nothing-played' });
  });

  describe('au tour suivant', () => {
    const view = { left: 0, top: 0, right: 20, bottom: 10 };

    test('un coup validé garde les places choisies', () => {
      const played = change(beginTurn(start(), here), table('R5 R6 R7', 'K10 R10 B10'), { ...there, s1: { x: 9, y: 6 } });
      const next = nextTurn(played, start({ table: table('R5 R6 R7', 'K10 R10 B10') }), view);
      expect(next.places).toEqual({ ...there, s1: { x: 9, y: 6 } });
      expect(next.past).toEqual([]);
    });

    test('déplacer pendant le tour d’un autre reste vrai après son coup', () => {
      const zero = beginTurn(start(), here);
      const next = nextTurn(change(zero, zero.table, there), start({ table: table('R5 R6 R7', 'K1 K2 K3') }), view);
      expect(next.places.s0).toEqual(there.s0);
      expect(next.places.s1).toBeDefined();
    });

    test('un brouillon abandonné rend les places du début', () => {
      const messy = change(beginTurn(start(), here), table('R5 R6', 'R7'), { s0: { x: 9, y: 9 }, s1: { x: 1, y: 1 } });
      expect(nextTurn(messy, start(), view).places).toEqual(here);
    });
  });
});
