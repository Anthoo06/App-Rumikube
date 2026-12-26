// Un personnage par joueur. Décor : le nom est toujours écrit à côté.
import type { ReactNode } from 'react';
import './Avatar.css';

const eyes = (y: number): ReactNode => (
  <>
    <g fill="#221a22"><circle cx="37" cy={y} r="5" /><circle cx="63" cy={y} r="5" /></g>
    <g fill="#fff"><circle cx="38.5" cy={y - 2} r="1.7" /><circle cx="64.5" cy={y - 2} r="1.7" /></g>
  </>
);

const FACES = {
  fox: <><path d="M20 16l24 18H56L80 16l3 38C81 74 64 88 50 90 36 88 19 74 17 54z" fill="#e8702a"/><path d="M25 25l12 10-11 9zM75 25L63 35l11 9z" fill="#5b2414"/><path d="M17 55c12-3 26 4 33 18 7-14 21-21 33-18-3 20-19 33-33 35-14-2-30-15-33-35z" fill="#fff3e2"/>{eyes(50)}<path d="M44 71q6-4 12 0-2 7-6 7t-6-7z" fill="#221a22"/></>,
  owl: <><path d="M18 20q14 8 32 8t32-8q6 22 2 42Q78 90 50 90T16 62Q12 42 18 20z" fill="#7a4a9e"/><path d="M34 66q16-10 32 0 0 22-16 24-16-2-16-24z" fill="#e9d3f5"/><circle cx="35" cy="48" r="16" fill="#fff3e2"/><circle cx="65" cy="48" r="16" fill="#fff3e2"/>{eyes(48)}<path d="M44 57h12l-6 12z" fill="#f2a51c"/></>,
  bear: <><g fill="#8a5636"><circle cx="24" cy="28" r="13"/><circle cx="76" cy="28" r="13"/><ellipse cx="50" cy="56" rx="36" ry="34"/></g><g fill="#d79c74"><circle cx="24" cy="28" r="6"/><circle cx="76" cy="28" r="6"/><ellipse cx="50" cy="69" rx="18" ry="14"/></g>{eyes(50)}<ellipse cx="50" cy="63" rx="6.500" ry="4.500" fill="#221a22"/><path d="M42 72q8 7 16 0" fill="none" stroke="#221a22" strokeWidth="3" strokeLinecap="round"/></>,
  cat: <><path d="M20 16l20 14q10-2 20 0l20-14 4 40Q80 88 50 88T16 56z" fill="#4c5a6b"/><path d="M26 27l10 8-9 8zM74 27l-10 8 9 8z" fill="#f2a3a8"/><ellipse cx="50" cy="70" rx="17" ry="12" fill="#fff3e2"/>{eyes(52)}<path d="M45 64h10l-5 6z" fill="#e0566a"/><path d="M50 70q-6 8-12 3M50 70q6 8 12 3" fill="none" stroke="#221a22" strokeWidth="2.500" strokeLinecap="round"/></>,
  rabbit: <><g fill="#cfc6bd"><ellipse cx="36" cy="26" rx="9" ry="25"/><ellipse cx="64" cy="26" rx="9" ry="25"/><ellipse cx="50" cy="60" rx="32" ry="30"/></g><g fill="#f2a3a8"><ellipse cx="36" cy="27" rx="4.5" ry="17"/><ellipse cx="64" cy="27" rx="4.5" ry="17"/></g><ellipse cx="50" cy="73" rx="15" ry="11" fill="#fff8f0"/>{eyes(55)}<path d="M45 66h10l-5 6z" fill="#e0566a"/><path d="M46 76h8v7q-4 3-8 0z" fill="#fff" stroke="#8d8178" strokeWidth="1.5"/></>,
  frog: <><g fill="#4f9d45"><circle cx="31" cy="32" r="15"/><circle cx="69" cy="32" r="15"/><ellipse cx="50" cy="59" rx="38" ry="30"/></g><g fill="#fff"><circle cx="31" cy="32" r="10"/><circle cx="69" cy="32" r="10"/></g><g fill="#221a22"><circle cx="32" cy="33" r="5.5"/><circle cx="68" cy="33" r="5.5"/></g><ellipse cx="50" cy="72" rx="26" ry="14" fill="#c9e8a0"/><path d="M28 62q22 18 44 0" fill="none" stroke="#1f4d1c" strokeWidth="3" strokeLinecap="round"/><g fill="#e0808a"><circle cx="24" cy="58" r="5"/><circle cx="76" cy="58" r="5"/></g></>,
  panda: <><g fill="#2b2730"><circle cx="24" cy="27" r="13"/><circle cx="76" cy="27" r="13"/></g><ellipse cx="50" cy="56" rx="37" ry="34" fill="#fffaf2"/><g fill="#2b2730"><ellipse cx="35" cy="51" rx="11" ry="13" transform="rotate(24 35 51)"/><ellipse cx="65" cy="51" rx="11" ry="13" transform="rotate(-24 65 51)"/></g><g fill="#fff"><circle cx="37" cy="51" r="4"/><circle cx="63" cy="51" r="4"/></g><ellipse cx="50" cy="66" rx="6.5" ry="4.5" fill="#2b2730"/><path d="M42 74q8 7 16 0" fill="none" stroke="#2b2730" strokeWidth="3" strokeLinecap="round"/></>,
  pig: <><path d="M18 20l24 9-18 19zM82 20l-24 9 18 19z" fill="#d9707f"/><ellipse cx="50" cy="56" rx="36" ry="34" fill="#f5a3ac"/>{eyes(48)}<ellipse cx="50" cy="65" rx="15" ry="11" fill="#e27a88"/><g fill="#7a2f3b"><ellipse cx="44.5" cy="65" rx="2.8" ry="4.2"/><ellipse cx="55.5" cy="65" rx="2.8" ry="4.2"/></g><path d="M42 81q8 5 16 0" fill="none" stroke="#7a2f3b" strokeWidth="2.5" strokeLinecap="round"/></>,
};
const CROWN = <path d="M29 20l8-17 13 10L63 3l8 17q-21-7-42 0z" fill="#ffc83a" stroke="#b97a0c" strokeWidth="2" strokeLinejoin="round"/>;

export type Face = keyof typeof FACES;
const BOT_FACES: Record<string, Face> = { Léo: 'fox', Mia: 'owl', Noé: 'bear', Zoé: 'rabbit', Tom: 'frog', Ana: 'panda', Max: 'pig', Eva: 'fox', Hugo: 'owl', Lina: 'rabbit', Sam: 'bear', Jade: 'panda', Paul: 'pig', Iris: 'frog', Luc: 'fox' };
const HUMAN_FACES: readonly Face[] = ['cat', 'rabbit', 'frog', 'panda'];

/** Je suis le chat ; chaque bot garde le même animal. `index` : la place, quand on joue à plusieurs. */
export const faceOfPlayer = (seat: { kind: 'human' | 'bot'; name: string }, index = 0): Face => (seat.kind === 'bot' ? BOT_FACES[seat.name] ?? 'bear' : HUMAN_FACES[index]!);

export function Avatar({ face, crowned = false }: { face: Face; crowned?: boolean }) {
  return <svg className={`avatar avatar-${face}`} viewBox="0 0 100 100" aria-hidden="true">{FACES[face]}{crowned ? CROWN : null}</svg>;
}
