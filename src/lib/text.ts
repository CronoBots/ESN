/** Prénom qui commence par une voyelle ou un h muet (pas « Yanis », « Yasmine » : y suivi d'une voyelle). */
const ELIDE = /^(?:[aeiouhàâäéèêëîïôöùûüœæ]|y(?![aeiouàâäéèêëîïôöùûü]))/i;

/** « de Léa » / « d’Emma » / « d’Hugo » : élision devant une voyelle ou un h muet. */
export function deName(name: string): string {
  return ELIDE.test(name.trim()) ? `d’${name}` : `de ${name}`;
}

/** « que Léa » / « qu’Emma » : élision devant une voyelle ou un h muet. */
export function queName(name: string): string {
  return ELIDE.test(name.trim()) ? `qu’${name}` : `que ${name}`;
}

/** « 11e place », « 1re place » (espaces insécables). */
export function placeLabel(place: number): string {
  return `${place}${place === 1 ? 're' : 'e'}\u00a0place`;
}

/** « samedi 14 novembre » → « Samedi 14 novembre » */
/**
 * Ordre alphabétique français (accents compris), comme `localeCompare(…, 'fr')` mais avec un comparateur créé
 * une seule fois : bien plus rapide pour trier les centaines de nageurs du club.
 */
export const compareFr = new Intl.Collator('fr').compare;
/** Idem, sans tenir compte des accents ni des majuscules (« Élise » = « elise »). */
export const compareFrBase = new Intl.Collator('fr', { sensitivity: 'base' }).compare;

export const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Typographie française des textes du club : espace fine insécable avant « : ; ! ? » et à l'intérieur
 * des guillemets, pour qu'une ligne ne commence jamais par la ponctuation (« fermée » / « : les… »).
 */
export const frSpaces = (t: string) =>
  t.replace(/[ \u00a0]+([:;!?»])/g, '\u202f$1').replace(/«[ \u00a0]+/g, '«\u202f');

/**
 * Nom écrit « NOM Prénom » dans une liste (records du club) → « Prénom NOM », comme le reste de l'application :
 * « DUPONT Emma » → « Emma DUPONT », « VAN DE VELDE Anne-Sophie » → « Anne-Sophie VAN DE VELDE »,
 * « DURAND P. » → « P. DURAND ». Sans prénom reconnaissable, le nom est rendu tel quel.
 */
export function listName(name: string): string {
  const words = name.trim().split(/\s+/);
  const upper = (w: string) => /\p{L}/u.test(w) && w === w.toUpperCase() && !w.endsWith('.');
  let i = 0;
  while (i < words.length && upper(words[i])) i++;
  if (i === 0 || i === words.length) return name.trim();
  return [...words.slice(i), ...words.slice(0, i)].join(' ');
}

/** Lieu écrit en capitales ou collé à sa parenthèse : « SINT AMANDSBERG » → « Sint Amandsberg », « Gent(Sint-Amandsberg) » → « Gent (Sint-Amandsberg) ». */
export function placeName(place: string): string {
  const t = place.trim().replace(/\s*\(\s*/g, ' (').replace(/\s*\)/g, ')');
  if (/\p{Ll}/u.test(t)) return t;
  return t.toLowerCase().replace(/(^|[\s(\-'’])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}
