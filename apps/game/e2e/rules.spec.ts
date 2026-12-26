import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => {
    if (!localStorage.getItem('rumikube.settings')) localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}');
  });
});

const hand = (page: Page) => page.getByRole('group', { name: 'Ta main' }).getByRole('button');
const choice = (page: Page, group: string, name: string) => page.getByRole('group', { name: group }).getByRole('radio', { name, exact: true });

test('par défaut : tierce franche, 30 points, et la pioche termine le tour', async ({ page }) => {
  await page.goto('/#/nouvelle-partie');
  await page.getByText('Options').click();
  await expect(choice(page, 'Points pour ouvrir', '30')).toBeChecked();
  await expect(choice(page, 'Tierce pour ouvrir', 'Franche')).toBeChecked();
  await expect(choice(page, 'Après avoir pioché', 'Tour fini')).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('jouer après avoir pioché : le même bouton finit ensuite le tour', async ({ page }) => {
  await page.goto('/#/nouvelle-partie');
  await page.getByText('Options').click();
  await choice(page, 'Après avoir pioché', 'On peut jouer').check();
  await page.getByRole('button', { name: 'Commencer' }).click();
  const draw = page.getByRole('button', { name: 'Piocher' });
  await expect(draw).toBeEnabled();
  const count = await hand(page).count();
  await draw.click();
  await expect(hand(page)).toHaveCount(count + 1);
  const end = page.getByRole('button', { name: 'Terminer' });
  await expect(end).toBeEnabled();
  await end.click();
  // Les bots jouent, puis c'est de nouveau à moi, avec le choix de piocher.
  await expect(draw).toBeEnabled({ timeout: 15_000 });
  await expect(hand(page)).toHaveCount(count + 1);
});

test('sans tierce franche, la table dit ce qui manque et refuse de valider', async ({ page }) => {
  await page.goto('/#/position?p=v1/-/K10.R10.B10.R11.R12;%3F14/87/0/00');
  await page.getByRole('button', { name: /^Jouer/ }).click();
  const pick = async (...names: string[]) => {
    for (const name of names) await hand(page).filter({ hasText: name.split(' ')[0]! }).and(page.getByRole('button', { name: new RegExp(`^${name}`) })).first().click();
    await page.getByRole('button', { name: 'Poser à part' }).press('Enter');
  };
  await pick('10 noir', '10 rouge', '10 bleu');
  await expect(page.getByRole('status')).toHaveText('Il faut une suite sans joker');
  await expect(page.getByRole('button', { name: 'Valider' })).toBeDisabled();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await pick('10 rouge', '11 rouge', '12 rouge');
  await expect(page.getByRole('button', { name: 'Valider' })).toBeEnabled();
});

test('une main de 24 tuiles se voit en entier', async ({ page }) => {
  const mine = [...Array.from({ length: 13 }, (_, i) => `K${i + 1}`), ...Array.from({ length: 11 }, (_, i) => `R${i + 1}`)].join('.');
  await page.goto(`/#/position?p=v1/-/${mine};%3F14/68/0/00`);
  await page.getByRole('button', { name: /^Jouer/ }).click();
  await expect(hand(page)).toHaveCount(24);
  const rack = await page.getByRole('group', { name: 'Ta main' }).evaluate((element) => ({ hidden: element.scrollHeight - element.clientHeight, tile: element.querySelector('.tile')!.getBoundingClientRect().width }));
  expect(rack.hidden).toBeLessThanOrEqual(0);
  expect(rack.tile).toBeGreaterThanOrEqual(33);
});

test('les règles s’ouvrent pendant une partie, qui reprend ensuite', async ({ page }) => {
  await page.goto('/#/nouvelle-partie');
  await expect(page.getByRole('link', { name: 'Règles' })).toBeVisible();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByRole('button', { name: 'Piocher' })).toBeEnabled();
  const count = await page.locator('.rack [data-tile]').count();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Règles' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Règles' })).toBeVisible();
  await expect(page.locator('.rules li')).toHaveCount(8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await page.getByRole('link', { name: 'Reprendre' }).click();
  await expect(page.locator('.rack [data-tile]')).toHaveCount(count);
});
