// Les choix de l'écran « Nouvelle partie », gardés pour la fois suivante.
import type { Persona } from '@rumikube/bridge';
import { DEFAULT_RULES, type BotSetup, type GameSetup } from './match';

export const PERSONAS: readonly Persona[] = ['balanced', 'rusher', 'hoarder', 'architect', 'careful'];
export const MAX_LEVEL = 20;

/** Valeurs possibles de chaque règle. */
export const RULE_VALUES = {
  openingPoints: [0, 30, 50],
  openingRun: ['pure', 'any', 'none'],
  playAfterDraw: [false, true],
  turnSeconds: [null, 30, 60, 120],
  timeoutDraw: [1, 3],
  format: ['one', 'three', 'five', 'points200'],
  hints: [false, 1, true],
  guided: [false, true],
} as const;

export const DEFAULT_SETUP: GameSetup = {
  bots: [{ level: 3, persona: 'balanced' }, { level: 3, persona: 'balanced' }],
  ...DEFAULT_RULES,
  format: 'one',
  hints: true,
  guided: false,
};

function isBot(value: unknown): value is BotSetup {
  if (typeof value !== 'object' || value === null) return false;
  const { level, persona } = value as Partial<BotSetup>;
  return Number.isInteger(level) && level! >= 0 && level! <= MAX_LEVEL && PERSONAS.includes(persona!);
}

export function readSetup(text: string | null): GameSetup {
  let saved: Record<string, unknown> = {};
  try {
    saved = Object(JSON.parse(text ?? ''));
  } catch {
    // Rien d'enregistré, ou texte abîmé.
  }
  const rule = <Name extends keyof typeof RULE_VALUES>(name: Name): GameSetup[Name] =>
    ((RULE_VALUES[name] as readonly unknown[]).includes(saved[name]) ? saved[name] : DEFAULT_SETUP[name]) as GameSetup[Name];
  const { bots } = saved;
  return {
    bots: Array.isArray(bots) && bots.length >= 1 && bots.length <= 3 && bots.every(isBot) ? bots : DEFAULT_SETUP.bots,
    openingPoints: rule('openingPoints'),
    openingRun: rule('openingRun'),
    playAfterDraw: rule('playAfterDraw'),
    turnSeconds: rule('turnSeconds'),
    timeoutDraw: rule('timeoutDraw'),
    format: rule('format'),
    hints: rule('hints'),
    guided: rule('guided'),
  };
}

const STORAGE_KEY = 'rumikube.setup';

export function loadSetup(): GameSetup {
  try {
    return readSetup(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_SETUP;
  }
}

export function saveSetup(setup: GameSetup): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(setup));
  } catch {
    // Sans stockage, on reprendra les choix par défaut.
  }
}
