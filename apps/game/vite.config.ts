import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { offline } from './offline.ts';

export default defineConfig({
  // Chemins relatifs : la même version marche dans Tauri et sur le web, même dans un sous-dossier.
  base: './',
  plugins: [react(), offline()],
  build: { target: 'es2022' },
  worker: { format: 'es' },
  // Vite déplacerait le code sans le .wasm qui l'accompagne.
  optimizeDeps: { exclude: ['@rumikube/bridge'] },
  // `tauri dev` attend ce port précis.
  server: { port: 5173, strictPort: true },
  clearScreen: false,
  test: { include: ['src/**/*.test.{ts,tsx}'] },
});
