import { invoke, isTauri } from '@tauri-apps/api/core';
import { getWasm, initCore } from './core';
import { createMockEngine } from './mock';
import type { EngineApi, EngineInfo } from './types';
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
  /** `auto` prendra le vrai moteur dès qu'il existe. Pour l'instant, c'est toujours le factice. */
  mode?: 'auto' | 'mock';
  wasmBytes?: BufferSource;
}

export async function createEngine({ mode = 'auto', wasmBytes }: EngineOptions = {}): Promise<EngineApi> {
  if (mode === 'auto') console.warn('Moteur factice : le vrai moteur arrive avec la tâche A4.');
  return createMockEngine(await initCore(wasmBytes));
}
