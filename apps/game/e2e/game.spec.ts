import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => {
    if (!localStorage.getItem('rumikube.settings')) localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}');
  });
});

const rack = (page: Page) => page.getByRole('group', { name: 'Ta main' }).getByRole('button');

async function startGame(page: Page, bots: number, choose?: () => Promise<void>) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Jouer' }).click();
  await page.getByRole('group', { name: 'Adversaires', exact: true }).getByRole('radio', { name: String(bots) }).check();
  await choose?.();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByRole('heading', { name: 'Table de jeu' })).toBeAttached();
}
const myTurn = (page: Page) => expect(page.getByRole('button', { name: /^(Piocher|Passer)$/ })).toBeEnabled();

for (const bots of [1, 2, 3]) {
  test(`une partie complète contre ${bots} bot(s)`, async ({ page }) => {
    test.setTimeout(90_000);
    await startGame(page, bots);
    await myTurn(page);
    await expect(rack(page)).toHaveCount(14);
    const over = page.getByRole('heading', { name: /gagne|partagée/ });
    // Je pioche puis je passe jusqu'à la fin.
    await page.evaluate(async () => {
      for (let i = 0; i < 20_000 && !document.querySelector('.game-over'); i++) {
        document.querySelector<HTMLButtonElement>('.draw:enabled')?.click();
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    });
    await expect(over).toBeVisible();
    await expect(over).toBeFocused();
    await expect(page.getByRole('listitem')).toHaveCount(bots + 1);
    await page.getByRole('button', { name: 'Rejouer' }).click();
    await myTurn(page);
    await expect(rack(page)).toHaveCount(14);
  });
}

test('les bots posent des tuiles sur la table', async ({ page }) => {
  await startGame(page, 3);
  const played = page.getByRole('group', { name: 'Table', exact: true }).getByRole('button');
  await expect(async () => {
    await page.locator('.draw:enabled').click({ timeout: 500 });
    expect(await played.count()).toBeGreaterThanOrEqual(3);
  }).toPass({ intervals: [50], timeout: 15_000 });
});

test('annuler mon dernier tour me rend ma main', async ({ page }) => {
  await startGame(page, 1);
  await myTurn(page);
  await page.getByRole('button', { name: 'Piocher' }).click();
  await expect(rack(page)).toHaveCount(15);
  await myTurn(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: /Annuler mon dernier tour/ }).click();
  await expect(rack(page)).toHaveCount(14);
});

test('abandonner demande confirmation puis termine la partie', async ({ page }) => {
  await startGame(page, 2);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByRole('button', { name: 'Oui, abandonner' }).click();
  await expect(page.getByText('Tu as abandonné.')).toBeVisible();
  await expect(page.getByRole('listitem').last()).toContainText('Toi');
});

test('le temps écoulé fait piocher et passe le tour', async ({ page }) => {
  await page.clock.install();
  await startGame(page, 1, async () => {
    await page.getByText('Règles').click();
    await page.getByRole('radio', { name: /30\ss/ }).check();
  });
  await page.clock.runFor(1000);
  await expect(page.getByRole('timer')).toBeVisible();
  await expect(rack(page)).toHaveCount(14);
  await page.clock.runFor(31_000);
  await expect(rack(page)).toHaveCount(15);
});

test('la main se range pendant le tour des autres, mais rien ne se pose', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"slow"}'));
  await startGame(page, 1);
  const draw = page.getByRole('button', { name: 'Piocher' });
  await expect(draw).toBeEnabled({ timeout: 10_000 });
  await draw.click();
  await expect(page.getByRole('status')).toContainText('réfléchit');
  await rack(page).first().click();
  await expect(rack(page).first()).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Trier par nombre' }).click();
  await expect(page.getByRole('button', { name: 'Trier par couleur' })).toBeVisible();
});

test('les choix de la nouvelle partie sont retenus', async ({ page }) => {
  await startGame(page, 3, async () => {
    await page.getByRole('slider').first().fill('20');
    await page.getByLabel('Caractère').first().selectOption('Écureuil');
  });
  await page.goto('/#/nouvelle-partie');
  await page.reload();
  await expect(page.getByRole('slider')).toHaveCount(3);
  await expect(page.getByRole('slider').first()).toHaveValue('20');
  await expect(page.getByLabel('Caractère').first()).toHaveValue('hoarder');
});
