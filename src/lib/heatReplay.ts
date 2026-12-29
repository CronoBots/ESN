import type { Swim } from '../store/types';
import type { EventSheet, SheetHeat, SheetRow } from './heatSheet';
import { buildRace, type Race } from './raceSim';

type Event = Pick<Swim, 'distance' | 'stroke' | 'course'>;

/**
 * Courses d'une série à rejouer, par ligne d'eau : le temps officiel de chacun (celui nagé pour un disqualifié,
 * s'il est publié) et ses passages. `out` : ceux qui n'ont pas de temps (forfait, abandon…).
 */
export function heatRaces(heat: SheetHeat, ev: Event): { races: { row: SheetRow; race: Race }[]; out: SheetRow[] } {
  const races: { row: SheetRow; race: Race }[] = [];
  const out: SheetRow[] = [];
  for (const row of [...heat.rows].sort((a, b) => (a.lane ?? 99) - (b.lane ?? 99))) {
    const timeCs = row.status === 'OK' ? row.timeCs : row.status === 'DSQ' ? row.swumCs : undefined;
    const race = timeCs
      ? buildRace({ distance: ev.distance, timeCs, splits: row.splits as number[] | undefined, splitEvery: row.splitStep as Swim['splitEvery'] }, ev.course)
      : null;
    if (race) races.push({ row, race });
    else out.push(row);
  }
  return { races, out };
}

/** « Clémentine LEBLANC » → « C. LEBLANC », « Anne-Lise DUPONT » → « A.-L. DUPONT » ; nom sans prénom reconnu : inchangé. */
export function shortName(name: string): string {
  const m = /^(\p{Lu}\p{Ll}\S*(?:\s+\p{Lu}\p{Ll}\S*)*)\s+(\p{Lu}[\p{Lu}'’-].*)$/u.exec(name);
  if (!m) return name;
  const first = m[1].split(/\s+/)[0].split('-').filter(Boolean).map((p) => `${p[0].toUpperCase()}.`).join('-');
  return `${first} ${m[2]}`;
}

export interface HeatMedal {
  place: 1 | 2 | 3;
  /** Catégorie où la médaille est gagnée, telle que publiée. */
  category?: string;
}

/**
 * Médaille de chaque nageur d'une série : sa place officielle dans sa propre catégorie, jamais l'ordre d'arrivée de la
 * série. Des catégories mélangées dans une série donnent donc plusieurs médailles d'or. Un nageur classé aussi tous
 * âges garde la médaille de sa catégorie. `results` : classements publiés d'une finale ou d'une épreuve sans finale.
 */
export function heatMedals(results: EventSheet['results']): (row: SheetRow) => HeatMedal | undefined {
  const key = (r: SheetRow) => `${r.name.normalize('NFD').replace(/[^\p{L}]/gu, '').toLowerCase()}|${r.yy ?? ''}`;
  const best = new Map<string, { place: number; category?: string; general: boolean }>();
  for (const g of results) {
    const general = !g.category || /tous\s+[âa]ges|toutes\s+cat/i.test(g.category);
    for (const r of g.rows) {
      if (r.status !== 'OK' || r.place == null || r.place < 1) continue;
      const cur = best.get(key(r));
      if (!cur || (cur.general && !general) || (cur.general === general && r.place < cur.place)) best.set(key(r), { place: r.place, category: g.category, general });
    }
  }
  return (row) => {
    const m = row.status === 'OK' ? best.get(key(row)) : undefined;
    return m && m.place <= 3 ? { place: m.place as 1 | 2 | 3, category: m.category } : undefined;
  };
}

/** Une série se rejoue dès que deux nageurs au moins y ont un temps (course individuelle). */
export function canReplay(heat: SheetHeat, relay: boolean): boolean {
  return !relay && heat.rows.filter((r) => (r.status === 'OK' ? r.timeCs : r.swumCs)).length >= 2;
}
