import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}'));
  await page.goto('/#/modes');
});

const hand = (page: Page) => page.locator('.rack [data-tile]').evaluateAll((all) => all.map((tile) => tile.getAttribute('data-tile')!).sort());
const draw = (page: Page) => page.getByRole('button', { name: 'Piocher' });
async function resign(page: Page) {
  await draw(page).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByRole('button', { name: 'Oui' }).click();
}

test('le défi du jour se joue une fois, se reprend, puis montre son résultat', async ({ page, browser }) => {
  await page.getByRole('button', { name: /^Défi du jour/ }).click();
  await expect(draw(page)).toBeEnabled();
  const mine = await hand(page);

  // Un autre appareil reçoit les mêmes tuiles.
  const other = await (await browser.newContext()).newPage();
  await other.goto('/#/modes');
  await other.getByRole('button', { name: /^Défi du jour/ }).click();
  await expect(draw(other)).toBeEnabled({ timeout: 20_000 });
  expect(await hand(other)).toEqual(mine);
  await other.context().close();

  await page.goto('/#/modes');
  await page.getByRole('link', { name: 'Défi du jour Reprendre' }).click();
  await resign(page);
  await page.goto('/#/modes');
  await page.getByRole('link', { name: 'Défi du jour Perdue' }).click();
  await expect(page.getByRole('heading', { name: 'Bilan' })).toBeVisible();
});

test('une partie finie se rejoue avec la même donne, hors classement', async ({ page }) => {
  await page.goto('/#/nouvelle-partie');
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(draw(page)).toBeEnabled();
  const mine = await hand(page);
  await resign(page);
  await page.getByRole('link', { name: 'Bilan' }).click();
  await page.getByRole('button', { name: 'Rejouer cette donne' }).click();
  await expect(draw(page)).toBeEnabled();
  expect(await hand(page)).toEqual(mine);
  await resign(page);
  await expect(page.getByText('Partie non classée')).toBeVisible();
});
