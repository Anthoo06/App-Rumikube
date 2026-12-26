import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import type { Puzzle } from '@rumikube/bridge';

const pack: Puzzle[] = JSON.parse(readFileSync(fileURLToPath(new URL('../../../packages/bridge/src/puzzles.json', import.meta.url)), 'utf8'));
const verdict = (page: Page) => page.getByRole('status', { name: 'Résultat' });
const answers = (page: Page) => page.getByRole('group', { name: 'Réponses' }).getByRole('button');
const next = (page: Page) => page.getByRole('button', { name: 'Suivant' });
const progress = (page: Page) => page.getByRole('img', { name: /^Étape \d+ sur \d+$/ });

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => { Math.random = () => 0; });
});

test('poser son premier groupe, puis passer à l’étape suivante', async ({ page }) => {
  await page.goto('/#/entrainement');
  await page.getByRole('link', { name: 'Leçons' }).click();
  await expect(page.getByRole('list', { name: 'Leçons' }).getByRole('link')).toHaveCount(6);
  await page.getByRole('link', { name: 'Les bases' }).click();
  await expect(progress(page)).toHaveAccessibleName('Étape 1 sur 13');
  const hand = page.getByRole('group', { name: 'Ta main' });
  for (const name of ['7 noir', '7 rouge', '7 bleu']) await hand.getByRole('button', { name }).click();
  await page.getByRole('button', { name: 'Poser à part' }).press('Enter');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(verdict(page)).toContainText('Réussi');
  await next(page).click();
  await expect(progress(page)).toHaveAccessibleName('Étape 2 sur 13');
});

test('la solution se montre, puis on réessaie avant de continuer', async ({ page }) => {
  await page.goto('/#/lecon?id=moves');
  await page.getByRole('button', { name: 'Solution' }).click();
  await expect(page.getByRole('group', { name: 'Ta main' }).getByRole('button')).toHaveCount(0);
  await expect(next(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByRole('group', { name: 'Ta main' }).getByRole('button')).toHaveCount(2);
  await expect(progress(page)).toHaveAccessibleName('Étape 1 sur 9');
});

test('une leçon finie est cochée, et mène à la suivante', async ({ page }) => {
  await page.goto('/#/lecon?id=reading');
  const right = ['5 rouge', '6 noir', '7 bleu'];
  const rightOf = new Map(pack.map((puzzle) => [puzzle.id, puzzle.goal.type === 'choice' ? puzzle.goal.accepted[0]! : 0]));
  for (let step = 1; step <= 8; step++) {
    await expect(progress(page)).toHaveAccessibleName(`Étape ${step} sur 8`);
    if (step <= 3) await answers(page).filter({ has: page.getByRole('img', { name: right[step - 1]! }) }).click();
    else {
      const more = page.getByRole('button', { name: 'Continuer' });
      while (await more.isVisible()) await more.click();
      await answers(page).nth(rightOf.get((await page.locator('[data-puzzle]').getAttribute('data-puzzle'))!)!).click();
    }
    await expect(verdict(page)).toContainText('Réussi');
    await next(page).click();
  }
  await expect(page.getByRole('heading', { name: 'Leçon terminée' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Leçon suivante' })).toBeVisible();
  await page.getByRole('link', { name: 'Leçons' }).click();
  await expect(page.getByRole('link', { name: /Compter ?, terminée$/ })).toBeVisible();
});

test('chaque leçon tient à l’écran', async ({ page }) => {
  for (const id of ['basics', 'moves', 'advanced', 'strategy', 'reading', 'endgame']) {
    await page.goto(`/#/lecon?id=${id}`);
    await expect(page.locator('.goal b')).toBeVisible();
    expect(await page.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth, document.documentElement.scrollHeight - innerHeight]), id).toEqual([0, 0]);
    expect(await page.locator('.goal').evaluate((goal) => goal.scrollWidth - goal.clientWidth), id).toBeLessThanOrEqual(0);
  }
});
