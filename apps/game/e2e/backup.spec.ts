import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('les parties passent d’un appareil à l’autre par un fichier', async ({ page, browser }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}'));
  await page.routeWebSocket(/mqtt/, () => {}); // aucun essai ne doit joindre les vrais relais
  await page.goto('/#/profils');
  await page.getByLabel('Ton nom').fill('Anna');
  await page.goto('/#/nouvelle-partie');
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Piocher' }).click();
  await expect(page.locator('.rack [data-tile]')).toHaveCount(15);
  // Mon tag suit mes parties.
  await page.goto('/#/amis');
  const tag = (await page.locator('p.tag').textContent())!;
  await page.goto('/#/reglages');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^rumikube-\d{4}-\d\d-\d\d\.json$/);
  await expect(page.getByRole('status').filter({ hasText: 'Sauvegarde enregistrée.' })).toBeVisible();
  const saved = await readFile(await download.path());

  const other = await (await browser.newContext()).newPage();
  await other.routeWebSocket(/mqtt/, () => {});
  await other.goto('/#/reglages');
  const pick = async (buffer: Buffer) => {
    const [chooser] = await Promise.all([other.waitForEvent('filechooser'), other.getByRole('button', { name: 'Importer' }).click()]);
    await chooser.setFiles({ name: 'sauvegarde.json', mimeType: 'application/json', buffer });
  };
  await pick(Buffer.from('{"a":1}'));
  await expect(other.getByText('Ce fichier n’est pas une sauvegarde.')).toBeVisible();
  await pick(saved);
  await expect(other.getByText('Parties ajoutées.')).toBeVisible();
  await other.goto('/#/');
  await expect(other.getByRole('link', { name: 'Profils : Anna' })).toBeVisible();
  await other.getByRole('link', { name: 'Reprendre' }).click();
  await expect(other.locator('.rack [data-tile]')).toHaveCount(15);
  await other.goto('/#/amis');
  await expect(other.locator('p.tag')).toHaveText(tag);
  await other.context().close();
});
