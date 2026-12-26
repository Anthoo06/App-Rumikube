import { useEffect, useState } from 'react';
import { initCore, type CoreApi } from '@rumikube/bridge';

/** Les règles du jeu, ou null pendant leur chargement. Une erreur remonte à l'écran. */
export function useCore(): CoreApi | null {
  const [core, setCore] = useState<CoreApi | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let mounted = true;
    initCore().then((loaded) => mounted && setCore(loaded), (reason: unknown) => mounted && setError(reason));
    return () => { mounted = false; };
  }, []);
  if (error) throw error;
  return core;
}
