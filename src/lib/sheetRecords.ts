import type { Swim, Swimmer } from '../store/types';
import { CLUB } from '../club';
import type { SheetRow } from './heatSheet';
import { normName, swimmerNames } from './results';
import { recordBefore } from './stats';

/** La ligne d'un nageur : nom, prénom (le sien ou l'un de ses autres noms) et année de naissance. */
export function rowIsSwimmer(row: SheetRow, sw: Swimmer): boolean {
  const n = normName(row.name);
  return swimmerNames(sw).some(
    (x) => n.includes(normName(x.lastName)) && n.includes(normName(x.firstName)) && !(row.yy && x.birthYear && row.yy !== String(x.birthYear % 100).padStart(2, '0')),
  );
}

/**
 * Record de chaque nageur de l'ESN d'une feuille de résultats avant la course (`race` : l'une des courses de
 * l'épreuve, même compétition et même tour) : la référence de son « PB », plus juste que le temps
 * d'engagement, qui peut venir d'un autre bassin ou être estimé. `also` : nageurs reconnus même sous un
 * autre nom de club (le nageur de la page). Les autres lignes n'ont pas de record connu.
 */
export function sheetRecords(
  swims: Swim[],
  swimmers: Swimmer[],
  race: Swim | undefined,
  includeTraining: boolean,
  also: Swimmer[] = [],
): (row: SheetRow) => number | undefined {
  const memo = new Map<string, number | undefined>();
  return (row) => {
    if (!race) return undefined;
    const key = `${row.name}|${row.yy ?? ''}|${row.club ?? ''}`;
    if (memo.has(key)) return memo.get(key);
    const sw = also.find((s) => rowIsSwimmer(row, s)) ?? (CLUB.lines.test(row.club ?? '') ? swimmers.find((s) => rowIsSwimmer(row, s)) : undefined);
    const rec = sw ? recordBefore(swims, sw.id, race, includeTraining) : undefined;
    memo.set(key, rec);
    return rec;
  };
}
