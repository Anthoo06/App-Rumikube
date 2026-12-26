import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { fixtures } from './contract';

test('contract.json correspond aux exemples typés', () => {
  const file = new URL('../fixtures/contract.json', import.meta.url);
  if (process.env.UPDATE_FIXTURES) writeFileSync(file, `${JSON.stringify(fixtures, null, 1)}\n`);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(fixtures);
});
