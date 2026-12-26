import { expect, test, type Locator, type Page } from '@playwright/test';

interface Point { x: number; y: number }

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.goto('/#/gestes');
  await expect(board(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
});

const board = (page: Page) => page.getByRole('group', { name: 'Table', exact: true });
const idOf = (name: string) => ('KRBO'.indexOf(name[0]!) * 13 + Number.parseInt(name.slice(1), 10) - 1) * 2 + (name.endsWith("'") ? 1 : 0);
const tile = (page: Page, name: string) => page.locator(`.board [data-tile="${idOf(name)}"], .rack [data-tile="${idOf(name)}"]`);
const setOf = (page: Page, name: string) => page.locator('.board [data-set]').filter({ has: page.locator(`[data-tile="${idOf(name)}"]`) });
const showAll = (page: Page) => page.getByRole('button', { name: 'Tout voir' });
const isTouch = () => test.info().project.name !== 'pc';
const still = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0);
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

/** Un geste à un ou deux doigts, ou à la souris. Chaque liste est le trajet d'un doigt. */
async function gesture(page: Page, ...paths: Point[][]) {
  await still(page);
  if (!isTouch()) {
    const [path] = paths;
    await page.mouse.move(path![0]!.x, path![0]!.y);
    await page.mouse.down();
    for (const point of path!.slice(1)) await page.mouse.move(point.x, point.y, { steps: 4 });
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, touchPoints: (Point & { id: number })[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints } as never);
  const at = (step: number, fingers = paths.length) => paths.slice(0, fingers).map((path, id) => ({ ...path[Math.min(step, path.length - 1)]!, id }));
  for (let finger = 1; finger <= paths.length; finger++) await send('touchStart', at(0, finger));
  for (let step = 1; step < Math.max(...paths.map((path) => path.length)); step++) await send('touchMove', at(step));
  await send('touchEnd', []);
}

/** Promène le plateau : à deux doigts, ou avec le bouton du milieu. */
async function pan(page: Page, from: Point, to: Point) {
  if (isTouch()) {
    const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const path = (dx: number) => [from, middle, to].map(({ x, y }) => ({ x: x + dx, y }));
    return gesture(page, path(-25), path(25));
  }
  await still(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up({ button: 'middle' });
}

/** Un point du fond, assez loin des combinaisons pour qu'une tuile posée là n'ait pas à s'écarter. */
async function emptyPoint(page: Page): Promise<Point> {
  const found = await page.evaluate(() => {
    const area = document.querySelector('.board')!;
    const { left, top, right, bottom } = area.getBoundingClientRect();
    for (let y = bottom - 52; y > top + 52; y -= 10) {
      for (let x = left + 52; x < right - 52; x += 10) {
        if ([-50, 0, 50].flatMap((dx) => [-50, 0, 50].map((dy) => [dx, dy])).every(([dx, dy]) => document.elementFromPoint(x + dx!, y + dy!) === area)) return { x, y };
      }
    }
    return null;
  });
  expect(found).not.toBeNull();
  return found!;
}
/** De combien monter pour que la première ligne sorte de l'écran. */
const untilHidden = async (page: Page) => (await boxOf(setOf(page, 'R5'))).y - (await boxOf(board(page))).y + 40;
/** Le bord gauche d'une combinaison, celui que l'on tire pour la déplacer. */
const edgeOf = async (set: Locator): Promise<Point> => {
  const box = await boxOf(set);
  return { x: box.x + box.width * 0.02 + 2, y: box.y + box.height / 2 };
};
/** Monte le plateau pour faire de la place, et rend le déplacement qui met la combinaison dessous. */
async function wayBelow(page: Page, set: Locator): Promise<Point> {
  const area = await boxOf(board(page));
  const bottomOf = async () => Math.max(...await page.locator('.board [data-set]').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().bottom)));
  const from = await emptyPoint(page);
  const extra = await bottomOf() - (area.y + area.height * 0.4);
  if (extra > 0) await pan(page, from, { x: from.x, y: from.y - extra });
  const box = await boxOf(set);
  return { x: 15, y: await bottomOf() + 12 - box.y };
}
/** Au doigt, les tuiles tenues sont plus haut que le doigt. */
const liftOf = async (page: Page) => (isTouch() ? (await boxOf(tile(page, 'R3'))).height * 0.7 : 0);
async function moveSet(page: Page, set: Locator, by: Point) {
  const from = await edgeOf(set);
  const lift = await liftOf(page);
  await gesture(page, [from, { x: from.x + by.x / 2, y: from.y + by.y / 2 + lift }, { x: from.x + by.x, y: from.y + by.y + lift }]);
}

test('une tuile lâchée dans le vide reste là où on la lâche', async ({ page }) => {
  const to = await emptyPoint(page);
  const from = await boxOf(tile(page, 'O1'));
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const lift = isTouch() ? from.height * 0.7 : 0;
  await gesture(page, [start, { x: start.x, y: start.y - 20 }, { x: to.x, y: to.y + lift }]);
  await still(page);
  const box = await boxOf(tile(page, 'O1'));
  expect(Math.abs(box.x + box.width / 2 - to.x)).toBeLessThan(3);
  expect(Math.abs(box.y + box.height / 2 - to.y)).toBeLessThan(3);
});

test('tirer le bord déplace toute la combinaison, et rien d’autre ; cela s’annule', async ({ page }) => {
  const set = setOf(page, 'K7');
  const by = await wayBelow(page, set);
  const [before, other] = [await boxOf(set), await boxOf(setOf(page, 'R5'))];
  await moveSet(page, set, by);
  await still(page);
  const after = await boxOf(set);
  expect(Math.abs(after.x - before.x - by.x)).toBeLessThan(4);
  expect(Math.abs(after.y - before.y - by.y)).toBeLessThan(4);
  expect(await boxOf(setOf(page, 'R5'))).toEqual(other);
  await expect(page.getByRole('button', { name: 'Valider' })).toHaveCount(0); // rien de posé
  await page.getByRole('button', { name: 'Annuler' }).click();
  await still(page);
  expect((await boxOf(set)).y).toBeCloseTo(before.y, 0);
});

test('une place choisie survit au tour suivant', async ({ page }) => {
  const set = setOf(page, 'K7');
  const place = () => set.evaluate((e) => (e as HTMLElement).style.cssText);
  const before = await place();
  await moveSet(page, set, await wayBelow(page, set));
  const moved = await place();
  expect(moved).not.toBe(before);
  await page.getByRole('button', { name: 'Piocher' }).click();
  await expect(page.getByRole('group', { name: 'Ta main' }).getByRole('button')).toHaveCount(15);
  expect(await place()).toBe(moved);
});

test('deux doigts ou le bouton du milieu promènent, et le petit plan ramène', async ({ page }) => {
  await expect(showAll(page)).toHaveCount(0);
  const [from, before] = [await emptyPoint(page), await boxOf(setOf(page, 'R5'))];
  const far = await untilHidden(page);
  await pan(page, from, { x: from.x + 20, y: from.y - far });
  const after = await boxOf(setOf(page, 'R5'));
  expect(after.x - before.x).toBeCloseTo(20, 0);
  expect(after.y - before.y).toBeCloseTo(-far, 0);
  await expect(showAll(page)).toBeVisible();
  await showAll(page).click();
  await still(page);
  await expect(showAll(page)).toHaveCount(0);
});

test('zoomer garde sous les doigts ce que l’on regarde', async ({ page }) => {
  const target = setOf(page, 'B1');
  const before = await boxOf(target);
  const [x, y] = [before.x + before.width / 2, before.y + before.height / 2];
  if (isTouch()) await gesture(page, [{ x: x - 20, y }, { x: x - 30, y }, { x: x - 40, y }], [{ x: x + 20, y }, { x: x + 30, y }, { x: x + 40, y }]);
  else {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -200);
    await expect.poll(async () => (await boxOf(target)).width).toBeGreaterThan(before.width * 1.2);
  }
  const after = await boxOf(target);
  expect(after.width).toBeGreaterThan(before.width * 1.2);
  expect(Math.abs(after.x + after.width / 2 - x)).toBeLessThan(6);
  expect(Math.abs(after.y + after.height / 2 - y)).toBeLessThan(6);
  await expect(tile(page, 'B1')).toHaveAttribute('aria-pressed', 'false');
});

test('un deuxième doigt annule la tuile tenue et zoome', async ({ page }) => {
  test.skip(!isTouch(), 'à deux doigts');
  const box = await boxOf(tile(page, 'R5'));
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await gesture(page, [start, start, { x: start.x, y: start.y + 60 }], [{ x: start.x + 90, y: start.y }, { x: start.x + 90, y: start.y }, { x: start.x + 90, y: start.y }]);
  await expect(page.locator('.ghost')).toHaveCount(0);
  await expect(setOf(page, 'R5').getByRole('button')).toHaveCount(5);
});

test('Espace et glisser promènent, sans rien tirer ni choisir', async ({ page }) => {
  test.skip(isTouch(), 'souris');
  await tile(page, 'K1').click();
  await tile(page, 'K1').click();
  const before = await boxOf(setOf(page, 'R5'));
  await page.keyboard.down(' ');
  await gesture(page, [{ x: before.x + 80, y: before.y + 30 }, { x: before.x + 110, y: before.y + 70 }]);
  await page.keyboard.up(' ');
  const after = await boxOf(setOf(page, 'R5'));
  expect([after.x - before.x, after.y - before.y]).toEqual([expect.closeTo(30, 0), expect.closeTo(40, 0)]);
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);
});

/** Un tour complet autour de combinaisons. */
async function circle(page: Page, ...sets: Locator[]) {
  const boxes = await Promise.all(sets.map(boxOf));
  const m = isTouch() ? 13 : 5;
  const [left, top] = [Math.min(...boxes.map((b) => b.x)) - m, Math.min(...boxes.map((b) => b.y)) - m];
  const [right, bottom] = [Math.max(...boxes.map((b) => b.x + b.width)) + m, Math.max(...boxes.map((b) => b.y + b.height)) + m];
  await gesture(page, [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }]);
}
const chosen = (page: Page) => page.locator('.board [aria-pressed="true"]');

test('un lasso choisit une combinaison isolée ; toucher le fond annule', async ({ page }) => {
  const set = setOf(page, 'K7');
  await moveSet(page, set, await wayBelow(page, set));
  await still(page);
  await moveSet(page, set, { x: 0, y: 30 });
  await still(page);
  await circle(page, set);
  await expect(chosen(page)).toHaveCount(3);
  const { x, y } = await emptyPoint(page);
  if (isTouch()) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(chosen(page)).toHaveCount(0);
});

test('plusieurs combinaisons entourées se déplacent ensemble, sans se mélanger', async ({ page }) => {
  test.skip(test.info().project.name === 'petit', 'pas assez de place pour entourer');
  // Un peu d'air autour du plateau, puis tout entourer.
  if (!isTouch()) {
    const area = await boxOf(board(page));
    await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
    await page.mouse.wheel(0, 200);
  } else {
    const { x, y } = await emptyPoint(page);
    await gesture(page, [{ x: x - 60, y }, { x: x - 45, y }, { x: x - 35, y }], [{ x: x + 60, y }, { x: x + 45, y }, { x: x + 35, y }]);
  }
  const all = page.locator('.board [data-set]');
  const spots = () => all.evaluateAll((sets) => sets.map((set) => [Number.parseFloat((set as HTMLElement).style.left), Number.parseFloat((set as HTMLElement).style.top)] as const));
  const before = await spots();
  await circle(page, ...await all.all());
  await expect(chosen(page)).toHaveCount(await page.locator('.board [data-tile]').count());
  const box = await boxOf(tile(page, 'R5'));
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const lift = isTouch() ? box.height * 0.7 : 0;
  await gesture(page, [start, { x: start.x, y: start.y + 15 }, { x: start.x + 20, y: start.y + 40 + lift }]);
  await still(page);
  const after = await spots();
  const moves = after.map(([x, y], i) => [x - before[i]![0], y - before[i]![1]]);
  expect(moves[0]![1]).toBeGreaterThan(20);
  for (const move of moves) expect(move).toEqual([expect.closeTo(moves[0]![0]!, 0), expect.closeTo(moves[0]![1]!, 0)]);
  await expect(setOf(page, 'R5').getByRole('button')).toHaveCount(5);
});

test('double toucher sur le fond montre tout', async ({ page }) => {
  const from = await emptyPoint(page);
  await pan(page, from, { x: from.x, y: from.y - (await untilHidden(page)) });
  await expect(showAll(page)).toBeVisible();
  const { x, y } = await emptyPoint(page);
  if (isTouch()) {
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
  } else await page.mouse.dblclick(x, y);
  await expect(showAll(page)).toHaveCount(0);
});

test('ranger aligne tout et s’annule', async ({ page }) => {
  const set = setOf(page, 'K7');
  await moveSet(page, set, await wayBelow(page, set));
  await still(page);
  const messy = await page.locator('.board [data-set]').evaluateAll((all) => all.map((e) => (e as HTMLElement).style.top));
  await page.getByRole('button', { name: 'Ranger le plateau' }).click();
  await still(page);
  const tops = await page.locator('.board [data-set]').evaluateAll((all) => all.map((e) => Number.parseFloat((e as HTMLElement).style.top)));
  expect(new Set(tops).size).toBeLessThan(tops.length);
  await expect(showAll(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Annuler' }).click();
  expect(await page.locator('.board [data-set]').evaluateAll((all) => all.map((e) => (e as HTMLElement).style.top))).toEqual(messy);
});

test('tenir une tuile près d’un bord fait défiler le plateau', async ({ page }) => {
  test.skip(isTouch(), 'même code qu’à la souris');
  const before = await boxOf(setOf(page, 'R5'));
  const from = await boxOf(tile(page, 'O1'));
  const area = await boxOf(board(page));
  await page.mouse.move(from.x + 5, from.y + 5);
  await page.mouse.down();
  await page.mouse.move(from.x + 5, from.y - 40);
  await page.mouse.move(area.x + area.width - 10, area.y + area.height / 2);
  await expect.poll(async () => before.x - (await boxOf(setOf(page, 'R5'))).x).toBeGreaterThan(60);
  await page.mouse.up();
  await still(page);
  const box = await boxOf(tile(page, 'O1'));
  expect(box.x).toBeGreaterThan(area.x + area.width - 100);
});

test('au clavier, les flèches vont d’une combinaison à l’autre et promènent sans sélection', async ({ page }) => {
  await tile(page, 'R5').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tile(page, 'R6')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(tile(page, 'R6')).not.toBeFocused();
  await expect(page.locator('.board [data-tile]:focus')).toHaveCount(1);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  const before = await boxOf(setOf(page, 'R5'));
  await page.keyboard.press('ArrowRight');
  expect((await boxOf(setOf(page, 'R5'))).x).toBeCloseTo(before.x - 60, 0);
});
