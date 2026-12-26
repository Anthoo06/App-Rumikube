import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}'));
});

const editor = (text: string) => `/#/position?${new URLSearchParams({ p: text })}`;
const notation = (page: Page) => page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('p'));
const add = async (page: Page, ...tiles: string[]) => { for (const tile of tiles) await page.getByRole('button', { name: `Ajouter ${tile}`, exact: true }).click(); };
const READY = 'v1/K7.B7.O7/R1.R2.R3.K9;?14/85/0/11';

test('composer, corriger, puis analyser', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Modes' }).click();
  await page.getByRole('link', { name: 'Position' }).click();
  await expect(page.getByRole('status')).toHaveText('Remplis ta main');
  await add(page, '7 noir', '7 bleu', '7 orange', '4 rouge');
  await expect(page.getByRole('group', { name: /^Combinaison/ })).toHaveCount(2);
  await expect(page.getByRole('status')).toHaveText('Corrige les combinaisons');

  await page.getByRole('group', { name: 'Combinaison 2' }).getByRole('button').click();
  await expect(page.getByRole('group', { name: /^Combinaison/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Ta main' }).click();
  await add(page, '1 rouge', '2 rouge', '3 rouge', '9 noir');
  await page.getByRole('button', { name: 'Léo : une tuile de moins' }).click();
  expect(await notation(page)).toBe('v1/K7.B7.O7/R1.R2.R3.K9;?13/86/0/11');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await page.getByRole('link', { name: 'Analyser' }).click();
  await expect(page.getByRole('list', { name: 'Meilleurs coups' }).locator('> li').first()).toBeVisible();
  await expect(page.getByRole('slider')).toHaveCount(0);
  await page.getByRole('link', { name: 'Position' }).click();
  await expect(page.getByRole('button', { name: 'Ta main' })).toContainText('4');
});

test('un exemplaire de trop est impossible, et un toucher choisit avant de retirer', async ({ page }) => {
  await page.goto(editor('v1/K7.B7.O7,K7.R7.O7/R1;?14/85/0/11'));
  await expect(page.getByRole('button', { name: 'Ajouter 7 noir' })).toBeDisabled();
  const first = page.getByRole('group', { name: 'Combinaison 1' });
  await first.getByRole('button', { name: '7 bleu' }).click();
  await expect(first.getByRole('button')).toHaveCount(3);
  await first.getByRole('button', { name: '7 noir' }).click();
  await expect(first.getByRole('button')).toHaveCount(2);
  await add(page, 'Joker');
  await expect(first.getByRole('button')).toHaveCount(3);
});

test('partager : le lien et le texte collé rouvrent la même position', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(editor(READY));
  await page.getByRole('button', { name: 'Partager' }).click();
  await expect(page.getByRole('img', { name: 'QR code de la position' })).toBeVisible();
  await page.getByRole('button', { name: 'Copier' }).click();
  await expect(page.getByRole('button', { name: 'Copié' })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const other = await context.newPage();
  await other.goto(link);
  await expect(other.getByRole('button', { name: 'Ta main' })).toContainText('4');
  expect(await notation(other)).toBe(READY);

  const field = page.getByRole('textbox', { name: 'Coller une position' });
  await field.fill('n’importe quoi');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await field.fill('v1/-/J;K1/0/1/11');
  await expect(field).toBeHidden();
  expect(await notation(page)).toBe('v1/-/J;K1/0/1/11');
  await expect(page.getByRole('button', { name: 'Ouvert : Léo' })).toBeVisible();
});

test('jouer depuis la position', async ({ page }) => {
  await page.goto(editor(READY));
  await page.getByRole('button', { name: 'Jouer', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Ta main' }).getByRole('button')).toHaveCount(4);
  await expect(page.getByRole('group', { name: 'Table', exact: true }).locator('[data-tile]')).toHaveCount(3);
  await page.getByRole('button', { name: 'Piocher' }).click();
  await expect(page.getByRole('group', { name: 'Ta main' }).getByRole('button')).toHaveCount(5);
  await page.reload();
  await expect(page.getByRole('group', { name: 'Ta main' }).getByRole('button').nth(4)).toBeVisible();
});

test('tout effacer s’annule avec le bouton retour ; un texte abîmé se dit', async ({ page }) => {
  await page.goto(editor(READY));
  await page.getByRole('link', { name: 'Tout effacer' }).click();
  await expect(page.getByRole('button', { name: 'Ta main' })).toContainText('0');
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Ta main' })).toContainText('4');
  await page.goto(editor('v1/K14'));
  await expect(page.getByRole('alert')).toHaveText('Position illisible');
});

test('une table pleine repousse les mains au lieu de passer dessous', async ({ page }) => {
  await page.goto(editor('v1/K3.K4.K5.K6,B7.R7.O7,R9.R10.J.R12,O1.B1.K1,O4.O5.O6.O7.O8.O9/K9.K10.R2.R5.B8.B8.O13.J.O4.R11;?9;?14;?14/40/0/1101'));
  const boxes = await page.locator('.work').evaluate((work) => [...work.querySelectorAll('.set, .slot, .hands > li, .rules')].map((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { left, right, top, bottom };
  }));
  expect(boxes).toHaveLength(5 + 1 + 4 + 1);
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
    expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
  }
});
