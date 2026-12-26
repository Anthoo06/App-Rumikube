import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/lexend/wght.css';
import '@fontsource/zilla-slab/500.css';
import '@fontsource/zilla-slab/700.css';
import '@fontsource/barlow-semi-condensed/500.css';
import '@fontsource/barlow-semi-condensed/700.css';
import './theme.css';
import { App } from './App';
import { storage } from './storage/storage';

// Sans stockage, l'application marche quand même : les écrans concernés le disent.
storage.ensureProfile().catch(console.warn);
// Demande au navigateur de ne pas effacer les parties quand la place manque.
void navigator.storage?.persist?.();

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
