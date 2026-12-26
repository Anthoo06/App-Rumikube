import { useEffect, useState } from 'react';
import type { Action, AnalysisInput, AnalysisUpdate, TileOdds, PlayerView } from '@rumikube/bridge';
import { getEngine } from '../game/engine';

const LINES = 5;
/** Assez pour comparer des coups ; ensuite, on continue seulement à la demande. */
const QUICK_MS = 8000;

interface State {
  input: AnalysisInput;
  include: Action[];
  update: AnalysisUpdate | null;
  /** `long` : jusqu'à la pause. */
  run: 'quick' | 'long' | null;
  failed: boolean;
}

/** Évalue une position, et recommence dès qu'elle change. `input` et `include` doivent garder leur identité. */
export function useAnalysis(input: AnalysisInput, include: Action[]) {
  const fresh: State = { input, include, update: null, run: 'quick', failed: false };
  const [stored, setState] = useState(fresh);
  const isCurrent = stored.input === input && stored.include === include;
  // Un coup de plus à évaluer : on garde les chiffres affichés en attendant les nouveaux.
  const state = isCurrent ? stored : { ...fresh, update: stored.input === input ? stored.update : null };
  if (!isCurrent) setState(state);

  const { run, update, failed } = state;
  useEffect(() => {
    if (!run) return;
    const stop = new AbortController();
    const change = (changes: Partial<State>) => { if (!stop.signal.aborted) setState((now) => ({ ...now, ...changes })); };
    getEngine()
      .then((engine) => engine.analyze(input, { lines: LINES, maxMs: run === 'quick' ? QUICK_MS : null, include }, (next) => change({ update: next }), stop.signal))
      .then(() => change({ run: null }), (error: unknown) => {
        if (stop.signal.aborted) return;
        console.error(error);
        change({ run: null, failed: true });
      });
    return () => stop.abort();
  }, [input, include, run]);

  return {
    update, failed,
    isRunning: run !== null,
    toggle: () => setState((now) => ({ ...now, run: now.run ? null : 'long', failed: false })),
  };
}

/** Les chances de chaque tuile, ou null pendant le calcul. */
export function useOdds(view: PlayerView): TileOdds[] | null {
  const [found, setFound] = useState<{ view: PlayerView; odds: TileOdds[] } | null>(null);
  useEffect(() => {
    let mounted = true;
    getEngine().then((engine) => engine.tileOdds(view)).then((odds) => { if (mounted) setFound({ view, odds }); }, console.error);
    return () => { mounted = false; };
  }, [view]);
  return found?.view === view ? found.odds : null;
}
