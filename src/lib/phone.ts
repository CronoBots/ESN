/** Numéro international sans « + » (format wa.me) ; un numéro écrit avec un seul 0 est belge. */
export function phoneDigits(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (phone.trim().startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  return d.startsWith('0') ? `32${d.slice(1)}` : d;
}

/** Affichage : « 0400 12 34 56 » pour un gsm belge, « +… » pour les autres. */
export function phoneLabel(phone: string): string {
  const d = phoneDigits(phone);
  const m = /^32(4\d\d)(\d\d)(\d\d)(\d\d)$/.exec(d);
  return m ? `0${m[1]}\u00a0${m[2]}\u00a0${m[3]}\u00a0${m[4]}` : `+${d}`;
}
