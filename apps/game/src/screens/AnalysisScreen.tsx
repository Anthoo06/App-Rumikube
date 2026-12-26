import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Action, AnalysisInput, CoreApi, GameRecord, Position, TableSet } from '@rumikube/bridge';
import { AnalysisPanel, type PanelProps, type Shown } from '../analysis/AnalysisPanel';
import { inputOf, keyOf, momentAt, momentOf, tablesOf, type AnalysisMode, type Moment } from '../analysis/analysis';
import { useAnalysis } from '../analysis/useAnalysis';
import { isKnown, problemOf, readPosition } from '../editor/position';
import { botSeats, ME, rulesOf } from '../game/match';
import { loadSetup } from '../game/setup';
import { hrefOf, useParams } from '../router';
import { useSavedGame } from '../storage/hooks';
import { GameTable } from '../table/GameTable';
import type { TurnStart } from '../table/turn';
import { faceOfPlayer } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { useCore } from '../useCore';
import { useText } from '../useText';

const STEP_PAUSE = 700;
const NOTHING: never[] = [];

export function AnalysisScreen() {
  return useParams().has('position') ? <PositionScreen /> : <GameScreen />;
}

/** Une position venue de l'éditeur. */
function PositionScreen() {
  const text = useText();
  const core = useCore();
  const shared = useParams().get('position') ?? '';
  const me = text('game.me');
  const found = useMemo(() => {
    const position = core && readPosition(core, shared);
    if (!position || problemOf(core, position)) return null;
    const setup = loadSetup();
    const { bots } = setup;
    const config = rulesOf(setup);
    const seats = botSeats(me, position.racks.slice(1).map(() => bots[0]!));
    return { moment: momentOf(core, position, seats, config), input: { mode: 'position' as const, position, config }, hasOdds: position.racks.every((rack, i) => i === position.current || !isKnown(rack)) };
  }, [core, shared, me]);
  if (!core) return null;
  if (!found) {
    return (
      <main className="page">
        <PageHeader title={text('analysis.title')} back="position" />
        <p role="alert">{text('editor.unreadable')}</p>
      </main>
    );
  }
  return <MomentAnalysis core={core} moment={found.moment} input={found.input} hasOdds={found.hasOdds} back={{ href: hrefOf('position', { p: shared }), label: text('editor.title') }} />;
}

function GameScreen() {
  const text = useText();
  const core = useCore();
  const params = useParams();
  const id = params.get('partie') ?? '';
  const game = useSavedGame(id);
  if (!core || game === undefined) return null;
  if (game === null) {
    return (
      <main className="page">
        <PageHeader title={text('analysis.title')} />
        <p>{text('analysis.missing')}</p>
      </main>
    );
  }
  const { record } = game;
  const wanted = Number(params.get('coup') ?? Number.NaN);
  const isValid = Number.isInteger(wanted) && wanted >= 0 && wanted < record.actions.length;
  return <RecordAnalysis key={id} core={core} id={id} record={record} index={isValid ? wanted : firstTurnOf(record)} />;
}

/** Mon premier tour. */
const firstTurnOf = ({ initial, actions }: GameRecord): number =>
  Math.min((ME - initial.current + initial.seats.length) % initial.seats.length, actions.length - 1);

function RecordAnalysis({ core, id, record, index }: { core: CoreApi; id: string; record: GameRecord; index: number }) {
  const text = useText();
  const [mode, setMode] = useState<AnalysisMode>('player');
  const moment = useMemo(() => momentAt(core, record, index), [core, record, index]);
  const input = useMemo(() => inputOf(moment, mode), [moment, mode]);
  // Sans nouvelle entrée dans l'historique : le bouton retour quitte l'analyse.
  const onIndex = useCallback((next: number) => window.location.replace(hrefOf('analysis', { partie: id, coup: next })), [id]);
  return (
    <MomentAnalysis
      core={core} moment={moment} input={input}
      turns={{ index, count: record.actions.length, onIndex }} hands={{ mode, onMode: setMode }}
      back={{ href: hrefOf('review', { partie: id }), label: text('review.title') }}
      position={core.positionOf(moment.view)}
    />
  );
}

interface MomentProps extends Pick<PanelProps, 'turns' | 'hands' | 'hasOdds'> {
  core: CoreApi;
  /** `moment` et `input` doivent garder leur identité. */
  moment: Moment;
  input: AnalysisInput;
  back: { href: string; label: string };
  /** À ouvrir dans l'éditeur, pour la changer, la jouer ou la partager. */
  position?: Position;
}

function MomentAnalysis({ core, moment, input, back, position, ...panel }: MomentProps) {
  const text = useText();
  const { state, player, played, lastTiles } = moment;

  const [draft, setDraft] = useState<{ moment: typeof moment; tried: TableSet[][]; shown: Shown | null; isPlaying: boolean }>({ moment, tried: NOTHING, shown: null, isPlaying: false });
  const { tried, shown, isPlaying } = draft.moment === moment ? draft : { tried: NOTHING, shown: null, isPlaying: false };
  const include = useMemo<Action[]>(() => [...(played ? [played] : []), ...tried.map((table): Action => ({ type: 'play', table }))], [played, tried]);
  const { update, isRunning, failed, toggle } = useAnalysis(input, include);
  const lines = update?.lines ?? NOTHING;

  const move = lines.find((line) => keyOf(line.move, state.table) === shown?.key)?.move;
  // Le moteur renvoie de nouveaux objets à chaque mise à jour : seules comptent les étapes.
  const steps = JSON.stringify(move?.type === 'play' ? move.steps : NOTHING);
  const tables = useMemo(() => tablesOf(state.table, JSON.parse(steps)), [state.table, steps]);
  const step = Math.min(shown?.step ?? 0, tables.length - 1);

  // Un essai évalué rend la table du début du tour.
  const base = useMemo<TurnStart>(() => ({ rack: state.racks[player]!, table: state.table, opened: state.opened[player]!, openingPoints: state.config.openingPoints, openingRun: state.config.openingRun }), [state, player, tried]);
  const start = useMemo(() => (step === 0 ? base : { ...base, table: tables[step]! }), [base, tables, step]);

  useEffect(() => {
    if (!isPlaying || step >= tables.length - 1) return;
    const timer = setTimeout(() => setDraft((now) => (now.shown ? { ...now, shown: { ...now.shown, step: step + 1 } } : now)), STEP_PAUSE);
    return () => clearTimeout(timer);
  }, [isPlaying, step, tables]);

  const onShow = (next: Shown | null, play = false) => setDraft({ moment, tried, shown: next, isPlaying: play });

  const onPlay = (table: TableSet[]) => {
    const action: Action = { type: 'play', table };
    if (!core.applyAction(state, action).ok) return false;
    const key = keyOf(action, state.table);
    const others = tried.filter((other) => keyOf({ type: 'play', table: other }, state.table) !== key);
    setDraft({ moment, tried: [...others, table], shown: { key, step: 0 }, isPlaying: false });
    return true;
  };

  return (
    <main>
      <h1 className="sr-only" tabIndex={-1}>{text('analysis.title')}</h1>
      <GameTable
        rules={core}
        start={start}
        myTurn={step === 0}
        opponents={state.seats.flatMap((seat, i) => (i === player ? [] : [{
          name: seat.name, face: faceOfPlayer(seat), tiles: state.racks[i]!.length,
        }]))}
        poolCount={state.pool.length}
        lastTiles={lastTiles}
        drawn={NOTHING}
        menu={(
          <a className="round" href={back.href} aria-label={back.label} title={back.label}>
            <Icon name="back" />
          </a>
        )}
        playLabel={text('analysis.try')}
        onPlay={onPlay}
        panel={(
          <AnalysisPanel
            {...panel} moment={moment}
            {...(position && { editHref: hrefOf('position', { p: core.formatPosition(position) }) })}
            lines={lines} simulations={update?.simulations ?? 0} isRunning={isRunning} failed={failed} onToggle={toggle}
            tried={tried.map((table) => keyOf({ type: 'play', table }, state.table))}
            shown={shown && { ...shown, step }} onShow={onShow} tables={tables}
          />
        )}
      />
    </main>
  );
}
