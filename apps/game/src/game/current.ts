// La partie ouverte dans l'application.
import { create } from 'zustand';
import { createEngine, initCore } from '@rumikube/bridge';
import { useSettings, type Settings } from '../settings';
import { nextRound, startMatch, type GameSetup, type Match } from './match';
import { GameSession } from './session';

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
  open: (match: Match) => Promise<void>;
  start: (setup: GameSetup, playerName: string) => Promise<void>;
  startNextRound: () => Promise<void>;
  close: () => void;
}

export const useCurrentGame = create<CurrentGame>()((set, get) => ({
  session: null,

  async open(match) {
    const core = await initCore();
    get().session?.dispose();
    const session = new GameSession({ core, engine: await engine(), match, pause, onChange: () => {} });
    set({ session });
    session.start();
  },

  async start(setup, playerName) {
    await get().open(startMatch(await initCore(), setup, playerName, crypto.randomUUID()));
  },

  async startNextRound() {
    const { session } = get();
    if (session) await get().open(nextRound(await initCore(), session.view().match));
  },

  close() {
    get().session?.dispose();
    set({ session: null });
  },
}));
