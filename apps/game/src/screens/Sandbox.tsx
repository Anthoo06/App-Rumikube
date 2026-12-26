import { useMemo, useState } from 'react';
import { DEFAULT_RULES, botSeats } from '../game/match';
import { hrefOf } from '../router';
import { Icon } from '../ui/Icon';
import { useCore } from '../useCore';
import { useText } from '../useText';
import { FreeTable } from './PracticeTable';

/** Une main au hasard et toute la pioche, sans adversaire. */
export function Sandbox() {
  const text = useText();
  const core = useCore();
  const [seed, setSeed] = useState<string>(() => crypto.randomUUID());
  const deal = useMemo(() => core?.createGame(seed, botSeats('', [{ level: 0, persona: 'balanced' }]), DEFAULT_RULES), [core, seed]);
  if (!deal) return null;
  return (
    <FreeTable key={seed} rack={deal.racks[0]!} table={deal.table} pool={[...deal.pool, ...deal.racks[1]!]}
      menu={<a className="round" href={hrefOf('modes')} aria-label={text('modes.title')}><Icon name="back" /></a>}
      clock={<button type="button" className="round" aria-label={text('sandbox.again')} title={text('sandbox.again')} onClick={() => setSeed(crypto.randomUUID())}><Icon name="shuffle" /></button>} />
  );
}
