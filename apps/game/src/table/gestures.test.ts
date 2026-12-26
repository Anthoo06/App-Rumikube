import { describe, expect, test } from 'vitest';
import { initCore } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { glue, pickUp, place, take } from './gestures';
import { show, showTable, table, tile, tiles } from './tiles.testkit';

const rules = await initCore(await readWasm());

describe('tirer pour casser', () => {
  const run = tiles('R3 R4 R5 R6 R7');
  const pull = (set: string, grabbed: string, direction: 'up' | 'left' | 'right') =>
    show(pickUp(rules, tiles(set), tile(grabbed), direction));

  test('dans une suite, le sens choisit ce qui part', () => {
    expect(show(pickUp(rules, run, tile('R5'), 'up'))).toBe('R5');
    expect(show(pickUp(rules, run, tile('R5'), 'right'))).toBe('R5 R6 R7');
    expect(show(pickUp(rules, run, tile('R5'), 'left'))).toBe('R3 R4 R5');
  });

  test('dans un groupe, la tuile part seule dans tous les sens', () => {
    for (const direction of ['up', 'left', 'right'] as const) expect(pull('K7 R7 B7 O7', 'R7', direction)).toBe('R7');
  });

  test('un morceau de groupe encore incomplet reste un groupe', () => {
    expect(pull('K7 R7', 'K7', 'right')).toBe('K7');
  });

  test('une suite incomplète ou avec joker reste une suite', () => {
    expect(pull('R5 R6', 'R5', 'right')).toBe('R5 R6');
    expect(pull('R3 J R5 R6', 'J', 'right')).toBe('J R5 R6');
  });

  test('retirer le milieu d’une suite la coupe en deux', () => {
    const rest = take(rules, table('R3 R4 R5 R6 R7', 'K9 B9 O9'), tiles('R5'));
    expect(showTable(rest)).toEqual(['R3 R4', 'R6 R7', 'K9 B9 O9']);
    expect(rest[0]!.id).toBe('s0');
    expect(new Set(rest.map((set) => set.id)).size).toBe(3);
  });

  test('retirer une tuile d’un groupe ne le coupe pas', () => {
    expect(showTable(take(rules, table('K7 R7 B7 O7'), tiles('R7')))).toEqual(['K7 B7 O7']);
  });

  test('une combinaison vidée disparaît, les autres ne bougent pas', () => {
    const before = table('R5 R6 R7', 'K9 B9 O9');
    const rest = take(rules, before, tiles('R5 R6 R7'));
    expect(rest).toEqual([before[1]]);
    expect(showTable(before)).toEqual(['R5 R6 R7', 'K9 B9 O9']);
  });
});

describe('approcher pour coller', () => {
  const stick = (set: string, piece: string, at = tiles(set).length) => glue(rules, tiles(set), tiles(piece), at)?.map(show) ?? null;

  test('les tuiles se rangent, quel que soit l’endroit où on les approche', () => {
    expect(stick('R5 R6 R7', 'R4', 3)).toEqual(['R4 R5 R6 R7']);
    expect(stick('R5 R6 R7', 'R8', 0)).toEqual(['R5 R6 R7 R8']);
    expect(stick('R3 R4 R5', 'R7 R6')).toEqual(['R3 R4 R5 R6 R7']);
  });

  test('un joker va du côté où on l’approche', () => {
    expect(stick('R5 R6 R7', 'J', 3)).toEqual(['R5 R6 R7 J']);
    expect(stick('R5 R6 R7', 'J', 0)).toEqual(['J R5 R6 R7']);
    expect(stick('R5 R7', 'J', 0)).toEqual(['R5 J R7']);
  });

  test('un joker déjà posé laisse sa place à la vraie tuile', () => {
    expect(stick('R3 R4 J', 'R5')).toEqual(['R3 R4 R5 J']);
  });

  test('deux morceaux incomplets se collent, dans l’ordre', () => {
    expect(stick('R6', 'R5')).toEqual(['R5 R6']);
    expect(stick('R7', 'R5')).toEqual(['R5 R7']);
    expect(stick('K7', 'O7')?.[0]!.split(' ').sort()).toEqual(['K7', 'O7']);
    expect(stick('R5', 'J')).not.toBeNull();
  });

  test('des tuiles qui ne vont pas ensemble ne se collent pas', () => {
    expect(stick('R5 R6 R7', 'B9')).toBeNull();
    expect(stick('R5', 'R9')).toBeNull();
    expect(stick('R5', "R5'")).toBeNull();
    expect(stick('K7 R7 B7 O7', "K7'")).toBeNull();
    expect(stick('R5 R6', 'B5')).toBeNull();
  });

  test('un double au milieu d’une longue suite en fait deux', () => {
    expect(stick('R3 R4 R5 R6 R7', "R5'", 2)).toEqual(["R3 R4 R5'", 'R5 R6 R7']);
    expect(stick('R3 R4 R5 R6', "R5'")).toBeNull();
  });
});

describe('place', () => {
  const start = table('R3 R4 R5 R6 R7', 'K9 B9 O9');

  test('lâcher sur un espace vide crée une combinaison', () => {
    const after = place(rules, start, tiles('B8 B7 B6'), { to: 'new' })!;
    expect(showTable(after)).toEqual(['R3 R4 R5 R6 R7', 'K9 B9 O9', 'B6 B7 B8']);
    expect(new Set(after.map((set) => set.id)).size).toBe(3);
  });

  test('déplacer toute une combinaison ne change pas la table', () => {
    expect(place(rules, start, tiles('O9 K9 B9'), { to: 'new' })).toBe(start);
  });

  test('prendre à une combinaison pour coller à une autre', () => {
    const after = place(rules, table('R3 R4 R5 R6', 'K6 B6 O6'), tiles('R6'), { to: 'set', id: 's1', at: 1 })!;
    expect(showTable(after)[0]).toBe('R3 R4 R5');
    expect(showTable(after)[1]!.split(' ').sort()).toEqual(['B6', 'K6', 'O6', 'R6']);
  });

  test('coller une seconde R5 donne deux combinaisons voisines', () => {
    const after = place(rules, start, tiles("R5'"), { to: 'set', id: 's0', at: 2 })!;
    expect(showTable(after)).toEqual(["R3 R4 R5'", 'R5 R6 R7', 'K9 B9 O9']);
    expect(new Set(after.map((set) => set.id)).size).toBe(3);
  });

  test('un collage impossible ne rend rien', () => {
    expect(place(rules, start, tiles('B1'), { to: 'set', id: 's0', at: 0 })).toBeNull();
  });

  test('remettre en main enlève de la table', () => {
    expect(showTable(place(rules, table('R5 R6 R7 R8'), tiles('R8'), { to: 'rack' })!)).toEqual(['R5 R6 R7']);
  });
});
