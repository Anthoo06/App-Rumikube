import { expect, test } from '@playwright/test';

test('après une première ouverture, une partie se joue sans réseau', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await page.goto('/#/gestes');
  await expect(page.locator('.board [data-tile]').first()).toBeVisible();
  // Les polices viennent aussi de l'appareil.
  expect(await page.evaluate(async () => (await document.fonts.load('600 20px "Lexend Variable"')).length)).toBeGreaterThan(0);
  // Une vraie partie : le moteur et le fil séparé des bots répondent.
  await page.goto('/#/nouvelle-partie');
  await page.getByRole('button', { name: 'Commencer' }).click();
  const draw = page.getByRole('button', { name: 'Piocher' });
  const rack = page.locator('.rack [data-tile]');
  await expect(draw).toBeEnabled();
  await draw.click();
  await expect(rack).toHaveCount(15);
  await expect(draw).toBeEnabled({ timeout: 20_000 });

  expect(await page.evaluate(async () => {
    const names = [...await caches.keys()];
    const files = (await (await caches.open(names[0]!)).keys()).map(({ url }) => url);
    return [names.length, files.some((url) => url.endsWith('.wasm')), files.some((url) => /worker.*\.js$/.test(url))];
  })).toEqual([1, true, true]);
});

test('l’application est installable', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifest = await (await request.get(new URL(href!, page.url()).href)).json();
  expect(manifest).toMatchObject({ name: 'Rumikube', display: 'standalone', start_url: './', scope: './' });
  const sizes: string[] = [];
  for (const { src, sizes: size, purpose } of manifest.icons) {
    const icon = await request.get(new URL(src, page.url()).href);
    expect(icon.ok()).toBe(true);
    expect(icon.headers()['content-type']).toContain('image/png');
    sizes.push(`${size} ${purpose}`);
  }
  expect(sizes).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
});
