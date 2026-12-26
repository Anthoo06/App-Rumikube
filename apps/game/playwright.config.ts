import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Navigateur préinstallé dans l'environnement de travail ; ailleurs, `npx playwright install chromium`.
const local = '/opt/pw-browsers/chromium';
const launchOptions = existsSync(local) ? { executablePath: local } : {};

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173', locale: 'fr-FR', launchOptions },
  projects: [
    { name: 'telephone', use: { ...devices['Pixel 7'], locale: 'fr-FR' } },
    { name: 'petit', use: { ...devices['Pixel 7'], locale: 'fr-FR', viewport: { width: 320, height: 568 } } },
    { name: 'pc', use: { ...devices['Desktop Chrome'], locale: 'fr-FR' } },
  ],
  webServer: { command: 'npm run build && npm run preview -- --port 4173 --strictPort', port: 4173, reuseExistingServer: false },
});
