import { useState, type ReactNode } from 'react';
import { tileId, type Color, type TableSet, type TileId } from '@rumikube/bridge';
import { GameTable, type TablePlayer } from '../table/GameTable';
import type { TurnStart } from '../table/turn';
import { useCore } from '../useCore';
import { useText } from '../useText';

// Position fixe pour essayer les gestes, en attendant de vraies parties (B3).
const read = (text: string): TileId[] =>
  text.split(' ').map((t) => (t === 'J' ? 104 : tileId(t[0] as Color, Number.parseInt(t.slice(1), 10), t.endsWith("'") ? 1 : 0)));

const TABLE: TableSet[] = ['R3 R4 R5 R6 R7', 'K9 B9 O9', 'B1 B2 B3 B4', 'O10 O11 O12 O13', 'K4 R4\' O4', 'K6 K7 K8']
  .map((tiles, i) => ({ id: `s${i}`, tiles: read(tiles) }));
const RACK = read("K1 K2 K9' R5' R9 R13 B7 B8 B10 O1 O3 O3' O6 J");
const POOL = read("K3 R10 B12 O7 K12 R8 B5 O9' K5 R2");
const LAST = read('K6 K7 K8');
const NONE: TileId[] = [];

const PLAYERS: TablePlayer[] = [{ name: 'Léo', face: 'fox', tiles: 12 }, { name: 'Mia', face: 'owl', tiles: 7 }];

interface Practice { turn: number; start: TurnStart; pool: TileId[]; drawn: TileId[] }

/** Une table où l'on joue seul, sans fin de partie. */
export function FreeTable({ rack, table, pool: allPool, last = NONE, players = [], menu, clock }: {
  rack: TileId[]; table: TableSet[]; pool: TileId[]; last?: TileId[]; players?: TablePlayer[]; menu?: ReactNode; clock?: ReactNode;
}) {
  const text = useText();
  const core = useCore();
  const [{ turn, start, pool, drawn }, setPractice] = useState<Practice>({ turn: 1, start: { rack, table, opened: true, openingPoints: 30 }, pool: allPool, drawn: NONE });

  const next = (table: TableSet[], drawn: TileId[]) => {
    const onTable = new Set(table.flatMap((set) => set.tiles));
    setPractice({
      turn: turn + 1,
      start: { ...start, table, rack: [...start.rack.filter((tile) => !onTable.has(tile)), ...drawn] },
      pool: pool.slice(drawn.length),
      drawn,
    });
  };

  return (
    <main>
      <h1 className="sr-only" tabIndex={-1}>{text('table.title')}</h1>
      {core ? (
        <GameTable
          myTurn
          rules={core}
          start={start}
          opponents={players}
          poolCount={pool.length}
          lastTiles={turn === 1 ? last : NONE}
          drawn={drawn}
          menu={menu}
          clock={clock}
          onPlay={(table) => { next(table, []); return true; }}
          onDraw={() => next(start.table, pool.slice(0, 1))}
        />
      ) : null}
    </main>
  );
}

export const PracticeTable = () => <FreeTable rack={RACK} table={TABLE} pool={POOL} last={LAST} players={PLAYERS} />;
