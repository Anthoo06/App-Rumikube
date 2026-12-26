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
    await expect(page.locator('li .avatar')).toHaveCount(bots + 1);
    await expect(page.locator('.winners .avatar').first()).toBeVisible();
    await page.getByRole('button', { name: 'Rejouer' }).click();
    await myTurn(page);
    await expect(rack(page)).toHaveCount(14);
  });
}

test('les bots posent des tuiles sur la table', async ({ page }) => {
  // Une partie sur 400 finit sans aucune tuile posée : toujours la même distribution.
  await page.addInitScript(() => { crypto.randomUUID = () => 'bots-1' as ReturnType<Crypto['randomUUID']>; });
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
  await page.getByRole('button', { name: 'Annuler mon tour' }).click();
  await expect(rack(page)).toHaveCount(14);
});

test('abandonner demande confirmation puis termine la partie', async ({ page }) => {
  await startGame(page, 2);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByRole('button', { name: 'Oui' }).click();
  await expect(page.getByRole('listitem').last()).toContainText('Toi');
});

test('le temps écoulé fait piocher et passe le tour', async ({ page }) => {
  await page.clock.install();
  await startGame(page, 1, async () => {
    await page.getByText('Options').click();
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
    await page.getByText('Options').click();
    await page.getByRole('combobox').first().selectOption('Écureuil');
  });
  await page.goto('/#/nouvelle-partie');
  await page.reload();
  await expect(page.getByRole('slider')).toHaveCount(3);
  await expect(page.getByRole('slider').first()).toHaveValue('20');
  await page.getByText('Options').click();
  await expect(page.getByRole('combobox').first()).toHaveValue('hoarder');
});

test('les tuiles sont distribuées une par une, et ma main se range pendant le tour d’un bot', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('rumikube.settings', '{"botSpeed":"slow"}');
    const dealt = new Set<Element>();
    const { animate } = Element.prototype;
    Element.prototype.animate = function (...args) {
      if (this.closest('.rack')) dealt.add(this);
      document.documentElement.dataset.dealt = String(dealt.size);
      return animate.apply(this, args);
    };
  });
  await startGame(page, 1);
  await expect(page.locator('html')).toHaveAttribute('data-dealt', '14');
  await myTurn(page);
  await page.getByRole('button', { name: 'Piocher' }).click();
  await expect(page.locator('.players [data-active]')).toHaveCount(1);
  // La tuile piochée et le rangement glissent encore un instant.
  await page.waitForFunction(() => document.querySelector('.rack')!.getAnimations({ subtree: true }).length === 0);
  const names = () => rack(page).evaluateAll((all) => all.map((tile) => (tile as HTMLElement).dataset.tile));
  const before = await names();
  const [from, to] = [(await rack(page).first().boundingBox())!, (await rack(page).nth(3).boundingBox())!];
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width * 0.9, to.y + to.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(names).not.toEqual(before);
});

test('plateau vide : rien à ranger', async ({ page }) => {
  await page.goto(`/#/position?${new URLSearchParams({ p: 'v1/-/R1.R2.R3.K9;?14/88/0/00' })}`);
  await page.getByRole('button', { name: 'Jouer' }).click();
  await myTurn(page);
  await expect(page.getByRole('button', { name: 'Ranger le plateau' })).toBeDisabled();
});
