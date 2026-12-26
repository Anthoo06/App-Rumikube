import { invoke, isTauri } from '@tauri-apps/api/core';
import { getWasm, initCore } from './core';
import { createMockEngine } from './mock';
import { abortable, createWorkerPool, type Ask } from './pool';
import type { EngineApi, EngineInfo, EngineMove, LevelInfo } from './types';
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
 * Vrai moteur pour `levels`, `bestPlay` et `botMove`. Le reste est encore factice (tâches A5 à A10).
 * Natif dans Tauri, WebAssembly dans un Worker sur le web, WebAssembly direct sous Node.
 */
export async function createEngine({ mode = 'auto', wasmBytes }: EngineOptions = {}): Promise<EngineApi> {
  const mock = createMockEngine(await initCore(wasmBytes));
  if (mode === 'mock') return mock;
  const ask = await transport(wasmBytes);
  return {
    ...mock,
    levels: () => ask('levels') as Promise<LevelInfo[]>,
    bestPlay: (view) => ask('bestPlay', { view }) as Promise<EngineMove | null>,
    botMove: (view, level, persona, seed, signal) =>
      ask('botMove', { view, level, persona, seed }, signal) as Promise<EngineMove>,
  };
}

async function transport(wasmBytes?: BufferSource): Promise<Ask> {
  if (isTauri()) {
    return async (method, params, signal) => {
      signal?.throwIfAborted();
      const request = encodeRequest(method, params);
      return decodeResponse(await abortable(invoke<string>('plugin:rumikube|call', { request }), signal));
    };
  }
  if (typeof Worker === 'undefined') {
    const call = await getWasm(wasmBytes);
    return async (method, params, signal) => {
      signal?.throwIfAborted();
      return call(method, params);
    };
  }
  return createWorkerPool(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
}
