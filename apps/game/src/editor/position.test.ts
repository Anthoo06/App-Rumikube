import { beforeAll, describe, expect, test } from 'vitest';
import { initCore, kindOf, type CoreApi, type Position } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { matchFromPosition } from '../game/match';
import { DEFAULT_SETUP } from '../game/setup';
import { showTable, tile } from '../table/tiles.testkit';
import { addTile, canAdd, isEndgame, newPosition, problemOf, readPosition, removeTile, setCount, setEndgame, setPlayers, spareOf, textIn, type Draft, type Place } from './position';

let core: CoreApi;
beforeAll(async () => { core = await initCore(await readWasm()); });

const TABLE: Place = { zone: 'table', set: 0 };
const kind = (text: string) => kindOf(tile(text));
const type = (draft: Draft, text: string): Draft => text.split(' ').reduce((now, one) => addTile(core, now.position, now.place, kind(one)), draft);
const read = (text: string): Position => readPosition(core, text)!;

describe('composer la table', () => {
  test('les tuiles se collent tant qu’elles vont ensemble', () => {
    const { position, place } = type({ position: newPosition(), place: TABLE }, 'K7 B7 O7 R3 R5 R4 R6 J K1');
    expect(showTable(position.table).slice(0, 1)).toEqual(['K7 B7 O7']);
    expect(position.table.map(({ tiles }) => tiles.length)).toEqual([3, 5, 1]);
    expect(position.table.slice(0, 2).every(({ tiles }) => core.checkSet(tiles).ok)).toBe(true);
    expect(place).toEqual({ zone: 'table', set: 2 });
  });

  test('une couleur en double commence une autre combinaison', () => {
    const { position } = type({ position: newPosition(), place: TABLE }, 'K7 B7 O7 K7');
    expect(showTable(position.table)).toEqual(['K7 B7 O7', "K7'"]);
  });

  test('jamais plus de deux exemplaires', () => {
    const { position, place } = type({ position: newPosition(), place: TABLE }, 'K7 K7');
    expect(canAdd(position, place, kind('K7'))).toBe(false);
    expect(addTile(core, position, place, kind('K7')).position).toBe(position);
  });

  test('retirer la dernière tuile retire la combinaison', () => {
    const { position, place } = type({ position: newPosition(), place: TABLE }, 'K7');
    const { position: next, place: after } = removeTile(position, place, position.table[0]!.tiles[0]!);
    expect(next).toEqual(newPosition());
    expect(after).toEqual(TABLE);
  });
});

describe('les mains et la pioche', () => {
  test('la pioche complète toujours les 106 tuiles', () => {
    let { position } = type({ position: newPosition(), place: TABLE }, 'K7 B7 O7');
    expect(position.poolCount).toBe(89);
    position = setPlayers(position, 4);
    expect(position.poolCount).toBe(61);
    position = setCount(position, 1, 200);
    expect([position.poolCount, position.racks[1]]).toEqual([0, { unknown: 75 }]);
    expect(canAdd(position, TABLE, kind('R1'))).toBe(false);
    expect(setPlayers(setPlayers(position, 2), 3).racks).toHaveLength(3);
  });

  test('une tuile ajoutée découvre une main cachée', () => {
    const { position } = addTile(core, newPosition(), { zone: 'rack', player: 1 }, kind('R1'));
    expect(position.racks[1]).toHaveLength(1);
    expect(position.poolCount).toBe(105);
  });

  test('pioche vide : seulement si tout est visible, et elle le reste', () => {
    expect(isEndgame(setEndgame(newPosition(), true))).toBe(false);
    const all = type(type({ position: newPosition(), place: { zone: 'rack', player: 0 } }, 'K1 K2'), 'K3').position;
    const known = setEndgame(addTile(core, all, { zone: 'rack', player: 1 }, kind('R1')).position, true);
    expect(known.poolCount).toBe(0);
    const more = addTile(core, known, { zone: 'rack', player: 1 }, kind('R2')).position;
    expect(isEndgame(more)).toBe(true);
    expect(setEndgame(more, false).poolCount).toBe(spareOf(more));
  });

  test('dit ce qui manque', () => {
    expect(problemOf(core, newPosition())).toBe('mine');
    expect(problemOf(core, read('v1/-/K1;?14/91/0/11'))).toBeNull();
    expect(problemOf(core, read('v1/K7.B7/K1;?14/89/0/11'))).toBe('sets');
    expect(problemOf(core, read('v1/-/K1;?14/91/1/11'))).toBe('mine');
    expect(problemOf(core, read('v1/-/K1;-/105/0/11'))).toBe('empty');
  });
});

describe('partager', () => {
  const TEXTS = [
    'v1/K3.K4.K5,R7.J.O7/B1.B2.J;?9;?14/74/0/110',
    'v1/-/K1;R1.R2/0/1/01',
    'v1/K1.K2.K3/K1.K2;?5/96/0/11',
  ];
  test.each(TEXTS)('%s se rouvre à l’identique', (text) => {
    expect(core.formatPosition(read(text))).toBe(text);
    const link = `https://exemple.fr/jeu/#/position?${new URLSearchParams({ p: text })}`;
    expect(textIn(link)).toBe(text);
    expect(core.formatPosition(read(`Regarde : ${link} !`))).toBe(text);
  });

  test('un texte abîmé est refusé, une pioche fausse est corrigée', () => {
    for (const text of ['', 'bonjour', 'v1/K14/K1;?1/1/0/11', 'v1/-/K1;?106/0/0/11', '#/position?p=%E0%A4%A']) expect(readPosition(core, text), text).toBeNull();
    expect(read('v1/-/K1;?14/3/0/11').poolCount).toBe(91);
  });

  test('on peut jouer chaque position complète', () => {
    for (const text of TEXTS) {
      const position = read(text);
      const { record, setup, assisted } = matchFromPosition(core, position, DEFAULT_SETUP, 'Moi', 'essai');
      expect(core.replay(record).state).toMatchObject({ table: position.table, current: position.current });
      expect(record.initial.racks.map((rack) => rack.length)).toEqual(position.racks.map((rack) => (Array.isArray(rack) ? rack.length : rack.unknown)));
      expect([setup.bots.length, setup.format, assisted]).toEqual([position.racks.length - 1, 'one', true]);
    }
  });

  test('après des centaines de gestes, tout reste jouable et se rouvre à l’identique', () => {
    let seed = 7;
    const below = (max: number) => { seed = (seed * 48271) % 2147483647; return seed % max; };
    let playable = 0;
    for (let round = 0; round < 150; round++) {
      let draft: Draft = { position: setPlayers(newPosition(), 2 + below(3)), place: TABLE };
      for (let i = 0; i < 40; i++) {
        const { position, place } = draft;
        const player = below(position.racks.length);
        const known = [...position.table.flatMap((set) => set.tiles), ...position.racks.flatMap((rack) => (Array.isArray(rack) ? rack : []))];
        switch (below(14)) {
          case 0: draft = { position, place: { zone: 'rack', player } }; break;
          case 1: draft = { position, place: { zone: 'rack', player: position.current } }; break;
          case 2: draft = { position: setCount(position, player, below(30)), place }; break;
          case 3: draft = { position: setEndgame(position, below(2) === 0), place }; break;
          case 4: draft = known.length > 0 ? removeTile(position, place, known[below(known.length)]!) : draft; break;
          case 5: draft = { position, place: { zone: 'table', set: position.table.length } }; break;
          default: {
            // Trois couleurs du même nombre, pour obtenir souvent une table valide.
            const number = below(13);
            const color = below(2);
            draft = [0, 1, 2].reduce((now, step) => addTile(core, now.position, now.place, ((color + step) * 13 + number) as ReturnType<typeof kind>), draft);
          }
        }
        const text = core.formatPosition(draft.position);
        expect(core.formatPosition(read(text))).toBe(text);
        if (problemOf(core, draft.position)) continue;
        playable++;
        matchFromPosition(core, draft.position, DEFAULT_SETUP, 'Moi', text);
      }
    }
    expect(playable).toBeGreaterThan(300);
  });
});
