import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useRoute, type Route } from './router';
import { GameScreen } from './screens/GameScreen';
import { History } from './screens/History';
import { Home } from './screens/Home';
import { NewGame } from './screens/NewGame';
import { PracticeTable } from './screens/PracticeTable';
import { Profiles } from './screens/Profiles';
import { SettingsScreen } from './screens/SettingsScreen';
import { appearanceOf, useSettings } from './settings';
import { useLanguage } from './useText';

const SCREENS: Record<Route, () => React.JSX.Element | null> = {
  home: Home, new: NewGame, game: GameScreen, table: PracticeTable, history: History, profiles: Profiles, settings: SettingsScreen,
};

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const subscribeDark = (onChange: () => void) => {
  darkQuery.addEventListener('change', onChange);
  return () => darkQuery.removeEventListener('change', onChange);
};

/** Reporte les réglages sur la page : le CSS s'appuie sur ces attributs. */
function usePageAttributes() {
  const settings = useSettings();
  const language = useLanguage();
  const deviceIsDark = useSyncExternalStore(subscribeDark, () => darkQuery.matches);
  const { theme, tiles } = appearanceOf(settings, deviceIsDark);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    Object.assign(root.dataset, { theme, tiles, tileSize: settings.tileSize, symbols: settings.symbols, motion: settings.motion });
    const page = getComputedStyle(root).getPropertyValue('--page').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', page);
  }, [language, theme, tiles, settings.tileSize, settings.symbols, settings.motion]);
}

export function App() {
  usePageAttributes();
  const route = useRoute();
  const shown = useRef(route);

  // En changeant d'écran, le lecteur d'écran et le clavier repartent du titre.
  useEffect(() => {
    if (shown.current === route) return;
    shown.current = route;
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('h1')?.focus();
  }, [route]);

  const Screen = SCREENS[route];
  return <Screen />;
}
