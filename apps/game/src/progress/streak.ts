// La série de jours : jouer une partie ou un exercice suffit. Un jour de repos par semaine ne la casse pas.

/** Le numéro du jour, à l'heure de l'appareil. */
export function dayOf(at: number): number {
  const date = new Date(at);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

export function streakOf(days: readonly number[], today: number): { now: number; best: number } {
  let now = 0;
  let best = 0;
  let last = -Infinity;
  let rest = -Infinity;
  /** Vrai si la série tient jusqu'à ce jour. Un repos est noté quand il sert. */
  const holds = (day: number): boolean => day - last <= 1 || (day - last === 2 && last + 1 - rest >= 7);
  for (const day of [...new Set(days)].sort((a, b) => a - b)) {
    if (holds(day)) {
      if (day - last === 2) rest = last + 1;
      now++;
    } else {
      now = 1;
      rest = -Infinity;
    }
    last = day;
    best = Math.max(best, now);
  }
  return { now: holds(today) ? now : 0, best };
}
