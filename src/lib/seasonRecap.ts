import type { NationalRank, Stroke, Course, Swim, Swimmer } from '../store/types';
import { seasonOf } from './dates';
import { countedMedalSwims, medalCount, type MedalCount } from './medals';
import { isValidResult, pointsFor, swimKey, type PbLookup } from './stats';

/** Plus forte progression d'une épreuve sur la saison : meilleur temps d'avant la saison → meilleur temps de la saison. */
export interface SeasonProgress {
  distance: number;
  stroke: Stroke;
  course: Course;
  fromCs: number;
  toCs: number;
  /** Amélioration en pourcentage du temps d'avant (4.2 = 4,2 %). */
  pct: number;
}

/** Bilan d'une saison de compétition (septembre → août) pour un nageur. */
export interface SeasonRecap {
  season: string;
  /** Saison en cours (pas encore terminée). */
  ongoing: boolean;
  meets: number;
  races: number;
  /** Records personnels battus. */
  pbs: number;
  /** Temps gagné, records personnels additionnés (centièmes). */
  gainedCs: number;
  medals: MedalCount;
  /** Distance nagée en compétition (mètres). */
  meters: number;
  /** Course de la saison qui rapporte le plus de points. */
  best?: { swim: Swim; points: number };
  progress?: SeasonProgress;
  /** Meilleur rang belge de la saison. */
  rank?: NationalRank;
}

const seasonStart = (season: string) => `${season.slice(0, 4)}-09-01`;

/**
 * Saison à résumer : la saison en cours dès sa première course ; sinon la précédente (en septembre, avant la
 * première compétition), si le nageur l'a nagée. Null s'il n'a nagé ni l'une ni l'autre.
 */
export function recapSeason(mine: Swim[], today: string): string | null {
  const current = seasonOf(today);
  const y = Number(current.slice(0, 4));
  const previous = `${y - 1}-${y}`;
  const raced = new Set(mine.filter((s) => s.context === 'competition' && isValidResult(s) && s.date <= today).map((s) => seasonOf(s.date)));
  return raced.has(current) ? current : raced.has(previous) ? previous : null;
}

/** Bilan de la saison `season` : null sans course valide en compétition cette saison-là. */
export function seasonRecap(mine: Swim[], swimmer: Swimmer, pbFlags: PbLookup, season: string, today: string, rankings?: NationalRank[]): SeasonRecap | null {
  const start = seasonStart(season);
  const races = mine.filter((s): s is Swim & { timeCs: number } => s.context === 'competition' && isValidResult(s) && seasonOf(s.date) === season && s.date <= today);
  if (!races.length) return null;

  let pbs = 0;
  let gainedCs = 0;
  let meters = 0;
  let best: SeasonRecap['best'];
  const meets = new Set<string>();
  for (const s of races) {
    meets.add(s.meetId ?? `date:${s.date}`);
    meters += s.distance;
    const pb = pbFlags.get(s.id);
    if (pb?.isPB) {
      pbs++;
      if (pb.deltaCs != null && pb.deltaCs < 0) gainedCs -= pb.deltaCs;
    }
    const p = pointsFor(s, swimmer);
    if (p != null && (!best || p > best.points)) best = { swim: s, points: p };
  }

  // Meilleur temps de chaque épreuve avant la saison, puis pendant : plus forte amélioration en pourcentage
  const before = new Map<string, number>();
  const during = new Map<string, Swim & { timeCs: number }>();
  for (const s of mine) {
    if (s.context !== 'competition' || !isValidResult(s)) continue;
    const k = swimKey(s);
    if (s.date < start) {
      if (!before.has(k) || s.timeCs < before.get(k)!) before.set(k, s.timeCs);
    }
  }
  for (const s of races) {
    const k = swimKey(s);
    if (!during.has(k) || s.timeCs < during.get(k)!.timeCs) during.set(k, s);
  }
  let progress: SeasonProgress | undefined;
  for (const [k, s] of during) {
    const from = before.get(k);
    if (from == null || s.timeCs >= from) continue;
    const pct = ((from - s.timeCs) / from) * 100;
    if (!progress || pct > progress.pct) progress = { distance: s.distance, stroke: s.stroke, course: s.course, fromCs: from, toCs: s.timeCs, pct };
  }

  const medals = medalCount(countedMedalSwims(mine).filter((s) => seasonOf(s.date) === season && s.date <= today));
  const rank = (rankings ?? [])
    .filter((r) => r.swimmerId === swimmer.id && r.season === season)
    .sort((a, b) => a.rank - b.rank)[0];

  return {
    season,
    ongoing: seasonOf(today) === season,
    meets: meets.size,
    races: races.length,
    pbs,
    gainedCs,
    medals,
    meters,
    ...(best ? { best } : {}),
    ...(progress ? { progress } : {}),
    ...(rank ? { rank } : {}),
  };
}

/** « 12,34 s », « 1 min 02,50 » : temps gagné lisible. */
export function gainedLabel(cs: number): string {
  const s = cs / 100;
  if (s < 60) return `${s.toLocaleString('fr-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0s`;
  const min = Math.floor(s / 60);
  const rest = (s - min * 60).toLocaleString('fr-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).padStart(5, '0');
  return `${min}\u00a0min\u00a0${rest}`;
}
