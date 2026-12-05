import { eventSeconds, scheduleEvents, type MeetSession } from './heatSheet';

/*
 * Avancement d'une compétition en direct : heure estimée de chaque épreuve (sessions de la page de la
 * compétition, durée des séries), recalée sur la dernière épreuve dont les résultats sont publiés. Sert au
 * robot des notifications (« bientôt dans l'eau », prochaine course) ; heures belges, en minutes du jour.
 */

/** Jour et minute du jour (heure belge). */
export interface DayTime {
  date: string;
  minutes: number;
}

/** « Dernière actualisation 05/12/2026 11:02 » (page de la compétition, heure belge) → jour et minute. */
export function pageUpdatedAt(html: string): DayTime | null {
  const m = /Derni[èe]re actualisation\s*:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/i.exec(html);
  if (!m || +m[4] > 23 || +m[5] > 59) return null;
  return { date: `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, minutes: +m[4] * 60 + +m[5] };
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
  progress?: MeetProgress;
}

/**
 * Horaire de la compétition. `sheets` : listes des séries par épreuve (toutes, résultats publiés compris :
 * leur durée compte). `done` : résultats publiés. `unreadable` : liste des séries illisible (durée inconnue,
 * la suite de la session sans heure). `doneAt` : publication des résultats de la dernière épreuve terminée
 * (heure belge) ; le retard (ou l'avance) constaté est reporté sur les épreuves suivantes de la session.
 * Un écart de plus de 30 minutes d'avance ou de 3 heures de retard n'est pas cru (horaire faux, pause).
 */
export function livePlan(
  sessions: MeetSession[],
  sheets: Map<number, string>,
  done: (no: number) => boolean,
  unreadable: (no: number) => boolean,
  doneAt?: DayTime | null,
): LivePlan {
  const events = scheduleEvents(sessions, sheets, unreadable);
  if (!doneAt) return { events };
  // Dernière session du jour dont des résultats sont publiés, et sa dernière épreuve terminée
  const session = [...sessions].reverse().find((s) => s.date === doneAt.date && s.events.some((e) => done(e.no)));
  if (!session) return { events };
  const i = session.events.map((e) => done(e.no)).lastIndexOf(true);
  const last = session.events[i];
  const next = session.events[i + 1]?.no;
  const start = events.get(last.no)?.time;
  const text = sheets.get(last.no);
  if (!start || !text || !last.distance) return { events };
  const end = toMinutes(start) + eventSeconds(text, last.distance) / 60;
  const delayMin = Math.round(doneAt.minutes - end);
  if (delayMin < -30 || delayMin > 180) return { events };
  for (const e of session.events.slice(i + 1)) {
    const at = events.get(e.no);
    if (at?.time) events.set(e.no, { ...at, time: hhmm(toMinutes(at.time) + delayMin) });
  }
  return { events, progress: { date: session.date, lastDone: last.no, ...(next != null ? { next } : {}), delayMin } };
}
