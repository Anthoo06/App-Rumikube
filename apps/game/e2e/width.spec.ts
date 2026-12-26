import { expect, test } from '@playwright/test';

const SCREENS = [
  '', 'nouvelle-partie', 'partie', 'gestes', 'historique', 'profils', 'reglages', 'position', 'entrainement', 'exercice?type=meilleur',
  'lecons', 'progres', 'succes', 'modes', 'ascension', 'tournoi', 'bac-a-sable', 'regles', 'en-ligne', 'amis',
];

// `innerWidth` ne suffit pas : sur téléphone, il s'élargit avec la page.
for (const theme of ['cafe', 'bonbon', 'papier']) {
  for (const language of ['fr', 'en']) {
    test(`aucun écran ne dépasse : ${theme}, ${language}`, async ({ page }) => {
      await page.routeWebSocket(/.*/, (socket) => socket.close());
      await page.addInitScript((settings) => localStorage.setItem('rumikube.settings', settings), JSON.stringify({ theme, language }));
      await page.goto('/');
      const tooWide: string[] = [];
      for (const screen of SCREENS) {
        await page.evaluate((hash) => { window.location.hash = hash; }, `#/${screen}`);
        await expect(page.locator('#root h1').first()).toBeAttached();
        await page.evaluate(() => document.fonts.ready);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (over > 0) tooWide.push(`${screen} : ${over}px`);
      }
      expect(tooWide).toEqual([]);
    });
  }
}
