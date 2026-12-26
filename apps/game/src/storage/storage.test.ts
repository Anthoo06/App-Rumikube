import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { initCore, type Action, type GameReview, type Puzzle } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { nextRound, startMatch, type GameSetup, type Match } from '../game/match';
import { Storage } from './storage';

const core = await initCore(await readWasm());
const setup: GameSetup = { bots: [{ level: 3, persona: 'balanced' }], openingPoints: 30, turnSeconds: null, timeoutDraw: 1, format: 'one' };

let storage: Storage;
let time: number;
beforeEach(() => {
  time = 1000;
  storage = new Storage(`essai-${crypto.randomUUID()}`, () => time++);
});
afterEach(() => storage.delete());

const start = (changes: Partial<GameSetup> = {}, id: string = crypto.randomUUID()) => startMatch(core, { ...setup, ...changes }, 'Moi', id);

function act(match: Match, action: Action): Match {
  const applied = core.applyAction(core.replay(match.record).state, action);
  if (!applied.ok) throw new Error(applied.error.code);
  const { result } = applied.state;
  return { ...match, record: { ...match.record, actions: [...match.record.actions, action] }, scores: result ? [...match.scores, result.points] : match.scores };
}
/** Pioche puis passe jusqu'au bout. */
function finish(match: Match): Match {
  let next = match;
  for (;;) {
    const { state } = core.replay(next.record);
    if (state.result) return next;
    next = act(next, { type: state.pool.length > 0 ? 'draw' : 'pass' });
  }
}
const save = (profileId: string, match: Match) => storage.saveMatch(profileId, match, core.replay(match.record).state.result);

// Profils

test('un premier profil est créé une seule fois', async () => {
  const [a, b] = await Promise.all([storage.ensureProfile(), storage.ensureProfile()]);
  expect(a).toEqual(b);
  expect(await storage.profiles()).toEqual([a]);
  expect(await storage.activeProfile()).toEqual(a);
});

test('ajouter un profil le rend actif, et on peut revenir au premier', async () => {
  const first = await storage.ensureProfile();
  const second = await storage.addProfile('Zoé');
  expect(await storage.activeProfile()).toEqual(second);
  expect((await storage.profiles()).map((p) => p.name)).toEqual(['', 'Zoé']);
  await storage.selectProfile(first.id);
  expect(await storage.activeProfile()).toEqual(first);
});

test('renommer un profil', async () => {
  const { id } = await storage.ensureProfile();
  await storage.renameProfile(id, '  Anna  ');
  expect((await storage.activeProfile())?.name).toBe('Anna');
});

test('supprimer un profil efface ses parties, et seulement les siennes', async () => {
  const first = await storage.ensureProfile();
  await save(first.id, finish(start()));
  await save(first.id, start());
  const second = await storage.addProfile('Zoé');
  await save(second.id, finish(start()));
  await save(second.id, start());

  await storage.deleteProfile(second.id);
  expect(await storage.activeProfile()).toEqual(first);
  expect(await storage.currentMatch(second.id)).toBeUndefined();
  expect(await storage.games(second.id, 'all', 10)).toEqual([]);
  expect(await storage.currentMatch(first.id)).toBeDefined();
  expect(await storage.games(first.id, 'all', 10)).toHaveLength(1);
});

test('le dernier profil ne se supprime pas', async () => {
  const { id } = await storage.ensureProfile();
  await storage.deleteProfile(id);
  expect(await storage.profiles()).toHaveLength(1);
});

// Partie en cours

test('une partie en cours se retrouve à l’identique', async () => {
  const { id } = await storage.ensureProfile();
  const match = act(start(), { type: 'draw' });
  await save(id, match);
  expect(await storage.currentMatch(id)).toEqual(match);
  expect(await storage.games(id, 'all', 10)).toEqual([]);
});

test('une partie d’une version inconnue n’est pas proposée', async () => {
  const { id } = await storage.ensureProfile();
  await save(id, { ...start(), version: 2 as 1 });
  expect(await storage.currentMatch(id)).toBeUndefined();
});

test('une partie finie passe dans l’historique', async () => {
  const { id } = await storage.ensureProfile();
  const match = start();
  await save(id, match);
  const done = finish(match);
  await save(id, done);
  expect(await storage.currentMatch(id)).toBeUndefined();
  const [game] = await storage.games(id, 'all', 10);
  expect(game).toMatchObject({ profileId: id, matchId: match.id, round: 1, record: done.record, format: 'one', assisted: false, favorite: 0 });
  expect(game!.result).toEqual(core.replay(done.record).state.result);
});

test('entre deux manches, la manche finie est gardée et la rencontre continue', async () => {
  const { id } = await storage.ensureProfile();
  const first = finish(start({ format: 'three' }));
  await save(id, first);
  expect(await storage.currentMatch(id)).toEqual(first);
  await save(id, finish(nextRound(core, first)));
  expect((await storage.games(id, 'all', 10)).map((g) => g.round)).toEqual([2, 1]);
});

test('enregistrer deux fois la même manche garde le favori', async () => {
  const { id } = await storage.ensureProfile();
  const done = finish(start({ format: 'three' }));
  await save(id, done);
  const [game] = await storage.games(id, 'all', 10);
  await storage.setFavorite(game!.id, true);
  await save(id, done);
  expect(await storage.games(id, 'favorite', 10)).toHaveLength(1);
});

// Nouvelle partie par-dessus une autre

test('commencer une autre partie abandonne celle que l’on a jouée', async () => {
  const { id } = await storage.ensureProfile();
  let match = start();
  while (core.replay(match.record).history.every((event) => event.player !== 0)) match = act(match, { type: 'draw' });
  await save(id, match);
  await storage.abandonCurrent(core, id);
  expect(await storage.currentMatch(id)).toBeUndefined();
  const [game] = await storage.games(id, 'all', 10);
  expect(game!.result.reason).toBe('resign');
  expect(game!.result.ranks[0]).toBe(2);
});

test('une partie où je n’ai pas encore joué disparaît sans défaite', async () => {
  const { id } = await storage.ensureProfile();
  await save(id, start());
  await storage.abandonCurrent(core, id);
  expect(await storage.currentMatch(id)).toBeUndefined();
  expect(await storage.games(id, 'all', 10)).toEqual([]);
});

test('une partie à plusieurs ou entre bots se reprend, mais n’entre pas dans mes parties', async () => {
  const { id } = await storage.ensureProfile();
  for (const changes of [{ players: ['Ana', 'Tom'] }, { watch: true, bots: [{ level: 1, persona: 'balanced' as const }, { level: 1, persona: 'balanced' as const }] }]) {
    const match = start(changes);
    await save(id, match);
    expect(await storage.currentMatch(id)).toEqual(match);
    await save(id, finish(match));
    expect(await storage.currentMatch(id)).toBeUndefined();
    await save(id, act(match, { type: 'draw' }));
    await storage.abandonCurrent(core, id);
    expect(await storage.currentMatch(id)).toBeUndefined();
  }
  expect(await storage.games(id, 'all', 10)).toEqual([]);
});

test('entre deux manches, abandonner n’ajoute pas de manche', async () => {
  const { id } = await storage.ensureProfile();
  await save(id, finish(start({ format: 'three' })));
  await storage.abandonCurrent(core, id);
  expect(await storage.currentMatch(id)).toBeUndefined();
  expect(await storage.games(id, 'all', 10)).toHaveLength(1);
});

// Historique

test('l’historique va du plus récent au plus ancien, par pages', async () => {
  const { id } = await storage.ensureProfile();
  for (const name of ['a', 'b', 'c']) await save(id, finish(start({}, name)));
  expect((await storage.games(id, 'all', 2)).map((g) => g.matchId)).toEqual(['c', 'b']);
});

test('filtres : gagnées, perdues, favorites', async () => {
  const { id } = await storage.ensureProfile();
  for (let i = 0; i < 12; i++) await save(id, finish(start({}, `f${i}`)));
  await save(id, act(start({}, 'abandon'), { type: 'resign', player: 0 }));
  const all = await storage.games(id, 'all', 100);
  const won = await storage.games(id, 'won', 100);
  const lost = await storage.games(id, 'lost', 100);
  expect(won.length).toBeGreaterThan(0);
  expect(won.every((g) => g.result.ranks[0] === 1)).toBe(true);
  expect(lost.map((g) => g.matchId)).toContain('abandon');
  expect(won.length + lost.length).toBe(all.length);
  await storage.setFavorite(all[3]!.id, true);
  expect((await storage.games(id, 'favorite', 100)).map((g) => g.id)).toEqual([all[3]!.id]);
  await storage.setFavorite(all[3]!.id, false);
  expect(await storage.games(id, 'favorite', 100)).toEqual([]);
});

// Données abîmées

for (const part of ['record', 'setup', 'scores'] as const) {
  test(`une partie sans « ${part} » n’est pas proposée`, async () => {
    const { id } = await storage.ensureProfile();
    const { [part]: _, ...broken } = start();
    await storage.saveMatch(id, broken as Match, null);
    expect(await storage.currentMatch(id)).toBeUndefined();
  });
}

test('une manche abîmée ne cache pas les autres', async () => {
  const { id } = await storage.ensureProfile();
  const [good, bad] = [finish(start()), finish(start())];
  await save(id, good);
  await storage.saveMatch(id, { ...bad, record: { ...bad.record, initial: {} as never } }, core.replay(bad.record).state.result);
  expect((await storage.games(id, 'all', 10)).map((game) => game.matchId)).toEqual([good.id]);
  expect(await storage.game(`${bad.id}:1`)).toBeUndefined();
  expect(await storage.game(`${good.id}:1`)).toMatchObject({ matchId: good.id });
});

test('une partie que le moteur refuse se met de côté', async () => {
  const { id } = await storage.ensureProfile();
  await save(id, start());
  await storage.setAside(id);
  expect(await storage.currentMatch(id)).toBeUndefined();
});

// Bilans

const review: GameReview = { turns: [], accuracy: [90, 100], winRateCurve: [[0.5, 0.5]], luck: [0, 0] };

test('un bilan se garde, et disparaît avec le profil', async () => {
  await storage.ensureProfile();
  const other = await storage.addProfile('Zoé');
  const match = finish(start());
  await save(other.id, match);
  await storage.saveReview(`${match.id}:1`, review);
  expect(await storage.review(`${match.id}:1`)).toEqual(review);
  await storage.deleteProfile(other.id);
  expect(await storage.review(`${match.id}:1`)).toBeUndefined();
});

test('un bilan abîmé se recalcule', async () => {
  await storage.saveReview('a:1', { accuracy: [90] } as GameReview);
  expect(await storage.review('a:1')).toBeUndefined();
});

// Exercices

const attempt = { puzzleId: 'p1', kind: 'opening', themes: ['opening'], correct: true, hints: 0, mode: 'normal' } as const;

test('le niveau et les exercices faits se gardent par profil', async () => {
  const me = await storage.ensureProfile();
  expect(await storage.training(me.id)).toEqual({ rating: { rating: 1000, games: 0 }, past: [] });
  await storage.saveAttempt(me.id, { ...attempt, themes: ['opening'] }, { rating: 1012, games: 1 });
  await storage.saveAttempt(me.id, { ...attempt, themes: ['opening'], puzzleId: 'p2', correct: false }, { rating: 1000, games: 2 });
  const { rating, past } = await storage.training(me.id);
  expect(rating).toEqual({ rating: 1000, games: 2 });
  expect(past.map(({ puzzleId, correct }) => [puzzleId, correct])).toEqual([['p2', false], ['p1', true]]);
  const mine = { id: 'p3' } as Puzzle;
  await storage.saveAttempt(me.id, { ...attempt, themes: ['opening'], puzzleId: 'p3' }, rating, mine);
  expect(await storage.keptPuzzles(me.id)).toEqual([mine]);
  const other = await storage.addProfile('Zoé');
  expect((await storage.training(other.id)).past).toEqual([]);
  expect(await storage.keptPuzzles(other.id)).toEqual([]);
  await storage.deleteProfile(me.id);
  expect((await storage.training(me.id)).past).toEqual([]);
  expect(await storage.keptPuzzles(me.id)).toEqual([]);
});

test('les leçons finies se gardent par profil', async () => {
  const me = await storage.ensureProfile();
  expect(await storage.lessons(me.id)).toEqual([]);
  await storage.finishLesson(me.id, 'moves');
  await storage.finishLesson(me.id, 'moves');
  await storage.finishLesson(me.id, 'basics');
  expect(await storage.lessons(me.id)).toEqual(['moves', 'basics']);
  await storage.addProfile('Zoé');
  await storage.deleteProfile(me.id);
  expect(await storage.lessons(me.id)).toEqual([]);
});

// Progression

test('la progression rend toutes les parties du profil, leurs bilans et ses exercices', async () => {
  const { id } = await storage.ensureProfile();
  expect(await storage.progress(id)).toEqual({ games: [], reviews: [], attempts: [], puzzles: { rating: 1000, games: 0 }, lessons: [] });
  expect(await storage.activeAt(id)).toEqual([]);
  for (const name of ['a', 'b']) await save(id, finish(start({}, name)));
  const review = { turns: [], accuracy: [80, 0], winRateCurve: [[0.5, 0.5]], luck: [0, 0] } as GameReview;
  await storage.saveReview('b:1', review);
  const attempt = { puzzleId: 'x', kind: 'opening', themes: ['joker'], correct: true, hints: 0, mode: 'normal' } as const;
  await storage.saveAttempt(id, { ...attempt, themes: ['joker'], rating: 1250 }, { rating: 1010, games: 1 });
  await storage.finishLesson(id, 'moves');
  const other = await storage.addProfile('Zoé');
  await save(other.id, finish(start({}, 'c')));

  const found = await storage.progress(id);
  expect(found.games.map((game) => game.id)).toEqual(['a:1', 'b:1']);
  expect(found.reviews).toEqual([{ id: 'b:1', review }]);
  // La cote de l'exercice reste, et mon Elo après lui est gardé pour la courbe.
  expect(found.attempts).toMatchObject([{ correct: true, rating: 1250, after: 1010 }]);
  expect(found.puzzles).toEqual({ rating: 1010, games: 1 });
  expect(found.lessons).toEqual(['moves']);
  // Quand le joueur a joué, sans lire les parties.
  expect((await storage.activeAt(id)).sort()).toEqual([...found.games.map((game) => game.finishedAt), found.attempts[0]!.at].sort());
});

// Sauvegarde

const everything = async (from: Storage) => {
  const { profiles, games, currentGame, reviews, attempts, puzzleRatings, keptPuzzles, lessons, activeProfile } = await from.backup();
  return { profiles, games, currentGame, reviews, attempts, puzzleRatings, keptPuzzles, lessons, activeProfile };
};
/** Un joueur avec un peu de tout. */
async function fill(name: string): Promise<string> {
  const { id } = await storage.addProfile(name);
  await save(id, finish(start({}, `${name}-1`)));
  await storage.setFavorite(`${name}-1:1`, true);
  await storage.saveReview(`${name}-1:1`, { turns: [], accuracy: [80, 0], winRateCurve: [[0.5, 0.5]], luck: [0, 0] });
  await save(id, act(start({}, `${name}-2`), { type: 'draw' }));
  await storage.saveAttempt(id, { ...attempt, themes: ['opening'] }, { rating: 1012, games: 1 }, { id: 'p9' } as Puzzle);
  await storage.finishLesson(id, 'basics');
  return id;
}

test('exporter puis importer sur un autre appareil ne perd rien', async () => {
  const mine = await fill('Anna');
  await fill('Zoé');
  await storage.selectProfile(mine);
  const file = JSON.stringify(await storage.backup());

  const other = new Storage(`essai-${crypto.randomUUID()}`, () => time++);
  await other.ensureProfile(); // le profil vide créé à la première ouverture disparaît
  expect(await other.restore(file)).toBe(true);
  expect(await everything(other)).toEqual(await everything(storage));
  // Une seconde fois ne double rien.
  expect(await other.restore(file)).toBe(true);
  expect(await everything(other)).toEqual(await everything(storage));
  await other.delete();
});

test('importer ajoute sans rien effacer ni reculer', async () => {
  const id = await fill('Anna');
  const old = JSON.stringify(await storage.backup());
  await save(id, finish(start({}, 'plus-tard')));
  await storage.renameProfile(id, 'Anna B.');
  await storage.saveAttempt(id, { ...attempt, themes: ['opening'], puzzleId: 'p2' }, { rating: 1030, games: 2 });
  await storage.finishLesson(id, 'moves');
  const before = await everything(storage);
  expect(await storage.restore(old)).toBe(true);
  expect(await everything(storage)).toEqual(before);
});

test('un fichier étranger ou abîmé ne change rien', async () => {
  await fill('Anna');
  const before = await everything(storage);
  const good = await storage.backup();
  for (const text of ['', '{', 'null', '[]', '{"app":"autre"}', JSON.stringify({ ...good, version: 99 }), JSON.stringify({ ...good, games: 3 })]) {
    expect(await storage.restore(text)).toBe(false);
  }
  // Une ligne abîmée est laissée de côté, le reste passe.
  const { games, ...rest } = good;
  expect(await storage.restore(JSON.stringify({ ...rest, games: [{ id: 'x' }, null, ...games] }))).toBe(true);
  expect(await everything(storage)).toEqual(before);
});
