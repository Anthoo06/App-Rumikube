import { expect, test } from 'vitest';
import { packet, packetReader } from './relay';
import { CODE_LENGTH, newCode, readCode, seal, secretOf, showCode, unseal } from './secret';

test('le code se relit comme on le tape', () => {
  const code = newCode();
  expect(code).toHaveLength(CODE_LENGTH);
  expect(readCode(` ${showCode(code).toLowerCase()} `)).toBe(code);
  expect(readCode('ABC')).toBe(null);
  expect(readCode('ABCD-EFG0')).toBe(null);
});

test('seul le bon code lit les messages', async () => {
  const [mine, other] = await Promise.all([secretOf('ABCDEFGH'), secretOf('ABCDEFGJ')]);
  expect(mine.topic).not.toBe(other.topic);
  expect(mine.topic).not.toContain('ABCDEFGH');
  const sealed = await seal(mine, { nom: 'Zoé' });
  expect(new TextDecoder().decode(sealed)).not.toContain('Zo');
  expect(await unseal(mine, sealed)).toEqual({ nom: 'Zoé' });
  expect(await unseal(other, sealed)).toBe(null);
  sealed[20]! ^= 1;
  expect(await unseal(mine, sealed)).toBe(null);
});

test('les paquets se relisent, en morceaux ou collés', () => {
  const sizes = [0, 1, 127, 128, 16_383, 16_384, 70_000];
  const all = sizes.flatMap((size) => [...packet(0x30, [], new Uint8Array(size).fill(size % 251))]);
  for (const step of [1000, 7, all.length]) {
    const seen: number[] = [];
    const read = packetReader((head, body) => { expect(head).toBe(0x30); expect(body.every((byte) => byte === body.length % 251)).toBe(true); seen.push(body.length); });
    for (let at = 0; at < all.length; at += step) read(new Uint8Array(all.slice(at, at + step)));
    expect(seen).toEqual(sizes);
  }
});
