import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}'));
});

const tiles = (page: Page) => page.locator('.rack [data-tile]').evaluateAll((all) => all.map((tile) => tile.getAttribute('data-tile')!).sort());
const draw = (page: Page) => page.getByRole('button', { name: 'Piocher' });
const isTooWide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
async function resign(page: Page) {
  await draw(page).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('button', { name: 'Annuler' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByRole('button', { name: 'Oui' }).click();
}

test('tous les modes s’ouvrent depuis l’accueil, sans déborder', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Modes' }).click();
  for (const name of [/^Ascension/, /^Tournoi/, /^En ligne/, /^À plusieurs/, /^Regarder/]) {
    await page.getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    expect(await isTooWide(page)).toBe(false);
    await page.getByRole('link', { name: 'Modes' }).click();
  }
  expect(await isTooWide(page)).toBe(false);
});

test('ascension : une défaite compte dans la série', async ({ page }) => {
  await page.goto('/#/ascension');
  await page.getByRole('button', { name: 'Jouer' }).click();
  await expect(page.getByRole('button', { name: 'Conseil' })).toHaveCount(0);
  await resign(page);
  await page.getByRole('link', { name: 'Continuer' }).click();
  await expect(page.getByRole('img', { name: 'Gagnées : 0, perdues : 1' })).toBeVisible();
});

test('tournoi : éliminé au premier tour, le tableau se termine et un autre commence', async ({ page }) => {
  await page.goto('/#/tournoi');
  const winner = page.getByRole('list', { name: 'Vainqueur' }).getByRole('listitem');
  await expect(winner).toHaveCount(0);
  const rival = (await page.getByRole('list', { name: 'Quarts de finale' }).getByRole('listitem').nth(1).textContent())!.trim();
  await page.getByRole('button', { name: 'Jouer' }).click();
  await expect(page.locator('.players .who')).toHaveText(rival);
  await page.goto('/#/tournoi');
  await page.getByRole('link', { name: 'Reprendre' }).click();
  await resign(page);
  await page.getByRole('link', { name: 'Continuer' }).click();
  await expect(winner).toHaveCount(1);
  await expect(winner).not.toHaveText('Toi');
  await page.getByRole('button', { name: 'Nouveau tournoi' }).click();
  await expect(winner).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Jouer' })).toBeVisible();
});

test('tournoi à seize : les huitièmes tiennent à l’écran, puis viennent les quarts', async ({ page }) => {
  await page.goto('/#/tournoi');
  await page.getByRole('radio', { name: '16' }).check();
  await expect(page.getByRole('list', { name: 'Huitièmes de finale' }).getByRole('listitem')).toHaveCount(16);
  expect(await isTooWide(page)).toBe(false);
  await page.getByRole('button', { name: 'Jouer' }).click();
  await resign(page);
  await page.getByRole('link', { name: 'Continuer' }).click();
  await expect(page.getByRole('list', { name: 'Quarts de finale' }).getByRole('listitem')).toHaveCount(8);
  await expect(page.getByRole('list', { name: 'Vainqueur' }).getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('radio', { name: '16' })).toHaveCount(0);
});

test('à plusieurs : la main reste cachée pendant le passage', async ({ page }) => {
  await page.goto('/#/nouvelle-partie?mode=plusieurs');
  await page.getByRole('radio', { name: '3' }).check();
  await page.getByRole('textbox', { name: 'Joueur 1' }).fill('Ana');
  await page.getByRole('textbox', { name: 'Joueur 2' }).fill('Tom');
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByRole('button', { name: 'C’est moi' })).toBeVisible();
  const names = ['Ana', 'Tom', 'Joueur 3'];
  const first = names.indexOf((await page.getByRole('heading', { level: 1 }).textContent())!);
  const hands: string[][] = [];
  for (let turn = 0; turn < 4; turn++) {
    const name = names[(first + turn) % 3]!;
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.locator('[data-tile]')).toHaveCount(0);
    await page.getByRole('button', { name: 'C’est moi' }).click();
    await expect(draw(page)).toBeEnabled();
    hands.push(await tiles(page));
    await draw(page).click();
    // On voit sa pioche avant de passer l'appareil.
    await expect(page.locator('.rack [data-mark="drawn"]')).toHaveCount(1);
    await page.getByRole('button', { name: `Passer à ${names[(first + turn + 1) % 3]}` }).click();
  }
  expect(hands[1]).not.toEqual(hands[0]);
  expect(hands[3]).toEqual(expect.arrayContaining(hands[0]!));
  expect(hands[3]).toHaveLength(15);
  // Après une fermeture, la main reste cachée.
  await page.reload();
  await expect(page.getByRole('button', { name: 'C’est moi' })).toBeVisible();
  await expect(page.locator('[data-tile]')).toHaveCount(0);
  // Rien dans mon historique.
  await page.goto('/#/historique');
  await expect(page.getByText('Aucune partie')).toBeVisible();
});

test('regarder : les bots jouent seuls, en pause ils s’arrêtent', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"fast"}'));
  await page.goto('/#/nouvelle-partie?mode=regarder');
  await page.getByRole('button', { name: 'Commencer' }).click();
  const pool = page.locator('.pool');
  await expect(page.locator('.rack [data-tile]').first()).toBeVisible();
  const before = await pool.textContent();
  await expect(pool).not.toHaveText(before!);
  await page.getByRole('button', { name: 'Pause' }).click();
  const paused = await pool.textContent();
  await page.waitForTimeout(1500);
  await expect(pool).toHaveText(paused!);
  await page.getByRole('button', { name: 'Cacher les mains' }).click();
  await expect(page.locator('.rack [data-tile]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Lecture' }).click();
  await expect(pool).not.toHaveText(paused!);
});

test('bac à sable : on pioche autant qu’on veut, et on change de tuiles', async ({ page }) => {
  await page.goto('/#/bac-a-sable');
  await expect(page.locator('.rack [data-tile]')).toHaveCount(14);
  await draw(page).click();
  await draw(page).click();
  await expect(page.locator('.rack [data-tile]')).toHaveCount(16);
  await page.getByRole('button', { name: 'Autres tuiles' }).click();
  await expect(page.locator('.rack [data-tile]')).toHaveCount(14);
});

test('partie guidée : le coup que je viens de jouer est noté', async ({ page }) => {
  await page.goto('/#/nouvelle-partie');
  await page.getByText('Options').click();
  await page.getByRole('group', { name: 'Partie guidée' }).getByRole('radio', { name: 'Oui' }).check();
  await expect(page.getByText('Partie non classée')).toBeVisible();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await draw(page).click();
  const verdict = page.locator('button.verdict');
  await expect(verdict).toBeVisible({ timeout: 20_000 });
  await verdict.click();
  await expect(page.locator('dialog.verdict-card')).toBeVisible();
  await page.locator('dialog.verdict-card').getByRole('button', { name: 'Reprendre' }).first().click();
  await expect(page.locator('dialog.verdict-card')).toBeHidden();
});
