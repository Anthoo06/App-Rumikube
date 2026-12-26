import { useEffect, useMemo, useState } from 'react';
import { getEngine } from '../game/engine';
import { useProgress } from '../storage/hooks';
import type { Progress } from '../storage/storage';
import { useCore } from '../useCore';
import { valuesFrom, type Values } from './achievements';
import { eloOf, factsOf, type Elo, type Pool } from './progress';

/** `undefined` : calcul en cours ; `null` : stockage refusé. */
export function useElo(): { progress: Progress; elo: Record<Pool, Elo>; eloOfLevel: (level: number) => number } | null | undefined {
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
  return useMemo(() => {
    if (!progress || !levels) return progress === null ? null : undefined;
    const eloOfLevel = (level: number) => levels[level]!;
    return { progress, elo: eloOf(progress.games, eloOfLevel), eloOfLevel };
  }, [progress, levels]);
}

/** Où en sont les succès, et où ils en étaient avant la dernière partie. */
export function useAchievements(): { now: Values; before: Values } | null | undefined {
  const core = useCore();
  const found = useElo();
  return useMemo(() => {
    if (!core || !found) return found === null ? null : undefined;
    const { progress, elo, eloOfLevel } = found;
    const earlier = { ...progress, games: progress.games.slice(0, -1) };
    return { now: valuesFrom(factsOf(core, progress, elo)), before: valuesFrom(factsOf(core, earlier, eloOf(earlier.games, eloOfLevel))) };
  }, [core, found]);
}
