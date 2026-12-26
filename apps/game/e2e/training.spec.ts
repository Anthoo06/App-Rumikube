import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import type { Puzzle, PuzzleKind } from '@rumikube/bridge';
import { pickPuzzle, type Past } from '../src/training/adapt';
import { KINDS } from '../src/training/training';

const pack: Puzzle[] = JSON.parse(readFileSync(fileURLToPath(new URL('../../../packages/bridge/src/puzzles.json', import.meta.url)), 'utf8'));
/** L'exercice proposé à un nouveau joueur, le hasard étant fixé. */
const firstOf = (kind: PuzzleKind) => pickPuzzle(pack, { rating: 1000, past: [], now: 0, kind }, () => 0);
const verdict = (page: Page) => page.getByRole('status', { name: 'Résultat' });
const next = (page: Page) => page.getByRole('button', { name: 'Suivant' });

const choices = (page: Page) => page.getByRole('group', { name: 'Réponses' }).getByRole('button');
async function answer(page: Page, puzzle: Puzzle, right: boolean) {
  const { goal } = puzzle;
  if (goal.type !== 'choice') throw new Error('question à choix attendue');
  const index = goal.choices.findIndex((_, i) => goal.accepted.includes(i) === right);
  await choices(page).nth(index).click();
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => {
    localStorage.setItem('rumikube.settings', '{"botSpeed":"instant"}');
    Math.random = () => 0;
  });
});

test('de l’accueil à un exercice réussi, qui fait monter le niveau', async ({ page }) => {
  await page.goto('/');
  // Tout le menu se voit sans défiler.
  for (const link of await page.locator('.home nav a').all()) await expect(link).toBeInViewport({ ratio: 0.99 });
  // Aucun mot coupé en deux.
  const heights = await page.locator('.home .link').evaluateAll((links) => links.map((link) => link.scrollHeight));
  expect(new Set(heights).size).toBe(1);
  await page.getByRole('link', { name: 'S’entraîner' }).click();
  await expect(page.getByLabel('Ton niveau')).toHaveText('1000');
  await page.getByRole('link', { name: 'Valide ou non' }).click();
  await answer(page, firstOf('valid-set'), true);
  await expect(verdict(page)).toContainText('Réussi');
  await expect(verdict(page)).toContainText(/\+\d/);
  await next(page).click();
  await expect(verdict(page)).toBeHidden();
  await page.getByRole('link', { name: 'S’entraîner' }).click();
  expect(Number(await page.getByLabel('Ton niveau').textContent())).toBeGreaterThan(1000);
});

for (const kind of ['odds', 'memory', 'best-move'] as const) {
  test(`question à choix : ${kind}`, async ({ page }) => {
    await page.goto(`/#/exercice?type=${kind}`);
    const more = page.getByRole('button', { name: 'Continuer' });
    if (kind === 'memory') {
      await expect(more).toBeVisible();
      await expect(choices(page)).toHaveCount(0);
      while (await more.isVisible()) await more.click();
      // La table se cache avant la question.
      await expect(page.locator('.set')).toHaveCount(0);
    }
    await answer(page, firstOf(kind), false);
    await expect(verdict(page)).toContainText('Raté');
    await expect(verdict(page)).toContainText(/-\d/);
    await expect(page.getByRole('button', { name: /, bonne réponse$/ })).toHaveCount(1);
  });
}

test('ouvrir avec les bonnes tuiles', async ({ page }) => {
  await page.goto('/#/exercice?type=opening');
  const [move] = firstOf('opening').solution;
  if (move?.type !== 'play') throw new Error('solution attendue');
  const mine = new Set(move.tiles);
  for (const { tiles } of move.table.filter((set) => set.tiles.every((tile) => mine.has(tile)))) {
    for (const tile of tiles) await page.locator(`.rack [data-tile="${tile}"]`).click();
    const alone = page.getByRole('button', { name: 'Poser à part' });
    await alone.focus();
    await page.keyboard.press('Enter');
  }
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(verdict(page)).toContainText('Réussi');
});

for (const kind of ['opening', 'max-play', 'place-tile', 'free-joker', 'finish', 'repair'] as const) {
  test(`la solution se montre : ${kind}`, async ({ page }) => {
    await page.goto(`/#/exercice?type=${kind}`);
    await page.getByRole('button', { name: 'Solution' }).click();
    await expect(verdict(page)).toContainText('Raté');
    const [move] = firstOf(kind).solution;
    if (move?.type !== 'play') throw new Error('solution attendue');
    // Toutes les tuiles de la solution finissent sur la table, dans les mêmes combinaisons.
    const sets = move.table.map(({ tiles }) => [...tiles].sort((a, b) => a - b).join()).sort();
    await expect.poll(() => page.locator('.set').evaluateAll((all) => all.map((set) =>
      [...set.querySelectorAll<HTMLElement>('[data-tile]')].map((tile) => Number(tile.dataset.tile)).sort((a, b) => a - b).join()).sort()), { timeout: 20_000 }).toEqual(sets);
    await next(page).click();
    await expect(page.getByRole('button', { name: 'Solution' })).toBeVisible();
  });
}

test('trois aides, de la plus légère à la plus forte', async ({ page }) => {
  await page.goto('/#/exercice?type=place-tile');
  const hint = page.getByRole('button', { name: 'Indice', exact: true });
  const table = () => page.locator('.set').evaluateAll((sets) => sets.map((set) => set.textContent).join('|'));
  await expect(hint).toBeEnabled();
  // Une table chargée reste lisible, même sur un petit téléphone.
  expect((await page.locator('.set .tile').first().boundingBox())!.width).toBeGreaterThan(18);
  const before = await table();
  await hint.click();
  await expect(page.locator('.goal small')).not.toBeEmpty();
  await expect(page.locator('[data-mark="hint"]')).toHaveCount(0);
  await hint.click();
  await expect(page.locator('[data-mark="hint"]')).toHaveCount(1);
  await hint.click();
  await expect.poll(table).not.toBe(before);
  await expect(hint).toBeDisabled();
});

test('une finale se joue contre le moteur, dont on voit la main', async ({ page }) => {
  await page.goto('/#/exercice?type=endgame');
  const their = page.getByRole('group', { name: 'Main adverse' }).getByRole('img');
  await expect(their).toHaveCount((firstOf('endgame').position.racks[1] as number[]).length);
  const pass = page.getByRole('button', { name: 'Passer' });
  // Passer toujours : le moteur finit par gagner.
  await expect(async () => {
    if (await pass.isEnabled({ timeout: 100 }).catch(() => false)) await pass.click();
    await expect(verdict(page)).toContainText('Raté', { timeout: 300 });
  }).toPass({ timeout: 25_000 });
});

/** Répond au hasard à l'exercice affiché, quel que soit son type. */
async function giveUp(page: Page) {
  const more = page.getByRole('button', { name: 'Continuer' });
  const solution = page.getByRole('button', { name: 'Solution' });
  const pass = page.getByRole('button', { name: 'Passer' });
  await expect(async () => {
    if (await verdict(page).isVisible()) return;
    if (await more.isVisible()) await more.click({ timeout: 500 });
    else if (await choices(page).first().isVisible()) await choices(page).first().click({ timeout: 500 });
    else if (await solution.isEnabled({ timeout: 100 }).catch(() => false)) await solution.click({ timeout: 500 });
    else if (await pass.isEnabled({ timeout: 100 }).catch(() => false)) await pass.click({ timeout: 500 });
    await expect(verdict(page)).toBeVisible({ timeout: 200 });
  }).toPass({ timeout: 25_000 });
}

test('test de niveau : dix questions, puis mon niveau', async ({ page }) => {
  await page.goto('/#/entrainement');
  await page.getByRole('link', { name: 'Mon niveau' }).click();
  for (let index = 1; index <= 10; index++) {
    await expect(page.locator('.clock')).toHaveText(`${index}/10`);
    await giveUp(page);
    await next(page).click();
  }
  await expect(page.getByRole('heading', { name: /^Ton niveau : \d+$/ })).toBeVisible();
  await page.getByRole('link', { name: 'S’entraîner' }).last().click();
  await expect(page.getByLabel('Ton niveau')).not.toHaveText('1000');
  await expect(page.getByRole('link', { name: 'Mon niveau' })).toBeHidden();
});

test('séance du jour : on la quitte, on la reprend, elle se finit', async ({ page }) => {
  test.slow();
  await page.goto('/#/entrainement');
  const daily = page.getByRole('link', { name: 'Séance du jour' });
  await daily.click();
  for (let index = 1; index <= 10; index++) {
    await expect(page.locator('.clock')).toHaveText(`${index}/10`);
    await giveUp(page);
    if (index === 2) {
      await page.getByRole('link', { name: 'S’entraîner' }).click();
      await expect(daily).toContainText('2/10');
      await daily.click();
    } else {
      await next(page).click();
    }
  }
  await expect(page.getByRole('heading', { name: /réussi/ })).toBeVisible();
  await page.getByRole('link', { name: 'S’entraîner' }).last().click();
  await expect(page.getByText('Séance du jour finie')).toBeVisible();
  await expect(daily).toBeHidden();
});

test('la survie s’arrête à la troisième erreur', async ({ page }) => {
  await page.goto('/#/exercice?type=valid-set&mode=survival');
  const seen: Past[] = [];
  for (let error = 1; error <= 3; error++) {
    await expect(page.getByRole('img', { name: `Vies : ${4 - error}` })).toBeVisible();
    const puzzle = pickPuzzle(pack, { rating: 1000, past: [...seen].reverse(), now: 0, kind: 'valid-set' }, () => 0);
    seen.push({ puzzleId: puzzle.id, kind: puzzle.kind, themes: puzzle.themes, correct: false, hints: 0, mode: 'survival', at: 0 });
    await answer(page, puzzle, false);
    await next(page).click();
  }
  await expect(page.getByRole('heading', { name: '0', exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Rejouer' }).click();
  await expect(page.getByRole('img', { name: 'Vies : 3' })).toBeVisible();
});

test('la course enchaîne seule et s’arrête à la fin du temps', async ({ page }) => {
  await page.clock.install();
  await page.goto('/#/exercice?type=valid-set&mode=race');
  await expect(page.getByRole('timer')).toHaveText('3:00');
  await answer(page, firstOf('valid-set'), true);
  await expect(verdict(page)).toBeVisible();
  await page.clock.runFor(1500);
  await expect(verdict(page)).toBeHidden();
  await page.clock.runFor(180_000);
  await expect(page.getByRole('heading', { name: '1 réussi' })).toBeVisible();
});

test('chaque type d’exercice tient à l’écran', async ({ page }) => {
  await page.goto('/#/entrainement');
  await expect(page.getByRole('list', { name: 'Exercices' }).getByRole('link')).toHaveCount(KINDS.length + 1); // et « Un peu de tout »
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  for (const kind of KINDS) {
    await page.goto(`/#/exercice?type=${kind}`);
    await expect(page.locator('.goal')).toBeVisible();
    expect(await page.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth, document.documentElement.scrollHeight - innerHeight]), kind).toEqual([0, 0]);
    // Rien d'important ne sort de l'écran.
    for (const button of await page.locator('.answer button, .actions button:visible').all()) await expect(button).toBeInViewport({ ratio: 0.99 });
  }
});
