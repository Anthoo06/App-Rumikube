import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Action, CoreApi, GameRecord, TableSet } from '@rumikube/bridge';
import { AnalysisPanel, type Shown } from '../analysis/AnalysisPanel';
import { inputOf, keyOf, momentAt, tablesOf, type AnalysisMode } from '../analysis/analysis';
import { useAnalysis } from '../analysis/useAnalysis';
import { ME } from '../game/match';
import { hrefOf, useParams } from '../router';
import { useSavedGame } from '../storage/hooks';
import { GameTable } from '../table/GameTable';
import type { TurnStart } from '../table/turn';
import { faceOfPlayer } from '../ui/Avatar';
import { useCore } from '../useCore';
import { useText } from '../useText';

const STEP_PAUSE = 700;
const NOTHING: never[] = [];

export function AnalysisScreen() {
  const text = useText();
  const core = useCore();
  const params = useParams();
  const id = params.get('partie') ?? '';
  const game = useSavedGame(id);
  if (!core || game === undefined) return null;
  if (game === null) {
    return (
      <main className="page">
        <nav><a className="button quiet" href={hrefOf('home')}>{text('app.back')}</a></nav>
        <h1 tabIndex={-1}>{text('analysis.title')}</h1>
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
  const { state, player, played, lastTiles } = moment;
  const input = useMemo(() => inputOf(moment, mode), [moment, mode]);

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
  const base = useMemo<TurnStart>(() => ({ rack: state.racks[player]!, table: state.table, opened: state.opened[player]!, openingPoints: state.config.openingPoints }), [state, player, tried]);
  const start = useMemo(() => (step === 0 ? base : { ...base, table: tables[step]! }), [base, tables, step]);

  useEffect(() => {
    if (!isPlaying || step >= tables.length - 1) return;
    const timer = setTimeout(() => setDraft((now) => (now.shown ? { ...now, shown: { ...now.shown, step: step + 1 } } : now)), STEP_PAUSE);
    return () => clearTimeout(timer);
  }, [isPlaying, step, tables]);

  // Sans nouvelle entrée dans l'historique : le bouton retour quitte l'analyse.
  const onIndex = useCallback((next: number) => window.location.replace(hrefOf('analysis', { partie: id, coup: next })), [id]);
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
        idle={text('analysis.idle')}
        opponents={state.seats.flatMap((seat, i) => (i === player ? [] : [{
          name: seat.name, face: faceOfPlayer(seat), tiles: state.racks[i]!.length, ...(seat.kind === 'bot' ? { level: seat.level } : {}),
        }]))}
        poolCount={state.pool.length}
        lastTiles={lastTiles}
        drawn={NOTHING}
        menu={(
          <a className="menu-button" href={hrefOf('history')} aria-label={text('history.title')} title={text('history.title')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </a>
        )}
        playLabel={text('analysis.try')}
        onPlay={onPlay}
        panel={(
          <AnalysisPanel
            moment={moment} index={index} count={record.actions.length} onIndex={onIndex}
            mode={mode} onMode={setMode}
            lines={lines} simulations={update?.simulations ?? 0} isRunning={isRunning} failed={failed} onToggle={toggle}
            tried={tried.map((table) => keyOf({ type: 'play', table }, state.table))}
            shown={shown && { ...shown, step }} onShow={onShow} tables={tables}
          />
        )}
      />
    </main>
  );
}
