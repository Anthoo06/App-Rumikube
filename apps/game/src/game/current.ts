// La partie ouverte dans l'application.
import { create } from 'zustand';
import { initCore, type CoreApi, type Position } from '@rumikube/bridge';
import { useSettings, type Settings } from '../settings';
import { storage } from '../storage/storage';
import { getEngine } from './engine';
import { matchFromPosition, nextRound, startMatch, type GameSetup, type Match } from './match';
import { GameSession, type SessionOptions } from './session';

/** Millisecondes : réflexion minimale et maximale d'un bot, puis durée de chaque étape de son coup. */
const PACES: Record<Settings['botSpeed'], { think: [number, number]; step: number }> = {
  slow: { think: [1500, 3000], step: 900 },
  normal: { think: [800, 1800], step: 500 },
  fast: { think: [250, 500], step: 220 },
  instant: { think: [0, 0], step: 0 },
};

export function pause(moment: 'thinking' | 'step', signal: AbortSignal): Promise<void> {
  const { think: [min, max], step } = PACES[useSettings.getState().botSpeed];
  const ms = moment === 'step' ? step : min + Math.random() * (max - min);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  });
}

interface CurrentGame {
  session: GameSession | null;
  /** Vrai si l'appareil refuse d'enregistrer. La partie continue quand même. */
  saveFailed: boolean;
  /** Vrai si la dernière partie enregistrée n'a pas pu être rouverte. */
  isUnreadable: boolean;
  /** `defaultName` : nom affiché si le profil n'en a pas. `position` : là où commence la partie, sinon on distribue. */
  start: (setup: GameSetup, defaultName: string, position?: Position) => Promise<void>;
  /** Une partie déjà préparée : défi du jour, donne rejouée. */
  play: (prepare: (core: CoreApi, playerName: string) => Match, defaultName: string) => Promise<void>;
  startNextRound: () => Promise<void>;
  /** Rouvre la partie enregistrée. Rend faux s'il n'y en a pas. */
  resume: () => Promise<boolean>;
  close: () => void;
}

export const useCurrentGame = create<CurrentGame>()((set, get) => {
  /** Une sauvegarde ratée se signale, mais n'arrête jamais le jeu. */
  async function attempt<T>(work: () => Promise<T>): Promise<T | undefined> {
    try {
      return await work();
    } catch (error) {
      console.warn(error);
      set({ saveFailed: true });
      return undefined;
    }
  }

  /** Change à chaque demande. Ouvrir prend du temps : entre-temps, une autre partie a pu être demandée. */
  let asked = {};
  const ask = () => { const mine = asked = {}; return () => mine === asked; };

  async function open(match: Match, profileId: string | undefined, isWanted: () => boolean) {
    const [core, engine] = await Promise.all([initCore(), getEngine()]);
    if (!isWanted()) return;
    get().session?.dispose();
    const onChange: SessionOptions['onChange'] = (next, result) => {
      if (profileId) void attempt(async () => {
        await storage.saveMatch(profileId, next, result);
        if (get().saveFailed) set({ saveFailed: false });
      });
    };
    const session = new GameSession({ core, engine, match, pause, onChange });
    onChange(match, session.view().state.result);
    set({ session, isUnreadable: false });
    session.start();
  }

  const activeProfile = () => attempt(() => storage.ensureProfile());

  return {
    session: null,
    saveFailed: false,
    isUnreadable: false,

    start: (setup, defaultName, position) => get().play((core, name) => {
      const id = crypto.randomUUID();
      return position ? matchFromPosition(core, position, setup, name, id) : startMatch(core, setup, name, id);
    }, defaultName),

    async play(prepare, defaultName) {
      const isWanted = ask();
      // Arrêtée avant d'être abandonnée, mais laissée à l'écran jusqu'à la suivante.
      get().session?.dispose();
      const core = await initCore();
      const profile = await activeProfile();
      if (profile) await attempt(() => storage.abandonCurrent(core, profile.id));
      await open(prepare(core, profile?.name || defaultName), profile?.id, isWanted);
    },

    async startNextRound() {
      const isWanted = ask();
      const { session } = get();
      if (session) await open(nextRound(await initCore(), session.view().match), (await activeProfile())?.id, isWanted);
    },

    async resume() {
      const isWanted = ask();
      const profile = await activeProfile();
      const match = profile && await attempt(() => storage.currentMatch(profile.id));
      if (!match) return false;
      try {
        await open(match, profile.id, isWanted);
        return true;
      } catch (error) {
        console.error(error);
        await attempt(() => storage.setAside(profile.id));
        set({ isUnreadable: true });
        return false;
      }
    },

    close() {
      ask();
      get().session?.dispose();
      set({ session: null });
    },
  };
});
