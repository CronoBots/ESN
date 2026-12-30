import type { Meet } from '../store/types';
import { clubEventFor, isoWeekday, sessionStart, weeklySessions, type ClubCalendar, type ClubEvent, type ClubSession, type ClubStage } from './clubCalendar';
import { addDays, fromISO, seasonOf, toISO } from './dates';

/**
 * Agenda de l'onglet Agenda (semaine, mois, saison) : compétitions publiées, compétitions annoncées par le
 * calendrier du club, stages et entraînements annoncés, dans une seule liste.
 */
export type AgendaMode = 'week' | 'month' | 'season';
export type AgendaKind = 'meet' | 'stage' | 'training';

export interface AgendaItem {
  key: string;
  kind: AgendaKind;
  start: string;
  end: string;
  title: string;
  city?: string;
  /** « 18 h – 20 h » (entraînement). */
  time?: string;
  /** Piscine de l'entraînement (fiche : itinéraire). */
  place?: string;
  groups: string[];
  /** Compétition publiée (page de la compétition)… */
  meet?: Meet;
  /** … ou seulement annoncée par le club (fiche du calendrier). */
  event?: ClubEvent;
  stage?: ClubStage;
}

/** Nageur dont on montre l'agenda ; absent : tout le club. */
type Who = { member?: boolean; former?: boolean; group?: string };

const RANK: Record<AgendaKind, number> = { meet: 0, stage: 1, training: 2 };

/**
 * Éléments qui touchent la période `from` → `to` (incluses). `meets` et `events` sont déjà ceux de la vue choisie ;
 * stages et entraînements sont filtrés ici selon le groupe du nageur (groupe inconnu : aucun entraînement deviné).
 */
export function agendaItems(
  { cal, meets, events, who }: { cal: ClubCalendar | null; meets: Meet[]; events: ClubEvent[]; who?: Who },
  from: string,
  to: string,
): AgendaItem[] {
  const out: AgendaItem[] = [];
  const add = (it: AgendaItem) => {
    if (it.start <= to && it.end >= from) out.push(it);
  };
  for (const m of meets) add({ key: `m-${m.id}`, kind: 'meet', start: m.startDate, end: m.endDate ?? m.startDate, title: m.name, city: m.city, groups: [], meet: m });
  for (const e of events) add({ key: `e-${e.start}-${e.name}`, kind: 'meet', start: e.start, end: e.end ?? e.start, title: e.name, city: e.city, groups: e.groups, event: e });
  for (const st of cal?.stages ?? [])
    if (!who || clubEventFor(st, who)) add({ key: `s-${st.start}-${st.name}`, kind: 'stage', start: st.start, end: st.end ?? st.start, title: st.name, city: st.city, groups: st.groups, stage: st });
  const trains = (s: ClubSession) => !who || (!!who.member && !who.former && !!who.group && s.groups.includes(who.group));
  for (const s of [...(cal?.notices ?? []).flatMap((n) => n.sessions ?? []), ...weeklySessions(cal, from, to)])
    if (trains(s))
      // Lieu seulement s'il change de la piscine habituelle (sinon répété sur chaque séance)
      add({ key: `t-${s.date}-${s.time ?? ''}-${s.label ?? ''}-${s.groups.join('')}`, kind: 'training', start: s.date, end: s.date, title: s.label ?? 'Entraînement', city: s.place && s.place !== cal?.weekly?.place ? s.place : undefined, time: s.time ?? (s.label ? 'horaire à préciser' : undefined), ...(s.place ? { place: s.place } : {}), groups: who?.group ? [who.group] : s.groups });
  return out.sort((a, b) => a.start.localeCompare(b.start) || RANK[a.kind] - RANK[b.kind] || (sessionStart(a.time) ?? 0) - (sessionStart(b.time) ?? 0));
}

/** Éléments d'un jour. */
export const itemsOn = (items: AgendaItem[], day: string) => items.filter((it) => it.start <= day && it.end >= day);

/** Lundi de la semaine d'une date. */
export const weekStart = (iso: string) => addDays(iso, 1 - isoWeekday(iso));

/** Les 7 jours, du lundi au dimanche. */
export const weekDays = (iso: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(iso), i));

export const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;

/** Premier jour du mois, `n` mois plus loin. */
export function addMonths(iso: string, n: number): string {
  const d = fromISO(monthStart(iso));
  d.setMonth(d.getMonth() + n);
  return toISO(d);
}

/** Semaines complètes (lundi → dimanche) qui couvrent le mois. */
export function monthWeeks(iso: string): string[][] {
  const next = addMonths(iso, 1);
  const weeks: string[][] = [];
  for (let d = weekStart(monthStart(iso)); d < next; d = addDays(d, 7)) weeks.push(weekDays(d));
  return weeks;
}

/** Les 12 mois de la saison (septembre → août), par leur premier jour. */
export function seasonMonths(iso: string): string[] {
  const first = `${seasonOf(iso).slice(0, 4)}-09-01`;
  return Array.from({ length: 12 }, (_, i) => addMonths(first, i));
}

/** Période affichée. */
export function agendaRange(mode: AgendaMode, iso: string): { from: string; to: string } {
  if (mode === 'week') return { from: weekStart(iso), to: addDays(weekStart(iso), 6) };
  if (mode === 'month') return { from: monthStart(iso), to: addDays(addMonths(iso, 1), -1) };
  const months = seasonMonths(iso);
  return { from: months[0], to: addDays(addMonths(months[11], 1), -1) };
}

/** Période précédente ou suivante. */
export function agendaStep(mode: AgendaMode, iso: string, dir: 1 | -1): string {
  return mode === 'week' ? addDays(weekStart(iso), 7 * dir) : mode === 'month' ? addMonths(iso, dir) : addMonths(seasonMonths(iso)[0], 12 * dir);
}
