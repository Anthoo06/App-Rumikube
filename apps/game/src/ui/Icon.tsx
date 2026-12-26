// Les dessins au trait de toute l'application.
const PATHS = {
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  menu: 'M4 7h16M4 12h16M4 17h16',
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 5l5 5-5 5M20 10H10a6 6 0 0 0 0 12h3',
  reset: 'M5 4v6h6M5.5 10A8 8 0 1 1 4 14',
  color: 'M4 5h16M4 12h11M4 19h6',
  number: 'M5 19V9M12 19V5M19 19v-7',
  tidy: 'M4 4h7v5H4zM15 4h5v5h-5zM4 14h5v5H4zM13 14h7v5h-7z',
  hint: 'M9 18h6M10 21.5h4M12 2.5a6.5 6.5 0 0 0-4 11.6c.7.6 1 1.2 1 2h6c0-.8.3-1.4 1-2a6.5 6.5 0 0 0-4-11.6z',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4.5l12 7.5-12 7.5z',
  eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  odds: 'M19 5L5 19M7.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM16.5 14a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  pool: 'M8 3h9a2 2 0 0 1 2 2v11M5 7h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  share: 'M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1',
  position: 'M3 5h5v7H3zM9.5 5h5v7h-5zM16 5h5v7h-5zM12 15v6M9 18h6',
  history: 'M12 7v5l3.5 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  profile: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 21c0-4.5 3.5-6 7.5-6s7.5 1.5 7.5 6',
  book: 'M12 6.5C10 5 7 4.5 3.5 4.5v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14C17 4.5 14 5 12 6.5zM12 6.5v14',
  right: 'M4.5 12.5l5 5 10-11',
  wrong: 'M6 6l12 12M18 6L6 18',
  heart: 'M12 20.5C5 15 3 12 3 8.7A4.7 4.7 0 0 1 12 6.7a4.7 4.7 0 0 1 9 2C21 12 19 15 12 20.5z',
  trophy: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H3.5c0 3 1.5 4.5 4 4.5M17 6h3.5c0 3-1.5 4.5-4 4.5M12 14v4M8 20.5h8M9.5 18h5',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
};

export type IconName = keyof typeof PATHS;
export const Icon = ({ name }: { name: IconName }) => <svg className="line-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;
