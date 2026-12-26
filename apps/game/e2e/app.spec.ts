import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const selfTest = readFileSync(new URL('../../../packages/bridge/fixtures/self-test.txt', import.meta.url), 'utf8').trim();

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => { throw error; });
});

const openSettings = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Réglages' }).click();
  await expect(page.getByRole('heading', { name: 'Réglages' })).toBeFocused();
};

test('le moteur Rust répond sur l’accueil', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText(`Moteur web 0.1.0, contrôle ${selfTest}`);
});

test('le bouton retour ramène à l’accueil', async ({ page }) => {
  await openSettings(page);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Rumikube' })).toBeVisible();
});

test('les réglages changent la page et survivent à une fermeture', async ({ page }) => {
  await openSettings(page);
  const before = await page.getByRole('img', { name: '6 rouge' }).boundingBox();
  await page.getByRole('radio', { name: 'Bois' }).check();
  await page.getByRole('radio', { name: 'Grande' }).check();
  await page.getByRole('radio', { name: 'English' }).check();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  const root = page.locator('html');
  await expect(root).toHaveAttribute('lang', 'en');
  await expect(root).toHaveAttribute('data-theme', 'wood');
  await expect(root).toHaveAttribute('data-tiles', 'ivory');
  const after = await page.getByRole('img', { name: 'red 6' }).boundingBox();
  expect(after!.width).toBeCloseTo(before!.width * 1.25, 0);
});

test('un réglage se change au clavier', async ({ page }) => {
  await openSettings(page);
  await page.getByRole('radio', { name: 'Aplats' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'wood');
});

test('rien ne dépasse en largeur et tout se touche au doigt', async ({ page }) => {
  await openSettings(page);
  await page.getByRole('radio', { name: 'Grande' }).check();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const small = await page.locator('a, button, input').evaluateAll((all) =>
    all.map((e) => e.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length);
  expect(small).toBe(0);
});

for (const design of ['Couleur pleine', 'Ivoire', 'Sombre']) {
  test(`tuiles « ${design} » : contraste d’au moins 4,5`, async ({ page }) => {
    await openSettings(page);
    await page.getByRole('radio', { name: design }).check();
    const contrasts = await page.locator('.preview .tile').evaluateAll((tiles) => {
      const light = (rgb: string) => {
        const [r, g, b] = rgb.match(/[\d.]+/g)!.map((v) => {
          const c = Number(v) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      return tiles.map((tile) => {
        const style = getComputedStyle(tile);
        // Un dégradé compte par sa couleur la moins favorable.
        const faces = style.backgroundImage.match(/rgb\([^)]+\)/g) ?? [style.backgroundColor];
        const ink = light(style.color);
        return Math.min(...faces.map(light).map((face) => (Math.max(ink, face) + 0.05) / (Math.min(ink, face) + 0.05)));
      });
    });
    expect(contrasts).toHaveLength(8);
    expect(Math.min(...contrasts)).toBeGreaterThanOrEqual(4.5);
  });
}
