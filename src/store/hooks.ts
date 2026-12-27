import { useMemo } from 'react';
import { useData } from './store';
import { computePbFlags, personalBests, type PbInfo, type PbLookup } from '../lib/stats';
import type { AppData, Swim, Swimmer } from './types';
import { memoLast } from '../lib/memo';
import { compareFr } from '../lib/text';

let cache: { swims: AppData['swims']; include: boolean; flags: PbLookup } | null = null;

let bySwimmer: { swims: Swim[]; map: Map<string, Swim[]> } | null = null;
const NO_SWIMS: Swim[] = [];

/** Courses d'un nageur : toutes les courses sont rangées par nageur une seule fois, puis chaque écran lit sa liste directement. */
export function swimsOf(swims: Swim[], swimmerId: string | undefined): Swim[] {
  if (!swimmerId) return NO_SWIMS;
  if (!bySwimmer || bySwimmer.swims !== swims) {
    const map = new Map<string, Swim[]>();
    for (const s of swims) {
      const list = map.get(s.swimmerId);
      if (list) list.push(s);
      else map.set(s.swimmerId, [s]);
    }
    bySwimmer = { swims, map };
  }
  return bySwimmer.map.get(swimmerId) ?? NO_SWIMS;
}

/**
 * Indicateurs « record personnel », calculés nageur par nageur à la première demande : à l'ouverture, seuls les
 * nageurs affichés sont calculés (et non les 25 000 courses du club). Mêmes résultats que computePbFlags.
 */
export function lazyPbFlags(swims: Swim[], include: boolean): PbLookup {
  const result = new Map<string, PbInfo>();
  const done = new Set<string>();
  let owner: Map<string, string> | null = null;
  return {
    get(id: string) {
      const hit = result.get(id);
      if (hit) return hit;
      owner ??= new Map(swims.map((s) => [s.id, s.swimmerId]));
      const swimmerId = owner.get(id);
      if (!swimmerId || done.has(swimmerId)) return undefined;
      done.add(swimmerId);
      for (const [k, v] of computePbFlags(swimsOf(swims, swimmerId), include)) result.set(k, v);
      return result.get(id);
    },
  };
}

/** Indicateurs « record personnel » de toutes les courses (mémoïsés, calculés à la demande). */
export function usePbFlags(): PbLookup {
  const data = useData();
  const include = data.settings.includeTraining;
  if (!cache || cache.swims !== data.swims || cache.include !== include) {
    cache = { swims: data.swims, include, flags: lazyPbFlags(data.swims, include) };
  }
  return cache.flags;
}

/**
 * Nageurs dans l'ordre de l'application : mes enfants, mes favoris, puis par prénom. Tri gardé tant que la
 * liste ne change pas (liste à ne pas modifier).
 */
export const sortSwimmers = memoLast(
  (list: Swimmer[]): Swimmer[] =>
    [...list].sort((a, b) => {
      if (a.relation !== b.relation) return a.relation === 'child' ? -1 : 1;
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      return compareFr(`${a.firstName} ${a.lastName}`, `${b.firstName} ${b.lastName}`);
    }),
  4,
);

/** Vrai quand la liste des membres du club est dans l'application. */
export const hasClubMembers = (list: Swimmer[]) => list.some((s) => s.member);

/** Membre actuel du club (dans la liste publiée, pas ancien membre). */
export const isActiveMember = (s: Swimmer) => !!s.member && !s.former;

/** Ancien membre du club (marqué comme tel dans la liste publiée). */
export const isFormerMember = (s: Swimmer) => !!s.member && !!s.former;

/**
 * Mes nageurs : mes enfants et mes favoris. Sans liste du club (quelques nageurs
 * seulement), tous les nageurs. `current` est ajouté s'il n'en fait pas partie.
 */
export function mySwimmers(list: Swimmer[], current?: Swimmer): Swimmer[] {
  const mine = hasClubMembers(list) ? list.filter((s) => s.relation === 'child' || s.favorite) : list;
  const out = sortSwimmers(mine);
  return current && !out.some((s) => s.id === current.id) ? [...out, current] : out;
}

export function useSelectedSwimmer(): Swimmer | undefined {
  const data = useData();
  return useMemo(() => {
    const id = data.settings.selectedSwimmerId;
    return data.swimmers.find((s) => s.id === id) ?? mySwimmers(data.swimmers)[0] ?? sortSwimmers(data.swimmers)[0];
  }, [data.swimmers, data.settings.selectedSwimmerId]);
}

/** Meilleurs temps d'un nageur, hors d'un composant (recherche). */
export const personalBestsOf = (swims: Swim[], swimmerId: string, include: boolean) => personalBests(swimsOf(swims, swimmerId), swimmerId, include);

export function usePersonalBests(swimmerId: string | undefined) {
  const data = useData();
  return useMemo(
    () => (swimmerId ? personalBests(data.swims, swimmerId, data.settings.includeTraining) : new Map()),
    [data.swims, swimmerId, data.settings.includeTraining],
  );
}

export function fullName(s: Pick<Swimmer, 'firstName' | 'lastName'>): string {
  return `${s.firstName} ${s.lastName}`.trim();
}
