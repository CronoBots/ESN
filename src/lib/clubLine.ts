import { CLUB } from '../club';
import type { LenexAthlete } from './lenex';

/*
 * Ligne d'un nageur dans un fichier de résultats (LENEX) : celle de l'ESN, ou celle de l'équipe du district
 * Liège-Namur-Luxembourg (« DLNL ») où des nageurs du club sont engagés à certaines compétitions (Lux
 * Christmas Cup). Module léger : partagé par l'application et le robot des notifications.
 */

/** Nage pour l'ESN dans cette compétition : rien d'un autre club (nageur parti, homonyme). */
export function swimsForClub(a: Pick<LenexAthlete, 'club'>): boolean {
  return CLUB.match.test((a.club ?? '').trim());
}

/** Engagé avec l'équipe du district (nom du club ou code « DLNL ») et non avec l'ESN. */
export function forDistrictTeam(a: Pick<LenexAthlete, 'club' | 'clubCode'>): boolean {
  return CLUB.team.test((a.club ?? '').trim()) || CLUB.team.test((a.clubCode ?? '').trim());
}

/**
 * Sa ligne : celle de l'ESN, ou celle de l'équipe du district s'il y est engagé (même année de naissance,
 * connue des deux côtés : l'équipe réunit les nageurs de plusieurs clubs).
 */
export function swimsAsMember(a: Pick<LenexAthlete, 'club' | 'clubCode' | 'birthYear'>, sw: { birthYear?: number }): boolean {
  return swimsForClub(a) || (forDistrictTeam(a) && !!a.birthYear && a.birthYear === sw.birthYear);
}
