import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => {
    const log: string[] = [];
    Object.assign(window, { log });
    navigator.vibrate = () => { log.push('vibre'); return true; };
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) { log.push('choc'); return start.apply(this, args); };
    const note = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) { log.push('note'); return note.apply(this, args); };
  });
});
const heard = (page: Page) => page.evaluate(() => (window as unknown as { log: string[] }).log.splice(0));
const draw = (page: Page) => page.getByRole('button', { name: 'Piocher' });

test('piocher s’entend et se sent, sauf si on l’a coupé', async ({ page }) => {
  await page.goto('/#/gestes');
  await expect(draw(page)).toBeEnabled();
  expect(await heard(page)).toEqual([]);
  await draw(page).click();
  await expect.poll(() => heard(page)).toEqual(['vibre', 'choc']);

  await page.goto('/#/reglages');
  await page.getByRole('group', { name: 'Sons' }).getByRole('radio', { name: 'Non' }).check();
  await page.goto('/#/gestes');
  await draw(page).click();
  await expect.poll(() => heard(page)).toEqual(['vibre']);

  await page.goto('/#/reglages');
  await page.getByRole('group', { name: 'Vibrations' }).getByRole('radio', { name: 'Non' }).check();
  await page.goto('/#/gestes');
  await draw(page).click();
  await page.waitForTimeout(300);
  expect(await heard(page)).toEqual([]);
});

test('mon tour qui revient fait une petite note', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"fast"}'));
  await page.goto('/#/nouvelle-partie');
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(draw(page)).toBeEnabled();
  await heard(page);
  await draw(page).click();
  await expect(draw(page)).toBeDisabled();
  await expect(draw(page)).toBeEnabled();
  await expect.poll(() => heard(page)).toContain('note');
});
