import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import { engineInfo, faceOf, initCore, kindOf, tileId, type CoreApi } from '../src';
import { readWasm } from '../src/node';

let core: CoreApi;
beforeAll(async () => {
  core = await initCore(await readWasm());
});

test('le WebAssembly donne la même empreinte que le natif', async () => {
  const expected = Number(readFileSync(new URL('../fixtures/self-test.txt', import.meta.url), 'utf8'));
  expect(await engineInfo()).toEqual({ backend: 'wasm', version: '0.1.0', selfTest: expected });
});

test('checkSet répond en direct', () => {
  expect(core.checkSet([tileId('R', 5), tileId('R', 6), 104])).toEqual({
    ok: true, kind: 'run', points: 18, represents: [17, 18, 19],
  });
  expect(core.checkSet([tileId('R', 5), tileId('R', 6), tileId('R', 8)])).toEqual({ ok: false, reason: 'gap' });
});

test('arrangeSet range, ou rend l’ordre reçu', () => {
  const [r5, r6, r8] = [tileId('R', 5), tileId('R', 6), tileId('R', 8)];
  expect(core.arrangeSet([r8, 104, r5, r6])).toMatchObject({ tiles: [r5, r6, 104, r8], check: { ok: true, points: 26 } });
  expect(core.arrangeSet([r8, r5, r6])).toEqual({ tiles: [r8, r5, r6], check: { ok: false, reason: 'gap' } });
});

test('une tuile inconnue lève une erreur, puis le moteur répond encore', () => {
  expect(() => core.checkSet([106])).toThrow(/tuile inconnue/);
  expect(core.checkSet([]).ok).toBe(false);
});

test('reste correct après 20 000 appels', () => {
  for (let i = 0; i < 20_000; i++) core.checkSet([0, 2, 4]);
  expect(core.checkSet([0, 2, 4])).toMatchObject({ ok: true, points: 6 });
});

test('numérotation des tuiles', () => {
  expect(faceOf(kindOf(tileId('O', 13, 1)))).toEqual({ joker: false, color: 'O', number: 13 });
  expect(faceOf(kindOf(105))).toEqual({ joker: true });
  expect(new Set(Array.from({ length: 106 }, (_, id) => kindOf(id))).size).toBe(53);
  expect(() => faceOf(53)).toThrow(RangeError);
  expect(() => tileId('R', 14)).toThrow(RangeError);
});
