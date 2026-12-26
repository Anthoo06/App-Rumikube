import { useLiveQuery } from 'dexie-react-hooks';
import type { LessonId } from '../training/lessons';
import { dayOf, streakOf } from '../progress/streak';
import type { Match } from '../game/match';
import { storage, type GameFilter, type Profile, type Progress, type SavedGame, type Training } from './storage';

/** Rend `fallback` si l'appareil refuse le stockage. */
const orElse = async <T>(work: Promise<T>, fallback: T): Promise<T> => {
  try {
    return await work;
  } catch (error) {
    console.warn(error);
    return fallback;
  }
};

/** Chaque valeur se met à jour seule. `undefined` : lecture en cours ; `null` : rien. */
export const useActiveProfile = (): Profile | null | undefined =>
  useLiveQuery(async () => await orElse(storage.activeProfile(), undefined) ?? null, []);

export const useProfiles = (): Profile[] | null | undefined => useLiveQuery(() => orElse<Profile[] | null>(storage.profiles(), null), []);

export const useSavedMatch = (): Match | null | undefined =>
  useLiveQuery(() => orElse((async () => {
    const profile = await storage.activeProfile();
    return (profile && await storage.currentMatch(profile.id)) ?? null;
  })(), null), []);

export const useSavedGames = (filter: GameFilter, limit: number): SavedGame[] | undefined =>
  useLiveQuery(() => orElse((async () => {
    const profile = await storage.activeProfile();
    return profile ? storage.games(profile.id, filter, limit) : [];
  })(), []), [filter, limit]);

export const useSavedGame = (id: string): SavedGame | null | undefined =>
  useLiveQuery(async () => await orElse(storage.game(id), undefined) ?? null, [id]);

export const useTraining = (): Training | null | undefined =>
  useLiveQuery(() => orElse((async () => {
    const profile = await storage.activeProfile();
    return storage.training(profile?.id ?? '');
  })(), null), []);

export const useProgress = (): Progress | null | undefined =>
  useLiveQuery(() => orElse<Progress | null>((async () => storage.progress((await storage.activeProfile())?.id ?? ''))(), null), []);

/** Le nombre de jours de suite où l'on a joué. */
export const useStreak = (): number | undefined =>
  useLiveQuery(() => orElse((async () => {
    const profile = await storage.activeProfile();
    return profile ? streakOf((await storage.activeAt(profile.id)).map(dayOf), dayOf(Date.now())).now : 0;
  })(), 0), []);

export const useDoneLessons = (): LessonId[] | undefined =>
  useLiveQuery(() => orElse((async () => {
    const profile = await storage.activeProfile();
    return profile ? storage.lessons(profile.id) : [];
  })(), []), []);
