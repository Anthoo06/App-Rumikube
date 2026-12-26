import { expect, test } from 'vitest';
import { initCore } from '@rumikube/bridge';
import { readWasm } from '@rumikube/bridge/node';
import { bracketOf, latestTournament, newTournament, nearestLevel, sizeOf, tournamentMatch } from './tournament';

const core = await initCore(await readWasm());
const eloOfLevel = (level: number) => 700 + level * 80;
const bracket = (id: string, results: boolean[]) => bracketOf(id, eloOfLevel, results);

test('huit participants, de niveaux proches, toujours les mêmes pour un tournoi', () => {
  const id = newTournament(10, 'x');
  const { rounds, opponent } = bracket(id, []);
  expect(rounds).toHaveLength(1);
  expect(rounds[0]).toHaveLength(8);
  expect(new Set(rounds[0]!.map((player) => player.name)).size).toBe(8);
  expect(rounds[0]!.slice(1).map((player) => player.level!).sort((a, b) => a - b)).toEqual([7, 8, 9, 10, 11, 12, 13]);
  expect(rounds[0]![0]!.level).toBeNull();
  expect(opponent).toEqual(rounds[0]![1]);
  expect(bracket(id, [])).toEqual(bracket(id, []));
  expect(bracket(newTournament(10, 'y'), []).rounds).not.toEqual(rounds);
});

test('les niveaux restent entre 0 et 20', () => {
  for (const base of [0, 20]) {
    const levels = bracket(newTournament(base, 'x'), []).rounds[0]!.slice(1).map((player) => player.level!);
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...levels)).toBeLessThanOrEqual(20);
  }
});

test('trois victoires pour gagner', () => {
  const id = newTournament(10, 'x');
  expect(bracket(id, [true]).rounds.map((round) => round.length)).toEqual([8, 4]);
  expect(bracket(id, [true, true]).rounds.map((round) => round.length)).toEqual([8, 4, 2]);
  const won = bracket(id, [true, true, true]);
  expect(won.rounds.map((round) => round.length)).toEqual([8, 4, 2, 1]);
  expect(won.rounds[3]![0]!.level).toBeNull();
  expect(won.opponent).toBeNull();
});

test('éliminé, le tournoi se termine sans moi', () => {
  const { rounds, opponent } = bracket(newTournament(10, 'x'), [true, false]);
  expect(rounds.map((round) => round.length)).toEqual([8, 4, 2, 1]);
  expect(rounds[2]!.some((player) => player.level === null)).toBe(false);
  expect(opponent).toBeNull();
});

test('entre bots, le plus fort gagne plus souvent', () => {
  let better = 0;
  let played = 0;
  for (let i = 0; i < 300; i++) {
    const [first, second] = bracket(newTournament(10, String(i)), [true]).rounds;
    for (let pair = 1; pair < 4; pair++) {
      const [a, b] = [first![pair * 2]!, first![pair * 2 + 1]!];
      if (Math.abs(a.level! - b.level!) < 3) continue;
      played++;
      if (second![pair]!.level === Math.max(a.level!, b.level!)) better++;
    }
  }
  expect(better / played).toBeGreaterThan(0.75);
  expect(better / played).toBeLessThan(1);
});

test('le dernier tournoi se retrouve dans les parties, même celui qui vient de commencer', () => {
  const [old, now] = [newTournament(3, 'a'), newTournament(3, 'b')];
  const game = (id: string, round: number, won: 0 | 1, finishedAt: number) => ({ matchId: tournamentMatch(core, id, round, { name: 'Mia', level: 3 }, 'Moi').id, won, finishedAt });
  const games = [game(now, 2, 0, 4), game(old, 1, 0, 1), game(now, 1, 1, 3)];
  expect(latestTournament([], undefined)).toBeNull();
  expect(latestTournament(games, undefined)).toEqual({ id: now, results: [true, false] });
  expect(latestTournament(games, tournamentMatch(core, newTournament(3, 'c'), 1, { name: 'Mia', level: 3 }, 'Moi').id)).toEqual({ id: newTournament(3, 'c'), results: [] });
  expect(latestTournament(games, 'une-autre')!.id).toBe(now);
});

test('l’adversaire du match est celui du tableau', () => {
  const id = newTournament(10, 'x');
  const { opponent } = bracket(id, []);
  expect(tournamentMatch(core, id, 1, opponent!, 'Moi').record.initial.seats[1]).toMatchObject({ kind: 'bot', name: opponent!.name, level: opponent!.level });
});

test('le niveau le plus proche de mon Elo', () => {
  expect(nearestLevel(1000, eloOfLevel)).toBe(4);
  expect(nearestLevel(0, eloOfLevel)).toBe(0);
  expect(nearestLevel(9999, eloOfLevel)).toBe(20);
});

test('à seize : un tour de plus, seize noms différents, et tout se retrouve depuis les parties', () => {
  const id = newTournament(10, 'x', 16);
  const { rounds, opponent } = bracket(id, []);
  expect(new Set(rounds[0]!.map((player) => player.name)).size).toBe(16);
  const levels = rounds[0]!.slice(1).map((player) => player.level!);
  expect([Math.min(...levels), Math.max(...levels)]).toEqual([7, 13]);
  expect(bracket(id, [true, true, true]).rounds.map((round) => round.length)).toEqual([16, 8, 4, 2]);
  expect(bracket(id, [true, true, true, true]).rounds[4]![0]!.level).toBeNull();
  const { id: matchId } = tournamentMatch(core, id, 1, opponent!, 'Moi');
  expect(latestTournament([{ matchId, won: 1, finishedAt: 1 }], undefined)).toEqual({ id, results: [true] });
  expect([sizeOf(id), sizeOf(newTournament(10, 'x'))]).toEqual([16, 8]);
});
