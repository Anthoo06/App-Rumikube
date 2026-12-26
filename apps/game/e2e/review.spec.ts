import { expect, test, type Page } from '@playwright/test';

const curve = (page: Page) => page.getByRole('figure', { name: 'Tes chances de victoire' });

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => {
    localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}');
    crypto.randomUUID = () => 'conseil-10' as ReturnType<Crypto['randomUUID']>;
  });
  await page.goto('/#/nouvelle-partie');
  await page.getByRole('button', { name: 'Commencer' }).click();
  const draw = page.getByRole('button', { name: 'Piocher' });
  // Piocher alors qu'on peut ouvrir : une faute que le bilan doit voir.
  for (let i = 0; i < 14; i++) await draw.click();
  await expect(draw).toBeEnabled();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByRole('button', { name: 'Oui' }).click();
  await page.getByRole('link', { name: 'Bilan' }).click();
});

test('le bilan montre la courbe, la précision et les moments clés, qui mènent à l’analyse', async ({ page }) => {
  await expect(curve(page)).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText('Précision', { exact: true })).toBeVisible();
  const moments = page.getByRole('list', { name: 'Moments clés' }).getByRole('listitem');
  expect(await moments.count()).toBeGreaterThan(0);
  expect(await moments.count()).toBeLessThanOrEqual(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // Parcourue au clavier, la courbe change le lien.
  const slider = curve(page).getByRole('slider');
  await slider.press('Home');
  await expect(slider).toHaveAttribute('aria-valuetext', /^Tour 1, \d+ %$/);
  await slider.press('ArrowRight');
  await expect(page.getByTitle(/^Analyser le tour [2-9]$/)).toBeVisible();

  await moments.first().getByRole('link').click();
  await expect(page.getByRole('complementary', { name: 'Analyse' })).toBeVisible();
  await page.goBack();
  // Déjà calculé : il revient tout de suite.
  await expect(curve(page)).toBeVisible({ timeout: 1500 });
});

test('toucher la courbe choisit le tour le plus proche', async ({ page }) => {
  await expect(curve(page)).toBeVisible({ timeout: 25_000 });
  const plot = (await page.locator('.plot').boundingBox())!;
  await page.mouse.click(plot.x + 2, plot.y + plot.height / 2);
  await expect(curve(page).getByRole('slider')).toHaveValue('0');
  await page.mouse.click(plot.x + plot.width - 2, plot.y + plot.height / 2);
  const slider = curve(page).getByRole('slider');
  await expect(slider).toHaveValue((await slider.getAttribute('max'))!);
});

test('l’aide explique les signes, puis se ferme', async ({ page }) => {
  await page.getByRole('button', { name: 'Aide' }).click();
  await expect(page.getByRole('dialog')).toContainText('Gaffe');
  await page.getByRole('button', { name: 'Compris' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('mes erreurs de la partie deviennent des exercices', async ({ page }) => {
  await expect(curve(page)).toBeVisible({ timeout: 25_000 });
  await page.getByRole('link', { name: 'Rejouer mes erreurs' }).click();
  await expect(page.getByText(/^1\/\d+$/)).toBeVisible();
  await page.getByRole('group', { name: 'Réponses' }).getByRole('button').first().click();
  await expect(page.getByRole('status', { name: 'Résultat' })).toContainText(/Réussi|Raté/);
});
