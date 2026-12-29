import type { Course, Stroke, Swim } from '../store/types';

/*
 * Course simulée : où en est un nageur, seconde par seconde, dans un bassin de 25 ou 50 m, et à quelle vitesse
 * il nage chaque longueur. Les temps de passage relevés font foi ; quand il n'y en a pas (la plupart des
 * courses), la répartition du temps officiel est estimée et marquée comme telle : d'après les passages des
 * courses du club sur la même épreuve s'il y en a assez, sinon d'après une allure type.
 */

export interface RacePoint {
  /** Distance parcourue (m). */
  m: number;
  /** Temps cumulé (centièmes). */
  cs: number;
  /** Temps relevé (sinon estimé). */
  measured: boolean;
}

export interface RaceLap {
  from: number;
  to: number;
  cs: number;
  /** Vitesse moyenne du tronçon (m/s). */
  speed: number;
  measured: boolean;
}

export interface Race {
  distance: number;
  pool: 25 | 50;
  totalCs: number;
  points: RacePoint[];
  laps: RaceLap[];
}

/** Part du temps total à chaque repère (0 à 1), moyenne des courses du club. */
export interface Pacing {
  marks: { m: number; part: number }[];
  /** Nombre de courses utilisées. */
  races: number;
}

export const poolOf = (course: Course): 25 | 50 => (course === 'SCM' ? 25 : 50);

/** Tronçon affiché : une longueur, ou 25 m sur un 50 m en grand bassin (une seule longueur sinon). */
export const lapStep = (distance: number, course: Course): 25 | 50 => (distance <= 50 ? 25 : poolOf(course));

/** Passages relevés, vérifiés (complets, croissants, vitesses plausibles) ; `null` si incohérents ou absents. */
export function measuredMarks(swim: Pick<Swim, 'splits' | 'splitEvery' | 'distance' | 'timeCs'>): { m: number; cs: number }[] | null {
  if (!swim.splits?.length || !swim.timeCs) return null;
  const step = swim.splitEvery ?? (swim.distance === 50 ? 25 : 50);
  const marks = swim.splits.map((cs, i) => ({ m: (i + 1) * step, cs })).filter((x) => x.m < swim.distance);
  if (!marks.length || swim.splits.length * step > swim.distance) return null;
  let prev = { m: 0, cs: 0 };
  for (const x of [...marks, { m: swim.distance, cs: swim.timeCs }]) {
    // Passage manquant (tableau troué) : on garde les autres
    if (x.cs == null || !Number.isFinite(x.cs)) continue;
    const speed = ((x.m - prev.m) * 100) / (x.cs - prev.cs);
    if (x.cs <= prev.cs || speed > 2.6 || speed < 0.25) return null;
    prev = x;
  }
  const ok = marks.filter((x) => Number.isFinite(x.cs));
  return ok.length ? ok : null;
}

const MIN_RACES = 5;

/** Allure moyenne du club sur une épreuve, d'après les passages relevés tous les 50 m (25 m sur un 50 m) ; `null` si trop peu de courses. */
export function clubPacing(swims: Swim[], distance: number, stroke: Stroke): Pacing | null {
  const step = distance <= 50 ? 25 : 50;
  const ms = Array.from({ length: distance / step - 1 }, (_, i) => (i + 1) * step);
  if (!ms.length) return null;
  const sums = ms.map(() => 0);
  let races = 0;
  for (const s of swims) {
    if (s.distance !== distance || s.stroke !== stroke || s.status !== 'OK' || !s.splits?.length || !s.timeCs) continue;
    const at = new Map(measuredMarks(s)?.map((x) => [x.m, x.cs]));
    if (!ms.every((m) => at.has(m))) continue;
    ms.forEach((m, i) => (sums[i] += at.get(m)! / s.timeCs!));
    races++;
  }
  return races >= MIN_RACES ? { marks: ms.map((m, i) => ({ m, part: sums[i] / races })), races } : null;
}

/** Allure type, tronçon de 25 m par tronçon : départ plongé plus rapide, léger ralentissement, dernier effort. */
function typicalWeights(distance: number, stroke: Stroke): number[] {
  const n = Math.max(1, Math.round(distance / 25));
  const start = stroke === 'BACK' ? 0.95 : 0.9;
  const im = [0.93, 1.02, 1.17, 0.95];
  return Array.from({ length: n }, (_, i) => {
    const drift = n > 2 ? 1 + (0.04 * i) / (n - 1) : 1;
    const last = n > 2 && i === n - 1 ? 0.98 : 1;
    const leg = stroke === 'IM' ? im[Math.min(3, Math.floor((i * 4) / n))] : 1;
    return drift * last * leg * (i === 0 ? start : 1);
  });
}

/** Course à rejouer : `swim` donne le temps (et ses passages s'ils ont été relevés). */
export function buildRace(swim: Pick<Swim, 'distance' | 'stroke' | 'timeCs' | 'splits' | 'splitEvery'>, course: Course, pacing: Pacing | null = null): Race | null {
  const total = swim.timeCs;
  if (!total || total <= 0) return null;
  const { distance, stroke } = swim;
  const real = measuredMarks(swim);
  const known: RacePoint[] = [
    { m: 0, cs: 0, measured: true },
    ...(real ? real.map((x) => ({ ...x, measured: true })) : (pacing?.marks ?? []).map((x) => ({ m: x.m, cs: x.part * total, measured: false }))),
    { m: distance, cs: total, measured: true },
  ];
  // Entre deux repères connus : réparti selon l'allure type
  const cum = [0];
  for (const w of typicalWeights(distance, stroke)) cum.push(cum[cum.length - 1] + w);
  const weight = (m: number) => cum[Math.min(cum.length - 1, Math.round(m / 25))];
  const points: RacePoint[] = [known[0]];
  for (let k = 1; k < known.length; k++) {
    const a = known[k - 1];
    const b = known[k];
    for (let m = a.m + 25; m < b.m; m += 25) {
      const part = (weight(m) - weight(a.m)) / (weight(b.m) - weight(a.m));
      points.push({ m, cs: a.cs + (b.cs - a.cs) * part, measured: false });
    }
    points.push(b);
  }
  const step = lapStep(distance, course);
  const at = new Map(points.map((p) => [p.m, p]));
  const laps: RaceLap[] = [];
  let from = points[0];
  for (let m = Math.min(step, distance); m <= distance; m += step) {
    const to = at.get(m)!;
    const cs = to.cs - from.cs;
    laps.push({ from: from.m, to: m, cs, speed: ((m - from.m) * 100) / cs, measured: from.measured && to.measured });
    from = to;
  }
  // La position avance à la vitesse de chaque tronçon affiché (la même que dans le tableau)
  const shown = laps.map((l) => at.get(l.to)!);
  return { distance, pool: poolOf(course), totalCs: total, points: [points[0], ...shown], laps };
}

/**
 * La même course nagée en `cs` centièmes (temps d'engagement, temps précédent) : même répartition de l'effort,
 * pour que l'écart affiché en cours de course vienne du temps, pas d'une autre estimation des passages.
 */
export function scaleRace(race: Race, cs: number): Race {
  const k = cs / race.totalCs;
  return {
    ...race,
    totalCs: cs,
    points: race.points.map((p) => ({ ...p, cs: p.m === race.distance ? cs : p.cs * k, measured: false })),
    laps: race.laps.map((l) => ({ ...l, cs: l.cs * k, speed: l.speed / k, measured: false })),
  };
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

/** Longueurs regroupées pour le tableau (au plus 16 lignes sur les longues distances). */
export function groupLaps(race: Race): RaceLap[] {
  const step = [race.laps[0].to, 50, 100].find((s) => s >= race.laps[0].to && race.distance / s <= 16) ?? 100;
  const out: RaceLap[] = [];
  for (const l of race.laps) {
    const last = out[out.length - 1];
    if (last && last.to % step !== 0) {
      last.to = l.to;
      last.cs += l.cs;
      last.speed = ((last.to - last.from) * 100) / last.cs;
      last.measured = last.measured && l.measured;
    } else out.push({ ...l });
  }
  // Un regroupement n'est mesuré que si ses deux bouts le sont
  const at = new Map(race.points.map((p) => [p.m, p.measured]));
  return out.map((l) => ({ ...l, measured: !!at.get(l.from) && !!at.get(l.to) }));
}
