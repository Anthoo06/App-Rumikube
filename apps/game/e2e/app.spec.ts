import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const selfTest = readFileSync(new URL('../../../packages/bridge/fixtures/self-test.txt', import.meta.url), 'utf8').trim();

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => { throw error; });
});

const openSettings = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Réglages' }).click();
  await expect(page.getByRole('heading', { name: 'Réglages' })).toBeFocused();
};

test('le moteur Rust répond', async ({ page }) => {
  await openSettings(page);
  await expect(page.locator('footer').getByRole('status')).toHaveText(`Moteur web 0.1.0, contrôle ${selfTest}`);
});

test('le bouton retour ramène à l’accueil', async ({ page }) => {
  await openSettings(page);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Rumikube' })).toBeVisible();
});

test('les réglages changent la page et survivent à une fermeture', async ({ page }) => {
  await openSettings(page);
  const before = await page.getByRole('img', { name: '6 rouge' }).boundingBox();
  await page.getByRole('radio', { name: 'Papier découpé' }).check();
  await page.getByRole('radio', { name: 'Grande' }).check();
  await page.getByRole('radio', { name: 'English' }).check();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  const root = page.locator('html');
  await expect(root).toHaveAttribute('lang', 'en');
  await expect(root).toHaveAttribute('data-theme', 'papier');
  await expect(root).toHaveAttribute('data-tiles', 'numbers');
  const after = await page.getByRole('img', { name: 'red 6' }).boundingBox();
  expect(after!.width).toBeCloseTo(before!.width * 1.25, 0);
});

test('un réglage se change au clavier', async ({ page }) => {
  await openSettings(page);
  await page.getByRole('group', { name: 'Thème' }).getByRole('radio', { name: 'Bonbon' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'papier');
});

test('rien ne dépasse en largeur et tout se touche au doigt', async ({ page }) => {
  await openSettings(page);
  await page.getByRole('radio', { name: 'Grande' }).check();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const small = await page.locator('a, button, input:not([hidden])').evaluateAll((all) =>
    all.map((e) => e.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length);
  expect(small).toBe(0);
});

for (const theme of ['Café du soir', 'Bonbon', 'Papier découpé']) for (const colored of ['Nombres', 'Tuiles', 'Nacre', 'Ébène']) {
  test(`${theme}, ${colored.toLowerCase()} en couleur : chiffres lisibles et couleurs bien distinctes sans symbole`, async ({ page }) => {
    await openSettings(page);
    await page.getByRole('group', { name: 'Thème' }).getByRole('radio', { name: theme }).check();
    const reward = { Nacre: 'pearl', Ébène: 'ebony' }[colored];
    if (reward) {
      // Pas encore gagnées : on les suppose déjà choisies.
      await page.evaluate((tiles) => localStorage.setItem('rumikube.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('rumikube.settings')!), tiles })), reward);
      await page.reload();
      await expect(page.getByRole('group', { name: 'Couleur' }).getByRole('radio', { name: colored })).toBeChecked();
    } else await page.getByRole('group', { name: 'Couleur' }).getByRole('radio', { name: colored }).check();
    const shown = page.locator('.preview .tile');
    const contrasts = await shown.evaluateAll((tiles) => {
      const light = (rgb: string) => {
        const [r, g, b] = rgb.match(/[\d.]+/g)!.map((v) => {
          const c = Number(v) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      return tiles.map((tile) => {
        const style = getComputedStyle(tile);
        // Un dégradé compte par sa couleur la moins favorable.
        const faces = style.backgroundImage.match(/rgb\([^)]+\)/g) ?? [style.backgroundColor];
        const ink = light(style.color);
        return Math.min(...faces.map(light).map((face) => (Math.max(ink, face) + 0.05) / (Math.min(ink, face) + 0.05)));
      });
    });
    expect(contrasts).toHaveLength(5);
    // 3 suffit pour de gros chiffres gras (WCAG 1.4.3).
    expect(Math.min(...contrasts)).toBeGreaterThanOrEqual(3);

    // Écart entre les quatre couleurs, mesuré comme l'œil le perçoit (OKLab). Un chiffre blanc compte par le fond de sa tuile.
    const colors = await shown.evaluateAll((tiles) => ['K', 'R', 'B', 'O'].map((name) => {
      const { color, backgroundColor } = getComputedStyle(tiles.find((tile) => tile.classList.contains(`tile-${name}`))!);
      return [color, backgroundColor].map((css) => css.match(/[\d.]+/g)!.slice(0, 3).map(Number));
    }));
    const lab = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
      const [l, m, s] = [0.4122 * r + 0.5363 * g + 0.0514 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt) as [number, number, number];
      return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
    };
    const gap = (a: number[], b: number[]) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]!));
    for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) {
      expect(Math.max(gap(colors[i]![0]!, colors[j]![0]!), gap(colors[i]![1]!, colors[j]![1]!))).toBeGreaterThan(0.15);
    }
  });
}

test('les symboles n’apparaissent qu’en mode daltonien', async ({ page }) => {
  await openSettings(page);
  const symbols = page.locator('.preview .tile:not(.tile-J) svg');
  await expect(symbols).toHaveCount(4);
  await expect(symbols.first()).toBeHidden();
  await page.getByRole('group', { name: /Mode daltonien/ }).getByRole('radio', { name: 'Oui' }).check();
  await expect(symbols.first()).toBeVisible();
  // La couleur est toujours annoncée.
  await expect(page.locator('.preview .tile').first()).toHaveAccessibleName('1 noir');
});

for (const theme of ['Café du soir', 'Bonbon', 'Papier découpé']) {
  test(`thème « ${theme} » : les textes des écrans se lisent`, async ({ page }) => {
    await openSettings(page);
    await page.getByRole('group', { name: 'Thème' }).getByRole('radio', { name: theme }).check();
    // Le navigateur calcule les couleurs translucides ; on compare l'encre et le fond de chaque surface unie du thème.
    const contrasts = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const root = getComputedStyle(document.documentElement);
      const light = (css: string) => {
        pen.fillStyle = css;
        pen.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...pen.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const colorsOf = (name: string) => {
        probe.style.background = root.getPropertyValue(name);
        const { backgroundImage, backgroundColor } = getComputedStyle(probe);
        return backgroundImage.match(/rgba?\([^)]+\)/g) ?? [backgroundColor];
      };
      const pairs = [['--ink', '--page'], ['--go-ink', '--go-bg'], ['--btn-ink', '--btn-bg'], ['--card-ink', '--card-bg'], ['--field-ink', '--field-bg'], ['--badge-ink', '--badge-bg'], ['--wrong-ink', '--wrong'], ['--board-ink', '--board']];
      const found = pairs.map(([ink, face]) => {
        const a = light(root.getPropertyValue(ink!));
        return [face, Math.min(...colorsOf(face!).map(light).map((b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)))] as const;
      });
      probe.remove();
      return found;
    });
    for (const [face, contrast] of contrasts) expect(contrast, face).toBeGreaterThanOrEqual(4.5);
  });
}
