import { expect, test, type Page } from '@playwright/test';

const rack = (page: Page) => page.getByRole('group', { name: 'Ta main' }).getByRole('button');
const board = (page: Page) => page.getByRole('group', { name: 'Table', exact: true });
const hint = (page: Page) => page.getByRole('button', { name: 'Indice', exact: true });
const status = (page: Page) => page.getByRole('status');

/** Une partie à la distribution connue : je commence, contre un bot. */
async function startGame(page: Page, seed: string, choose?: () => Promise<void>) {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript((id) => {
    localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}');
    crypto.randomUUID = () => id as ReturnType<typeof crypto.randomUUID>;
  }, seed);
  await page.goto('/#/nouvelle-partie');
  await page.getByRole('group', { name: 'Adversaires', exact: true }).getByRole('radio', { name: '1' }).check();
  await choose?.();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByRole('button', { name: 'Piocher' })).toBeEnabled();
}

test('l’indice montre les tuiles, puis le coup', async ({ page }) => {
  await startGame(page, 'conseil-10');
  const marked = page.locator('[data-mark=hint]');

  await hint(page).click();
  await expect(marked).toHaveCount(7);
  await expect(marked.first()).toHaveAccessibleName(/, conseillée$/);
  await expect(rack(page)).toHaveCount(14);

  await hint(page).click();
  await expect(rack(page)).toHaveCount(7);
  await expect(board(page).locator('[data-set]')).toHaveCount(2);
  // Chaque étape s'annule.
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(rack(page)).toHaveCount(11);
  await page.getByRole('button', { name: 'Rétablir' }).click();
  await page.getByRole('button', { name: 'Fini' }).click();
  await expect(page.getByRole('button', { name: 'Piocher' })).toBeEnabled();
  await expect(rack(page)).toHaveCount(7);
  await expect(marked).toHaveCount(0);
});

test('le coup montré repart de la table du début du tour', async ({ page }) => {
  await startGame(page, 'conseil-10');
  await rack(page).first().click();
  await page.getByRole('button', { name: 'Poser à part' }).focus();
  await page.keyboard.press('Enter');
  await expect(rack(page)).toHaveCount(13);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('h');
  await expect(page.locator('[data-mark=hint]').first()).toBeVisible();
  await page.keyboard.press('h');
  await expect(rack(page)).toHaveCount(7);
  await expect(board(page).locator('[data-set]')).toHaveCount(2);
});

test('rien à poser : l’indice est de piocher', async ({ page }) => {
  await startGame(page, 'conseil-0');
  await hint(page).click();
  await expect(status(page)).toHaveText('Rien à poser');
});

test('les indices peuvent être interdits', async ({ page }) => {
  await startGame(page, 'conseil-10', async () => {
    await page.getByRole('group', { name: 'Indices' }).getByRole('radio', { name: 'Aucun' }).check();
  });
  await expect(hint(page)).toHaveCount(0);
  await page.keyboard.press('h');
  await expect(page.locator('[data-mark=hint]')).toHaveCount(0);
});

test('un seul indice : on peut le revoir pendant ce tour, puis il n’y en a plus', async ({ page }) => {
  await startGame(page, 'conseil-10', async () => {
    const choices = page.getByRole('group', { name: 'Indices' });
    await expect(choices.getByRole('radio', { name: 'Aucun 3 sur 3 étoiles' })).toBeVisible();
    await expect(choices.getByRole('radio', { name: 'Illimités 1 sur 3 étoiles' })).toBeVisible();
    await choices.getByRole('radio', { name: 'Un seul 2 sur 3 étoiles' }).check();
  });
  await hint(page).click();
  await expect(page.locator('[data-mark=hint]').first()).toBeVisible();
  await page.reload();
  await hint(page).click();
  await expect(page.locator('[data-mark=hint]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Piocher' }).click();
  await expect(page.getByRole('button', { name: 'Piocher' })).toBeEnabled();
  await expect(hint(page)).toHaveCount(0);
  await page.keyboard.press('h');
  await expect(page.locator('[data-mark=hint]')).toHaveCount(0);
});
