// Une rencontre : une ou plusieurs manches entre les mêmes joueurs.
import type { CoreApi, GameConfig, GameRecord, Persona, PlayerIndex, Position, Seat } from '@rumikube/bridge';
import type { Places } from '../table/places';

export type MatchFormat = 'one' | 'three' | 'five' | 'points200';

/** `name` : absent, il prend le nom de sa place. */
export interface BotSetup { level: number; persona: Persona; name?: string }

export interface GameSetup extends GameConfig {
  bots: BotSetup[];
  format: MatchFormat;
  /** Indices sans limite, un seul pour toute la partie, ou aucun. Absent : permis, sans étoiles. */
  hints?: boolean | 1;
  /** Absent : on peut annuler son dernier tour. */
  undo?: boolean;
  /** Chacun de mes coups est commenté. */
  guided?: boolean;
  /** Des personnes qui se passent l'appareil, à la place des bots. */
  players?: string[];
  /** Je regarde les bots jouer. */
  watch?: boolean;
}

/** Une partie avec des amis, chacun sur son appareil. */
export interface OnlineSeats {
  code: string;
  me: PlayerIndex;
  /** Qui tient chaque place, dans l'ordre ; null pour un bot. L'hôte a la première. */
  people: (string | null)[];
}

export interface Match {
  version: 1;
  id: string;
  setup: GameSetup;
  /** Points de chaque manche finie, par joueur. */
  scores: number[][];
  /** La manche en cours ou la dernière jouée. */
  record: GameRecord;
  /** Vrai dès que le joueur a annulé un tour ou demandé un indice : la partie ne compte pas pour l'Elo. */
  assisted: boolean;
  /** Le moment de l'indice demandé, quand il n'y en a qu'un. Le revoir au même moment reste permis. */
  hintAt?: string;
  /** Où le joueur a mis les combinaisons sur le plateau. */
  places?: Places;
  online?: OnlineSeats;
}

/** Les règles qui comptent pour l'Elo, suivies aussi par les exercices et les leçons. */
export const DEFAULT_RULES: GameConfig = { openingPoints: 30, openingRun: 'pure', playAfterDraw: false, turnSeconds: null, timeoutDraw: 1 };

/** Seules ces parties sont classées. Le temps par tour ne change pas les règles : il ne compte pas ici. */
export const isDefaultRules = ({ openingPoints, openingRun = 'none', playAfterDraw = false }: GameConfig): boolean =>
  openingPoints === DEFAULT_RULES.openingPoints && openingRun === DEFAULT_RULES.openingRun && playAfterDraw === DEFAULT_RULES.playAfterDraw;

/** La part des choix qui regarde le moteur. Une règle absente d'une ancienne partie le reste. */
export const rulesOf = ({ openingPoints, openingRun, playAfterDraw, turnSeconds, timeoutDraw }: GameSetup): GameConfig => ({
  openingPoints, turnSeconds, timeoutDraw, ...(openingRun && { openingRun }), ...(playAfterDraw !== undefined && { playAfterDraw }),
});

export const BOT_NAMES = ['Léo', 'Mia', 'Noé'];
const ROUNDS = { one: 1, three: 3, five: 5 } as const;
const POINTS_TO_WIN = 200;

/** Le joueur a toujours la première place. */
export const ME: PlayerIndex = 0;

export const botSeats = (playerName: string, bots: readonly BotSetup[]): Seat[] => [
  { kind: 'human', name: playerName },
  ...bots.map((bot, i): Seat => ({ kind: 'bot', name: BOT_NAMES[i]!, ...bot })),
];

const seatsOf = (playerName: string, { players, watch, bots }: GameSetup): Seat[] =>
  players ? players.map((name): Seat => ({ kind: 'human', name })) : botSeats(playerName, bots).slice(watch ? 1 : 0);

/** Moi contre des bots : seules ces parties entrent dans l'historique et les statistiques. */
export const isSolo = ({ initial: { seats = [] } }: GameRecord): boolean => seats.every((seat, i) => (seat.kind === 'human') === (i === ME));

function newRound(core: CoreApi, seed: string, seats: Seat[], setup: GameSetup, first?: PlayerIndex): GameRecord {
  return { version: 1, initial: core.createGame(seed, seats, rulesOf(setup), first), actions: [] };
}

/** La même graine redonne la même distribution. */
export const startMatch = (core: CoreApi, setup: GameSetup, playerName: string, id: string, seed = id): Match => ({
  version: 1,
  id,
  setup,
  scores: [],
  record: newRound(core, `${seed}:1`, seatsOf(playerName, setup), setup),
  assisted: setup.guided === true,
});

/** Comme aux échecs : trois étoiles sans indice, deux avec un seul, une sans limite. Null : partie sans étoiles. */
export const starsOf = ({ hints, guided }: GameSetup): 1 | 2 | 3 | null =>
  hints === undefined ? null : guided || hints === true ? 1 : hints === 1 ? 2 : 3;

/** Une manche depuis une position composée. Elle ne compte pas pour l'Elo. */
export function matchFromPosition(core: CoreApi, position: Position, setup: GameSetup, playerName: string, id: string): Match {
  const bots = position.racks.slice(1).map((_, i) => setup.bots[i] ?? setup.bots.at(-1)!);
  const initial = core.gameFromPosition(position, botSeats(playerName, bots), rulesOf(setup), `${id}:1`);
  // Une position composée peut être gagnée d'avance : elle ne donne pas d'étoiles.
  const { hints: _, ...rules } = setup;
  return { version: 1, id, setup: { ...rules, bots, format: 'one' }, scores: [], record: { version: 1, initial, actions: [] }, assisted: true };
}

/** La même donne, pour jouer autrement. On connaît les tuiles : elle ne compte pas pour l'Elo. */
export function repeatGame({ initial }: GameRecord, id: string): Match {
  const bots = initial.seats.flatMap((seat) => (seat.kind === 'bot' ? [{ level: seat.level, persona: seat.persona }] : []));
  return { version: 1, id, setup: { ...initial.config, bots, format: 'one' }, scores: [], record: { version: 1, initial, actions: [] }, assisted: true };
}

export function nextRound(core: CoreApi, { places: _, ...match }: Match): Match {
  const { seats, current } = match.record.initial;
  const first = ((current + 1) % seats.length) as PlayerIndex;
  return { ...match, record: newRound(core, `${match.id}:${match.scores.length + 1}`, seats, match.setup, first) };
}

export const totals = ({ scores, record }: Match): number[] =>
  record.initial.seats.map((_, player) => scores.reduce((sum, round) => sum + round[player]!, 0));

/** Celui qui vient d'abandonner. */
function resignedOf({ record }: Match): PlayerIndex | null {
  const last = record.actions.at(-1);
  return last?.type === 'resign' ? last.player : null;
}

/** Les meilleurs totaux. Un joueur qui abandonne ne peut pas gagner. */
export function winnersOf(match: Match): number[] {
  const total = totals(match);
  const resigned = resignedOf(match);
  if (resigned !== null) total[resigned] = -Infinity;
  const best = Math.max(...total);
  return total.flatMap((points, player) => (points === best ? [player] : []));
}

/** Un abandon termine toute la rencontre, pas seulement la manche. */
export function isMatchOver(match: Match): boolean {
  if (resignedOf(match) !== null) return true;
  const { format } = match.setup;
  return format === 'points200' ? Math.max(...totals(match)) >= POINTS_TO_WIN : match.scores.length >= ROUNDS[format];
}
