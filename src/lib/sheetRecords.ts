import type { Round, Swim, Swimmer } from '../store/types';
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

/** Course d'un nageur de l'application dans une épreuve, avec le nageur. */
export interface Tracked {
  swim: Swim;
  swimmer: Swimmer;
}

/** Même tour, ou l'un des deux en finale directe (programme et course lus à des sources différentes). */
export const sameRound = (a: Round, b: Round) => a === b || a === 'TIM' || b === 'TIM';

/** Courses des nageurs de l'application dans une épreuve d'une compétition (même tour). */
export function eventSwims(swims: Swim[], swimmers: Swimmer[], meetId: string | undefined, eventNo: number | undefined, round: Round): Tracked[] {
  if (!meetId || eventNo == null) return [];
  const out: Tracked[] = [];
  for (const s of swims) {
    if (s.meetId !== meetId || s.eventNo !== eventNo || !sameRound(s.round, round)) continue;
    const swimmer = swimmers.find((w) => w.id === s.swimmerId);
    if (swimmer) out.push({ swim: s, swimmer });
  }
  return out;
}

/**
 * Résultat d'une ligne de série d'après la course connue de l'application (nageur de l'ESN déjà classé) :
 * la série affiche son temps même quand le classement de l'organisateur n'est pas (encore) lisible.
 */
export function knownResult(tracked: Tracked[]): (row: SheetRow) => SheetRow | undefined {
  return (row) => {
    const t = tracked.find((x) => (x.swim.timeCs != null || x.swim.status !== 'OK') && rowIsSwimmer(row, x.swimmer));
    if (!t) return undefined;
    const ok = t.swim.status === 'OK';
    return { ...row, status: t.swim.status, timeCs: ok ? (t.swim.timeCs ?? undefined) : undefined, ...(!ok && t.swim.timeCs != null ? { swumCs: t.swim.timeCs } : {}) };
  };
}
