export type Ask = (method: string, params?: unknown, signal?: AbortSignal) => Promise<unknown>;

export interface WorkerRequest { method: string; params?: unknown }
export type WorkerReply = { ok: unknown } | { error: string };

/** Rejette dès l'arrêt demandé, sans attendre la fin du calcul. */
export function abortable<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/**
 * Un Worker par requête en cours, réutilisé ensuite. Un calcul WebAssembly ne s'interrompt pas :
 * l'arrêter veut dire fermer son Worker.
 */
export function createWorkerPool(create: () => Worker): Ask {
  const idle: Worker[] = [];
  return (method, params, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const worker = idle.pop() ?? create();
      const release = (reusable: boolean) => {
        signal?.removeEventListener('abort', abort);
        worker.onmessage = worker.onerror = null;
        if (reusable) idle.push(worker);
        else worker.terminate();
      };
      const abort = () => {
        release(false);
        reject(signal!.reason);
      };
      signal?.addEventListener('abort', abort, { once: true });
      worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        release(true);
        if ('error' in data) reject(new Error(data.error));
        else resolve(data.ok);
      };
      worker.onerror = (event) => {
        release(false);
        reject(new Error(`Moteur : ${event.message || 'arrêt imprévu'}`));
      };
      worker.postMessage({ method, params } satisfies WorkerRequest);
    });
}
