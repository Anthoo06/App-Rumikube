import { abortable, type Session, type Transport } from './pool';
import type { AnalysisUpdate, EngineApi } from './types';

/** Durée visée entre deux mises à jour. */
const STEP_MS = 200;

interface Running {
  key: string;
  session: Session;
  id: number;
  last?: AnalysisUpdate;
  /** Étape en cours : la suivante attend qu'elle finisse, même après un arrêt. */
  busy: Promise<unknown>;
}

/** Garde la dernière analyse : relancer la même entrée reprend les simulations déjà faites. */
export function createAnalyzer(transport: Transport): EngineApi['analyze'] {
  let current: Running | undefined;

  function drop(running: Running): void {
    void running.busy
      .catch(() => {})
      .then(() => running.session.ask('analysisStop', { id: running.id }))
      .catch(() => {})
      .finally(() => running.session.close());
  }

  async function start(key: string, params: unknown): Promise<Running> {
    const session = transport.open();
    try {
      const id = (await session.ask('analysisStart', params)) as number;
      return { key, session, id, busy: Promise.resolve() };
    } catch (error) {
      session.close();
      throw error;
    }
  }

  return async (input, { lines, maxMs, include = [], threads }, onUpdate, signal) => {
    signal?.throwIfAborted();
    const params = { input, lines, include };
    const key = JSON.stringify(params);
    const deadline = maxMs === null ? Infinity : performance.now() + maxMs;

    let running = current;
    if (running?.key !== key) {
      if (running) drop(running);
      current = undefined;
      running = await start(key, params);
      // Une autre analyse a pu commencer entre-temps.
      if (current) drop(current);
      current = running;
    }
    if (signal?.aborted) throw signal.reason;
    if (running.last) onUpdate(running.last);

    const mine = running;
    let chunks = 1;
    while (!mine.last?.done && (!mine.last || performance.now() < deadline)) {
      const started = performance.now();
      const step = mine.busy.catch(() => {}).then(() => mine.session.ask('analysisStep', { id: mine.id, chunks, threads }));
      mine.busy = step;
      let update: AnalysisUpdate;
      try {
        update = (await abortable(step, signal)) as AnalysisUpdate;
      } catch (error) {
        if (signal?.aborted) step.then((late) => (mine.last = late as AnalysisUpdate), () => {});
        else if (current === mine) current = undefined;
        throw error;
      }
      mine.last = update;
      const elapsed = performance.now() - started;
      chunks = Math.max(1, Math.min(chunks * 2, Math.round((chunks * STEP_MS) / Math.max(elapsed, 1))));
      const finished = update.done || performance.now() >= deadline;
      onUpdate({ ...update, done: finished });
      // Sans Worker, laisser la place aux événements en attente, dont l'arrêt.
      await abortable(new Promise((resolve) => setTimeout(resolve)), signal);
    }
    return { ...mine.last!, done: true };
  };
}
