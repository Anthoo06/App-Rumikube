import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}'));
});

const rack = (page: Page) => page.getByRole('group', { name: 'Ta main' }).getByRole('button');
const draw = (page: Page) => page.getByRole('button', { name: 'Piocher' });

async function startGame(page: Page) {
  await page.goto('/#/nouvelle-partie');
  await page.getByRole('group', { name: 'Adversaires', exact: true }).getByRole('radio', { name: '1' }).check();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(draw(page)).toBeEnabled();
}
const tiles = (page: Page) => rack(page).evaluateAll((all) => all.map((tile) => tile.getAttribute('aria-label')!.replace(', piochée', '')).sort());

async function resign(page: Page) {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByRole('button', { name: 'Oui' }).click();
  await expect(page.getByRole('heading', { name: /gagne/ })).toBeVisible();
}

test('une partie se reprend après fermeture de l’application', async ({ page, context }) => {
  await startGame(page);
  for (let i = 0; i < 3; i++) {
    await draw(page).click();
    await expect(rack(page)).toHaveCount(15 + i);
    await expect(draw(page)).toBeEnabled();
  }
  const mine = await tiles(page);
  await page.close();

  const again = await context.newPage();
  await again.goto('/');
  await again.getByRole('link', { name: /Reprendre/ }).click();
  await expect(rack(again)).toHaveCount(17);
  expect(await tiles(again)).toEqual(mine);
  await expect(draw(again)).toBeEnabled();
});

test('les combinaisons retrouvent leur place après un rechargement', async ({ page }) => {
  await startGame(page);
  const sets = page.locator('.board [data-set]');
  await expect(async () => {
    await page.locator('.draw:enabled').click({ timeout: 500 });
    expect(await sets.count()).toBeGreaterThan(0);
  }).toPass({ intervals: [50], timeout: 15_000 });
  await expect(draw(page)).toBeEnabled();
  const spots = () => sets.evaluateAll((all) => all.map((set) => [set.getAttribute('data-set'), (set as HTMLElement).style.cssText]));

  const box = (await sets.first().boundingBox())!;
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + box.height / 2 + 70, { steps: 5 });
  await page.mouse.up();
  const before = await spots();
  await page.waitForTimeout(200);
  await page.reload();
  await expect(sets.first()).toBeVisible();
  expect(await spots()).toEqual(before);
});

test('recharger la page pendant une partie la garde ouverte', async ({ page }) => {
  await startGame(page);
  const mine = await tiles(page);
  await page.reload();
  await expect(rack(page)).toHaveCount(14);
  expect(await tiles(page)).toEqual(mine);
});

test('sans partie en cours, l’adresse de la partie ramène à l’accueil', async ({ page }) => {
  await page.goto('/#/partie');
  await expect(page.getByRole('heading', { name: 'Rumikube' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Reprendre/ })).toHaveCount(0);
});

test('une partie finie entre dans l’historique et peut devenir favorite', async ({ page }) => {
  await startGame(page);
  await resign(page);
  await page.getByRole('link', { name: 'Accueil' }).click();
  await expect(page.getByRole('link', { name: /Reprendre/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Historique' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('listitem')).toContainText('Perdue');
  await expect(page.getByRole('listitem')).toContainText('Léo');

  const filter = page.getByRole('group', { name: 'Afficher' });
  await filter.getByRole('radio', { name: 'Gagnées' }).check();
  await expect(page.getByText('Aucune partie ici.')).toBeVisible();
  await filter.getByRole('radio', { name: 'Toutes' }).check();
  const favorite = page.getByRole('button', { name: 'Favori' });
  await favorite.click();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true'); // affiché une fois enregistré
  await page.reload();
  await filter.getByRole('radio', { name: 'Favorites' }).check();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
});

test('commencer une autre partie abandonne la première, après l’avoir annoncé', async ({ page }) => {
  await startGame(page);
  await draw(page).click();
  await expect(draw(page)).toBeEnabled();
  await page.goto('/#/nouvelle-partie');
  await expect(page.getByText('La partie en cours sera abandonnée.')).toBeVisible();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(rack(page)).toHaveCount(14);
  await page.goto('/#/historique');
  await expect(page.getByRole('listitem')).toHaveCount(1);
});

test('chaque profil a son nom, sa partie et son historique', async ({ page }) => {
  await startGame(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Profils' }).click();
  await page.getByLabel('Ton nom').fill('Anna');
  await page.getByLabel('Nouveau joueur').fill('Zoé');
  await page.getByRole('button', { name: 'Ajouter' }).click();
  const players = page.getByRole('group', { name: 'Qui joue ?' });
  // Le choix n'est coché qu'une fois enregistré : `check()` n'attend pas.
  const choose = async (name: string) => {
    await players.getByRole('radio', { name }).click();
    await expect(players.getByRole('radio', { name })).toBeChecked();
  };
  await expect(players.getByRole('radio', { name: 'Zoé' })).toBeChecked();

  await page.getByRole('link', { name: 'Accueil' }).click();
  await expect(page.getByRole('link', { name: 'Profils' })).toContainText('Zoé');
  await expect(page.getByRole('link', { name: /Reprendre/ })).toHaveCount(0);
  await startGame(page);
  await resign(page);
  await expect(page.getByRole('listitem').last()).toContainText('Zoé');

  await page.goto('/#/profils');
  await choose('Anna');
  await page.goto('/#/historique');
  await expect(page.getByText('Aucune partie ici.')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Reprendre/ })).toBeVisible();

  await page.goto('/#/profils');
  await choose('Zoé');
  await page.getByRole('button', { name: 'Supprimer ce profil' }).click();
  await page.getByRole('button', { name: 'Oui, tout effacer' }).click();
  await expect(players.getByRole('radio')).toHaveCount(1);
  await expect(players.getByRole('radio', { name: 'Anna' })).toBeChecked();
});

test('sans stockage, on joue quand même et le menu le dit', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  await startGame(page);
  await draw(page).click();
  await expect(rack(page)).toHaveCount(15);
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByText('Partie non sauvegardée')).toBeVisible();
});

test('nouveaux écrans : rien ne dépasse et tout se touche au doigt', async ({ page }) => {
  await startGame(page);
  await resign(page);
  for (const path of ['/#/historique', '/#/profils', '/']) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const small = await page.locator('a, button, label:has(input[type=radio]), input:not([type=radio])').evaluateAll((all) =>
      all.filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.outerHTML.slice(0, 80)));
    expect(small).toEqual([]);
  }
});

/** Modifie directement une ligne de la base. */
const damage = (page: Page, table: string, change: string) => page.evaluate(([name, body]) => new Promise<void>((resolve, reject) => {
  const open = indexedDB.open('rumikube');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const transaction = open.result.transaction(name!, 'readwrite');
    const cursor = transaction.objectStore(name!).openCursor();
    cursor.onsuccess = () => {
      if (!cursor.result) return;
      const row = cursor.result.value;
      new Function('row', body!)(row);
      cursor.result.update(row);
    };
    transaction.oncomplete = () => { open.result.close(); resolve(); };
  };
}), [table, change]);

test('une partie illisible est mise de côté, et l’application le dit', async ({ page }) => {
  await startGame(page);
  await page.goto('/#/');
  await damage(page, 'currentGame', "row.match.record.actions = [{ type: 'pass' }]");
  await page.reload();
  await page.getByRole('link', { name: /Reprendre/ }).click();
  await expect(page.getByRole('alert')).toContainText('illisible');
  await expect(page.getByRole('link', { name: /Reprendre/ })).toHaveCount(0);
  await startGame(page);
  await page.goto('/#/');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('un écran qui plante laisse revenir à l’accueil', async ({ page }) => {
  page.removeAllListeners('pageerror');
  await startGame(page);
  await resign(page);
  await damage(page, 'games', 'row.record.initial.seats = [null, null]');
  await page.goto('/#/historique');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Quelque chose n’a pas marché' })).toBeVisible();
  await page.getByRole('link', { name: 'Accueil' }).click();
  await expect(page.getByRole('heading', { name: 'Rumikube' })).toBeVisible();
});

test('l’avis « pas enregistré » disparaît quand l’enregistrement remarche', async ({ page }) => {
  await startGame(page);
  const notice = page.getByRole('dialog').getByRole('alert');
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => { throw new DOMException('plein', 'QuotaExceededError'); };
    Object.assign(window, { repair: () => { IDBObjectStore.prototype.put = put; } });
  });
  await draw(page).click();
  await expect(draw(page)).toBeEnabled();
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(notice).toBeVisible();
  await page.getByRole('button', { name: 'Reprendre' }).click();
  await page.evaluate(() => (window as unknown as { repair: () => void }).repair());
  await draw(page).click();
  await expect(draw(page)).toBeEnabled();
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(notice).toHaveCount(0);
});
