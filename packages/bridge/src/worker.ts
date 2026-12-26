// Fait tourner le moteur hors du fil d'affichage. Une requête à la fois.
import { getWasm } from './core';
import type { WorkerReply, WorkerRequest } from './pool';

// `self` est typé comme une fenêtre par la bibliothèque DOM.
const scope = self as unknown as { onmessage: unknown; postMessage(reply: WorkerReply): void };

scope.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    const call = await getWasm();
    scope.postMessage({ ok: call(data.method, data.params) });
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
