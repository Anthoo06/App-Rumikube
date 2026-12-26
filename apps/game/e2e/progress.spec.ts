import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}'));
});

/** Commence contre un bot, joue un tour, puis abandonne. */
async function lose(page: Page, choose?: () => Promise<void>) {
  await page.goto('/#/nouvelle-partie');
  await page.getByRole('group', { name: 'Adversaires', exact: true }).getByRole('radio', { name: '1' }).check();
  await choose?.();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Piocher' }).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByRole('button', { name: 'Oui' }).click();
}
const isTooWide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

test('sans partie, on part de 1000', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Progrès' }).click();
  await expect(page.getByRole('heading', { name: 'Progrès' })).toBeVisible();
  await expect(page.locator('.rating')).toContainText('1000');
  await expect(page.locator('.rating')).toContainText('Amateur');
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.getByText('Victoires')).toHaveCount(0);
});

test('une partie classée change l’Elo, et la courbe la retrouve', async ({ page }) => {
  await lose(page);
  const change = page.getByRole('link', { name: /^Elo : 9\d\d \(-\d+\)$/ });
  await expect(change).toBeVisible();
  const rating = (await change.textContent())!.match(/9\d\d/)![0];
  await change.click();
  await expect(page.locator('.rating b')).toHaveText(rating);
  await expect(page.locator('.rating')).toContainText('Provisoire');
  // La courbe revient au départ, au clavier.
  await page.getByRole('slider', { name: 'Choisir une partie' }).press('Home');
  await expect(page.locator('.rating b')).toHaveText('1000');
  await expect(page.getByLabel('0 sur 1').filter({ visible: true })).toHaveCount(1);
  await page.getByText('Par niveau').click();
  await expect(page.locator('details').getByText('Débutant')).toBeVisible();
  expect(await isTooWide(page)).toBe(false);
  // À plusieurs, rien n'a bougé.
  await page.getByRole('radio', { name: 'À 3 ou 4' }).check();
  await expect(page.locator('.rating b')).toHaveText('1000');
  await expect(page.getByLabel('0 sur 1').filter({ visible: true })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.rating b')).toHaveText(rating);
});

test('avec d’autres règles ou une aide, la partie n’est pas classée', async ({ page }) => {
  await lose(page, async () => {
    await page.getByText('Options').click();
    await page.getByRole('group', { name: 'Points pour ouvrir' }).getByRole('radio', { name: '50' }).check();
    await expect(page.getByText('Partie non classée')).toBeVisible();
  });
  await expect(page.getByText('Partie non classée')).toBeVisible();
  await page.goto('/#/progres');
  await expect(page.locator('.rating b')).toHaveText('1000');
  await expect(page.getByLabel('0 sur 1').filter({ visible: true })).toHaveCount(1); // mais elle compte dans les victoires
});
