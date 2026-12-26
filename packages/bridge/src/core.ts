import type { CoreApi } from './types';
import { loadWasm, type Call } from './wasm';

let wasm: Promise<Call> | undefined;

/** Charge le WebAssembly une seule fois. Un échec n'est pas gardé : on peut réessayer. */
export function getWasm(bytes?: BufferSource): Promise<Call> {
  wasm ??= loadWasm(bytes).catch((error: unknown) => {
    wasm = undefined;
    throw error;
  });
  return wasm;
}

/** À attendre une fois au démarrage. Les appels suivants sont synchrones. */
export async function initCore(bytes?: BufferSource): Promise<CoreApi> {
  const call = await getWasm(bytes);
  const ask = <K extends keyof CoreApi>(method: K, params: Record<string, unknown>) =>
    call(method, params) as ReturnType<CoreApi[K]>;
  return {
    checkSet: (tiles) => ask('checkSet', { tiles }),
    arrangeSet: (tiles) => ask('arrangeSet', { tiles }),
    createGame: (seed, seats, config, firstPlayer) => ask('createGame', { seed, seats, config, firstPlayer }),
    applyAction: (state, action) => ask('applyAction', { state, action }),
    viewFor: (state, player, history) => ask('viewFor', { state, player, history }),
    replay: (record, upTo) => ask('replay', { record, upTo }),
    formatPosition: (position) => ask('formatPosition', { position }),
    parsePosition: (text) => ask('parsePosition', { text }),
    positionOf: (view) => ask('positionOf', { view }),
    gameFromPosition: (position, seats, config, seed) => ask('gameFromPosition', { position, seats, config, seed }),
  };
}
