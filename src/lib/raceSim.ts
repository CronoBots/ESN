import type { Course, Swim } from '../store/types';

/*
 * Course rejouée : où en est un nageur, seconde par seconde, dans un bassin de 25 ou 50 m. Rien n'est inventé : seuls
 * comptent les temps officiels (passages publiés et arrivée). Entre deux temps officiels, le nageur avance à sa
 * vitesse moyenne réelle ; sans passage publié, c'est la vitesse moyenne de toute la course.
 */

export interface RacePoint {
  /** Distance parcourue (m). */
  m: number;
  /** Temps officiel cumulé (centièmes). */
  cs: number;
}

/** Tronçon entre deux temps officiels. */
export interface RaceLap {
  from: number;
  to: number;
  cs: number;
  /** Vitesse moyenne du tronçon (m/s). */
  speed: number;
}

export interface Race {
  distance: number;
  pool: 25 | 50;
  totalCs: number;
  /** Départ, passages officiels, arrivée. */
  points: RacePoint[];
  laps: RaceLap[];
}

export const poolOf = (course: Course): 25 | 50 => (course === 'SCM' ? 25 : 50);

/**
 * Passages relevés, vérifiés : croissants et à une vitesse plausible jusqu'à l'arrivée. Un passage faux (erreur de
 * chronométrage) est écarté seul, les autres sont gardés ; s'il est impossible de dire lequel est faux, aucun des
 * deux n'est retenu. `null` s'il n'en reste aucun.
 */
export function measuredMarks(swim: Pick<Swim, 'splits' | 'splitEvery' | 'distance' | 'timeCs'>): { m: number; cs: number }[] | null {
  if (!swim.splits?.length || !swim.timeCs) return null;
  const step = swim.splitEvery ?? (swim.distance === 50 ? 25 : 50);
  if (swim.splits.length * step > swim.distance) return null;
  // Tableau troué (passage manquant) : on garde les autres
  const marks = Array.from(swim.splits, (cs, i) => ({ m: (i + 1) * step, cs })).filter((x) => x.m < swim.distance && Number.isFinite(x.cs));
  const all = [{ m: 0, cs: 0 }, ...marks, { m: swim.distance, cs: swim.timeCs }];
  const follows = (a: { m: number; cs: number }, b: { m: number; cs: number }) => {
    const speed = ((b.m - a.m) * 100) / (b.cs - a.cs);
    return b.cs > a.cs && speed <= 2.6 && speed >= 0.25;
  };
  // Plus longue suite cohérente du départ à l'arrivée : longueur depuis le départ, puis jusqu'à l'arrivée
  const last = all.length - 1;
  const from = all.map(() => -Infinity);
  const to = all.map(() => -Infinity);
  from[0] = 0;
  for (let k = 1; k <= last; k++) for (let i = 0; i < k; i++) if (follows(all[i], all[k])) from[k] = Math.max(from[k], from[i] + 1);
  to[last] = 0;
  for (let k = last - 1; k >= 0; k--) for (let i = k + 1; i <= last; i++) if (follows(all[k], all[i])) to[k] = Math.max(to[k], to[i] + 1);
  const best = all.map((_, k) => from[k] > 0 && to[k] > 0 && from[k] + to[k] === from[last]);
  const ok = all.filter((_, k) => best[k] && !all.some((_, i) => i !== k && best[i] && from[i] === from[k]));
  return ok.length ? ok : null;
}

/** Au moins un passage officiel entre le départ et l'arrivée. */
export const hasMarks = (race: Race): boolean => race.points.length > 2;

/** Course à rejouer : `swim` donne le temps officiel et ses passages, s'ils ont été publiés. */
export function buildRace(swim: Pick<Swim, 'distance' | 'timeCs' | 'splits' | 'splitEvery'>, course: Course): Race | null {
  const total = swim.timeCs;
  if (!total || total <= 0) return null;
  const { distance } = swim;
  const points: RacePoint[] = [{ m: 0, cs: 0 }, ...(measuredMarks(swim) ?? []), { m: distance, cs: total }];
  const laps = points.slice(1).map((to, i) => {
    const from = points[i];
    const cs = to.cs - from.cs;
    return { from: from.m, to: to.m, cs, speed: ((to.m - from.m) * 100) / cs };
  });
  return { distance, pool: poolOf(course), totalCs: total, points, laps };
}

/** Distances où au moins un nageur a un temps officiel, arrivée comprise : les lignes du tableau. */
export const passages = (races: Race[]): number[] => [...new Set(races.flatMap((r) => r.points.slice(1).map((p) => p.m)))].sort((a, b) => a - b);

/**
 * Place officielle en cours de course : celle du dernier passage franchi par ce nageur, si le temps y est publié pour
 * tous. `null` sinon : on ne devine pas une place.
 */
export function placeAt(races: Race[], i: number, cs: number): { place: number; m: number } | null {
  const last = races[i].points.filter((p) => p.m > 0 && p.m < races[i].distance && p.cs <= cs).pop();
  if (!last) return null;
  const times = races.map((r) => r.points.find((p) => p.m === last.m)?.cs);
  if (times.some((x) => x == null)) return null;
  return { place: 1 + times.filter((x) => x! < last.cs).length, m: last.m };
}

export interface RaceState {
  /** Distance parcourue (m). */
  m: number;
  /** Place dans le bassin, de 0 (mur du départ) à 1 (mur opposé). */
  x: number;
  /** Vers le mur opposé (1) ou retour vers le départ (−1). */
  dir: 1 | -1;
  speed: number;
  done: boolean;
}

/** Où en est le nageur après `cs` centièmes de course. */
export function raceAt(race: Race, cs: number): RaceState {
  const t = Math.max(0, Math.min(cs, race.totalCs));
  let i = race.laps.findIndex((_, k) => t < race.points[k + 1].cs);
  const done = i < 0;
  if (done) i = race.laps.length - 1;
  const lap = race.laps[i];
  const m = done ? race.distance : lap.from + ((t - race.points[i].cs) / lap.cs) * (lap.to - lap.from);
  // Au mur à l'arrivée : encore dans le sens de la dernière longueur
  const length = Math.min(Math.floor(m / race.pool), Math.ceil(race.distance / race.pool) - 1);
  const along = (m - length * race.pool) / race.pool;
  const dir = length % 2 === 0 ? 1 : -1;
  return { m, x: dir === 1 ? along : 1 - along, dir, speed: lap.speed, done };
}
