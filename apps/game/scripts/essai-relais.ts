// Vérifie que les vrais relais font passer les messages, chacun séparément. `node scripts/essai-relais.ts`
import { RELAYS, connectRelays } from '../src/online/relay.ts';
import { newCode, seal, secretOf, unseal } from '../src/online/secret.ts';

const COUNT = 30;
const LIMIT = 25_000;

async function check(url: string): Promise<boolean> {
  const secret = await secretOf(newCode());
  const received = new Map<number, number>();
  const sentAt = new Map<number, number>();
  const started = Date.now();
  const ready = [0, 0];
  const clients = ready.map((_, i) => connectRelays(secret.topic, async (payload) => {
    if (i === 0) return;
    const { n } = await unseal(secret, payload) as { n: number };
    received.set(n, Date.now() - sentAt.get(n)!);
  }, (isOnline) => { ready[i] = isOnline ? Date.now() - started : 0; }, [url]));
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  while (!ready.every(Boolean) && Date.now() - started < LIMIT) await wait(100);
  if (ready.every(Boolean)) {
    for (let n = 0; n < COUNT; n++) {
      sentAt.set(n, Date.now());
      // Le dernier a la taille d'un long rattrapage.
      clients[0]!.send(await seal(secret, { n, text: 'x'.repeat(n === COUNT - 1 ? 60_000 : 300) }));
      await wait(200);
    }
    await wait(3000);
  }
  for (const client of clients) client.close();
  const times = [...received.values()].sort((a, b) => a - b);
  const isGood = received.size === COUNT;
  console.log(`${isGood ? '✓' : '✗'} ${url} : connexion ${Math.max(...ready)} ms, reçus ${received.size}/${COUNT}, trajet médian ${times[times.length >> 1] ?? '?'} ms, long message ${received.get(COUNT - 1) ?? '?'} ms`);
  return isGood;
}

const good = (await Promise.all(RELAYS.map(check))).filter(Boolean).length;
console.log(`${good} relais sur ${RELAYS.length}`);
process.exit(good >= 2 ? 0 : 1);
