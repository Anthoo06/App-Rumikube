// Mon tag, et la clé que je partage avec chaque ami.
import { codeFrom, readCode, showCode } from './secret';

/** `publicKey` : en base64. Le tag en découle : personne ne peut se présenter avec celui d'un autre. */
export interface Identity { tag: string; publicKey: string; privateKey: JsonWebKey }

const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;
const encoder = new TextEncoder();
const toText = (bytes: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const toBytes = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

export const tagOf = async (publicKey: string): Promise<string> => codeFrom(new Uint8Array(await crypto.subtle.digest('SHA-256', toBytes(publicKey))));

export async function newIdentity(): Promise<Identity> {
  const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  const publicKey = toText(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { tag: await tagOf(publicKey), publicKey, privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey) };
}

/** La même des deux côtés, sans jamais l'envoyer. */
export async function sharedKey({ privateKey }: Identity, friendKey: string): Promise<CryptoKey> {
  const mine = await crypto.subtle.importKey('jwk', privateKey, CURVE, false, ['deriveBits']);
  const theirs = await crypto.subtle.importKey('raw', toBytes(friendKey), CURVE, false, []);
  const base = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine, 256), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: encoder.encode('rumikube:ami:1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** « Ana#K7P2-9QXM ». Le nom aide à s'y retrouver, seul le code compte. */
export const showTag = (name: string, tag: string): string => `${name.replaceAll('#', '')}#${showCode(tag)}`;
export const readTag = (typed: string): string | null => readCode(typed.slice(typed.lastIndexOf('#') + 1));
