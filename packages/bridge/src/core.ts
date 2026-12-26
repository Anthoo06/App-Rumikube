import type { CoreApi, SetCheck, TileId } from './types';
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

function notYet(name: string): () => never {
  return () => {
    throw new Error(`${name} : pas encore disponible (tâche A1)`);
  };
}

/** À attendre une fois au démarrage. Les appels suivants sont synchrones. */
export async function initCore(bytes?: BufferSource): Promise<CoreApi> {
  const call = await getWasm(bytes);
  return {
    checkSet: (tiles: TileId[]) => call('checkSet', { tiles }) as SetCheck,
    arrangeSet: (tiles: TileId[]) => call('arrangeSet', { tiles }) as ReturnType<CoreApi['arrangeSet']>,
    createGame: notYet('createGame'),
    applyAction: notYet('applyAction'),
    viewFor: notYet('viewFor'),
    replay: notYet('replay'),
    formatPosition: notYet('formatPosition'),
    parsePosition: notYet('parsePosition'),
    positionOf: notYet('positionOf'),
    gameFromPosition: notYet('gameFromPosition'),
  };
}
