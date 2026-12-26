import { afterEach, expect, test, vi } from 'vitest';
import { Friends, type Contact } from './friends';
import { newIdentity, readTag, sharedKey, showTag, tagOf, type Identity } from './identity';
import { seal, secretOf } from './secret';

type Device = { friends: Friends; identity: Identity; kept: readonly Contact[]; isOff: boolean };
let devices: Device[] = [];
const seen: { payload: Uint8Array<ArrayBuffer>; topic: string }[] = [];

async function device(name: string, identity?: Identity, contacts: readonly Contact[] = []): Promise<Device> {
  const known = identity ?? await newIdentity();
  const mine: Device = { identity: known, kept: contacts, isOff: false, friends: null! };
  mine.friends = new Friends({
    identity: known, contacts, name: () => name,
    onContacts: (kept) => { mine.kept = kept; },
    // Deux relais : tout arrive deux fois, à tous ceux qui écoutent cette adresse.
    send: (payload, topic) => {
      if (mine.isOff) return;
      seen.push({ payload, topic });
      for (const other of devices) void other.friends.topic().then((its) => { if (its === topic && !other.isOff) { void other.friends.receive(payload); void other.friends.receive(payload); } });
    },
  });
  devices.push(mine);
  mine.friends.beat(true);
  return mine;
}
afterEach(() => {
  for (const { friends } of devices) friends.close();
  devices = [];
});
const contact = ({ friends }: Device, tag: string) => friends.view().contacts.find((other) => other.tag === tag);
const until = (check: () => void) => vi.waitFor(check, { timeout: 5000, interval: 5 });
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

async function befriend(a: Device, b: Device) {
  a.friends.add(b.identity.tag, '');
  await until(() => expect(contact(b, a.identity.tag)?.state).toBe('asked'));
  b.friends.accept(a.identity.tag);
  await until(() => { for (const [one, two] of [[a, b], [b, a]] as const) expect(one.friends.view().online).toContain(two.identity.tag); });
}

test('le tag se relit, avec ou sans le nom, et vient de la clé', async () => {
  const { tag, publicKey } = await newIdentity();
  expect(readTag(showTag('Ana#1', tag))).toBe(tag);
  expect(readTag(tag.toLowerCase())).toBe(tag);
  expect(readTag('Ana#')).toBe(null);
  expect(await tagOf(publicKey)).toBe(tag);
});

test('demander, accepter, se voir connectés, inviter, retirer', async () => {
  const [ana, tom] = [await device('Ana'), await device('Tom')];
  expect(ana.friends.add(ana.identity.tag, '')).toBe(false);
  await befriend(ana, tom);
  expect(contact(ana, tom.identity.tag)!.name).toBe('Tom');
  expect(contact(tom, ana.identity.tag)!.name).toBe('Ana');

  ana.friends.invite(tom.identity.tag, 'ABCDEFGH');
  await until(() => expect(ana.friends.view().invited).toContain(tom.identity.tag));
  expect(tom.friends.view().invites).toEqual([{ tag: ana.identity.tag, name: 'Ana', code: 'ABCDEFGH' }]);
  tom.friends.dismiss('ABCDEFGH');
  expect(tom.friends.view().invites).toEqual([]);

  tom.friends.remove(ana.identity.tag);
  await until(() => expect(ana.friends.view().contacts).toEqual([]));
  expect(ana.friends.view().online.size).toBe(0);
});

test('une demande attend que l’ami ouvre l’application, et tout survit à un redémarrage', async () => {
  const [ana, tom] = [await device('Ana'), await device('Tom')];
  tom.isOff = true;
  ana.friends.add(tom.identity.tag, '');
  await settle();
  expect(tom.kept).toEqual([]);
  tom.isOff = false;
  ana.friends.beat();
  await until(() => expect(tom.kept[0]?.state).toBe('asked'));
  // Ana est partie quand Tom accepte.
  ana.isOff = true;
  tom.friends.accept(ana.identity.tag);
  await settle();
  ana.friends.close();
  devices = devices.filter((other) => other !== ana);
  const back = await device('Ana', ana.identity, JSON.parse(JSON.stringify(ana.kept)));
  await until(() => expect(back.kept[0]).toMatchObject({ state: 'friend', name: 'Tom' }));
  await until(() => expect(tom.friends.view().online).toContain(ana.identity.tag));
});

test('deux demandes croisées font deux amis', async () => {
  const [ana, tom] = [await device('Ana'), await device('Tom')];
  ana.friends.add(tom.identity.tag, '');
  tom.friends.add(ana.identity.tag, '');
  await until(() => { for (const { kept } of [ana, tom]) expect(kept[0]?.state).toBe('friend'); });
});

test('refusé : il ne dérange plus, mais je peux changer d’avis', async () => {
  const [ana, tom] = [await device('Ana'), await device('Tom')];
  ana.friends.add(tom.identity.tag, '');
  await until(() => expect(tom.kept[0]?.state).toBe('asked'));
  tom.friends.refuse(ana.identity.tag);
  ana.friends.beat();
  await settle();
  expect(tom.kept[0]!.state).toBe('refused');
  expect(ana.kept[0]!.state).toBe('sent');
  tom.friends.add(ana.identity.tag, '');
  await until(() => expect(ana.kept[0]!.state).toBe('friend'));
});

test('un inconnu qui a les tags ne peut ni se faire passer pour un ami, ni lire une invitation', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const [ana, tom, eve] = [await device('Ana'), await device('Tom'), await newIdentity()];
  const box = await secretOf(`ami ${tom.identity.tag}`);
  await tom.friends.receive(await seal(box, { type: 'request', tag: ana.identity.tag, n: Date.now(), name: 'Ana', publicKey: eve.publicKey }));
  expect(tom.kept).toEqual([]);
  await befriend(ana, tom);
  for (const key of [box.key, await sharedKey(eve, tom.identity.publicKey)]) {
    await tom.friends.receive(await seal({ key }, { type: 'invite', tag: ana.identity.tag, n: Date.now() + 1000, name: 'Ana', code: 'ABCDEFGH' }));
  }
  for (const bad of [null, 4, {}, { type: 'request' }, { type: 'request', tag: 'x', n: 1, publicKey: '***' }]) await tom.friends.receive(await seal(box, bad));
  await tom.friends.receive(new Uint8Array(5));
  expect(tom.friends.view().invites).toEqual([]);
  expect(tom.kept).toHaveLength(1);

  seen.length = 0;
  ana.friends.invite(tom.identity.tag, 'ABCDEFGH');
  await until(() => expect(tom.friends.view().invites).toHaveLength(1));
  const { unseal } = await import('./secret');
  for (const { payload } of seen) expect(await unseal(box, payload)).toBe(null);
  warn.mockRestore();
});
