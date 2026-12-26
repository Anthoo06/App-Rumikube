import { useEffect, useState } from 'react';
import type { GameRecord, GameReview } from '@rumikube/bridge';
import { getEngine } from '../game/engine';
import { ME } from '../game/match';
import { storage } from '../storage/storage';

interface Found { id: string; review: GameReview | null; progress: number; failed: boolean }

/** Le bilan de mes tours : relu s'il existe, sinon calculé puis gardé. */
export function useReview(id: string, record: GameRecord): Omit<Found, 'id'> {
  const fresh: Found = { id, review: null, progress: 0, failed: false };
  const [stored, setFound] = useState(fresh);
  const found = stored.id === id ? stored : fresh;

  useEffect(() => {
    const stop = new AbortController();
    const show = (changes: Partial<Found>) => { if (!stop.signal.aborted) setFound((now) => ({ ...(now.id === id ? now : { id, review: null, progress: 0, failed: false }), ...changes })); };
    const work = async () => {
      const saved = await storage.review(id).catch(() => undefined); // stockage refusé : on recalcule
      if (saved || stop.signal.aborted) return show({ review: saved ?? null });
      const engine = await getEngine();
      const review = await engine.reviewGame(record, { players: [ME], depth: 'quick' }, (progress) => show({ progress }), stop.signal);
      show({ review });
      await storage.saveReview(id, review).catch(console.warn);
    };
    work().catch((error: unknown) => {
      if (stop.signal.aborted) return;
      console.error(error);
      show({ failed: true });
    });
    return () => stop.abort();
    // Une partie enregistrée ne change plus : son identifiant suffit.
  }, [id]);
  return found;
}
