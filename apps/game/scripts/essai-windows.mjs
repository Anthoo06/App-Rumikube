// Installe l'application Windows en silence, l'ouvre et attend la réponse du moteur natif.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const PORT = 9222;
const check = readFileSync('packages/bridge/fixtures/self-test.txt', 'utf8').trim();

const bundle = 'apps/game/src-tauri/target/release/bundle/nsis';
const installer = readdirSync(bundle).find((name) => name.endsWith('.exe'));
execFileSync(join(bundle, installer), ['/S'], { stdio: 'inherit' });

const app = join(process.env.LOCALAPPDATA, 'Rumikube', 'rumikube-app.exe');
if (!existsSync(app)) throw new Error(`Application introuvable après l'installation : ${app}`);

// WebView2 accepte un port de débogage : Playwright peut lire la vraie fenêtre.
const child = spawn(app, {
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` },
  stdio: 'inherit',
});

async function connect() {
  for (let attempt = 0; ; attempt++) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    } catch (error) {
      if (attempt >= 30) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

try {
  const browser = await connect();
  const page = browser.contexts()[0].pages()[0];
  const status = page.getByRole('status').filter({ hasText: check });
  await status.waitFor({ timeout: 30_000 }).catch(() => {});
  const text = await page.getByRole('status').textContent();
  await page.screenshot({ path: 'capture-windows.png' });
  if (!/^(Moteur natif|Native engine) /.test(text) || !text.includes(check)) throw new Error(`Réponse inattendue : ${text}`);
  console.log(text);
  await browser.close();
} finally {
  child.kill();
}
process.exit(0);
