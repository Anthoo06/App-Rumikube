/// <reference path="./raw.d.ts" />
import type { Puzzle } from './types';

export * from './types';
export * from './tiles';
export { initCore } from './core';
export { createEngine, engineInfo, type EngineOptions } from './engine';

/** Les 1 000 exercices livrés, chargés à la demande. */
export async function loadPuzzlePack(): Promise<Puzzle[]> {
  const pack = await import('./puzzles.json?raw');
  return JSON.parse(pack.default) as Puzzle[];
}
