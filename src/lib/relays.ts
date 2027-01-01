import type { Stroke } from '../store/types';

/*
 * Composition des relais : les meilleures équipes de 4 d'après les records personnels en 50 m (bassin de la
 * compétition). Nage libre : les 4 plus rapides en libre. 4 nages : la meilleure répartition des nages (dos,
 * brasse, papillon, libre, chaque nageur une seule fois). Mixte : 2 filles et 2 garçons. Après l'équipe A,
 * l'équipe B avec les nageurs restants. La somme des records est une estimation : en relais, les départs
 * lancés font souvent mieux.
 */

export type RelayKind = 'FREE' | 'MEDLEY';
export type RelayGender = 'F' | 'M' | 'X';

export interface RelayCandidate {
  id: string;
  gender: 'F' | 'M';
  /** Record personnel en 50 m de chaque nage (centièmes). */
  best: Partial<Record<Stroke, number>>;
}

export interface RelayLeg {
  swimmerId: string;
  stroke: Stroke;
  timeCs: number;
}

export interface Relay {
  legs: RelayLeg[];
  totalCs: number;
}

/**
 * Catégories des relais (âge dans l'année civile). Règlement sportif de la FFBN, art. 1.3 : un nageur peut toujours
 * être inscrit dans une catégorie supérieure, sauf les 8-9-10 ans, qui restent entre eux. 11-12, 11-14 et 11-16 ans :
 * catégories des championnats de Belgique de relais 2026 (U13, U15, U17).
 */
export const RELAY_CATEGORIES = [
  { id: 'open', label: 'Open (11 ans et +)', min: 11, max: Infinity },
  { id: 'u11', label: '10 ans et moins', min: 0, max: 10 },
  { id: 'u13', label: '11-12 ans', min: 11, max: 12 },
  { id: 'u15', label: '11-14 ans', min: 11, max: 14 },
  { id: 'u17', label: '11-16 ans', min: 11, max: 16 },
] as const;
export type RelayCategory = (typeof RELAY_CATEGORIES)[number]['id'];

/** Un nageur de cet âge peut-il nager ce relais ? Âge inconnu : seulement en Open. */
export function relayAgeOk(age: number | undefined, category: RelayCategory): boolean {
  if (age == null) return category === 'open';
  const c = RELAY_CATEGORIES.find((x) => x.id === category)!;
  return age >= c.min && age <= c.max;
}

export const MEDLEY_ORDER: Stroke[] = ['BACK', 'BREAST', 'FLY', 'FREE'];
/** Candidats gardés par nage pour la répartition (les plus rapides) : assez pour trouver la meilleure. */
const TOP = 8;

const genderOk = (legs: RelayCandidate[], gender: RelayGender) =>
  gender === 'X' ? legs.filter((c) => c.gender === 'F').length === 2 : legs.every((c) => c.gender === gender);

/** Meilleure équipe parmi les candidats (null s'il n'y a pas 4 nageurs avec les temps qu'il faut). */
export function bestRelay(cands: RelayCandidate[], kind: RelayKind, gender: RelayGender): Relay | null {
  const pool = cands.filter((c) => gender === 'X' || c.gender === gender);
  if (kind === 'FREE') {
    const timed = pool.filter((c) => c.best.FREE != null).sort((a, b) => a.best.FREE! - b.best.FREE!);
    const team =
      gender === 'X' ? [...timed.filter((c) => c.gender === 'F').slice(0, 2), ...timed.filter((c) => c.gender === 'M').slice(0, 2)] : timed.slice(0, 4);
    if (team.length < 4 || !genderOk(team, gender)) return null;
    const legs = team.sort((a, b) => a.best.FREE! - b.best.FREE!).map((c) => ({ swimmerId: c.id, stroke: 'FREE' as Stroke, timeCs: c.best.FREE! }));
    return { legs, totalCs: legs.reduce((n, l) => n + l.timeCs, 0) };
  }
  // 4 nages : toutes les répartitions des plus rapides de chaque nage, chaque nageur une seule fois
  // (relais mixte : les plus rapides de chaque sexe, sinon les 8 premiers peuvent être tous des garçons)
  const tops = MEDLEY_ORDER.map((st) => {
    const ranked = pool.filter((c) => c.best[st] != null).sort((a, b) => a.best[st]! - b.best[st]!);
    if (gender !== 'X') return ranked.slice(0, TOP);
    return (['F', 'M'] as const).flatMap((g) => ranked.filter((c) => c.gender === g).slice(0, TOP)).sort((a, b) => a.best[st]! - b.best[st]!);
  });
  if (tops.some((t) => !t.length)) return null;
  let best: { team: RelayCandidate[]; total: number } | null = null;
  const pick: RelayCandidate[] = [];
  const walk = (i: number, total: number) => {
    if (best && total >= best.total) return;
    if (i === MEDLEY_ORDER.length) {
      if (genderOk(pick, gender)) best = { team: [...pick], total };
      return;
    }
    for (const c of tops[i]) {
      if (pick.includes(c)) continue;
      pick.push(c);
      walk(i + 1, total + c.best[MEDLEY_ORDER[i]]!);
      pick.pop();
    }
  };
  walk(0, 0);
  if (!best) return null;
  const found = best as { team: RelayCandidate[]; total: number };
  return {
    legs: found.team.map((c, i) => ({ swimmerId: c.id, stroke: MEDLEY_ORDER[i], timeCs: c.best[MEDLEY_ORDER[i]]! })),
    totalCs: found.total,
  };
}

/** Équipes A, B… : la meilleure, puis la meilleure avec les nageurs restants. */
export function relayTeams(cands: RelayCandidate[], kind: RelayKind, gender: RelayGender, max = 2): Relay[] {
  const out: Relay[] = [];
  let left = cands;
  while (out.length < max) {
    const r = bestRelay(left, kind, gender);
    if (!r) break;
    out.push(r);
    const used = new Set(r.legs.map((l) => l.swimmerId));
    left = left.filter((c) => !used.has(c.id));
  }
  return out;
}
