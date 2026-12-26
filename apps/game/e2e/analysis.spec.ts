import { expect, test, type Locator, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => {
    localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}');
    // La même partie à chaque essai : même distribution, et une ouverture facile pour avoir un coup à essayer.
    localStorage.setItem('rumikube.setup', '{"openingRun":"none"}');
    crypto.randomUUID = () => 'analyse-1' as ReturnType<Crypto['randomUUID']>;
  });
  await page.goto('/#/nouvelle-partie');
  await page.getByRole('button', { name: 'Commencer' }).click();
  const draw = page.getByRole('button', { name: 'Piocher' });
  for (let i = 0; i < 6; i++) await draw.click();
  await expect(draw).toBeEnabled();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByRole('button', { name: 'Oui' }).click();
  await page.getByRole('link', { name: 'Bilan' }).click();
  await page.getByRole('link', { name: 'Analyser', exact: true }).click();
  await expect(lines(page).first()).toBeVisible();
});

const panel = (page: Page) => page.getByRole('complementary', { name: 'Analyse' });
const lines = (page: Page) => page.getByRole('list', { name: 'Meilleurs coups' }).locator('> li');
const slider = (page: Page) => page.getByRole('slider', { name: 'Choisir un tour' });
const simulations = async (page: Page) => Number((await panel(page).getByRole('status').textContent())!.replace(/\D/g, ''));
const board = (page: Page) => page.getByRole('group', { name: 'Table', exact: true });
/** Un tour où le joueur pouvait poser. */
async function toPlay(page: Page): Promise<Locator> {
  const last = Number(await slider(page).getAttribute('max'));
  await slider(page).focus();
  await page.keyboard.press('End');
  const play = lines(page).filter({ has: page.locator('.tiles') }).first();
  for (let turn = last; turn >= 0; turn--) {
    // L'adresse change d'abord, puis les coups.
    await expect(slider(page)).toHaveValue(String(turn));
    await expect(lines(page).first()).toBeVisible();
    if (await play.count() > 0) return play;
    await page.getByRole('button', { name: 'Tour précédent' }).click();
  }
  throw new Error('aucun coup à poser');
}

test('les chances font 100 %, le coup joué est signalé, et la pause arrête le calcul', async ({ page }) => {
  await expect(lines(page).filter({ hasText: 'Joué' })).toHaveCount(1);
  const shares = await page.getByRole('group', { name: 'Chances de victoire' }).getByRole('listitem').allTextContents();
  expect(shares.reduce((sum, share) => sum + Number.parseInt(share, 10), 0)).toBe(100);

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Continuer' })).toBeVisible();
  const stopped = await simulations(page);
  await page.waitForTimeout(600);
  expect(await simulations(page)).toBe(stopped);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect.poll(() => simulations(page)).toBeGreaterThan(stopped);
});

test('changer de tour garde la même adresse de retour', async ({ page }) => {
  const before = await slider(page).inputValue();
  await page.getByRole('button', { name: 'Tour suivant' }).click();
  await expect(slider(page)).toHaveValue(String(Number(before) + 1));
  await expect(lines(page).first()).toBeVisible();
  await page.reload();
  await expect(slider(page)).toHaveValue(String(Number(before) + 1));
  await page.goBack();
  await expect(panel(page)).toBeHidden();
});

test('un coup se déroule étape par étape sur la table', async ({ page }) => {
  const play = await toPlay(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  const before = await board(page).locator('[data-tile]').count();
  const placed = await play.locator('.move').first().getByRole('img').count();
  await play.getByRole('button').first().click();
  await expect(board(page).locator('[data-tile]')).toHaveCount(before + placed);
  const steps = page.getByRole('group', { name: 'Étapes' });
  await expect(steps.getByRole('button', { name: 'Étape suivante' })).toBeDisabled();
  await expect(steps).toContainText(/Réunis|Ajoute|Mets à part/);
  while (await steps.getByRole('button', { name: 'Étape précédente' }).isEnabled()) await steps.getByRole('button', { name: 'Étape précédente' }).click();
  await expect(board(page).locator('[data-tile]')).toHaveCount(before);
  await play.getByRole('button').first().click();
  await expect(steps).toBeHidden();
  await expect(lines(page).first()).toBeVisible();
});

test('on essaie son propre coup, qui rejoint les autres', async ({ page }) => {
  const play = await toPlay(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  // Le coup de l'utilisateur : une seule des combinaisons que propose le moteur, posée au clavier.
  await play.getByRole('button').first().click();
  const steps = page.getByRole('group', { name: 'Étapes' });
  await expect(steps.getByRole('button', { name: 'Étape suivante' })).toBeDisabled();
  const placed = await board(page).locator('[data-mark="new"]').evaluateAll((all) => {
    const set = all[0]!.closest('[data-set]')!;
    return [...set.querySelectorAll('[data-tile]')].map((tile) => tile.getAttribute('data-tile')!);
  });
  await play.getByRole('button').first().click();
  await expect(board(page).locator('[data-mark="new"]')).toHaveCount(0);
  for (const id of placed) await page.locator(`.rack [data-tile="${id}"]`).press('Enter');
  await page.getByRole('button', { name: 'Poser à part' }).press('Enter');
  const evaluate = page.getByRole('button', { name: 'Évaluer' });
  await expect(evaluate).toBeVisible();
  await evaluate.click();
  await expect(board(page).locator('[data-mark="new"]')).toHaveCount(0);
  await expect(lines(page).filter({ hasText: /Ton essai|Joué/ }).filter({ has: page.locator('.tiles') }).first()).toBeVisible();
});

test('les probabilités disent où peut être une tuile', async ({ page }) => {
  await page.getByRole('button', { name: 'Probabilités' }).click();
  const tiles = panel(page).getByRole('button', { name: /dans la pioche/ });
  await expect(tiles).toHaveCount(53);
  await tiles.first().click();
  await expect(panel(page).getByLabel(/% chez Mia$/)).toBeVisible();
});

test('mains ouvertes : les mains des autres se montrent', async ({ page }) => {
  await expect(panel(page).getByRole('heading', { name: /Main de/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mains ouvertes' }).click();
  await expect(panel(page).getByRole('heading', { name: /Main de/ })).toHaveCount(2);
  await expect(lines(page).first()).toBeVisible();
});

test('l’historique ouvre aussi l’analyse ; une partie inconnue se dit', async ({ page }) => {
  await page.goto('/#/historique');
  await page.getByRole('listitem').getByRole('link').click();
  await page.getByRole('link', { name: 'Analyser', exact: true }).click();
  await expect(lines(page).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.goto('/#/analyse?partie=rien');
  await expect(page.getByText('Cette partie n’est plus sur l’appareil.')).toBeVisible();
});

test('un tour s’ouvre dans l’éditeur, avec les mains des autres cachées', async ({ page }) => {
  await page.getByRole('link', { name: 'Ouvrir dans l’éditeur' }).click();
  await expect(page.getByRole('heading', { name: 'Position' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ta main' })).toContainText('14');
  await expect(page.getByRole('button', { name: 'Léo : une tuile de plus' })).toBeEnabled();
  await page.goBack();
  await expect(lines(page).first()).toBeVisible();
});
