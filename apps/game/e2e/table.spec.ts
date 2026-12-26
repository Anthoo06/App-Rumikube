import { expect, test, type Locator, type Page } from '@playwright/test';

interface Point { x: number; y: number }

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.goto('/#/gestes');
  await expect(page.getByRole('group', { name: 'Table', exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
});

const board = (page: Page) => page.getByRole('group', { name: 'Table', exact: true });
const rack = (page: Page) => page.getByRole('group', { name: 'Ta main' });
/** Identifiants : 2 × (couleur × 13 + nombre − 1) + exemplaire. */
const tile = (page: Page, name: string): Locator => {
  const id = name === 'J' ? 104 : ('KRBO'.indexOf(name[0]!) * 13 + Number.parseInt(name.slice(1), 10) - 1) * 2 + (name.endsWith("'") ? 1 : 0);
  return page.locator(`.board [data-tile="${id}"], .rack [data-tile="${id}"]`);
};

/** La table telle qu'on la voit : « R3 R4 ». */
const sets = (page: Page) => page.locator('.board [data-set]').evaluateAll((all) => all.map((set) =>
  [...set.querySelectorAll<HTMLElement>('[data-tile]')].map((t) => {
    const id = Number(t.dataset.tile);
    return id >= 104 ? 'J' : 'KRBO'[Math.floor(id / 26)] + String((Math.floor(id / 2) % 13) + 1) + (id % 2 ? "'" : '');
  }).join(' ')));

const middle = async (locator: Locator): Promise<Point> => {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Tire avec le doigt sur téléphone, avec la souris sur PC. `via` fixe le sens du début du geste. */
async function pull(page: Page, from: Locator, via: Point, to: Point, end: 'drop' | 'keep' = 'drop') {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const start = await middle(from);
  const touch = test.info().project.name !== 'pc';
  // Au doigt, les tuiles tenues sont affichées plus haut que le doigt.
  const lift = touch ? (await from.boundingBox())!.height * 0.7 : 0;
  const path = [start, { x: start.x + via.x, y: start.y + via.y }, { x: (start.x + to.x) / 2, y: (start.y + to.y) / 2 }, { x: to.x, y: to.y + lift }];
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [path[0]!] });
    for (const point of path.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
    if (end === 'drop') await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(path[0]!.x, path[0]!.y);
    await page.mouse.down();
    for (const point of path.slice(1)) await page.mouse.move(point.x, point.y);
    if (end === 'drop') await page.mouse.up();
  }
}
const UP = { x: 0, y: -12 };
const RIGHT = { x: 12, y: 0 };
const LEFT = { x: -12, y: 0 };

/** Un endroit libre, sous toutes les combinaisons. */
const emptySpot = async (page: Page): Promise<Point> => {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const area = (await board(page).boundingBox())!;
  const bottoms = await page.locator('.board [data-set]').evaluateAll((all) => all.map((set) => set.getBoundingClientRect().bottom));
  return { x: area.x + area.width / 2, y: Math.min(area.y + area.height - 12, Math.max(...bottoms) + 60) };
};
/** Au bord droit d'une tuile, là où l'aimant attire. */
const beside = async (locator: Locator): Promise<Point> => {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width + 10, y: box.y + box.height / 2 };
};

test('tirer R5 vers le haut la sépare et coupe la suite', async ({ page }) => {
  await pull(page, tile(page, 'R5'), UP, await emptySpot(page));
  expect(await sets(page)).toEqual(expect.arrayContaining(['R3 R4', 'R6 R7', 'R5']));
});

test('tirer R5 vers la droite coupe la suite en deux', async ({ page }) => {
  await pull(page, tile(page, 'R5'), RIGHT, await emptySpot(page));
  expect(await sets(page)).toEqual(expect.arrayContaining(['R3 R4', 'R5 R6 R7']));
});

test('tirer R5 vers la gauche emporte le début', async ({ page }) => {
  await pull(page, tile(page, 'R5'), LEFT, await emptySpot(page));
  expect(await sets(page)).toEqual(expect.arrayContaining(['R3 R4 R5', 'R6 R7']));
});

test('l’aimant se montre, puis colle la tuile au groupe', async ({ page }) => {
  await pull(page, tile(page, 'R9'), UP, await beside(tile(page, 'O9')), 'keep');
  await expect(page.locator('.magnet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.magnet')).toHaveCount(0);
  expect(await sets(page)).toContain('K9 B9 O9');
});

test('coller un second R5 fait deux suites', async ({ page }) => {
  await pull(page, tile(page, "R5'"), UP, await middle(tile(page, 'R5')));
  const now = await sets(page);
  expect(now.slice(0, 2).map((set) => set.replaceAll("'", ''))).toEqual(['R3 R4 R5', 'R5 R6 R7']);
});

test('une tuile posée revient en main, une tuile de la table non', async ({ page }) => {
  await pull(page, tile(page, 'O1'), UP, await emptySpot(page));
  expect(await sets(page)).toContain('O1');
  await pull(page, tile(page, 'O1'), UP, await middle(rack(page)));
  expect(await sets(page)).not.toContain('O1');
  await pull(page, tile(page, 'B4'), UP, await middle(rack(page)));
  expect(await sets(page)).toContain('B1 B2 B3 B4');
  await expect(page.getByRole('status')).toContainText('ne peut pas revenir en main');
});

test('un tour complet sans aucun bouton de manipulation', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Valider' })).toBeDisabled();
  // B7, B8 et le joker : touchés, puis tirés ensemble.
  for (const name of ['B7', 'B8', 'J']) await tile(page, name).click();
  await pull(page, tile(page, 'B8'), UP, await emptySpot(page));
  expect(await sets(page)).toContain('B7 B8 J');
  // R9 rejoint le groupe de 9.
  await pull(page, tile(page, 'R9'), UP, await beside(tile(page, 'O9')));
  expect((await sets(page)).some((set) => set.split(' ').sort().join(' ') === 'B9 K9 O9 R9')).toBe(true);
  await expect(page.getByRole('status')).toHaveText('Tout est bon, tu peux valider.');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(rack(page).getByRole('button')).toHaveCount(10);
  await expect(page.getByRole('button', { name: 'Annuler' })).toBeDisabled();
});

test('un tour complet au clavier', async ({ page }) => {
  await tile(page, 'R9').focus();
  await page.keyboard.press('Enter');
  await tile(page, 'O9').focus();
  await page.keyboard.press('Enter');
  expect((await sets(page)).some((set) => set.includes('R9'))).toBe(true);
  await expect(tile(page, 'R9')).toBeFocused();
  await page.keyboard.press('Control+z');
  expect((await sets(page)).some((set) => set.includes('R9'))).toBe(false);
  await page.keyboard.press('Control+Shift+z');

  // Seule façon de créer une combinaison sans pointeur : ce bouton n'apparaît qu'au clavier.
  await tile(page, 'O1').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Poser à part' }).focus();
  await page.keyboard.press('Enter');
  expect(await sets(page)).toContain('O1');
  await expect(page.getByRole('status')).toContainText(/à corriger\s: 1/);
  await page.keyboard.press('Control+z');

  await page.getByRole('button', { name: 'Valider' }).focus();
  await page.keyboard.press('Enter');
  await expect(rack(page).getByRole('button')).toHaveCount(13);
});

test('toucher une tuile puis la destination', async ({ page }) => {
  await tile(page, 'R9').click();
  await tile(page, 'O9').click();
  expect((await sets(page)).some((set) => set.includes('R9'))).toBe(true);
});

test('aucune tuile perdue, aucune page qui défile', async ({ page }) => {
  const count = () => page.locator('.board [data-tile], .rack [data-tile]').count();
  const before = await count();
  await pull(page, tile(page, 'R5'), RIGHT, await emptySpot(page));
  await pull(page, tile(page, 'K1'), UP, { x: 5, y: 3 }); // lâchée hors de la table
  await pull(page, tile(page, 'J'), UP, await beside(tile(page, 'B4')));
  await page.getByRole('button', { name: 'Trier par nombre' }).click();
  expect(await count()).toBe(before);
  await page.getByRole('button', { name: 'Réinitialiser' }).click();
  expect(await sets(page)).toContain('R3 R4 R5 R6 R7');
  const overflow = await page.evaluate(() => {
    const e = document.documentElement;
    return [e.scrollWidth - innerWidth, e.scrollHeight - innerHeight];
  });
  expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
});

test('piocher ajoute une tuile et passe au tour suivant', async ({ page }) => {
  await page.getByRole('button', { name: 'Piocher' }).click();
  await expect(rack(page).getByRole('button')).toHaveCount(15);
});
