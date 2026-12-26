import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SCREENS = ['', 'nouvelle-partie', 'nouvelle-partie?mode=plusieurs', 'nouvelle-partie?mode=regarder', 'modes', 'ascension', 'tournoi', 'bac-a-sable', 'en-ligne', 'amis', 'regles', 'entrainement', 'lecons', 'historique', 'progres', 'succes', 'profils', 'reglages', 'position', 'gestes'];

async function problems(page: Page) {
  // Les chiffres des tuiles ont leur propre contrôle dans app.spec.ts : le contraste, et l'écart entre les quatre couleurs.
  const { violations } = await new AxeBuilder({ page }).exclude('.tile').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return violations.map(({ id, nodes }) => `${id} : ${nodes.slice(0, 3).map(({ target }) => target.join(' ')).join(' | ')}`);
}

for (const theme of ['cafe', 'bonbon', 'papier']) {
  test(`aucun défaut d’accessibilité connu, thème ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    // Aucun essai ne doit joindre les vrais relais.
    await page.routeWebSocket(/mqtt/, () => {});
    await page.addInitScript((name) => localStorage.setItem('rumikube.settings', JSON.stringify({ theme: name, motion: 'reduced' })), theme);
    const found: Record<string, string[]> = {};
    for (const screen of SCREENS) {
      await page.goto(`/#/${screen}`);
      await expect(page.locator('h1')).toBeAttached();
      await page.waitForTimeout(150);
      const list = await problems(page);
      if (list.length > 0) found[screen] = list;
    }
    expect(found).toEqual({});
  });
}

test('de l’accueil à la fin d’une partie, tout au clavier', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}'));
  await page.goto('/');
  const press = async (name: string) => {
    for (let i = 0; i < 80; i++) {
      const at = await page.evaluate(() => { const it = document.activeElement?.cloneNode(true) as HTMLElement | undefined; it?.querySelectorAll('[aria-hidden]').forEach((part) => part.remove()); return (it?.getAttribute('aria-label') ?? it?.textContent ?? '').trim(); });
      if (at === name) return page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
    }
    throw new Error(`« ${name} » ne s’atteint pas au clavier`);
  };
  await press('Jouer');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await press('Commencer');
  await expect(page.getByRole('button', { name: 'Piocher' })).toBeEnabled();
  await press('Piocher');
  await expect(page.getByRole('button', { name: 'Piocher' })).toBeEnabled();
  await press('Menu');
  await press('Abandonner');
  await press('Oui');
  await expect(page.locator('.game-over h1')).toBeFocused();
  await press('Accueil');
  await expect(page.getByRole('link', { name: 'Modes' })).toBeVisible();
});

test('aucun défaut connu pendant une partie, à sa fin, dans son bilan et dans un exercice', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"instant","motion":"reduced"}'));
  await page.goto('/#/nouvelle-partie');
  await page.getByText('Options').click();
  expect(await problems(page)).toEqual([]);
  await page.getByRole('button', { name: 'Commencer' }).click();
  for (let turn = 0; turn < 3; turn++) await page.getByRole('button', { name: 'Piocher' }).click();
  await expect(page.getByRole('button', { name: 'Piocher' })).toBeEnabled();
  expect(await problems(page)).toEqual([]);
  await page.getByRole('button', { name: 'Menu' }).click();
  expect(await problems(page)).toEqual([]);
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByRole('button', { name: 'Oui' }).click();
  await expect(page.locator('.game-over')).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await page.getByRole('link', { name: 'Bilan' }).click();
  await expect(page.locator('.figures')).toBeVisible({ timeout: 30_000 });
  expect(await problems(page)).toEqual([]);
  await page.locator('a[href^="#/analyse"]').first().click();
  await expect(page.locator('.game')).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await page.goto('/#/exercice');
  await expect(page.locator('.goal, .page')).not.toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(await problems(page)).toEqual([]);
});
