import { useEffect, useLayoutEffect, useRef } from 'react';
import { hrefOf, useRoute, type Route } from './router';
import { Achievements } from './screens/Achievements';
import { AnalysisScreen } from './screens/AnalysisScreen';
import { AscentScreen } from './screens/AscentScreen';
import { EditorScreen } from './screens/EditorScreen';
import { Exercise } from './screens/Exercise';
import { FriendsScreen } from './screens/FriendsScreen';
import { GameScreen } from './screens/GameScreen';
import { History } from './screens/History';
import { Home } from './screens/Home';
import { Lesson } from './screens/Lesson';
import { Lessons } from './screens/Lessons';
import { Modes } from './screens/Modes';
import { NewGame } from './screens/NewGame';
import { OnlineScreen } from './screens/OnlineScreen';
import { PracticeTable } from './screens/PracticeTable';
import { Profiles } from './screens/Profiles';
import { ProgressScreen } from './screens/ProgressScreen';
import { Review } from './screens/Review';
import { Rules } from './screens/Rules';
import { Sandbox } from './screens/Sandbox';
import { SettingsScreen } from './screens/SettingsScreen';
import { TournamentScreen } from './screens/TournamentScreen';
import { Training } from './screens/Training';
import { useSettings } from './settings';
import { FriendBanner } from './ui/FriendBanner';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { useLanguage, useText } from './useText';

const SCREENS: Record<Route, () => React.JSX.Element | null> = {
  home: Home, new: NewGame, game: GameScreen, table: PracticeTable, history: History, profiles: Profiles, settings: SettingsScreen, analysis: AnalysisScreen, position: EditorScreen, review: Review, training: Training, exercise: Exercise, lessons: Lessons, lesson: Lesson, progress: ProgressScreen, achievements: Achievements, modes: Modes, ascent: AscentScreen, tournament: TournamentScreen, sandbox: Sandbox, rules: Rules, online: OnlineScreen, friends: FriendsScreen,
};

/** Reporte les réglages sur la page : le CSS s'appuie sur ces attributs. */
function usePageAttributes() {
  const settings = useSettings();
  const language = useLanguage();
  const { theme, tiles } = settings;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    Object.assign(root.dataset, { theme, tiles, tileSize: settings.tileSize, symbols: settings.symbols, motion: settings.motion });
    const page = getComputedStyle(root).getPropertyValue('--page').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', page);
  }, [language, theme, tiles, settings.tileSize, settings.symbols, settings.motion]);
}

function Failure() {
  const text = useText();
  return (
    <main className="page">
      <h1 tabIndex={-1}>{text('app.failed')}</h1>
      <nav className="row">
        <a className="button" href={hrefOf('home')}>{text('app.back')}</a>
        <button type="button" className="button quiet" onClick={() => window.location.reload()}>{text('app.reload')}</button>
      </nav>
    </main>
  );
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
  // La clé : changer d'écran efface l'erreur.
  return <><ErrorBoundary key={route} fallback={<Failure />}><Screen /></ErrorBoundary><FriendBanner /></>;
}
