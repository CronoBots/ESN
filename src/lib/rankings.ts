import type { Course, NationalRank, Stroke, Swim } from '../store/types';
import { tokenize } from './swimrankings';
import { isValidEvent } from './events';
import { seasonOf, seasonShort, todayISO } from './dates';

/**
 * Classements nationaux (swimrankings.net) des nageurs du club : relevés dans le navigateur de
 * l'utilisateur (skill « classements-nationaux »), publiés chiffrés dans public/data/club-rankings.json.
 *
 * Une ligne par classement, colonnes séparées par des tabulations :
 *   Saison   Bassin   Épreuve      Classement                        Rang   Sur   Temps
 *   2026-2027  25m    100m Libre   Belgique · filles nées en 2015    12     148   1:12.34
 * « Sur » (nombre de nageurs classés) et « Temps » sont facultatifs.
 */
export type ParsedRank = Omit<NationalRank, 'swimmerId'>;

/** « 2026-2027 », « 2026/27 », « 2026 » → « 2026-2027 » ou « 2026 ». */
export function normSeason(s: string): string | null {
  const t = s.trim();
  const two = /^(\d{4})\s*[-/]\s*(\d{2}|\d{4})$/.exec(t);
  if (two) {
    const a = Number(two[1]);
    const b = two[2].length === 2 ? Math.floor(a / 100) * 100 + Number(two[2]) : Number(two[2]);
    return b === a + 1 ? `${a}-${b}` : null;
  }
  return /^\d{4}$/.test(t) ? t : null;
}

export function parseRankingsText(text: string): ParsedRank[] {
  const out: ParsedRank[] = [];
  for (const line of text.split(/\r?\n/)) {
    const c = line.split('\t').map((x) => x.trim());
    // « 50m Libre Lap » : temps de passage classé à part sur swimrankings, pas une course
    if (c.length < 5 || /\blap$/i.test(c[2])) continue;
    const season = normSeason(c[0]);
    const course: Course | null = /^25\s?m$/i.test(c[1]) || /^SCM$/i.test(c[1]) ? 'SCM' : /^50\s?m$/i.test(c[1]) || /^LCM$/i.test(c[1]) ? 'LCM' : null;
    const ev = tokenize(c[2]).find((t) => t.t === 'EVENT') as { distance: number; stroke: Stroke } | undefined;
    const rank = Number(/^(\d{1,4})\b/.exec(c[4])?.[1]);
    if (!season || !course || !ev || !c[3] || !(rank >= 1) || !isValidEvent(ev.distance, ev.stroke, course)) continue;
    const of = Number(/^(\d{1,5})\b/.exec(c[5] ?? '')?.[1]);
    const time = c[6] ? tokenize(c[6]).find((t) => t.t === 'TIME') : undefined;
    out.push({
      season,
      course,
      distance: ev.distance,
      stroke: ev.stroke,
      label: c[3],
      rank,
      ...(of >= rank ? { of } : {}),
      ...(time && time.t === 'TIME' ? { timeCs: time.cs } : {}),
    });
  }
  return out;
}

/** Saison la plus récente d'abord, puis le meilleur rang. */
export function sortRanks<T extends Pick<NationalRank, 'season' | 'rank'>>(list: T[]): T[] {
  return [...list].sort((a, b) => (a.season === b.season ? a.rank - b.rank : a.season < b.season ? 1 : -1));
}

/** « 1re », « 2e », « 12e ». */
export function rankLabel(rank: number): string {
  return rank === 1 ? '1re' : `${rank}e`;
}

/** Classements d'un nageur sur une épreuve (bassin compris), saison la plus récente d'abord. */
export function ranksFor(rankings: NationalRank[] | undefined, swimmerId: string, course: Course, distance: number, stroke: Stroke): NationalRank[] {
  return sortRanks((rankings ?? []).filter((r) => r.swimmerId === swimmerId && r.course === course && r.distance === distance && r.stroke === stroke));
}

/** Saison de classement d'une course : la saison en petit bassin (« 2026-2027 »), l'année civile en grand bassin (« 2026 »). */
export function rankSeasonOf(course: Course, date: string): string {
  return course === 'LCM' ? date.slice(0, 4) : seasonOf(date);
}

/** Classement toutes catégories (« Cat. générale ») : ses rangs ne se comparent pas à ceux d'une catégorie d'âge. */
export function isOpenCategory(label: string): boolean {
  return /^cat(\.|égorie)?\s*générale$/i.test(categoryText(label));
}

/** Rang de la course dans sa catégorie d'âge, pour la saison où elle a été nagée. */
export function ageGroupRankFor(rankings: NationalRank[] | undefined, swimmerId: string, swim: Pick<Swim, 'course' | 'distance' | 'stroke' | 'date'>): NationalRank | undefined {
  const season = rankSeasonOf(swim.course, swim.date);
  return ranksFor(rankings, swimmerId, swim.course, swim.distance, swim.stroke).find((r) => r.season === season && !isOpenCategory(r.label));
}

/**
 * « 12e en Belgique · 12 ans » : le meilleur rang de la saison la plus récente, pour une ligne de liste ;
 * la saison n'est écrite que si ce n'est pas la saison en cours (« · saison 2025/26 », « · 2025 » en grand bassin).
 */
export function latestRankText(list: NationalRank[], today = todayISO()): string | null {
  const r = list[0];
  if (!r) return null;
  const current = r.season === rankSeasonOf(r.course, today);
  const when = current ? '' : /^\d{4}$/.test(r.season) ? ` · ${r.season}` : ` · saison ${seasonShort(r.season)}`;
  return `${rankLabel(r.rank)} ${/belg/i.test(r.label) ? 'en Belgique' : 'au classement'} · ${rankCategory(r.label)}${when}`;
}

/** Catégorie d'un classement, sans le pays : « 12 ans », « tous âges » (« Cat. générale »), « 19 ans et plus ». */
export function rankCategory(label: string): string {
  return isOpenCategory(label) ? 'tous âges' : categoryText(label);
}

/** Texte de la catégorie tel que relevé, sans le pays. */
function categoryText(label: string): string {
  const i = label.indexOf('·');
  return (i >= 0 ? label.slice(i + 1) : label).trim();
}
