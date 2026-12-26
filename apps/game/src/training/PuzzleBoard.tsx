import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { JOKER_KIND, kindOf, type CoreApi, type EngineApi, type MoveStep, type Puzzle, type PuzzleChoice, type TableSet, type TileId } from '@rumikube/bridge';
import { pause } from '../game/current';
import { getEngine } from '../game/engine';
import { ME, botSeats, type GameSetup } from '../game/match';
import { GameSession } from '../game/session';
import { GameTable, type Coach } from '../table/GameTable';
import { sortRack, type TurnStart } from '../table/turn';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { Tile, tileName } from '../ui/Tile';
import { useLanguage, useText } from '../useText';
import { aidsOf, tablesToRemember } from './training';

export interface Answer { correct: boolean; aids: 0 | 1 | 2 | 3 }

interface BoardProps {
  core: CoreApi;
  puzzle: Puzzle;
  /** Appelé une seule fois. */
  onAnswer: (answer: Answer) => void;
  /** Absent : la suite vient seule. */
  onNext: (() => void) | undefined;
  /** Après une erreur, à la place de la suite. */
  onRetry?: () => void;
  /** Remplace la consigne habituelle de ce type d'exercice. */
  prompt?: string | undefined;
  /** Points gagnés ou perdus. */
  gain: string | null;
  menu: ReactNode;
  clock: ReactNode;
}

const NOTHING: never[] = [];

/** Ma main dans l'exercice ; vide si l'on n'en a pas besoin. */
function rackOf({ position: { racks, current } }: Puzzle): TileId[] {
  const rack = racks[current];
  return Array.isArray(rack) ? rack : [];
}

export function PuzzleBoard(props: BoardProps) {
  const { goal } = props.puzzle;
  if (goal.type === 'choice') return <QuestionBoard {...props} choices={goal.choices} accepted={goal.accepted} />;
  return goal.type === 'win-endgame' ? <EndgameBoard {...props} /> : <TableBoard {...props} />;
}

/** Réussi ou raté, puis la suite. */
function Verdict({ correct, detail, gain, onNext, onRetry }: { correct: boolean; detail?: string | null } & Pick<BoardProps, 'gain' | 'onNext' | 'onRetry'>) {
  const text = useText();
  const mustRetry = !correct && onRetry !== undefined;
  const onGo = mustRetry ? onRetry : onNext;
  return (
    <div className="verdict">
      <p role="status" aria-label={text('puzzle.result')} data-correct={correct}>
        <span className="sign"><Icon name={correct ? 'right' : 'wrong'} /></span>
        <b>{text(correct ? 'puzzle.right' : 'puzzle.wrong')}</b>
        {detail ? <span>{detail}</span> : null}
        {gain ? <span className="gain">{gain}</span> : null}
      </p>
      {onGo ? <button type="button" className="play" autoFocus onClick={onGo}>{text(mustRetry ? 'lesson.retry' : 'puzzle.next')}</button> : null}
    </div>
  );
}

// Coup à trouver sur la table

function TableBoard({ core, puzzle, onAnswer, onNext, onRetry, prompt, gain, menu, clock }: BoardProps) {
  const text = useText();
  const { goal, position, kind } = puzzle;
  const start = useMemo<TurnStart>(() => ({
    rack: rackOf(puzzle), table: position.table, opened: position.opened[position.current]!,
    openingPoints: goal.type === 'opening-at-least' ? goal.points : 0, repair: goal.type === 'repair-table',
  }), [puzzle]);
  const aids = useMemo(() => aidsOf(puzzle), [puzzle]);
  const [used, setUsed] = useState(0);
  const [steps, setSteps] = useState<MoveStep[]>(NOTHING);
  const [isChecking, setChecking] = useState(false);
  const [result, setResult] = useState<{ correct: boolean; detail: string | null } | null>(null);

  const finish = (correct: boolean, detail: string | null = null) => {
    setResult({ correct, detail });
    onAnswer({ correct, aids: used as Answer['aids'] });
  };
  const showSolution = () => {
    const [move] = puzzle.solution;
    if (move?.type === 'play') setSteps([...move.steps]);
  };
  const check = async (table: TableSet[]) => {
    setChecking(true);
    try {
      const verdict = await (await getEngine()).checkPuzzle(puzzle, { type: 'table', table });
      if (verdict.correct) return finish(true);
      finish(false, verdict.required === undefined ? null : `${verdict.achieved} / ${verdict.required}`);
      showSolution();
    } catch (error) {
      console.error(error);
      setChecking(false);
    }
  };

  const askAid = () => {
    const aid = aids[used]!;
    setUsed(used + 1);
    if ('steps' in aid) setSteps(aid.steps);
  };
  const given = aids.slice(0, used);
  const coach: Coach = {
    ask: used < aids.length ? askAid : undefined,
    tiles: given.flatMap((aid) => ('tile' in aid ? [aid.tile] : [])),
    steps,
  };
  const tile = goal.type === 'place' ? kindOf(goal.tile) : goal.type === 'replay-joker' ? JOKER_KIND : null;

  return (
    <GameTable
      rules={core}
      start={start}
      myTurn={!isChecking && !result}
      opponents={NOTHING}
      poolCount={0}
      lastTiles={NOTHING}
      drawn={NOTHING}
      menu={menu}
      clock={clock}
      goal={(
        <>
          <b>{prompt ?? text(`puzzle.goal.${kind as 'opening'}`, { points: goal.type === 'opening-at-least' ? goal.points : 0 })}{tile === null || prompt ? null : <> <Tile kind={tile} /></>}</b>
          {given.map((aid) => ('theme' in aid ? <small key="theme" role="status">{text(`puzzle.theme.${aid.theme}`)}</small> : null))}
        </>
      )}
      coach={coach}
      onPlay={(table) => { void check(table); return true; }}
      onDraw={() => { finish(false); showSolution(); }}
      drawLabel={text('puzzle.solution')}
      footer={result ? <Verdict {...result} gain={gain} onNext={onNext} onRetry={onRetry} /> : undefined}
    />
  );
}

// Question à choix

function QuestionBoard({ core, puzzle, choices, accepted, onAnswer, onNext, onRetry, prompt, gain, menu, clock }: BoardProps & { choices: PuzzleChoice[]; accepted: number[] }) {
  const text = useText();
  const { position, kind } = puzzle;
  const [chosen, setChosen] = useState<number | null>(null);
  const memories = useMemo(() => tablesToRemember(puzzle), [puzzle]);
  const [watched, setWatched] = useState(0);
  const isWatching = watched < memories.length;
  const memory = memories[Math.min(watched, memories.length - 1)];
  // La réponse ne doit plus se lire sur la table au moment de la question.
  const table = !memory ? position.table : isWatching || chosen !== null ? memory.table : NOTHING;
  const start = useMemo<TurnStart>(() => ({ rack: rackOf(puzzle), table, opened: true, openingPoints: 0 }), [puzzle, table]);

  const isCorrect = chosen !== null && accepted.includes(chosen);
  const set = kind === 'valid-set' ? core.checkSet(position.table[0]!.tiles) : null;
  const choose = (index: number) => {
    setChosen(index);
    onAnswer({ correct: accepted.includes(index), aids: 0 });
  };

  return (
    <GameTable
      rules={core}
      start={start}
      myTurn={false}
      opponents={NOTHING}
      poolCount={0}
      lastTiles={memory && table.length > 0 ? memory.tiles : NOTHING}
      drawn={NOTHING}
      menu={menu}
      clock={clock}
      goal={<b>{prompt ?? text(isWatching ? 'puzzle.goal.memory.watch' : `puzzle.goal.${kind as 'odds'}`)}</b>}
      onPlay={() => false}
      footer={isWatching ? (
        <button type="button" className="play" onClick={() => setWatched(watched + 1)}>{text('puzzle.continue')}</button>
      ) : (
        <>
          <div className="choices" role="group" aria-label={text('puzzle.answers')} data-moves={choices[0]?.type === 'move' || undefined}>
            {choices.map((choice, i) => (choice.type === 'move' && chosen !== null && i !== chosen && !accepted.includes(i) ? null :
              <ChoiceButton key={i} choice={choice} onChoose={chosen === null ? () => choose(i) : null}
                sign={chosen === null ? null : accepted.includes(i) ? 'right' : i === chosen ? 'wrong' : null} />
            ))}
          </div>
          {chosen === null ? null : <Verdict correct={isCorrect} detail={set && !set.ok ? text(`set.${set.reason}`) : null} gain={gain} onNext={onNext} onRetry={onRetry} />}
        </>
      )}
    />
  );
}

function ChoiceButton({ choice, sign, onChoose }: { choice: PuzzleChoice; sign: 'right' | 'wrong' | null; onChoose: (() => void) | null }) {
  const text = useText();
  const language = useLanguage();
  const move = choice.type === 'move' ? choice.move : null;
  const kinds = choice.type === 'tile' ? [choice.kind] : move?.type === 'play' ? sortRack(move.tiles, 'color').map(kindOf) : [];
  const word = choice.type === 'boolean' ? text(choice.value ? 'puzzle.yes' : 'puzzle.no') : move && move.type !== 'play' ? text(move.type === 'draw' ? 'table.draw' : 'table.pass') : null;
  const name = word ?? kinds.map((kind) => tileName(language, kind)).join(', ');
  return (
    <button type="button" data-sign={sign ?? undefined} aria-disabled={!onChoose || undefined} onClick={() => onChoose?.()}
      aria-label={sign ? text(`puzzle.answer.${sign}`, { answer: name }) : name}>
      {word ?? kinds.map((kind, i) => <Tile key={i} kind={kind} />)}
      {sign ? <span className="sign"><Icon name={sign} /></span> : null}
    </button>
  );
}

// Finale contre le moteur

const ENDGAME: GameSetup = { openingPoints: 30, turnSeconds: null, timeoutDraw: 1, format: 'one', bots: [{ level: 20, persona: 'balanced' }] };
/** Le calcul est exact et s'arrête seul ; ce délai évite seulement une attente sans fin. */
const ENDGAME_MS = 15_000;

function openEndgame(core: CoreApi, engine: EngineApi, puzzle: Puzzle): GameSession {
  const { openingPoints, turnSeconds, timeoutDraw } = ENDGAME;
  const initial = core.gameFromPosition(puzzle.position, botSeats('', ENDGAME.bots), { openingPoints, turnSeconds, timeoutDraw }, puzzle.id);
  const session: GameSession = new GameSession({
    core,
    pause,
    onChange: () => {},
    match: { version: 1, id: puzzle.id, setup: ENDGAME, scores: [], record: { version: 1, initial, actions: [] }, assisted: false },
    engine: {
      bestPlay: engine.bestPlay,
      async botMove(_view, _level, _persona, _seed, signal) {
        const { lines } = await engine.analyze({ mode: 'open', state: session.view().state }, { lines: 1, maxMs: ENDGAME_MS }, () => {}, signal);
        return lines[0]!.move;
      },
    },
  });
  return session;
}

function EndgameBoard(props: BoardProps) {
  const { core, puzzle } = props;
  const [session, setSession] = useState<GameSession | null>(null);
  useEffect(() => {
    let opened: GameSession | null = null;
    let mounted = true;
    getEngine().then((engine) => {
      if (!mounted) return;
      opened = openEndgame(core, engine, puzzle);
      setSession(opened);
    }, console.error);
    return () => {
      mounted = false;
      opened?.dispose();
    };
  }, [core, puzzle]);
  return session ? <OpenEndgame {...props} session={session} /> : null;
}

function OpenEndgame({ core, session, onAnswer, onNext, onRetry, gain, menu, clock }: BoardProps & { session: GameSession }) {
  const text = useText();
  const { state, table, phase, lastTiles, drawn } = useSyncExternalStore(session.subscribe, session.view);
  const rack = state.racks[ME]!;
  const opened = state.opened[ME]!;
  const start = useMemo<TurnStart>(() => ({ rack, table, opened, openingPoints: ENDGAME.openingPoints }), [rack, table, opened]);
  const theirs = state.racks[1]!;
  const isWon = state.result?.ranks[ME] === 1;

  const isOver = phase === 'over';
  useEffect(() => {
    if (isOver) onAnswer({ correct: isWon, aids: 0 });
  }, [isOver]);

  return (
    <GameTable
      rules={core}
      start={start}
      myTurn={phase === 'human'}
      opponents={NOTHING}
      poolCount={0}
      lastTiles={lastTiles}
      drawn={drawn}
      menu={menu}
      clock={clock}
      goal={(
        <>
          <b>{text('puzzle.goal.endgame')}</b>
          <span className="theirs" role="group" aria-label={text('puzzle.theirRack')} data-active={phase === 'thinking' || undefined}>
            <Avatar face="fox" />
            {sortRack(theirs, 'color').map((tile) => <Tile key={tile} kind={kindOf(tile)} />)}
          </span>
        </>
      )}
      onPlay={(final) => session.play(final) === null}
      onDraw={session.draw}
      footer={isOver ? <Verdict correct={isWon} gain={gain} onNext={onNext} onRetry={onRetry} /> : undefined}
    />
  );
}
