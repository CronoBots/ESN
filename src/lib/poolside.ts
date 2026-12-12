import type { Round, Swim } from '../store/types';
import { eventInProgress, type ProgramEvent } from './heatSheet';
import { hhmm, toMinutes, type MeetProgress } from './liveProgress';

/*
 * Bord de bassin : l'ordre de passage des nageurs du club pour un jour de compétition, comme l'entraîneur
 * le suit au bord du bassin. Chaque course est classée « dans l'eau » (son épreuve est en cours ; sans
 * épreuve en cours connue, l'heure de sa série est passée), « à
 * l'appel » (sa série part dans moins de 25 minutes : direction la chambre d'appel), « ensuite » ou
 * « terminée ». L'heure prévue est celle de sa série (liste de départ), sinon celle de l'épreuve, déjà recalée
 * par la lecture des feuilles sur la fin de la dernière épreuve terminée (retard ou avance, rythme de la
 * session). Entre deux lectures, elle est encore repoussée quand l'épreuve en cours aurait déjà dû laisser place
 * à la suivante, ou avancée quand l'épreuve en cours a commencé avant son heure estimée.
 */

export type PoolState = 'water' | 'call' | 'next' | 'done';

export interface PoolItem {
  swim: Swim;
  /** Heure prévue (HH:MM) : celle de sa série, sinon celle de l'épreuve au programme. */
  planned?: string;
  /** Heure estimée, recalée sur le retard constaté (HH:MM). */
  at?: string;
  state: PoolState;
  /** Résultats de l'épreuve publiés, temps du nageur pas encore relu. */
  pending?: boolean;
}

export interface PoolPlan {
  items: PoolItem[];
  /** Épreuve en cours (celle qui suit la dernière épreuve classée de la séance). */
  current?: ProgramEvent;
  /** Retard constaté sur l'horaire estimé, en minutes (négatif : avance ; 0 : à l'heure, ou inconnu). */
  delayMin: number;
}

/**
 * Programme de la compétition : épreuves, résultats publiés ; `times` : heure estimée de chaque épreuve, recalée
 * comme celle des courses (sans elle : l'heure donnée par l'organisateur) ; `progress` : écart déjà reporté
 * sur les courses par la lecture des feuilles.
 */
export interface PoolProgram {
  events: ProgramEvent[];
  results: Set<number>;
  times?: Map<number, string>;
  progress?: MeetProgress;
}

/** Chambre d'appel : les nageurs y vont une vingtaine de minutes avant leur série. */
export const CALL_MIN = 25;

const sameRound = (a: Round, b: Round) => a === b || a === 'TIM' || b === 'TIM';
export const isSwum = (s: Swim) => s.timeCs != null || s.status !== 'OK';

export function poolsidePlan(
  swims: Swim[],
  opts: { day: string; today: string; nowMin: number; program?: PoolProgram | null; callMin?: number },
): PoolPlan {
  const { day, today, nowMin, program } = opts;
  const callMin = opts.callMin ?? CALL_MIN;
  const events = program?.events ?? [];
  const eventOf = (s: Swim) => (s.eventNo == null ? undefined : events.find((e) => e.no === s.eventNo && (!e.date || e.date === s.date) && sameRound(e.round, s.round)));
  const indexOf = (s: Swim) => {
    const e = eventOf(s);
    return e ? events.indexOf(e) : -1;
  };

  // Épreuve en cours et écart : seulement le jour même, avec le programme de la compétition. Heures des épreuves
  // sur la même échelle que celles des courses : recalées par la même lecture des feuilles, sinon celles de l'organisateur
  const current = day === today && program ? eventInProgress(events, program.results, today) : undefined;
  const timeOf = (e: ProgramEvent) => (program?.times ? program.times.get(e.no) : e.time);
  // Écart déjà reporté sur l'heure des courses, puis celui constaté depuis la dernière lecture
  const progress = program?.progress;
  const known = current && progress && progress.date === current.date ? progress.delayMin : 0;
  let extra = 0;
  if (current) {
    const i = events.indexOf(current);
    const next = events.slice(i + 1).find((e) => e.date === current.date && timeOf(e));
    const nextAt = next && timeOf(next);
    const startAt = timeOf(current);
    // Encore dans l'épreuve en cours alors que la suivante aurait dû commencer : au moins ce retard-là
    if (nextAt && nowMin > toMinutes(nextAt)) extra = Math.min(180, nowMin - toMinutes(nextAt));
    // Épreuve en cours déjà commencée avant son heure estimée (pas celle de l'organisateur, qui peut suivre une
    // pause), sans heure de fin observée pour la précédente : au moins cette avance-là
    else if (!progress && program?.times && !current.time && startAt && nowMin < toMinutes(startAt)) extra = Math.max(-30, nowMin - toMinutes(startAt));
  }
  const delayMin = known + extra;
  const curIndex = current ? events.indexOf(current) : -1;

  const list = swims
    .filter((s) => s.date === day)
    .map((swim) => {
      const planned = swim.startTime ?? eventOf(swim)?.time;
      return { swim, planned, t: planned ? toMinutes(planned) : undefined, index: indexOf(swim) };
    })
    .sort(
      (a, b) =>
        (a.t != null && b.t != null && a.t !== b.t ? a.t - b.t : 0) ||
        (a.swim.eventNo ?? 999) - (b.swim.eventNo ?? 999) ||
        (a.swim.heat ?? 0) - (b.swim.heat ?? 0) ||
        (a.swim.lane ?? 0) - (b.swim.lane ?? 0),
    );

  const items = list.map(({ swim, planned, t, index }): PoolItem => {
    const published = swim.eventNo != null && !!program?.results.has(swim.eventNo);
    if (isSwum(swim) || day < today || (day === today && published)) {
      return { swim, ...(planned ? { planned } : {}), state: 'done', ...(isSwum(swim) ? {} : { pending: true }) };
    }
    const at = t != null ? hhmm(t + extra) : undefined;
    const base = { swim, ...(planned ? { planned } : {}), ...(at ? { at } : {}) };
    if (day > today) return { ...base, state: 'next' };
    if (current && swim.eventNo === current.no && sameRound(current.round, swim.round)) return { ...base, state: 'water' };
    // Sans épreuve en cours connue (pas de programme, ou aucun résultat encore publié) : l'heure de sa série est passée
    if (!current && t != null && t + extra <= nowMin) return { ...base, state: 'water' };
    const soon = t != null ? t + extra - nowMin <= callMin : curIndex >= 0 && index >= 0 && index - curIndex <= 2;
    return { ...base, state: soon ? 'call' : 'next' };
  });
  return { items, ...(current ? { current } : {}), delayMin };
}

/** Courses regroupées par épreuve (même numéro et même tour, à la suite) : l'en-tête de l'épreuve, puis ses nageurs. */
export function byEvent(items: PoolItem[]): PoolItem[][] {
  const out: PoolItem[][] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    const head = last?.[0].swim;
    if (head && head.eventNo != null && head.eventNo === it.swim.eventNo && head.round === it.swim.round && head.distance === it.swim.distance) last.push(it);
    else out.push([it]);
  }
  return out;
}
