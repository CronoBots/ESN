import type { Swim } from '../store/types';
import type { SheetHeat, SheetRow } from './heatSheet';
import { buildRace, type Pacing, type Race } from './raceSim';

type Event = Pick<Swim, 'distance' | 'stroke' | 'course'>;

/**
 * Courses d'une série à rejouer, par ligne d'eau : le temps officiel de chacun (celui nagé pour un disqualifié,
 * s'il est publié) et ses passages. `out` : ceux qui n'ont pas de temps (forfait, abandon…).
 */
export function heatRaces(heat: SheetHeat, ev: Event, pacing: Pacing | null): { races: { row: SheetRow; race: Race }[]; out: SheetRow[] } {
  const races: { row: SheetRow; race: Race }[] = [];
  const out: SheetRow[] = [];
  for (const row of [...heat.rows].sort((a, b) => (a.lane ?? 99) - (b.lane ?? 99))) {
    const timeCs = row.status === 'OK' ? row.timeCs : row.status === 'DSQ' ? row.swumCs : undefined;
    const race = timeCs
      ? buildRace({ distance: ev.distance, stroke: ev.stroke, timeCs, splits: row.splits as number[] | undefined, splitEvery: row.splitStep as Swim['splitEvery'] }, ev.course, pacing)
      : null;
    if (race) races.push({ row, race });
    else out.push(row);
  }
  return { races, out };
}

/** Une série se rejoue dès que deux nageurs au moins y ont un temps (course individuelle). */
export function canReplay(heat: SheetHeat, relay: boolean): boolean {
  return !relay && heat.rows.filter((r) => (r.status === 'OK' ? r.timeCs : r.swumCs)).length >= 2;
}
