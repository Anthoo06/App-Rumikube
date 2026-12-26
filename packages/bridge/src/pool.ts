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

/** Des requêtes qui partagent la mémoire du moteur. `close` rend les moyens utilisés. */
export interface Session { ask: Ask; close(): void }

export interface Transport { ask: Ask; open(): Session }

class WorkerCrash extends Error {}

function askWorker(worker: Worker, method: string, params: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if ('error' in data) reject(new Error(data.error));
      else resolve(data.ok);
    };
    worker.onerror = (event) => reject(new WorkerCrash(`Moteur : ${event.message || 'arrêt imprévu'}`));
    worker.postMessage({ method, params } satisfies WorkerRequest);
  });
}

/**
 * Un Worker par requête en cours, réutilisé ensuite. Un calcul WebAssembly ne s'interrompt pas :
 * l'arrêter veut dire fermer son Worker.
 */
export function createWorkerPool(create: () => Worker): Transport {
  const idle: Worker[] = [];
  return {
    async ask(method, params, signal) {
      signal?.throwIfAborted();
      const worker = idle.pop() ?? create();
      try {
        const result = await abortable(askWorker(worker, method, params), signal);
        idle.push(worker);
        return result;
      } catch (error) {
        if (signal?.aborted || error instanceof WorkerCrash) worker.terminate();
        else idle.push(worker);
        throw error;
      }
    },
    open() {
      const worker = idle.pop() ?? create();
      return {
        ask: (method, params) => askWorker(worker, method, params),
        close: () => worker.terminate(),
      };
    },
  };
}
