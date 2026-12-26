import { create } from 'zustand';

/** Valeurs possibles de chaque réglage. La première est la valeur par défaut. */
export const SETTING_VALUES = {
  theme: ['flat', 'wood', 'night', 'auto'],
  tiles: ['auto', 'solid', 'ivory', 'dark'],
  tileSize: ['normal', 'large'],
  /** Mode daltonien : un symbole par couleur. */
  symbols: ['off', 'on'],
  botSpeed: ['normal', 'slow', 'fast', 'instant'],
  motion: ['auto', 'reduced'],
  language: ['auto', 'fr', 'en'],
} as const;

export type SettingName = keyof typeof SETTING_VALUES;
export type Settings = { [Name in SettingName]: (typeof SETTING_VALUES)[Name][number] };

export const SETTING_NAMES = Object.keys(SETTING_VALUES) as SettingName[];

export const valuesOf = <Name extends SettingName>(name: Name) =>
  SETTING_VALUES[name] as readonly unknown[] as readonly Settings[Name][];

/** Garde chaque valeur connue et remplace les autres par la valeur par défaut. */
function normalize(saved: Record<string, unknown>): Settings {
  return Object.fromEntries(
    SETTING_NAMES.map((name) => {
      const values: readonly unknown[] = SETTING_VALUES[name];
      return [name, values.includes(saved[name]) ? saved[name] : values[0]];
    }),
  ) as Settings;
}

export const DEFAULT_SETTINGS: Settings = normalize({});

export function readSettings(text: string | null): Settings {
  try {
    const saved: unknown = JSON.parse(text ?? '');
    return normalize(typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {});
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export interface Appearance {
  theme: Exclude<Settings['theme'], 'auto'>;
  tiles: Exclude<Settings['tiles'], 'auto'>;
}

const THEME_TILES = { flat: 'solid', wood: 'ivory', night: 'dark' } as const;

export function appearanceOf(settings: Settings, deviceIsDark: boolean): Appearance {
  const theme = settings.theme === 'auto' ? (deviceIsDark ? 'night' : 'flat') : settings.theme;
  return { theme, tiles: settings.tiles === 'auto' ? THEME_TILES[theme] : settings.tiles };
}

// Lu avant le premier affichage, donc dans localStorage plutôt que dans IndexedDB (asynchrone).
const STORAGE_KEY = 'rumikube.settings';

function load(): Settings {
  try {
    return readSettings(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_SETTINGS; // stockage bloqué par le navigateur
  }
}

interface SettingsStore extends Settings {
  set<Name extends SettingName>(name: Name, value: Settings[Name]): void;
}

export const useSettings = create<SettingsStore>()((update, get) => ({
  ...load(),
  set(name, value) {
    update({ [name]: value });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalize({ ...get() })));
    } catch {
      // Le réglage reste actif jusqu'à la fermeture.
    }
  },
}));
