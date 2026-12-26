export const fr = {
  'app.name': 'Rumikube',
  'app.back': 'Accueil',

  'home.intro': 'Version en construction : la table de jeu arrive bientôt.',
  'home.settings': 'Réglages',

  'engine.loading': 'Moteur en cours de chargement…',
  'engine.native': 'Moteur natif {version}, contrôle {selfTest}',
  'engine.wasm': 'Moteur web {version}, contrôle {selfTest}',
  'engine.error': 'Le moteur ne répond pas : {message}',

  'tile.label': '{number} {color}',
  'tile.joker': 'Joker',
  'color.K': 'noir',
  'color.R': 'rouge',
  'color.B': 'bleu',
  'color.O': 'orange',

  'settings.title': 'Réglages',
  'settings.preview': 'Aperçu des tuiles',
  'settings.theme': 'Thème',
  'settings.theme.flat': 'Aplats',
  'settings.theme.wood': 'Bois',
  'settings.theme.night': 'Nuit',
  'settings.theme.auto': 'Selon l’appareil',
  'settings.tiles': 'Dessin des tuiles',
  'settings.tiles.auto': 'Selon le thème',
  'settings.tiles.solid': 'Couleur pleine',
  'settings.tiles.ivory': 'Ivoire',
  'settings.tiles.dark': 'Sombre',
  'settings.tileSize': 'Taille des tuiles',
  'settings.tileSize.normal': 'Normale',
  'settings.tileSize.large': 'Grande',
  'settings.motion': 'Animations',
  'settings.motion.auto': 'Selon l’appareil',
  'settings.motion.reduced': 'Réduites',
  'settings.language': 'Langue',
  'settings.language.auto': 'Selon l’appareil',
  'settings.language.fr': 'Français',
  'settings.language.en': 'English',
} as const;

export type TextKey = keyof typeof fr;
