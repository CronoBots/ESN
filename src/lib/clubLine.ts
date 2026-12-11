import { CLUB } from '../club';
import type { LenexAthlete } from './lenex';
import { keepsOtherClubs } from './roster';

/*
 * Ligne d'un membre de la liste du club dans un fichier de résultats (LENEX) ou une feuille PDF : sous le nom
 * de l'ESN, d'une sélection (district, province, fédération, équipe nationale : comme pour le club) ou d'un
 * autre club (temps personnel, hors records du club, comme dans l'historique). Jamais un nageur absent de
 * la liste du club, ni un ancien membre. Module léger : partagé par l'application et le robot des notifications.
 */

/** Nage pour l'ESN dans cette compétition : rien d'un autre club (nageur parti, homonyme). */
export function swimsForClub(a: Pick<LenexAthlete, 'club'>): boolean {
  return CLUB.match.test((a.club ?? '').trim());
}

/** Engagé avec une sélection (nom, code, ou type « NATIONALTEAM » / « REGIONALTEAM » du fichier) et non avec l'ESN. */
export function forSelection(a: Pick<LenexAthlete, 'club' | 'clubCode' | 'clubType'>): boolean {
  return /^(national|regional)team$/i.test(a.clubType ?? '') || CLUB.team.test((a.club ?? '').trim()) || CLUB.team.test((a.clubCode ?? '').trim());
}

/** Comment compte la course d'un membre : pour le club (ESN ou sélection), temps personnel d'un autre club, ou pas lui. */
export type MemberLine = 'club' | 'selection' | 'other' | null;

/**
 * Sa ligne dans le fichier : celle de l'ESN ; sinon, même année de naissance connue des deux côtés (une
 * équipe réunit les nageurs de plusieurs clubs), celle d'une sélection, ou d'un autre club pour un membre
 * actuel né après 2000 (règle de l'historique : temps personnels).
 */
export function memberLine(a: Pick<LenexAthlete, 'club' | 'clubCode' | 'clubType' | 'birthYear'>, sw: { birthYear?: number; former?: boolean }): MemberLine {
  if (swimsForClub(a)) return 'club';
  if (sw.former || !a.birthYear || a.birthYear !== sw.birthYear) return null;
  if (forSelection(a)) return 'selection';
  return keepsOtherClubs(sw) ? 'other' : null;
}

/** Nom du club pour une course comptée comme temps personnel. */
export function otherClubName(a: Pick<LenexAthlete, 'club' | 'clubCode'>): string {
  return (a.club ?? '').trim() || (a.clubCode ?? '').trim() || 'autre club';
}

/**
 * Même chose pour une ligne de feuille PDF trouvée sans contrôle du club : année de naissance imprimée
 * sur la ligne (« 14 » ou « 2014 ») exigée.
 */
export function memberRow(line: string, sw: { birthYear?: number; former?: boolean }): MemberLine {
  if (CLUB.match.test(line)) return 'club';
  if (sw.former || !sw.birthYear) return null;
  const yy = String(sw.birthYear % 100).padStart(2, '0');
  if (!new RegExp(`(^|\\s)(${sw.birthYear}|${yy})(\\s|$)`).test(line)) return null;
  if (CLUB.team.test(line)) return 'selection';
  return keepsOtherClubs(sw) ? 'other' : null;
}

/** Club d'une ligne de feuille : le texte entre l'année de naissance et le temps (« 15   Club Exemple   1:05.32 »). */
export function rowClub(line: string, birthYear: number): string {
  const yy = String(birthYear % 100).padStart(2, '0');
  const m = new RegExp(`(?:^|\\s)(?:${birthYear}|${yy})\\s+(.+?)\\s+(?:NT\\b|\\d{1,2}[:.,]\\d{2}|\\d+\\s*$)`).exec(line);
  const club = m?.[1]?.trim();
  return club && /\p{L}/u.test(club) ? club : 'autre club';
}
