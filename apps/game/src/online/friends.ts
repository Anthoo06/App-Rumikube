// Les amis : demandes, présence et invitations. Personne ne garde les messages : ils n'arrivent que si l'autre a
// l'application ouverte. Une demande est donc redite tant qu'elle n'a pas de réponse. Ne connaît ni l'affichage ni le réseau.
import { sharedKey, tagOf, type Identity } from './identity';
import { readCode, seal, secretOf, unseal, type Secret } from './secret';

/** `sent` : j'attends sa réponse. `asked` : il attend la mienne. `refused` : gardé pour ne plus être dérangé. */
export type ContactState = 'sent' | 'asked' | 'friend' | 'refused';
export interface Contact { tag: string; name: string; state: ContactState; publicKey?: string }
export interface Invite { tag: string; name: string; code: string }

type Body =
  // Lisibles par quiconque connaît le tag du destinataire.
  | { type: 'request' | 'accept'; name: string; publicKey: string }
  // Lisibles par cet ami seulement. `ask` : réponds-moi.
  | { type: 'here'; name: string; ask: boolean }
  | { type: 'invite'; name: string; code: string }
  | { type: 'invited'; code: string }
  | { type: 'remove' };
/** `n` : grandit toujours. */
type Message = Body & { tag: string; n: number };

export interface FriendsView {
  tag: string;
  contacts: readonly Contact[];
  /** Les amis connectés. */
  online: ReadonlySet<string>;
  /** Les invitations reçues, la plus récente en dernier. */
  invites: readonly Invite[];
  /** Les amis qui ont bien reçu mon invitation à la table ouverte. */
  invited: ReadonlySet<string>;
}

export interface FriendsOptions {
  identity: Identity;
  contacts: readonly Contact[];
  name: () => string;
  send: (payload: Uint8Array<ArrayBuffer>, topic: string) => void;
  /** Pour l'enregistrement. */
  onContacts: (contacts: readonly Contact[]) => void;
  now?: () => number;
}

export const BEAT = 25_000;
const AWAY = 65_000;
/** Une invitation non confirmée est redite, puis abandonnée. */
const RETRY = 3000;
const TRIES = 5;
const NAME_LENGTH = 20;
/** Un inconnu qui a mon tag ne doit pas pouvoir remplir ma liste. */
const MAX_ASKED = 20;

const cleanName = (name: unknown): string => String(name ?? '').trim().slice(0, NAME_LENGTH) || '?';

export class Friends {
  readonly #options: FriendsOptions;
  readonly #now: () => number;
  readonly #listeners = new Set<() => void>();
  readonly #boxes = new Map<string, Promise<Secret>>();
  readonly #keys = new Map<string, Promise<CryptoKey>>();
  readonly #heardAt = new Map<string, number>();
  readonly #lastNumber = new Map<string, number>();
  readonly #retries = new Set<ReturnType<typeof setTimeout>>();
  #view: FriendsView;
  #number = 0;
  #sending: Promise<void> = Promise.resolve();
  #beat: ReturnType<typeof setInterval>;

  constructor(options: FriendsOptions) {
    this.#options = options;
    this.#now = options.now ?? Date.now;
    this.#view = { tag: options.identity.tag, contacts: options.contacts, online: new Set(), invites: [], invited: new Set() };
    this.#beat = setInterval(() => this.beat(), BEAT);
  }

  view = (): FriendsView => this.#view;
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  topic = async (): Promise<string> => (await this.#boxOf(this.#view.tag)).topic;

  close(): void {
    clearInterval(this.#beat);
    for (const retry of this.#retries) clearTimeout(retry);
    this.#listeners.clear();
  }

  /** Dit que je suis là, et redit les demandes sans réponse. `ask` : à l'arrivée, pour savoir qui est là. */
  beat(ask = false): void {
    this.#lookAround();
    for (const { tag, state } of this.#view.contacts) {
      if (state === 'friend') this.#send(tag, { type: 'here', name: this.#options.name(), ask });
      else if (state === 'sent') this.#sendKey(tag, 'request');
    }
  }

  /** Rend faux pour mon propre tag. S'il m'avait déjà demandé, nous voilà amis. */
  add(tag: string, name: string): boolean {
    if (tag === this.#view.tag) return false;
    const known = this.#contact(tag);
    if (known?.state === 'friend') return true;
    if (known?.publicKey) this.accept(tag);
    else {
      this.#put({ tag, name: cleanName(name || '?'), state: 'sent' });
      this.#sendKey(tag, 'request');
    }
    return true;
  }

  accept(tag: string): void {
    const contact = this.#contact(tag);
    if (!contact?.publicKey) return;
    this.#put({ ...contact, state: 'friend' });
    this.#sendKey(tag, 'accept');
    this.#send(tag, { type: 'here', name: this.#options.name(), ask: true });
  }

  refuse(tag: string): void {
    const contact = this.#contact(tag);
    if (contact) this.#put({ ...contact, state: 'refused' });
  }

  remove(tag: string): void {
    if (this.#contact(tag)?.state === 'friend') this.#send(tag, { type: 'remove' });
    this.#drop(tag);
  }

  invite(tag: string, code: string, tries = TRIES): void {
    if (tries === 0 || this.#contact(tag)?.state !== 'friend' || this.#view.invited.has(tag)) return;
    this.#send(tag, { type: 'invite', name: this.#options.name(), code });
    const retry = setTimeout(() => { this.#retries.delete(retry); this.invite(tag, code, tries - 1); }, RETRY);
    this.#retries.add(retry);
  }

  /** Une autre table : les invitations envoyées pour la précédente ne comptent plus. */
  forgetInvited(): void {
    for (const retry of this.#retries) clearTimeout(retry);
    this.#retries.clear();
    if (this.#view.invited.size > 0) this.#show({ invited: new Set() });
  }

  /** Acceptée ou non, elle quitte l'écran. */
  dismiss(code: string): void {
    this.#show({ invites: this.#view.invites.filter((invite) => invite.code !== code) });
  }

  async receive(payload: Uint8Array<ArrayBuffer>): Promise<void> {
    try {
      const open = await unseal(await this.#boxOf(this.#view.tag), payload) as Message | null;
      if (open) return await this.#readOpen(open);
      for (const { tag, state } of this.#view.contacts) {
        if (state !== 'friend') continue;
        const message = await unseal({ key: await this.#keyOf(tag) }, payload) as Message | null;
        if (message) return this.#readFriend(tag, message);
      }
    } catch (error) {
      console.warn(error);
    }
  }

  async #readOpen({ type, tag, n, name, publicKey }: Message & { name?: string; publicKey?: string }): Promise<void> {
    if ((type !== 'request' && type !== 'accept') || typeof publicKey !== 'string' || tag === this.#view.tag) return;
    // La clé doit être celle de ce tag : sinon, c'est quelqu'un d'autre.
    if (await tagOf(publicKey) !== tag || !this.#isNew(`${tag} ?`, n)) return;
    const known = this.#contact(tag);
    if (known?.state === 'refused') return;
    if (known?.state === 'friend') {
      // Ma réponse s'était perdue.
      if (type === 'request') this.#sendKey(tag, 'accept');
      return;
    }
    if (known?.state === 'sent') {
      this.#put({ tag, name: cleanName(name), publicKey, state: 'friend' });
      if (type === 'request') this.#sendKey(tag, 'accept');
      this.#send(tag, { type: 'here', name: this.#options.name(), ask: true });
    } else if (type === 'request' && (known || this.#view.contacts.filter(({ state }) => state === 'asked').length < MAX_ASKED)) {
      this.#put({ tag, name: cleanName(name), publicKey, state: 'asked' });
    }
  }

  #readFriend(tag: string, message: Message): void {
    // La clé est la même dans les deux sens : mon propre message ne doit pas me revenir comme le sien.
    if (message.tag !== tag || !this.#isNew(tag, message.n)) return;
    const contact = this.#contact(tag)!;
    if (message.type === 'remove') return this.#drop(tag);
    this.#heardAt.set(tag, this.#now());
    this.#lookAround();
    if (message.type === 'invited') this.#show({ invited: new Set([...this.#view.invited, tag]) });
    if (message.type !== 'here' && message.type !== 'invite') return;
    const name = cleanName(message.name);
    if (name !== contact.name) this.#put({ ...contact, name });
    if (message.type === 'here') {
      if (message.ask) this.#send(tag, { type: 'here', name: this.#options.name(), ask: false });
      return;
    }
    const code = readCode(String(message.code));
    if (!code) return;
    this.#send(tag, { type: 'invited', code });
    // Une seule par ami : la dernière table.
    this.#show({ invites: [...this.#view.invites.filter((invite) => invite.tag !== tag && invite.code !== code), { tag, name, code }] });
  }

  /** Le même message passe par plusieurs relais. */
  #isNew(from: string, n: number): boolean {
    if (!Number.isFinite(n) || n <= (this.#lastNumber.get(from) ?? 0)) return false;
    this.#lastNumber.set(from, n);
    return true;
  }

  #lookAround(): void {
    const { contacts, online } = this.#view;
    const now = contacts.filter(({ tag, state }) => state === 'friend' && this.#now() - (this.#heardAt.get(tag) ?? -Infinity) < AWAY).map(({ tag }) => tag);
    if (now.length !== online.size || now.some((tag) => !online.has(tag))) this.#show({ online: new Set(now) });
  }

  #contact = (tag: string): Contact | undefined => this.#view.contacts.find((contact) => contact.tag === tag);

  #put(contact: Contact): void {
    const { contacts } = this.#view;
    const known = contacts.some(({ tag }) => tag === contact.tag);
    this.#keep(known ? contacts.map((other) => (other.tag === contact.tag ? contact : other)) : [...contacts, contact]);
  }

  #drop(tag: string): void {
    this.#heardAt.delete(tag);
    this.#keep(this.#view.contacts.filter((contact) => contact.tag !== tag));
    this.#show({ invites: this.#view.invites.filter((invite) => invite.tag !== tag) });
    this.#lookAround();
  }

  #keep(contacts: readonly Contact[]): void {
    this.#show({ contacts });
    this.#options.onContacts(contacts);
  }

  #sendKey(tag: string, type: 'request' | 'accept'): void {
    this.#send(tag, { type, name: this.#options.name(), publicKey: this.#options.identity.publicKey });
  }

  #send(to: string, body: Body): void {
    this.#number = Math.max(this.#number + 1, this.#now());
    const message: Message = { ...body, tag: this.#view.tag, n: this.#number };
    const isOpen = body.type === 'request' || body.type === 'accept';
    // La clé est demandée tout de suite : l'ami peut être retiré de la liste avant l'envoi.
    const box = this.#boxOf(to);
    const key = isOpen ? null : this.#keyOf(to);
    this.#sending = this.#sending.then(async () => {
      const secret = await box;
      this.#options.send(await seal(key ? { key: await key } : secret, message), secret.topic);
    }).catch(console.warn);
  }

  /** La boîte aux lettres d'un tag. Gardée : elle est longue à calculer. */
  #boxOf(tag: string): Promise<Secret> {
    let box = this.#boxes.get(tag);
    if (!box) this.#boxes.set(tag, box = secretOf(`ami ${tag}`));
    return box;
  }

  #keyOf(tag: string): Promise<CryptoKey> {
    let key = this.#keys.get(tag);
    if (!key) this.#keys.set(tag, key = sharedKey(this.#options.identity, this.#contact(tag)!.publicKey!));
    return key;
  }

  #show(changes: Partial<FriendsView>): void {
    this.#view = { ...this.#view, ...changes };
    for (const listener of this.#listeners) listener();
  }
}
