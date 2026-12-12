import { makeISO } from './dates';
import { eventSeconds, scheduleEvents, type MeetSession } from './heatSheet';

/*
 * Avancement d'une compétition en direct : heure estimée de chaque épreuve (sessions de la page de la
 * compétition, durée des séries), recalée sur la dernière épreuve dont les résultats sont publiés : le retard
 * ou l'avance constaté, et le rythme réel de la session (séries plus lentes ou plus rapides que prévu). Sert
 * au robot des notifications (« bientôt dans l'eau », prochaine course) et à l'application (heure de passage
 * de chaque course) ; heures belges, en minutes du jour.
 */

/** Jour et minute du jour (heure belge). */
export interface DayTime {
  date: string;
  minutes: number;
}

/**
 * « Dernière actualisation 05/12/2026 11:02 », « Dernière actualisation 12-12-26 17:10 » ou « Last updated
 * 12/12/2026 17:37 » (page de la compétition, heure belge) → jour et minute.
 */
export function pageUpdatedAt(html: string): DayTime | null {
  const m = /(?:Derni[èe]re actualisation|Last updated)\s*:?\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)\s+(\d{1,2}):(\d{2})/i.exec(html);
  if (!m || +m[4] > 23 || +m[5] > 59) return null;
  const date = makeISO(+m[3], +m[2], +m[1]);
  return date ? { date, minutes: +m[4] * 60 + +m[5] } : null;
}

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const hhmm = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Session en cours : dernière épreuve aux résultats publiés, épreuve suivante, retard sur l'horaire estimé. */
export interface MeetProgress {
  date: string;
  lastDone: number;
  /** Épreuve suivante de la session (absente : session terminée). */
  next?: number;
  /** Minutes de retard sur l'horaire estimé (négatif : avance). */
  delayMin: number;
}

export interface LivePlan {
  /** Jour et heure estimée (HH:MM) de chaque épreuve, recalée sur l'avancement. */
  events: Map<number, { date: string; time?: string }>;
  /** Jour et heure estimée de chaque épreuve d'après le seul programme (avant recalage). */
  planned: Map<number, { date: string; time?: string }>;
  progress?: MeetProgress;
  /**
   * Heure recalée d'un moment prévu de l'épreuve `no` (départ estimé d'une de ses séries, calculé sur l'heure
   * prévue de l'épreuve) ; inchangée hors des épreuves de la session en cours qui restent à nager.
   */
  shift: (no: number, time: string) => string;
}

/*
 * Rythme de la session : durée réelle depuis le début de la session jusqu'à la fin de la dernière épreuve
 * terminée, rapportée à la durée estimée. Pris en compte peu à peu (pleinement après 1 h 30 de programme,
 * pas avant 15 minutes : un retard au départ n'est pas un rythme) et borné (de 20 % plus rapide à 20 % plus lent).
 */
const PACE_FROM = 15;
const PACE_FULL = 90;
const PACE_MIN = 0.8;
const PACE_MAX = 1.2;

/** Rythme de la session (1 : celui de l'estimation ; 1,1 : séries 10 % plus longues que prévu). Minutes du jour. */
export function paceRate(sessionStart: number, plannedEnd: number, actualEnd: number): number {
  const span = plannedEnd - sessionStart;
  if (span < PACE_FROM || actualEnd <= sessionStart) return 1;
  const raw = (actualEnd - sessionStart) / span;
  const rate = 1 + (raw - 1) * Math.min(1, span / PACE_FULL);
  return Math.round(Math.min(PACE_MAX, Math.max(PACE_MIN, rate)) * 1000) / 1000;
}

/** Dernière épreuve aux résultats publiés du jour `date` (dernière session du jour qui en a). */
export function lastDoneEvent(sessions: MeetSession[], done: (no: number) => boolean, date: string): number | undefined {
  for (const s of [...sessions].reverse()) {
    if (s.date !== date) continue;
    const no = s.events.filter((e) => done(e.no)).pop()?.no;
    if (no != null) return no;
  }
  return undefined;
}

/**
 * Horaire de la compétition. `sheets` : listes des séries par épreuve (toutes, résultats publiés compris :
 * leur durée compte). `done` : résultats publiés. `unreadable` : liste des séries illisible (durée inconnue,
 * la suite de la session sans heure). `doneAt` : publication des résultats de la dernière épreuve terminée
 * (heure belge). Le retard (ou l'avance) constaté est reporté sur les épreuves suivantes de la session, dont
 * la durée suit le rythme réel de la session : une épreuve prévue une heure après la fin de la dernière épreuve
 * terminée arrive 1 h 06 après si la session va 10 % moins vite que l'estimation.
 * Un écart de plus de 30 minutes d'avance ou de 3 heures de retard n'est pas cru (horaire faux, pause).
 */
export function livePlan(
  sessions: MeetSession[],
  sheets: Map<number, string>,
  done: (no: number) => boolean,
  unreadable: (no: number) => boolean,
  doneAt?: DayTime | null,
): LivePlan {
  const planned = scheduleEvents(sessions, sheets, unreadable);
  const unchanged: LivePlan = { events: new Map(planned), planned, shift: (_no, time) => time };
  if (!doneAt) return unchanged;
  // Dernière session du jour dont des résultats sont publiés, et sa dernière épreuve terminée
  const session = [...sessions].reverse().find((s) => s.date === doneAt.date && s.events.some((e) => done(e.no)));
  if (!session) return unchanged;
  const i = session.events.map((e) => done(e.no)).lastIndexOf(true);
  const last = session.events[i];
  const next = session.events[i + 1]?.no;
  const start = planned.get(last.no)?.time;
  const text = sheets.get(last.no);
  if (!start || !text || !last.distance) return unchanged;
  const end = toMinutes(start) + eventSeconds(text, last.distance) / 60;
  const delayMin = Math.round(doneAt.minutes - end);
  if (delayMin < -30 || delayMin > 180) return unchanged;
  const first = planned.get(session.events[0].no)?.time ?? session.start;
  const rate = paceRate(toMinutes(first), end, doneAt.minutes);
  // Heure prévue t (minutes) → fin réelle de la dernière épreuve terminée, plus le temps prévu jusqu'à t au rythme de la session
  const project = (t: number) => doneAt.minutes + (t - end) * rate;
  const later = new Set(session.events.slice(i + 1).map((e) => e.no));
  const events = new Map(planned);
  for (const no of later) {
    const at = planned.get(no);
    if (at?.time) events.set(no, { ...at, time: hhmm(project(toMinutes(at.time))) });
  }
  const shift = (no: number, time: string) => (later.has(no) ? hhmm(project(toMinutes(time))) : time);
  // Écart annoncé : celui de l'épreuve suivante (sans elle, celui de la fin de la session)
  const nextAt = next != null ? planned.get(next)?.time : undefined;
  const delay = nextAt ? Math.round(project(toMinutes(nextAt)) - toMinutes(nextAt)) : delayMin;
  return { events, planned, shift, progress: { date: session.date, lastDone: last.no, ...(next != null ? { next } : {}), delayMin: delay } };
}
