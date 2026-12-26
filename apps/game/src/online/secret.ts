// Le code de la table donne l'adresse sur les relais et la clé : eux ne voient que du chiffré.

/** Sans I, L, O, U, 0 ni 1 : rien ne se confond, à l'écrit comme au téléphone. */
const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export const CODE_LENGTH = 8;

/** Un code de même forme, tiré d'octets quelconques. */
export const codeFrom = (bytes: Uint8Array): string => [...bytes.slice(0, CODE_LENGTH)].map((byte) => LETTERS[byte % LETTERS.length]).join('');

export function newCode(): string {
  let code = '';
  while (code.length < CODE_LENGTH) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    // Au-delà du dernier multiple, les premières lettres sortiraient plus souvent.
    if (byte! < 256 - (256 % LETTERS.length)) code += LETTERS[byte! % LETTERS.length];
  }
  return code;
}

/** Le code tapé ou collé, avec ou sans tiret. `null` s'il ne peut pas être bon. */
export function readCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every((letter) => LETTERS.includes(letter)) ? code : null;
}

export const showCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

export interface Secret { topic: string; key: CryptoKey }

const VERSION = 1;
const encoder = new TextEncoder();

export async function secretOf(code: string): Promise<Secret> {
  const base = await crypto.subtle.importKey('raw', encoder.encode(code), 'PBKDF2', false, ['deriveBits']);
  // Lent exprès, contre les essais de codes un par un.
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(`rumikube:${VERSION}`), iterations: 200_000 }, base, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { topic: `rumikube/${VERSION}/${[...bits.slice(32)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`, key };
}

const IV = 12;

export async function seal({ key }: Pick<Secret, 'key'>, message: unknown): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(message))));
  const sealed = new Uint8Array(IV + body.length);
  sealed.set(iv);
  sealed.set(body, IV);
  return sealed;
}

/** `null` : ce n'est pas un message de cette table. */
export async function unseal({ key }: Pick<Secret, 'key'>, sealed: Uint8Array<ArrayBuffer>): Promise<unknown> {
  try {
    const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(0, IV) }, key, sealed.slice(IV));
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}
