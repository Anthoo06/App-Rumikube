// Composer une position tuile par tuile, puis l'analyser, la jouer ou la partager.
import { useState } from 'react';
import { JOKER_KIND, kindOf, type CoreApi, type Position, type TileKind } from '@rumikube/bridge';
import { addTile, canAdd, canBeEndgame, isEndgame, isKnown, newPosition, problemOf, readPosition, removeTile, setCount, setCurrent, setEndgame, setPlayers, sizeOf, spareOf, toggleOpened, type Draft, type Place } from '../editor/position';
import { ShareDialog } from '../editor/ShareDialog';
import { useCurrentGame } from '../game/current';
import { BOT_NAMES, ME } from '../game/match';
import { loadSetup } from '../game/setup';
import { hrefOf, useParams } from '../router';
import { useSavedMatch } from '../storage/hooks';
import { sortRack } from '../table/turn';
import { Avatar, faceOfPlayer } from '../ui/Avatar';
import { Choice } from '../ui/Choice';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { Tile, tileName } from '../ui/Tile';
import { useCore } from '../useCore';
import { useLanguage, useText } from '../useText';
import './Editor.css';

const KINDS = Array.from({ length: JOKER_KIND }, (_, kind) => kind as TileKind);

export function EditorScreen() {
  const text = useText();
  const core = useCore();
  const shared = useParams().get('p');
  if (!core) return null;
  const position = shared === null ? newPosition() : readPosition(core, shared);
  if (position) return <Editor core={core} position={position} />;
  return (
    <main className="page">
      <PageHeader title={text('editor.title')} />
      <p role="alert">{text('editor.unreadable')}</p>
      <a className="button" href={hrefOf('position')}>{text('editor.new')}</a>
    </main>
  );
}

function Editor({ core, position }: { core: CoreApi; position: Position }) {
  const text = useText();
  const language = useLanguage();
  const start = useCurrentGame((game) => game.start);
  const saved = useSavedMatch();
  const [chosen, setPlace] = useState<Place>({ zone: 'table', set: position.table.length });
  const [isStarting, setStarting] = useState(false);
  // L'adresse peut changer sans nous : retour du navigateur, texte collé.
  const place: Place = chosen.zone === 'rack'
    ? (chosen.player < position.racks.length ? chosen : { zone: 'table', set: position.table.length })
    : { zone: 'table', set: Math.min(chosen.set, position.table.length) };

  const { table, racks, opened, current, poolCount } = position;
  const problem = problemOf(core, position);
  const notation = core.formatPosition(position);
  const nameOf = (player: number) => (player === ME ? text('game.me') : BOT_NAMES[player - 1]!);
  const faceOf = (player: number) => faceOfPlayer({ kind: player === ME ? 'human' : 'bot', name: nameOf(player) });

  const handOf = (player: number) => (player === ME ? text('table.rack') : text('analysis.rack', { name: nameOf(player) }));
  const adder = (kind: TileKind) => (
    <button key={kind} type="button" className={kind === JOKER_KIND ? 'joker' : undefined} aria-label={text('editor.add', { tile: tileName(language, kind) })} disabled={!canAdd(position, place, kind)} onClick={() => apply(addTile(core, position, place, kind))}>
      <Tile kind={kind} />
    </button>
  );

  // Sans nouvelle entrée dans l'historique : le bouton retour quitte l'éditeur.
  const change = (next: Position) => window.location.replace(hrefOf('position', { p: core.formatPosition(next) }));
  const apply = (draft: Draft) => { setPlace(draft.place); change(draft.position); };

  const play = async () => {
    setStarting(true);
    try {
      await start(loadSetup(), text('game.me'), position);
      window.location.hash = hrefOf('game');
    } finally {
      setStarting(false);
    }
  };

  return (
    <main className="editor">
      <div className="top">
        <PageHeader title={text('editor.title')} />
        <a className="icon" href={hrefOf('position')} aria-label={text('editor.clear')} title={text('editor.clear')} onClick={() => setPlace({ zone: 'table', set: 0 })}><Icon name="trash" /></a>
        <ShareDialog core={core} notation={notation} onRead={(next) => { setPlace({ zone: 'table', set: next.table.length }); change(next); }} />
      </div>

      <div className="work">
        <section className="preview table" aria-label={text('table.board')}>
          {table.map((set, i) => {
            const isActive = place.zone === 'table' && place.set === i;
            const check = core.checkSet(set.tiles);
            return (
              <div
                key={set.id} role="group" className="set" data-active={isActive || undefined} data-invalid={!check.ok || undefined}
                aria-label={text(check.ok ? 'editor.set' : 'editor.set.invalid', { number: i + 1 })}
                // Un premier toucher choisit la combinaison, le suivant retire la tuile touchée.
                onClickCapture={(event) => { if (!isActive) { event.stopPropagation(); setPlace({ zone: 'table', set: i }); } }}
              >
                {set.tiles.map((tile) => <span key={tile} onClick={() => apply(removeTile(position, place, tile))}><Tile id={tile} kind={kindOf(tile)} /></span>)}
              </div>
            );
          })}
          <button type="button" className="slot" aria-label={text('editor.set.new')} title={text('editor.set.new')} aria-pressed={place.zone === 'table' && place.set === table.length} onClick={() => setPlace({ zone: 'table', set: table.length })}><Icon name="plus" /></button>
        </section>

        <ul className="hands">
          {racks.map((rack, player) => {
            const name = nameOf(player);
            const isActive = place.zone === 'rack' && place.player === player;
            const count = sizeOf(rack);
            return (
              <li key={player} className="card" data-active={isActive || undefined}>
                <button type="button" className="who" aria-label={`${handOf(player)}, ${count}`} title={handOf(player)} aria-pressed={isActive} onClick={() => setPlace({ zone: 'rack', player })}>
                  <Avatar face={faceOf(player)} /><b className="count">{count}</b>
                </button>
                {isKnown(rack) && rack.length > 0 ? (
                  <div className="tiles">
                    {sortRack(rack, 'color').map((tile) => <span key={tile} onClick={() => apply(removeTile(position, place, tile))}><Tile id={tile} kind={kindOf(tile)} /></span>)}
                  </div>
                ) : player === current ? <div className="tiles" /> : (
                  <div className="stepper">
                    <button type="button" className="icon" aria-label={text('editor.less', { name })} disabled={count <= 1} onClick={() => change(setCount(position, player, count - 1))}><Icon name="minus" /></button>
                    <button type="button" className="icon" aria-label={text('editor.more', { name })} disabled={spareOf(position) <= 0} onClick={() => change(setCount(position, player, count + 1))}><Icon name="plus" /></button>
                  </div>
                )}
                <div className="flags">
                  <button type="button" className="chip" aria-pressed={player === current} aria-label={text('editor.turn.of', { name })} onClick={() => change(setCurrent(position, player))}>{text('editor.turn')}</button>
                  <button type="button" className="chip" aria-pressed={opened[player]!} aria-label={text('editor.opened.by', { name })} onClick={() => change(toggleOpened(position, player))}>{text('editor.opened')}</button>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="rules">
          <Choice
            name="players" title={text('editor.players')} value={String(racks.length)}
            options={['2', '3', '4'].map((value) => ({ value, label: value }))}
            onChange={(value) => change(setPlayers(position, Number(value)))}
          />
          <button type="button" className="chip pool" aria-pressed={isEndgame(position)} disabled={!canBeEndgame(position)} title={text('editor.endgame')} aria-label={`${text('table.pool', { count: poolCount })}. ${text('editor.endgame')}`} onClick={() => change(setEndgame(position, !isEndgame(position)))}>
            <Icon name="pool" /> {poolCount}
          </button>
        </div>

      </div>

      <div className="palette">
        <div className="go">
          {problem ? <p role="status">{text(problem === 'mine' && current === ME ? 'editor.problem.me' : `editor.problem.${problem}`, { name: nameOf(current) })}</p> : (
            <>
              <a className="button" href={hrefOf('analysis', { position: notation })}>{text('analysis.open')}</a>
              <button type="button" className="button quiet" disabled={isStarting} aria-describedby={saved ? 'replaces' : undefined} onClick={() => void play()}>{text('home.play')}</button>
            </>
          )}
          {adder(JOKER_KIND)}
        </div>
        {!problem && saved ? <p id="replaces" className="replaces">{text('new.replaces')}</p> : null}
        <div className="grid" role="group" aria-label={text('editor.tiles')}>
          {KINDS.map(adder)}
        </div>
      </div>
    </main>
  );
}
