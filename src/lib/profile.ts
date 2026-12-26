import type { Course, NationalRank, Stroke, Swim, Swimmer } from '../store/types';
import type { OfficialRecordsList } from './officialRecordsList';
import { AGE_BANDS, clubRecords, type AgeBand } from './clubRecords';
import { seasonOf } from './dates';
import { distancesFor, STROKES } from './events';
import { chronoCompare, countsForRecords, isValidResult, pointsFor, type PbLookup } from './stats';
import { ageGroupRankFor, rankCategory, sortRanks } from './rankings';

/**
 * Fiche complète d'un nageur du club : tout ce que l'application sait de lui, rassemblé
 * (meilleurs temps des deux bassins, records du club détenus, saisons, classements nationaux).
 * Tout est recalculé à partir des données : la fiche se met à jour d'elle-même à chaque
 * résultat trouvé, historique ou classement publié.
 */

export interface BestRow {
  distance: number;
  stroke: Stroke;
  scm?: Swim;
  lcm?: Swim;
}

/** Meilleur temps de chaque épreuve, en 25 m et en 50 m, dans l'ordre des nages et des distances. */
export function bestTimesTable(mine: Swim[]): BestRow[] {
  const best = new Map<string, Swim>();
  for (const s of mine) {
    if (!countsForRecords(s, false)) continue;
    const k = `${s.course}-${s.distance}-${s.stroke}`;
    const b = best.get(k);
    if (!b || s.timeCs! < b.timeCs! || (s.timeCs === b.timeCs && s.date < b.date)) best.set(k, s);
  }
  const rows: BestRow[] = [];
  for (const st of STROKES) {
    const dists = [...new Set([...distancesFor(st.id, 'SCM'), ...distancesFor(st.id, 'LCM')])].sort((a, b) => a - b);
    for (const d of dists) {
      const scm = best.get(`SCM-${d}-${st.id}`);
      const lcm = best.get(`LCM-${d}-${st.id}`);
      if (scm || lcm) rows.push({ distance: d, stroke: st.id, scm, lcm });
    }
  }
  return rows;
}

export interface HeldRecord {
  band: AgeBand;
  course: Course;
  swim: Swim;
}

/** Records du club que ce nageur détient aujourd'hui : record absolu d'abord, puis par âge. */
// official : liste officielle des records du club (un temps plus lent que la liste n'est pas un record du club)
export function clubRecordsHeld(swims: Swim[], swimmers: Swimmer[], swimmer: Swimmer, official?: OfficialRecordsList | null): HeldRecord[] {
  const out: HeldRecord[] = [];
  for (const band of AGE_BANDS)
    for (const course of ['SCM', 'LCM'] as const)
      for (const r of clubRecords(swims, swimmers, { course, gender: swimmer.gender, band, official }).values())
        if (r.swimmer.id === swimmer.id) out.push({ band, course, swim: r.swim });
  const order = new Map(AGE_BANDS.map((b, i) => [b.id, i]));
  return out.sort((a, b) => order.get(a.band.id)! - order.get(b.band.id)! || (a.course === b.course ? 0 : a.course === 'LCM' ? -1 : 1));
}

export interface SeasonLine {
  season: string;
  meets: number;
  races: number;
  pbs: number;
  bestPoints: number | null;
}

/** Saison par saison (la plus récente d'abord) : compétitions, courses, records personnels, meilleurs points. */
export function seasonsSummary(mine: Swim[], swimmer: Swimmer, pbFlags: PbLookup): SeasonLine[] {
  const by = new Map<string, { meets: Set<string>; races: number; pbs: number; best: number | null }>();
  for (const s of mine) {
    if (s.context !== 'competition' || !isValidResult(s)) continue;
    const k = seasonOf(s.date);
    const e = by.get(k) ?? { meets: new Set<string>(), races: 0, pbs: 0, best: null };
    e.meets.add(s.meetId ?? `date:${s.date}`);
    e.races++;
    if (pbFlags.get(s.id)?.isPB) e.pbs++;
    const p = pointsFor(s, swimmer);
    if (p != null && (e.best == null || p > e.best)) e.best = p;
    by.set(k, e);
  }
  return [...by.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([season, e]) => ({ season, meets: e.meets.size, races: e.races, pbs: e.pbs, bestPoints: e.best }));
}

export interface PointsTrend {
  /** Meilleurs points de chaque saison nagée, de la plus ancienne à la plus récente (6 au plus). */
  seasons: { season: string; points: number }[];
  /** Progression d'une saison sur la précédente (points) ; null : une seule saison terminée à comparer. */
  delta: number | null;
  /** Saison de cette progression, et celle à laquelle elle est comparée. */
  season?: string;
  previous?: string;
  /** Saison en cours, pas encore au niveau de la précédente : montrée à part (« en cours »), sans fausse baisse. */
  ongoing?: { season: string; points: number };
}

/**
 * Progression de l'en-tête : meilleurs points saison par saison (au moins deux saisons avec des points).
 * Tant que la saison en cours (`current`) n'a pas dépassé la précédente, la progression est celle de la
 * dernière saison terminée : en novembre, une saison à peine commencée n'est pas une baisse.
 */
export function pointsTrend(seasons: SeasonLine[], current: string, max = 6): PointsTrend | null {
  const list = seasons
    .filter((s) => s.bestPoints != null)
    .map((s) => ({ season: s.season, points: s.bestPoints! }))
    .reverse()
    .slice(-max);
  if (list.length < 2) return null;
  const [prev2, prev, last] = [list[list.length - 3], list[list.length - 2], list[list.length - 1]];
  if (last.season === current && last.points <= prev.points)
    return { seasons: list, delta: prev2 ? prev.points - prev2.points : null, ...(prev2 ? { season: prev.season, previous: prev2.season } : {}), ongoing: last };
  return { seasons: list, delta: last.points - prev.points, season: last.season, previous: prev.season };
}

export interface StrokeStrength {
  stroke: Stroke;
  /** Meilleurs points sur cette nage (toutes distances, 25 et 50 m) ; null : jamais nagée en compétition. */
  points: number | null;
  /** Part du meilleur total des cinq nages (0 à 1) : la longueur de la jauge. */
  ratio: number;
  /** Nage la plus forte du nageur. */
  best: boolean;
}

/**
 * Profil par nage de l'en-tête de la fiche : les cinq nages, dans l'ordre habituel, avec les meilleurs points
 * de chacune, rapportés à la plus forte. Vide sous deux nages avec des points (rien à comparer).
 */
export function strokeProfile(list: { stroke: Stroke; points: number | null }[]): StrokeStrength[] {
  const max = Math.max(0, ...list.map((x) => x.points ?? 0));
  if (list.filter((x) => (x.points ?? 0) > 0).length < 2) return [];
  return STROKES.map((st) => {
    const points = list.find((x) => x.stroke === st.id)?.points ?? null;
    return { stroke: st.id, points, ratio: points ? points / max : 0, best: !!points && points === max };
  });
}

/** Meilleur rang de chaque épreuve sur la saison la plus récente classée, du meilleur au moins bon. */
export function topRanks(rankings: NationalRank[] | undefined, swimmerId: string, limit = 5): NationalRank[] {
  const mine = sortRanks((rankings ?? []).filter((r) => r.swimmerId === swimmerId));
  if (!mine.length) return [];
  // Dernière saison classée de CHAQUE bassin : en 25 m « 2026-2027 », en 50 m l'année civile « 2026 »
  // (sinon les rangs en grand bassin ne seraient jamais montrés)
  const latest = new Map<Course, string>();
  for (const r of mine) if (!latest.has(r.course) || r.season > latest.get(r.course)!) latest.set(r.course, r.season);
  const best = new Map<string, NationalRank>();
  for (const r of mine) {
    if (r.season !== latest.get(r.course)) continue;
    const k = `${r.course}-${r.distance}-${r.stroke}`;
    const b = best.get(k);
    if (!b || r.rank < b.rank) best.set(k, r);
  }
  return [...best.values()].sort((a, b) => a.rank - b.rank).slice(0, limit);
}

export interface BestPerformance {
  swim: Swim;
  points: number;
  /** Rang belge dans la catégorie d'âge, pour la saison de la course. */
  rank?: { rank: number; of?: number; category: string };
}

/**
 * Meilleures performances d'un nageur : une ligne par épreuve (le bassin qui rapporte le plus de points),
 * les plus fortes d'abord, avec le rang belge de la saison où le temps a été nagé.
 */
export function bestPerformances(bests: BestRow[], swimmer: Swimmer, rankings: NationalRank[] | undefined, limit = 5): BestPerformance[] {
  const out: BestPerformance[] = [];
  for (const r of bests) {
    const best = [r.scm, r.lcm]
      .filter((x): x is Swim => !!x)
      .map((sw) => ({ swim: sw, points: pointsFor(sw, swimmer) ?? 0 }))
      .sort((a, b) => b.points - a.points)[0];
    if (best?.points) out.push(best);
  }
  return out
    .sort((a, b) => b.points - a.points)
    .slice(0, limit)
    .map((p) => {
      const rank = ageGroupRankFor(rankings, swimmer.id, p.swim);
      return rank ? { ...p, rank: { rank: rank.rank, of: rank.of, category: rankCategory(rank.label) } } : p;
    });
}

/** Changement de club d'un nageur : dernière course pour l'ancien club, première pour le nouveau. */
export interface ClubChange {
  /** Ancien club ; `null` : l'ESN. */
  from: string | null;
  /** Nouveau club ; `null` : l'ESN (arrivée au club). */
  to: string | null;
  lastFrom: string;
  firstTo: string;
}

/** Club d'une course : un autre club (historique d'avant l'ESN, ou course nagée en parallèle), sinon l'ESN (`null`). */
export const swimClub = (s: Pick<Swim, 'otherClub'>): string | null => s.otherClub ?? null;

/**
 * Changements de club d'après les courses nagées (ou disqualifiées) du nageur, dans l'ordre : les courses d'un
 * autre club viennent de l'historique des membres nés après 2000 (avant leur arrivée à l'ESN). Un changement se place
 * à la première course pour le nouveau club ; l'ancien club est celui de la dernière course juste avant. Un club où il
 * nage en parallèle (licence française pour les compétitions en France, toutes ses courses entre deux courses de son
 * club belge) n'est ni un changement ni l'ancien club. Aucun : [].
 */
export function clubChanges(mine: Swim[]): ClubChange[] {
  if (!mine.some((s) => s.otherClub)) return [];
  const done = mine.filter((s) => s.timeCs != null || s.status !== 'OK').sort(chronoCompare);
  const first = new Map<string | null, number>();
  const last = new Map<string | null, number>();
  done.forEach((s, i) => {
    const c = swimClub(s);
    if (!first.has(c)) first.set(c, i);
    last.set(c, i);
  });
  // Membre actuel : un autre club apparu après ses débuts à l'ESN (sélection, double licence) n'est pas un départ
  const esnFrom = first.get(null);
  const parallel = (c: string | null) =>
    (c !== null && esnFrom != null && first.get(c)! > esnFrom) || [...first.keys()].some((d) => d !== c && first.get(d)! < first.get(c)! && last.get(d)! > last.get(c)!);
  const out: ClubChange[] = [];
  done.forEach((s, i) => {
    const to = swimClub(s);
    if (i === 0 || first.get(to) !== i || parallel(to)) return;
    const prev = done.slice(0, i).reverse();
    const before = prev.find((b) => !parallel(swimClub(b))) ?? prev[0];
    out.push({ from: swimClub(before), to, lastFrom: before.date, firstTo: s.date });
  });
  return out;
}

/** Arrivée à l'ESN (dernier passage d'un autre club à l'ESN), s'il y en a une. */
export function esnArrival(mine: Swim[]): ClubChange | undefined {
  return clubChanges(mine)
    .filter((c) => c.to == null)
    .pop();
}

/** Décompte des records du club par catégorie d'âge, en une ligne : « Tous âges : 1 · 11 ans : 14 · 10 ans et – : 9 »
 *  (tous âges d'abord, puis de la catégorie la plus âgée à la plus jeune). */
export function recordsByBand(held: HeldRecord[]): string {
  const count = new Map<AgeBand, number>();
  for (const h of held) count.set(h.band, (count.get(h.band) ?? 0) + 1);
  const order = (b: AgeBand) => (b.id === 'all' ? -1 : AGE_BANDS.length - AGE_BANDS.indexOf(b));
  return [...count]
    .sort(([a], [b]) => order(a) - order(b))
    .map(([band, n]) => `${band.short.replace(/ /g, '\u00a0')}\u202f:\u00a0${n}`)
    .join(' · ');
}
