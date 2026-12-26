// Pour les tests sous Node, où `fetch` ne lit pas les fichiers locaux.
import { readFile } from 'node:fs/promises';

/** À passer à `initCore` dans les tests. Demande `npm run build:wasm` au préalable. */
export function readWasm(): Promise<BufferSource> {
  return readFile(new URL('../wasm/rumikube.wasm', import.meta.url));
}
