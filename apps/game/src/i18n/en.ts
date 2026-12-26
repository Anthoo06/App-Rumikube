import type { TextKey } from './fr';

export const en: Record<TextKey, string> = {
  'app.name': 'Rumikube',
  'app.back': 'Home',

  'home.intro': 'Work in progress: the game table is coming soon.',
  'home.settings': 'Settings',

  'engine.loading': 'Loading the engine…',
  'engine.native': 'Native engine {version}, check {selfTest}',
  'engine.wasm': 'Web engine {version}, check {selfTest}',
  'engine.error': 'The engine is not responding: {message}',

  'tile.label': '{color} {number}',
  'tile.joker': 'Joker',
  'color.K': 'black',
  'color.R': 'red',
  'color.B': 'blue',
  'color.O': 'orange',

  'settings.title': 'Settings',
  'settings.preview': 'Tile preview',
  'settings.theme': 'Theme',
  'settings.theme.flat': 'Flat',
  'settings.theme.wood': 'Wood',
  'settings.theme.night': 'Night',
  'settings.theme.auto': 'Match device',
  'settings.tiles': 'Tile design',
  'settings.tiles.auto': 'Match theme',
  'settings.tiles.solid': 'Solid color',
  'settings.tiles.ivory': 'Ivory',
  'settings.tiles.dark': 'Dark',
  'settings.tileSize': 'Tile size',
  'settings.tileSize.normal': 'Normal',
  'settings.tileSize.large': 'Large',
  'settings.motion': 'Animations',
  'settings.motion.auto': 'Match device',
  'settings.motion.reduced': 'Reduced',
  'settings.language': 'Language',
  'settings.language.auto': 'Match device',
  'settings.language.fr': 'Français',
  'settings.language.en': 'English',
};
