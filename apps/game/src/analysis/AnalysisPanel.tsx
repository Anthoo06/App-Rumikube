// À côté ou sous la table : les chances de chacun, les meilleurs coups et leurs étapes.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { faceOf, kindOf, type EngineMove, type Evaluation, type Line, type PlayerIndex, type Reason, type Seat, type TableSet, type TileId, type TileOdds } from '@rumikube/bridge';
import type { TextKey } from '../i18n';
import { sortRack } from '../table/turn';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Rich } from '../ui/Rich';
import { Tile, tileName } from '../ui/Tile';
import { useLanguage, useText } from '../useText';
import { isPlayed, keyOf, percents, stepText, type AnalysisMode, type Moment } from './analysis';
import { useOdds } from './useAnalysis';
import './Analysis.css';

const HELP: readonly TextKey[] = ['help.analysis.how', 'help.analysis.win-rate', 'help.analysis.margin', 'help.analysis.exact', 'help.analysis.fair', 'help.analysis.line', 'help.odds.unlocks'];

export interface Shown { key: string; step: number }

interface PanelProps {
  moment: Moment;
  /** Numéro du tour, à partir de 0. */
  index: number;
  count: number;
  onIndex: (index: number) => void;
  mode: AnalysisMode;
  onMode: (mode: AnalysisMode) => void;
  lines: Line[];
  simulations: number;
  isRunning: boolean;
  failed: boolean;
  onToggle: () => void;
  /** Les coups essayés par l'utilisateur. */
  tried: readonly string[];
  shown: Shown | null;
  onShow: (shown: Shown | null, play?: boolean) => void;
  /** Les tables de chaque étape du coup montré. */
  tables: TableSet[][];
}

export function AnalysisPanel(props: PanelProps) {
  const { moment, index, count, onIndex, mode, onMode, lines, simulations, isRunning, failed, onToggle, shown } = props;
  const { seats } = moment.state;
  const text = useText();
  const language = useLanguage();
  const [tab, setTab] = useState<'lines' | 'odds' | 'help'>('lines');
  const pick = (next: 'odds' | 'help') => setTab(tab === next ? 'lines' : next);
  const open = mode === 'open';
  const about = lines.find((line) => keyOf(line.move, moment.state.table) === shown?.key) ?? lines[0];
  const isExact = about?.evaluation.exact ?? false;

  return (
    <aside className="analysis" aria-label={text('analysis.title')}>
      <div className="turns">
        <button type="button" className="icon" aria-label={text('analysis.previous')} disabled={index === 0} onClick={() => onIndex(index - 1)}><Arrow to="left" /></button>
        <div>
          <b><Avatar face={faceOfPlayer(seats[moment.player]!)} /> {text('analysis.turn', { turn: index + 1, turns: count, name: seats[moment.player]!.name })}</b>
          <input type="range" min={0} max={count - 1} value={index} aria-label={text('analysis.turn.pick')} onChange={(event) => onIndex(event.target.valueAsNumber)} />
        </div>
        <button type="button" className="icon" aria-label={text('analysis.next')} disabled={index === count - 1} onClick={() => onIndex(index + 1)}><Arrow to="right" /></button>
      </div>

      <Chances seats={seats} evaluation={about?.evaluation} />

      <div className="controls">
        <p role="status">{failed ? text('analysis.failed') : lines.length === 0 ? text('analysis.thinking') : isExact ? text('analysis.exact') : text('analysis.simulations', { count: new Intl.NumberFormat(language).format(simulations) })}</p>
        {isExact ? null : <Chip icon={isRunning ? 'pause' : 'play'} label={text(isRunning ? 'analysis.pause' : 'analysis.resume')} onClick={onToggle} />}
        <Chip icon="eye" label={text('analysis.openHands')} pressed={open} onClick={() => { onMode(open ? 'player' : 'open'); setTab('lines'); }} />
        {open ? null : <Chip icon="odds" label={text('analysis.odds')} pressed={tab === 'odds'} onClick={() => pick('odds')} />}
        <Chip icon="help" label={text('analysis.help')} pressed={tab === 'help'} onClick={() => pick('help')} />
      </div>

      {tab === 'help' ? <div className="help">{HELP.map((key) => <p key={key}><Rich text={text(key)} /></p>)}</div>
        : tab === 'odds' ? <Odds moment={moment} />
        : <Lines {...props} />}

      {open ? seats.map((seat, player) => (player === moment.player ? null : (
        <section key={player} className="hand">
          <h2><Avatar face={faceOfPlayer(seat)} /> {text('analysis.rack', { name: seat.name })}</h2>
          <Tiles tiles={sortRack(moment.state.racks[player]!, 'color')} />
        </section>
      ))) : null}
    </aside>
  );
}

const ICONS = {
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4.5l12 7.5-12 7.5z',
  eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  odds: 'M19 5L5 19M7.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM16.5 14a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  help: 'M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.1-1.5 2.3M12 18.5v.1',
};

const Chip = ({ icon, label, pressed, onClick }: { icon: keyof typeof ICONS; label: string; pressed?: boolean; onClick: () => void }) => (
  <button type="button" className="icon" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[icon]} /></svg>
  </button>
);

const Arrow = ({ to }: { to: 'left' | 'right' }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={to === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>;

const Tiles = ({ tiles }: { tiles: readonly TileId[] }) => <span className="tiles">{tiles.map((tile) => <Tile key={tile} kind={kindOf(tile)} />)}</span>;

/** La barre d'évaluation : une part par joueur. */
function Chances({ seats, evaluation }: { seats: Seat[]; evaluation: Evaluation | undefined }) {
  const text = useText();
  const shares = evaluation ? percents(evaluation.winRate) : null;
  return (
    <div className="chances" role="group" aria-label={text('analysis.chances')}>
      <ul>
        {seats.map((seat, i) => (
          <li key={i} aria-label={shares ? text('analysis.chances.of', { name: seat.name, percent: shares[i]! }) : seat.name}>
            <Avatar face={faceOfPlayer(seat)} /> <b>{shares ? `${shares[i]} %` : '…'}</b>
          </li>
        ))}
      </ul>
      <div className="bar" aria-hidden="true">
        {seats.map((seat, i) => <i key={i} className={`share-${faceOfPlayer(seat)}`} style={{ flexGrow: evaluation ? evaluation.winRate[i]! : 1 }} />)}
      </div>
    </div>
  );
}

function Lines({ moment, lines, tried, shown, onShow, tables }: PanelProps) {
  const text = useText();
  const { table } = moment.state;
  return (
    <ol className="lines" aria-label={text('analysis.lines')}>
      {lines.map((line) => {
        const key = keyOf(line.move, table);
        const isOpen = shown?.key === key;
        const { winRate, margin, exact } = line.evaluation;
        const played = isPlayed(moment, line.move);
        return (
          <li key={key} data-open={isOpen || undefined}>
            <button type="button" aria-expanded={isOpen} onClick={() => (isOpen ? onShow(null) : onShow({ key, step: 0 }, true))}>
              <span className="rate"><b>{Math.round(winRate[moment.player]! * 100)} %</b>{exact ? null : <small>{text('analysis.margin', { margin: Math.max(1, Math.round(margin * 100)) })}</small>}</span>
              <Move move={line.move} />
              {played ? <span className="tag">{text('analysis.played')}</span> : tried.includes(key) ? <span className="tag">{text('analysis.tried')}</span> : null}
            </button>
            {isOpen ? <Details line={line} moment={moment} step={shown.step} tables={tables} onStep={(step) => onShow({ key, step })} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

function Move({ move }: { move: EngineMove }) {
  const text = useText();
  if (move.type !== 'play') return <span className="move">{text(move.type === 'draw' ? 'table.draw' : 'table.pass')}</span>;
  const rearranges = move.steps.some(({ from }) => from.kind === 'set');
  return <span className="move"><Tiles tiles={sortRack(move.tiles, 'color')} />{rearranges ? <small>{text('analysis.rearranges')}</small> : null}</span>;
}

function Details({ line, moment, step, tables, onStep }: { line: Line; moment: Moment; step: number; tables: TableSet[][]; onStep: (step: number) => void }) {
  const text = useText();
  const language = useLanguage();
  const { move, evaluation: { exact, turnsToEnd }, reasons, continuation } = line;
  const { seats } = moment.state;
  const steps = move.type === 'play' ? move.steps : [];
  const isOpening = reasons.some(({ code }) => code === 'opens');
  const root = useRef<HTMLDivElement>(null);
  // Les accolades comptent : Chrome rend ici une promesse, que React prendrait pour un nettoyage.
  useEffect(() => { root.current!.scrollIntoView({ block: 'nearest' }); }, []);
  return (
    <div ref={root} className="details">
      {steps.length > 0 ? (
        <div className="steps" role="group" aria-label={text('analysis.steps')}>
          <button type="button" className="icon" aria-label={text('analysis.step.back')} disabled={step === 0} onClick={() => onStep(step - 1)}><Arrow to="left" /></button>
          <p aria-live="polite"><b>{step} / {steps.length}</b> {step > 0 ? stepText(language, steps[step - 1]!, tables[step - 1]!) : null}</p>
          <button type="button" className="icon" aria-label={text('analysis.step.forward')} disabled={step === steps.length} onClick={() => onStep(step + 1)}><Arrow to="right" /></button>
        </div>
      ) : null}
      <ul>
        {exact && turnsToEnd ? <li>{text(turnsToEnd === 1 ? 'analysis.exact.turn' : 'analysis.exact.turns', { turns: turnsToEnd })}</li> : null}
        {reasons.filter(({ code }) => !(isOpening && code === 'sheds-points')).map((reason) => <li key={reason.code}><Why reason={reason} /></li>)}
      </ul>
      {continuation.length > 0 ? (
        <div className="reply">
          <h3>{text(exact ? 'analysis.reply.exact' : 'analysis.reply')}</h3>
          {continuation.map((next, i) => {
            const player = ((moment.player + 1 + i) % seats.length) as PlayerIndex;
            return <p key={i}><Avatar face={faceOfPlayer(seats[player]!)} /> <span className="sr-only">{seats[player]!.name}</span> <Move move={next} /></p>;
          })}
        </div>
      ) : null}
    </div>
  );
}

function Why({ reason }: { reason: Reason }): ReactNode {
  const text = useText();
  if (reason.code !== 'useful-draws') return text(`analysis.reason.${reason.code}`, { ...reason });
  return <>{text('analysis.reason.useful-draws', { count: reason.count })} <span className="tiles">{reason.kinds.map((kind) => <Tile key={kind} kind={kind} />)}</span></>;
}

/** Où peut être chaque tuile : la jauge donne la chance qu'elle soit dans la pioche. */
function Odds({ moment }: { moment: Moment }) {
  const text = useText();
  const language = useLanguage();
  const odds = useOdds(moment.view);
  const [chosen, setChosen] = useState<TileOdds['kind'] | null>(null);
  if (!odds) return <p>{text('analysis.thinking')}</p>;
  const found = odds.find(({ kind }) => kind === chosen);
  const percent = (rate: number) => Math.round(rate * 100);
  return (
    <div className="odds">
      <p aria-live="polite">
        {found
          ? [text('analysis.odds.pool', { tile: tileName(language, found.kind), percent: percent(found.pool) }), ...found.players.flatMap((rate, i) =>
            (i === moment.player ? [] : [text('analysis.odds.player', { percent: percent(rate), name: moment.state.seats[i]!.name })]))].join(', ')
          : text('analysis.odds.pick', { count: odds.filter(({ unlocks }) => unlocks).length })}
      </p>
      <div className="grid">
        {odds.map(({ kind, pool, unlocks }) => {
          const name = text('analysis.odds.pool', { tile: unlocks ? text('analysis.odds.useful', { tile: tileName(language, kind) }) : tileName(language, kind), percent: percent(pool) });
          return (
            <button key={kind} type="button" aria-label={name} aria-pressed={kind === chosen} data-useful={unlocks || undefined} data-gone={pool === 0 || undefined} className={faceOf(kind).joker ? 'joker' : undefined} onClick={() => setChosen(kind === chosen ? null : kind)}>
              <Tile kind={kind} />
              <i style={{ '--part': pool } as CSSProperties} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
