import { useEffect, useMemo, useState } from 'react';
import { getEngine } from '../game/engine';
import { useProgress } from '../storage/hooks';
import type { Progress } from '../storage/storage';
import { eloOf, type Elo, type Pool } from './progress';

/** `undefined` : calcul en cours ; `null` : stockage refusé. */
export function useElo(): { progress: Progress; elo: Record<Pool, Elo> } | null | undefined {
  const progress = useProgress();
  const [levels, setLevels] = useState<number[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let mounted = true;
    getEngine().then((engine) => engine.levels()).then(
      (found) => mounted && setLevels(found.sort((a, b) => a.level - b.level).map(({ elo }) => elo)),
      (reason: unknown) => mounted && setError(reason),
    );
    return () => { mounted = false; };
  }, []);
  if (error) throw error;
  return useMemo(() => (progress && levels ? { progress, elo: eloOf(progress.games, (level) => levels[level]!) } : progress === null ? null : undefined), [progress, levels]);
}
