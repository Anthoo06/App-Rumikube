// À côté ou sous la table : les chances de chacun, les meilleurs coups et leurs étapes.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { faceOf, kindOf, type EngineMove, type Evaluation, type Line, type PlayerIndex, type Reason, type Seat, type TableSet, type TileId, type TileOdds } from '@rumikube/bridge';
import { sortRack } from '../table/turn';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Icon, type IconName } from '../ui/Icon';
import { Tile, tileName } from '../ui/Tile';
import { useLanguage, useText } from '../useText';
import { isPlayed, keyOf, percents, stepText, type AnalysisMode, type Moment } from './analysis';
import { useOdds } from './useAnalysis';
import './Analysis.css';

export interface Shown { key: string; step: number }

export interface PanelProps {
  moment: Moment;
  /** Les tours d'une partie. `index` part de 0. */
  turns?: { index: number; count: number; onIndex: (index: number) => void };
  /** Pour ouvrir les mains, si on les connaît. */
  hands?: { mode: AnalysisMode; onMode: (mode: AnalysisMode) => void };
  hasOdds?: boolean;
  editHref?: string;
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
  const { moment, turns, hands, hasOdds = true, editHref, lines, simulations, isRunning, failed, onToggle, shown } = props;
  const { seats } = moment.state;
  const text = useText();
  const language = useLanguage();
  const [isOdds, setOdds] = useState(false);
  const open = hands?.mode === 'open';
  const about = lines.find((line) => keyOf(line.move, moment.state.table) === shown?.key) ?? lines[0];
  const isExact = about?.evaluation.exact ?? false;

  return (
    <aside className="analysis" aria-label={text('analysis.title')}>
      {turns ? <Turns {...turns} seat={seats[moment.player]!} /> : null}

      <Chances seats={seats} evaluation={about?.evaluation} />

      <div className="controls">
        <p role="status" className={failed ? undefined : 'sr-only'}>{failed ? text('analysis.failed') : lines.length === 0 ? text('analysis.thinking') : isExact ? text('analysis.exact') : text('analysis.simulations', { count: new Intl.NumberFormat(language).format(simulations) })}</p>
        {isExact ? null : <Chip icon={isRunning ? 'pause' : 'play'} label={text(isRunning ? 'analysis.pause' : 'analysis.resume')} onClick={onToggle} />}
        {hands ? <Chip icon="eye" label={text('analysis.openHands')} pressed={open} onClick={() => { hands.onMode(open ? 'player' : 'open'); setOdds(false); }} /> : null}
        {open || !hasOdds ? null : <Chip icon="odds" label={text('analysis.odds')} pressed={isOdds} onClick={() => setOdds(!isOdds)} />}
        {editHref ? <a className="icon" href={editHref} aria-label={text('analysis.edit')} title={text('analysis.edit')}><Icon name="position" /></a> : null}
      </div>

      {isOdds ? <Odds moment={moment} /> : <Lines {...props} />}

      {open ? seats.map((seat, player) => (player === moment.player ? null : (
        <section key={player} className="hand">
          <h2 aria-label={text('analysis.rack', { name: seat.name })}><Avatar face={faceOfPlayer(seat)} /></h2>
          <Tiles tiles={sortRack(moment.state.racks[player]!, 'color')} />
        </section>
      ))) : null}
    </aside>
  );
}

function Turns({ index, count, onIndex, seat }: NonNullable<PanelProps['turns']> & { seat: Seat }) {
  const text = useText();
  return (
    <div className="turns">
      <button type="button" className="icon" aria-label={text('analysis.previous')} disabled={index === 0} onClick={() => onIndex(index - 1)}><Icon name="back" /></button>
      <div>
        <b aria-label={text('analysis.turn', { turn: index + 1, turns: count, name: seat.name })}><Avatar face={faceOfPlayer(seat)} /> {index + 1} / {count}</b>
        <input type="range" min={0} max={count - 1} value={index} aria-label={text('analysis.turn.pick')} onChange={(event) => onIndex(event.target.valueAsNumber)} />
      </div>
      <button type="button" className="icon" aria-label={text('analysis.next')} disabled={index === count - 1} onClick={() => onIndex(index + 1)}><Icon name="forward" /></button>
    </div>
  );
}

const Chip = ({ icon, label, pressed, onClick }: { icon: IconName; label: string; pressed?: boolean; onClick: () => void }) => (
  <button type="button" className="icon" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}><Icon name={icon} /></button>
);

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
  return <span className="move"><Tiles tiles={sortRack(move.tiles, 'color')} /></span>;
}

function Details({ line, moment, step, tables, onStep }: { line: Line; moment: Moment; step: number; tables: TableSet[][]; onStep: (step: number) => void }) {
  const text = useText();
  const language = useLanguage();
  const { move, reasons, continuation } = line;
  const { seats } = moment.state;
  const steps = move.type === 'play' ? move.steps : [];
  // Une seule raison suffit ; les points retirés se voient déjà aux tuiles.
  const reason = reasons.find(({ code }) => code !== 'sheds-points');
  const root = useRef<HTMLDivElement>(null);
  // Les accolades comptent : Chrome rend ici une promesse, que React prendrait pour un nettoyage.
  useEffect(() => { root.current!.scrollIntoView({ block: 'nearest' }); }, []);
  return (
    <div ref={root} className="details">
      {steps.length > 0 ? (
        <div className="steps" role="group" aria-label={text('analysis.steps')}>
          <button type="button" className="icon" aria-label={text('analysis.step.back')} disabled={step === 0} onClick={() => onStep(step - 1)}><Icon name="back" /></button>
          <p aria-live="polite">{step} / {steps.length}<span className="sr-only"> {step > 0 ? stepText(language, steps[step - 1]!, tables[step - 1]!) : null}</span></p>
          <button type="button" className="icon" aria-label={text('analysis.step.forward')} disabled={step === steps.length} onClick={() => onStep(step + 1)}><Icon name="forward" /></button>
        </div>
      ) : null}
      {reason ? <p><Why reason={reason} /></p> : null}
      {continuation.length > 0 ? (
        <div className="reply" role="group" aria-label={text('analysis.reply')}>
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
      {found ? (
        <p aria-live="polite">
          <Tile kind={found.kind} />
          <span aria-label={text('analysis.odds.pool', { tile: tileName(language, found.kind), percent: percent(found.pool) })}><Icon name="pool" /> {percent(found.pool)} %</span>
          {found.players.map((rate, i) => (i === moment.player ? null : (
            <span key={i} aria-label={text('analysis.odds.player', { percent: percent(rate), name: moment.state.seats[i]!.name })}><Avatar face={faceOfPlayer(moment.state.seats[i]!)} /> {percent(rate)} %</span>
          )))}
        </p>
      ) : null}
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
