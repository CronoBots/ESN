import { addDays, seasonOf } from './dates';

/** Période affichée par une courbe : toutes les courses, les 12 derniers mois ou la saison en cours. */
export type ChartRange = 'all' | 'year' | 'season';

/** Périodes proposées : seulement celles qui gardent au moins deux temps et en écartent au moins un. */
export function chartRanges(points: { date: string }[], today: string): { id: ChartRange; from: string }[] {
  const short: { id: ChartRange; from: string }[] = [
    { id: 'year', from: addDays(today, -365) },
    { id: 'season', from: `${seasonOf(today).slice(0, 4)}-09-01` },
  ];
  const useful = short.filter((r) => {
    const n = points.filter((p) => p.date >= r.from).length;
    return n >= 2 && n < points.length;
  });
  return useful.length ? [{ id: 'all', from: '' }, ...useful] : [];
}
