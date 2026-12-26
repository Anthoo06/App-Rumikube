import { invoke, isTauri } from '@tauri-apps/api/core';
import { getWasm, initCore } from './core';
import { createMockEngine } from './mock';
import { createAnalyzer, createReviewer } from './analyzer';
import { abortable, createWorkerPool, type Ask, type Transport } from './pool';
import type { EngineApi, EngineInfo, EngineMove, LevelInfo, Puzzle, PuzzleVerdict, TileOdds } from './types';
import { decodeResponse, encodeRequest } from './wasm';

/** Appel d'essai : vérifie que le moteur Rust répond, en natif dans Tauri ou en WebAssembly sinon. */
export async function engineInfo(wasmBytes?: BufferSource): Promise<EngineInfo> {
  if (isTauri()) {
    const response = await invoke<string>('plugin:rumikube|call', { request: encodeRequest('info') });
    return { backend: 'native', ...(decodeResponse(response) as Omit<EngineInfo, 'backend'>) };
  }
  const call = await getWasm(wasmBytes);
  return { backend: 'wasm', ...(call('info') as Omit<EngineInfo, 'backend'>) };
}

export interface EngineOptions {
  /** `mock` force le moteur factice pour tout, bots compris. */
  mode?: 'auto' | 'mock';
  /** Pour les tests sous Node : `await readWasm()`. */
  wasmBytes?: BufferSource;
}

/**
 * Moteur complet : bots, analyse, bilan, probabilités et exercices.
 * Natif dans Tauri, WebAssembly dans un Worker sur le web, WebAssembly direct sous Node.
 */
export async function createEngine({ mode = 'auto', wasmBytes }: EngineOptions = {}): Promise<EngineApi> {
  if (mode === 'mock') return createMockEngine(await initCore(wasmBytes));
  const transport = await chooseTransport(wasmBytes);
  const { ask } = transport;
  return {
    levels: () => ask('levels') as Promise<LevelInfo[]>,
    bestPlay: (view) => ask('bestPlay', { view }) as Promise<EngineMove | null>,
    botMove: (view, level, persona, seed, signal) =>
      ask('botMove', { view, level, persona, seed }, signal) as Promise<EngineMove>,
    analyze: createAnalyzer(transport),
    reviewGame: createReviewer(transport),
    puzzlesFromReview: (record, review) => ask('puzzlesFromReview', { record, review }) as Promise<Puzzle[]>,
    generatePuzzle: (request, signal) => ask('generatePuzzle', { request }, signal) as Promise<Puzzle>,
    checkPuzzle: (puzzle, answer) => ask('checkPuzzle', { puzzle, answer }) as Promise<PuzzleVerdict>,
    tileOdds: (view) => ask('tileOdds', { view }) as Promise<TileOdds[]>,
  };
}

async function chooseTransport(wasmBytes?: BufferSource): Promise<Transport> {
  if (isTauri()) {
    return shared(async (method, params) =>
      decodeResponse(await invoke<string>('plugin:rumikube|call', { request: encodeRequest(method, params) })));
  }
  if (typeof Worker === 'undefined') {
    const call = await getWasm(wasmBytes);
    return shared(async (method, params) => call(method, params));
  }
  return createWorkerPool(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
}

/** Toutes les requêtes parlent au même moteur : une session n'a rien à réserver. */
function shared(send: (method: string, params?: unknown) => Promise<unknown>): Transport {
  const ask: Ask = async (method, params, signal) => {
    signal?.throwIfAborted();
    return abortable(send(method, params), signal);
  };
  return { ask, open: () => ({ ask, close: () => {} }) };
}
