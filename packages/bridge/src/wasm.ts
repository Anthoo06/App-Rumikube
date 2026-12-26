// L'autre moitié est dans crates/wasm/src/lib.rs.

interface Exports {
  memory: WebAssembly.Memory;
  rk_alloc(length: number): number;
  rk_free(pointer: number, length: number): void;
  rk_call(pointer: number, length: number): bigint;
}

/** Envoie une requête au moteur et renvoie sa réponse, ou lève une erreur. */
export type Call = (method: string, params?: unknown) => unknown;

export function encodeRequest(method: string, params?: unknown): string {
  return JSON.stringify(params === undefined ? { method } : { method, params });
}

export function decodeResponse(text: string): unknown {
  const response = JSON.parse(text) as { ok: unknown } | { error: string };
  if ('error' in response) throw new Error(`Moteur : ${response.error}`);
  return response.ok;
}

async function instantiate(bytes?: BufferSource): Promise<WebAssembly.Instance> {
  if (bytes) return (await WebAssembly.instantiate(bytes, {})).instance;
  const response = await fetch(new URL('../wasm/rumikube.wasm', import.meta.url));
  if (!response.ok) throw new Error(`rumikube.wasm introuvable (${response.status})`);
  return (await WebAssembly.instantiate(await response.arrayBuffer(), {})).instance;
}

export async function loadWasm(bytes?: BufferSource): Promise<Call> {
  const { memory, rk_alloc, rk_free, rk_call } = (await instantiate(bytes)).exports as unknown as Exports;

  return (method, params) => {
    const request = new TextEncoder().encode(encodeRequest(method, params));
    const pointer = rk_alloc(request.length);
    new Uint8Array(memory.buffer, pointer, request.length).set(request);
    const packed = BigInt.asUintN(64, rk_call(pointer, request.length));
    rk_free(pointer, request.length);

    const resultPointer = Number(packed >> 32n);
    const resultLength = Number(packed & 0xffff_ffffn);
    // La mémoire a pu grandir pendant l'appel : relire `memory.buffer`.
    const text = new TextDecoder().decode(new Uint8Array(memory.buffer, resultPointer, resultLength));
    rk_free(resultPointer, resultLength);
    return decodeResponse(text);
  };
}
