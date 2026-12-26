import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/zilla-slab/latin-500.css';
import '@fontsource/zilla-slab/latin-700.css';
import '@fontsource/limelight/latin-400.css';
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/outfit/latin-500.css';
import '@fontsource/outfit/latin-700.css';
import '@fontsource/dela-gothic-one/latin-400.css';
import './theme.css';
import './themes/cafe.css';
import './themes/bonbon.css';
import './themes/papier.css';
import './themes/rewards.css';
import { isTauri } from '@tauri-apps/api/core';
import { App } from './App';
import { listenToBackButton } from './back';
import { resolveLanguage, translate } from './i18n';
import { openFriendsIfAny } from './online/friends-store';
import { canRemind, remindEveryDay } from './reminder';
import { useSettings } from './settings';
import { storage } from './storage/storage';

// Sans stockage, l'application marche quand même : les écrans concernés le disent.
storage.ensureProfile().catch(console.warn);
// Demande au navigateur de ne pas effacer les parties quand la place manque.
void navigator.storage?.persist?.();

if (isTauri()) listenToBackButton();
openFriendsIfAny();
// Une mise à jour du jeu efface les rappels programmés, et la langue a pu changer.
const { reminder, language } = useSettings.getState();
if (reminder === 'on' && canRemind()) remindEveryDay(translate(resolveLanguage(language, navigator.languages), 'reminder.body')).catch(console.warn);
// Les versions Windows et Android ont déjà tous leurs fichiers.
if (import.meta.env.PROD && !isTauri()) void navigator.serviceWorker?.register('./sw.js').catch(console.warn);

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
