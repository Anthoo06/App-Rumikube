import { expect, test } from '@playwright/test';

test('aucun bouton ne cache une tuile, et l’action principale se lit en entier', async ({ page }) => {
  await page.goto('/#/gestes');
  const tiles = page.locator('.board [data-tile]');
  await expect(tiles.first()).toBeVisible();
  // Le minuscule écran et le plateau très bas sont les cas les plus serrés.
  const covered = await tiles.evaluateAll((all) => all.filter((tile) => {
    const { left, top, width, height } = tile.getBoundingClientRect();
    return document.elementFromPoint(left + width / 2, top + height / 2)?.closest('[data-tile]') !== tile;
  }).length);
  expect(covered).toBe(0);
  const card = page.getByRole('group', { name: 'Ta main' }).getByRole('button', { name: /^13 rouge/ });
  await card.press('Enter');
  await page.getByRole('button', { name: 'Poser à part' }).press('Enter');
  const play = page.getByRole('button', { name: 'Valider' });
  await expect(play).toBeVisible();
  await expect(page.getByRole('button', { name: 'Piocher' })).toHaveCount(0);
  expect(await play.evaluate((button) => button.scrollWidth - button.clientWidth)).toBeLessThanOrEqual(0);
  const [button, bar] = [(await play.boundingBox())!, (await page.locator('.actions .tools').boundingBox())!];
  expect(button.x).toBeGreaterThanOrEqual(bar.x + bar.width);
  expect(button.x + button.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});
