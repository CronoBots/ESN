import type { Gender } from '../store/types';

/*
 * Catégorie d'âge en Belgique francophone (FFBN), comme dans la liste officielle des records du club (PDF
 * « Records Club » du site du club) : Canetons 9 et 10 ans, Benjamins 11 et 12 ans, Minimes 13 et 14 ans,
 * Cadets 15 et 16 ans, Juniors 17 et 18 ans, puis Seniors. L'âge est l'âge sportif : année − année de naissance.
 */

const BANDS: { upTo: number; boy: string; girl: string }[] = [
  { upTo: 10, boy: 'Caneton', girl: 'Caneton' },
  { upTo: 12, boy: 'Benjamin', girl: 'Benjamine' },
  { upTo: 14, boy: 'Minime', girl: 'Minime' },
  { upTo: 16, boy: 'Cadet', girl: 'Cadette' },
  { upTo: 18, boy: 'Junior', girl: 'Junior' },
  { upTo: Infinity, boy: 'Senior', girl: 'Senior' },
];

/** « Benjamine » pour une fille de 11 ou 12 ans ; rien sans âge (année de naissance inconnue). */
export function ageCategory(age: number | null | undefined, gender?: Gender): string | undefined {
  if (age == null || !Number.isFinite(age) || age < 5) return undefined;
  const band = BANDS.find((b) => age <= b.upTo)!;
  return gender === 'F' ? band.girl : band.boy;
}
