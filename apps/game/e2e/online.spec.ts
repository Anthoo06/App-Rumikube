import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page, type WebSocketRoute } from '@playwright/test';

/** Un relais MQTT minuscule, à la place de ceux d'internet. Il ne garde que le premier : les autres sont en panne. */
class Relay {
  readonly #open = new Map<Page, Set<WebSocketRoute>>();
  readonly seen: Buffer[] = [];
  async serve(page: Page) {
    this.#open.set(page, new Set());
    await page.routeWebSocket(/\/mqtt$/, (socket) => {
      if (!socket.url().includes('emqx')) return void socket.close();
      socket.onMessage((data) => {
        const bytes = Buffer.from(data as Buffer);
        const kind = bytes[0]! >> 4;
        if (kind === 1) socket.send(Buffer.from([0x20, 2, 0, 0]));
        if (kind === 8) { this.#open.get(page)!.add(socket); socket.send(Buffer.from([0x90, 3, 0, 1, 0])); }
        if (kind === 12) socket.send(Buffer.from([0xd0, 0]));
        if (kind === 3) { this.seen.push(bytes); for (const sockets of this.#open.values()) for (const other of sockets) other.send(bytes); }
      });
      socket.onClose(() => { this.#open.get(page)!.delete(socket); });
    });
  }
  /** La connexion tombe : l'application doit revenir seule. */
  async cut(page: Page) {
    const sockets = [...this.#open.get(page)!];
    this.#open.get(page)!.clear();
    for (const socket of sockets) await socket.close();
  }
}

test.beforeEach(({}, info) => { test.setTimeout(60_000); test.skip(info.project.name === 'petit' && /^(à trois|avec des bots)/.test(info.title), 'la taille de l’écran n’y change rien'); });

async function join(browser: Browser, relay: Relay, info: { project: { use: object } }, name: string, code?: string) {
  const context = await browser.newContext(info.project.use);
  const page = await context.newPage();
  page.on('pageerror', (error) => { throw error; });
  await page.addInitScript(() => localStorage.setItem('rumikube.settings', '{"botSpeed":"instant","motion":"reduced"}'));
  await relay.serve(page);
  await page.goto(`/#/en-ligne${code ? `?code=${code}` : ''}`);
  await page.getByRole('textbox', { name: 'Ton nom' }).fill(name);
  await page.getByRole('button', { name: code ? 'Rejoindre' : 'Créer une table' }).click();
  return page;
}
const codeOf = async (page: Page) => (await page.locator('p.code').textContent())!;
const draw = (page: Page) => page.getByRole('button', { name: 'Piocher' });
const tilesOf = (page: Page) => page.locator('.rack [data-tile]').evaluateAll((all) => all.map((tile) => tile.getAttribute('data-tile')!));
const isTooWide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

/** Celui dont c'est le tour. */
async function active(pages: Page[]): Promise<Page> {
  let found: Page | undefined;
  await expect.poll(async () => { for (const page of pages) if (await draw(page).isEnabled().catch(() => false)) found = page; return found !== undefined; }, { timeout: 15_000 }).toBe(true);
  return found!;
}

test('à deux : entrer avec le code, jouer, perdre la connexion, recharger, abandonner et rejouer', async ({ browser }, info) => {
  const relay = new Relay();
  const ana = await join(browser, relay, info, 'Ana');
  const code = await codeOf(ana);
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await expect(ana.getByRole('button', { name: 'Commencer' })).toBeDisabled();
  const tom = await join(browser, relay, info, 'Tom', code);
  for (const page of [ana, tom]) {
    await expect(page.getByRole('list', { name: 'Joueurs' }).getByRole('listitem')).toHaveText([/^Ana/, /^Tom/]);
    expect(await isTooWide(page)).toBe(false);
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map(({ id }) => id)).toEqual([]);
  }
  await expect(tom.getByText('Ana lance la partie…')).toBeVisible();
  if (process.env.SHOTS) for (const [page, name] of [[ana, 'hote'], [tom, 'ami']] as const) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-${name}.png`, fullPage: true });
  await ana.getByRole('button', { name: 'Commencer' }).click();
  // À armes égales : aucun indice en ligne.
  await expect(ana.locator('.actions')).toBeVisible();
  await expect(ana.getByRole('button', { name: 'Indice' })).toHaveCount(0);

  const pages = [ana, tom];
  const first = await active(pages);
  const second = first === ana ? tom : ana;
  const hands = await Promise.all(pages.map(tilesOf));
  expect(hands.map(({ length }) => length)).toEqual([14, 14]);
  expect(hands[0]!.filter((tile) => hands[1]!.includes(tile))).toEqual([]);

  await draw(first).click();
  expect(await active([second])).toBe(second);
  await relay.cut(first);
  await draw(second).click();
  expect(await active([first])).toBe(first);
  await second.reload();
  await expect.poll(() => tilesOf(second)).toHaveLength(15);
  await draw(first).click();
  await expect(draw(second)).toBeEnabled({ timeout: 15_000 });
  if (process.env.SHOTS) await second.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-partie.png` });

  await tom.getByRole('button', { name: 'Menu' }).click();
  await tom.getByRole('button', { name: 'Abandonner' }).click();
  await tom.getByRole('button', { name: 'Oui' }).click();
  await expect(ana.getByRole('heading', { name: 'Tu gagnes la partie !' })).toBeVisible();
  await expect(tom.getByRole('heading', { name: 'Ana gagne la partie.' })).toBeVisible();
  await ana.getByRole('button', { name: 'Rejouer' }).click();
  await active(pages);
  expect((await Promise.all(pages.map(tilesOf))).map(({ length }) => length)).toEqual([14, 14]);

  // Les relais ne voient passer ni noms, ni tuiles.
  const all = Buffer.concat(relay.seen).toString('latin1');
  for (const word of ['Ana', 'Tom', 'actions', code, code.replace('-', '')]) expect(all).not.toContain(word);
  for (const page of pages) await page.context().close();
});

test('les tuiles d’un ami se posent en direct, avant qu’il ait fini son tour', async ({ browser }, info) => {
  const relay = new Relay();
  const ana = await join(browser, relay, info, 'Ana');
  const tom = await join(browser, relay, info, 'Tom', await codeOf(ana));
  await expect(ana.getByRole('list', { name: 'Joueurs' }).getByRole('listitem')).toHaveCount(2);
  await ana.getByRole('button', { name: 'Commencer' }).click();
  const player = await active([ana, tom]);
  const watcher = player === ana ? tom : ana;
  const onBoard = (page: Page) => page.locator('.board [data-tile]').evaluateAll((all) => all.map((tile) => tile.getAttribute('data-tile')!));
  const placed = (await tilesOf(player))[0]!;
  await player.locator(`.rack [data-tile="${placed}"]`).press('Enter');
  await player.getByRole('button', { name: 'Poser à part' }).press('Enter');
  await expect.poll(() => onBoard(watcher)).toEqual([placed]);
  await expect(watcher.locator('.players .count')).toHaveText('13');
  await expect(draw(watcher)).toBeDisabled();
  await expect(player.locator('.my-turn')).toHaveText('À toi !');
  await expect(watcher.locator('.my-turn')).toHaveCount(0);
  // Au même endroit chez les deux, et chacun peut la déplacer pour l'autre.
  const spot = (page: Page) => page.locator('.board [data-set]').evaluate((set) => [(set as HTMLElement).style.left, (set as HTMLElement).style.top].join());
  expect(await spot(watcher)).toBe(await spot(player));
  for (const [mover, other] of [[player, watcher], [watcher, player]] as const) {
    const before = await spot(mover);
    const box = (await mover.locator('.board [data-set]').boundingBox())!;
    await mover.mouse.move(box.x + 4, box.y + box.height / 2);
    await mover.mouse.down();
    await mover.mouse.move(box.x + 60, box.y + box.height / 2 + 50, { steps: 5 });
    await mover.mouse.up();
    await expect.poll(() => spot(mover)).not.toBe(before);
    await expect.poll(async () => await spot(other) === await spot(mover)).toBe(true);
  }
  if (process.env.SHOTS) for (const [page, name] of [[player, 'joue'], [watcher, 'regarde']] as const) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-${name}.png` });

  await player.getByRole('button', { name: 'Réinitialiser' }).click();
  await expect.poll(() => onBoard(watcher)).toEqual([]);
  await expect(watcher.locator('.players .count')).toHaveText('14');
  await draw(player).click();
  await expect(draw(watcher)).toBeEnabled({ timeout: 15_000 });
  for (const page of [ana, tom]) await page.context().close();
});

test('avec des bots, tout le plateau est au même endroit chez les deux', async ({ browser }, info) => {
  const relay = new Relay();
  const ana = await join(browser, relay, info, 'Ana');
  const tom = await join(browser, relay, info, 'Tom', await codeOf(ana));
  await ana.getByRole('radio', { name: '2' }).check();
  await expect(tom.getByRole('list', { name: 'Joueurs' }).getByRole('listitem')).toHaveCount(4);
  await ana.getByRole('slider').fill('12');
  await ana.getByRole('button', { name: 'Commencer' }).click();
  const board = (page: Page) => page.locator('.board [data-set]').evaluateAll((sets) => sets.map((set) => `${set.textContent} ${(set as HTMLElement).style.cssText}`).sort());
  let sets = 0;
  for (let turn = 0; turn < 24 && sets < 6; turn++) {
    await draw(await active([ana, tom])).click();
    await active([ana, tom]);
    await expect.poll(async () => (await board(tom)).join() === (await board(ana)).join(), { timeout: 10_000 }).toBe(true);
    sets = (await board(ana)).length;
  }
  expect(sets).toBeGreaterThan(1);
  // Celui qui revient retrouve les mêmes places.
  await tom.reload();
  await expect.poll(async () => (await board(tom)).join() === (await board(ana)).join(), { timeout: 10_000 }).toBe(true);
  for (const page of [ana, tom]) await page.context().close();
});

test('à trois avec un bot : un ami s’en va, un bot finit pour lui, puis il revient', async ({ browser }, info) => {
  const relay = new Relay();
  const ana = await join(browser, relay, info, 'Ana');
  const code = await codeOf(ana);
  const tom = await join(browser, relay, info, 'Tom', code);
  const eva = await join(browser, relay, info, 'Eva', code);
  await expect(ana.getByRole('list', { name: 'Joueurs' }).getByRole('listitem')).toHaveCount(3);
  await ana.getByRole('radio', { name: '1' }).check();
  await expect(eva.getByRole('list', { name: 'Joueurs' }).getByRole('listitem')).toHaveCount(4);
  await ana.getByRole('button', { name: 'Commencer' }).click();
  for (let turn = 0; turn < 3; turn++) await draw(await active([ana, tom, eva])).click();

  await expect(tom.locator('.rack [data-tile]').first()).toBeVisible();
  await tom.getByRole('button', { name: 'Menu' }).click();
  await tom.getByRole('button', { name: 'Abandonner' }).click();
  await tom.getByRole('button', { name: 'Oui' }).click();
  await expect(tom.getByRole('link', { name: 'Reprendre' })).toBeVisible();
  for (let turn = 0; turn < 4; turn++) await draw(await active([ana, eva])).click();

  const late = await join(browser, relay, info, 'Zoé', code);
  await expect(late.getByText('La partie a déjà commencé.')).toBeVisible();

  await tom.getByRole('link', { name: 'Reprendre' }).click();
  for (let turn = 0; turn < 6 && !(await draw(tom).isEnabled()); turn++) await draw(await active([ana, tom, eva])).click();
  await expect(draw(tom)).toBeEnabled({ timeout: 15_000 });
  for (const page of [ana, tom, eva, late]) await page.context().close();
});

test('un code faux ou une table fermée se disent', async ({ browser }, info) => {
  const relay = new Relay();
  const ana = await join(browser, relay, info, 'Ana');
  const tom = await join(browser, relay, info, 'Tom', await codeOf(ana));
  await expect(tom.getByText('Ana lance la partie…')).toBeVisible();
  await ana.getByRole('button', { name: 'Quitter la table' }).click();
  await expect(tom.getByText('Ana a fermé la table.')).toBeVisible();
  await tom.getByRole('button', { name: 'Quitter la table' }).click();
  await tom.getByRole('textbox', { name: 'Code' }).fill('ABCD-2345');
  await tom.getByRole('button', { name: 'Rejoindre' }).click();
  await expect(tom.getByText('Personne à cette table. Vérifie le code.')).toBeVisible({ timeout: 20_000 });
  for (const page of [ana, tom]) await page.context().close();
});

test('amis : s’ajouter par le tag, inviter à sa table, s’ajouter depuis la table', async ({ browser }, info) => {
  const relay = new Relay();
  const enter = async (name: string) => {
    const page = await (await browser.newContext(info.project.use)).newPage();
    page.on('pageerror', (error) => { throw error; });
    await relay.serve(page);
    await page.goto('/#/amis');
    await page.getByRole('textbox', { name: 'Ton nom' }).fill(name);
    await expect(page.locator('p.tag')).toContainText(`${name}#`);
    return { page, tag: (await page.locator('p.tag').textContent())! };
  };
  const [{ page: ana, tag }, { page: tom }, { page: eva }] = [await enter('Ana'), await enter('Tom'), await enter('Eva')];
  const clean = async (page: Page) => {
    expect(await isTooWide(page)).toBe(false);
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map(({ id, nodes }) => `${id} ${nodes[0]!.target}`)).toEqual([]);
  };

  // Son propre tag ne marche pas.
  await ana.getByRole('textbox', { name: 'Tag' }).fill(tag);
  await expect(ana.getByText('C’est ton tag.')).toBeVisible();
  await ana.getByRole('textbox', { name: 'Tag' }).fill('');

  await tom.getByRole('textbox', { name: 'Tag' }).fill(tag);
  await tom.getByRole('button', { name: 'Ajouter' }).click();
  await expect(tom.getByRole('listitem')).toContainText('Demande envoyée');
  await expect(ana.getByRole('listitem')).toContainText('Demande reçue');
  await clean(ana);
  await ana.getByRole('button', { name: 'Accepter' }).click();
  for (const page of [ana, tom]) await expect(page.getByRole('listitem')).toContainText('Connecté');
  if (process.env.SHOTS) await ana.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-amis.png`, fullPage: true });

  // Ana crée une table ; Tom est sur l'accueil et n'a aucun code à taper.
  await tom.goto('/');
  await tom.reload();
  await ana.getByRole('link', { name: 'Avec des amis' }).click();
  await ana.getByRole('button', { name: 'Créer une table' }).click();
  await ana.getByRole('button', { name: 'Inviter Tom' }).click();
  await expect(tom.getByText('Ana t’invite à sa table.')).toBeVisible();
  await expect(ana.getByText('Invité', { exact: true })).toBeVisible();
  await clean(tom);
  if (process.env.SHOTS) for (const [page, name] of [[ana, 'inviter'], [tom, 'invite']] as const) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-${name}.png` });
  await tom.getByRole('button', { name: 'Rejoindre' }).click();
  const seats = ana.getByRole('list', { name: 'Joueurs' }).getByRole('listitem');
  await expect(seats).toHaveCount(2);
  await expect(ana.getByRole('button', { name: 'Inviter Tom' })).toHaveCount(0);

  // Eva entre avec le code ; Tom l'ajoute depuis la table, et elle reçoit la demande.
  const code = await codeOf(ana);
  await eva.goto(`/#/en-ligne?code=${code}`);
  await eva.getByRole('button', { name: 'Rejoindre' }).click();
  await expect(seats).toHaveCount(3);
  await tom.getByRole('button', { name: 'Ajouter Eva en ami' }).click();
  await expect(eva.getByText('Tom veut être ton ami.')).toBeVisible();
  await eva.getByRole('button', { name: 'Accepter' }).click();
  await expect(tom.getByRole('button', { name: 'Ajouter Eva en ami' })).toHaveCount(0);
  await clean(tom);
  await ana.getByRole('button', { name: 'Commencer' }).click();
  await active([ana, tom, eva]);

  // Tom retire Ana : elle disparaît des deux listes.
  await tom.goto('/#/amis');
  await tom.getByRole('button', { name: 'Retirer Ana' }).click();
  await tom.getByRole('button', { name: 'Retirer', exact: true }).click();
  await expect(tom.getByRole('listitem')).toHaveText([/Eva/]);
  await ana.goto('/#/amis');
  await expect(ana.getByRole('listitem')).toHaveCount(0);
  for (const page of [ana, tom, eva]) await page.context().close();
});
