/** « +12 », « -12 » ou « 0 ». Pas le vrai signe moins : Chrome y voit des maths et perd le style des chiffres qui suivent. */
export const signed = (points: number): string => (points > 0 ? `+${points}` : String(points));
