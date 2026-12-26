// La partie ouverte dans l'application.
import { create } from 'zustand';
import { createEngine, initCore } from '@rumikube/bridge';
import { useSettings, type Settings } from '../settings';
import { storage } from '../storage/storage';
import { nextRound, startMatch, type GameSetup, type Match } from './match';
import { GameSession, type SessionOptions } from './session';

/** Millisecondes : réflexion minimale et maximale d'un bot, puis durée de chaque étape de son coup. */
const PACES: Record<Settings['botSpeed'], { think: [number, number]; step: number }> = {
  slow: { think: [1500, 3000], step: 900 },
  normal: { think: [800, 1800], step: 500 },
  fast: { think: [250, 500], step: 220 },
  instant: { think: [0, 0], step: 0 },
};

function pause(moment: 'thinking' | 'step', signal: AbortSignal): Promise<void> {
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

const engine = () => {
  shared ??= createEngine();
  return shared;
};
let shared: ReturnType<typeof createEngine> | undefined;

interface CurrentGame {
  session: GameSession | null;
  /** Vrai si l'appareil refuse d'enregistrer. La partie continue quand même. */
  saveFailed: boolean;
  /** `defaultName` : nom affiché si le profil n'en a pas. */
  start: (setup: GameSetup, defaultName: string) => Promise<void>;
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

  async function open(match: Match, profileId: string | undefined) {
    const core = await initCore();
    get().session?.dispose();
    const onChange: SessionOptions['onChange'] = (next, result) => {
      if (profileId) void attempt(() => storage.saveMatch(profileId, next, result));
    };
    const session = new GameSession({ core, engine: await engine(), match, pause, onChange });
    onChange(match, session.view().state.result);
    set({ session });
    session.start();
  }

  const activeProfile = () => attempt(() => storage.ensureProfile());

  return {
    session: null,
    saveFailed: false,

    async start(setup, defaultName) {
      // Arrêtée avant d'être abandonnée, mais laissée à l'écran jusqu'à la suivante.
      get().session?.dispose();
      const core = await initCore();
      const profile = await activeProfile();
      if (profile) await attempt(() => storage.abandonCurrent(core, profile.id));
      await open(startMatch(core, setup, profile?.name || defaultName, crypto.randomUUID()), profile?.id);
    },

    async startNextRound() {
      const { session } = get();
      if (session) await open(nextRound(await initCore(), session.view().match), (await activeProfile())?.id);
    },

    async resume() {
      const profile = await activeProfile();
      const match = profile && await attempt(() => storage.currentMatch(profile.id));
      if (match) await open(match, profile.id);
      return Boolean(match);
    },

    close() {
      get().session?.dispose();
      set({ session: null });
    },
  };
});
