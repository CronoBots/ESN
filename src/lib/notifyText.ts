import { eventLabel } from './events';
import { formatTime } from './time';
import { formatShortWeekday } from './dates';
import type { MeetProgress } from './liveProgress';
import type { Round, Stroke } from '../store/types';

/*
 * Texte des notifications envoyées par le robot du club : un résultat (temps, place, comparaison au record
 * personnel, course suivante ou bilan de la journée), plusieurs résultats d'un coup, le programme publié et
 * le rappel juste avant une course (avec l'avancement de la compétition). Écran verrouillé : titre court,
 * l'essentiel sur les deux premières lignes.
 */

export interface NotifyResult {
  eventNo?: number;
  distance: number;
  stroke: Stroke;
  round: Round;
  date: string;
  status: 'OK' | 'DSQ' | 'DNS' | 'DNF';
  timeCs?: number;
  place?: number;
  /** Temps d'engagement. */
  entryCs?: number;
}

export interface NotifyEntry {
  eventNo?: number;
  distance: number;
  stroke: Stroke;
  round: Round;
  date: string;
  /** Heure estimée (HH:MM). */
  startTime?: string;
  heat?: number;
  lane?: number;
  entryCs?: number;
}

export interface Message {
  title: string;
  body: string;
}

const STATUS = { DSQ: 'Disqualification', DNS: 'Forfait', DNF: 'Abandon' } as const;
const heatRound = (r: Round) => r === 'HEAT' || r === 'SEMI';
const ordinal = (p: number) => `${p}${p === 1 ? 're' : 'e'}`;
const roundTag = (r: Round) => (r === 'FINAL' ? ' (finale)' : r === 'SEMI' ? ' (demi-finale)' : '');
export const dayLabel = (iso: string) => `${formatShortWeekday(iso)} ${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;

/** Médaille : places 1 à 3 d'une finale ou d'une finale directe. */
export function medalOf(r: Pick<NotifyResult, 'status' | 'place' | 'round'>): string | null {
  if (r.status !== 'OK' || !r.place || r.place > 3 || heatRound(r.round)) return null;
  return ['🥇', '🥈', '🥉'][r.place - 1];
}

export const isPb = (r: NotifyResult, best: number | undefined) => r.status === 'OK' && r.timeCs != null && best != null && r.timeCs < best;

/** Comparaison au record personnel d'avant la course (ou au temps d'engagement pour un premier temps). */
function comparison(r: NotifyResult, best: number | undefined, short: boolean): string | null {
  if (r.status !== 'OK' || r.timeCs == null) return null;
  const t = r.timeCs;
  if (best == null) {
    if (short) return '1er temps';
    return r.entryCs ? `Premier temps officiel · engagé en ${formatTime(r.entryCs)}` : 'Premier temps sur cette épreuve';
  }
  if (t < best) return short ? `record perso −${formatTime(best - t)}` : `Record perso battu de ${formatTime(best - t)} (ancien : ${formatTime(best)})`;
  if (t === best) return short ? 'égale son record' : `Égale son record perso (${formatTime(best)})`;
  return short ? `à ${formatTime(t - best)} du record` : `À ${formatTime(t - best)} de son record (${formatTime(best)})`;
}

/** « 1:27.37 · 5e place », « 31.20 · 3e des séries », « Disqualification ». */
function headline(r: NotifyResult, short = false): string {
  if (r.status !== 'OK') return STATUS[r.status];
  const place = r.place ? (heatRound(r.round) ? `${ordinal(r.place)} des séries` : short ? ordinal(r.place) : `${ordinal(r.place)} place`) : null;
  return [formatTime(r.timeCs), place].filter(Boolean).join(' · ');
}

/** « Ensuite : 200 m Papillon vers 11:43 · série 2, couloir 4 » ; un autre jour : « dim. 6/12 vers 08:53 ». */
export function nextLine(e: NotifyEntry, today: string): string {
  const when = [e.date !== today ? dayLabel(e.date) : null, e.startTime ? `vers ${e.startTime}` : null].filter(Boolean).join(' ');
  const where = e.heat ? `série ${e.heat}${e.lane != null ? `, couloir ${e.lane}` : ''}` : null;
  return `Ensuite : ${[`${eventLabel(e.distance, e.stroke)}${roundTag(e.round)}${when ? ` ${when}` : ''}`, where].filter(Boolean).join(' · ')}`;
}

/** Bilan de la journée d'un nageur (au moins 2 courses) : courses, records perso, podiums. */
function dayLine(day: { pb: boolean; medal: boolean }[]): string | null {
  if (day.length < 2) return null;
  const pbs = day.filter((d) => d.pb).length;
  const medals = day.filter((d) => d.medal).length;
  return [`Sa journée : ${day.length} courses`, pbs ? `${pbs} record${pbs > 1 ? 's' : ''} perso` : null, medals ? `${medals} podium${medals > 1 ? 's' : ''}` : null]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Un résultat : « 🥉 Hugo FICTIF · 100 m Brasse » / « 1:27.37 · 3e place » / comparaison au record /
 * course suivante (heure recalée sur l'avancement) ou, après sa dernière course du jour, son bilan.
 */
export function resultMessage(
  name: string,
  r: NotifyResult,
  best: number | undefined,
  opts: { today: string; next?: NotifyEntry; day?: { pb: boolean; medal: boolean }[] } = { today: r.date },
): Message {
  const pb = isPb(r, best);
  const icon = medalOf(r) ?? (pb ? '🔥' : r.status !== 'OK' ? '⚠️' : '🏊');
  // Course suivante le jour même ; sinon le bilan de la journée, puis la course d'un autre jour
  const later = opts.next && opts.next.date !== opts.today;
  const lines = [
    headline(r),
    comparison(r, best, false),
    opts.next && !later ? nextLine(opts.next, opts.today) : opts.day ? dayLine(opts.day) : null,
    later ? nextLine(opts.next!, opts.today) : null,
  ];
  return { title: `${icon} ${name} · ${eventLabel(r.distance, r.stroke)}${roundTag(r.round)}`, body: lines.filter(Boolean).join('\n') };
}

/** Plusieurs résultats d'un coup (lus ensemble) : une ligne par course, puis la suite. */
export function resultsMessage(name: string, list: { r: NotifyResult; best: number | undefined }[], opts: { today: string; next?: NotifyEntry }): Message {
  const pbs = list.filter((x) => isPb(x.r, x.best)).length;
  const medal = list.map((x) => medalOf(x.r)).find(Boolean);
  const lines = list.map(({ r, best }) => [`${eventLabel(r.distance, r.stroke)}${roundTag(r.round)} ${headline(r, true)}`, comparison(r, best, true)].filter(Boolean).join(' · '));
  if (opts.next) lines.push(nextLine(opts.next, opts.today));
  return { title: `${medal ?? (pbs ? '🔥' : '🏊')} ${name} · ${list.length} résultats${pbs ? ` · ${pbs} record${pbs > 1 ? 's' : ''} perso` : ''}`, body: lines.join('\n') };
}

/** Retard sur l'horaire estimé, dit simplement. */
export function delayText(min: number): string {
  if (Math.abs(min) < 5) return 'dans les temps';
  return min > 0 ? `${min} min de retard sur l’horaire estimé` : `${-min} min d’avance sur l’horaire estimé`;
}

/**
 * Rappel juste avant une course : « ⏱ Hugo FICTIF bientôt dans l'eau » / épreuve et heure estimée / série,
 * couloir, engagement / avancement de la compétition (épreuve en cours, retard ou avance).
 */
export function soonMessage(name: string, e: NotifyEntry, progress?: MeetProgress): Message {
  const lines = [
    `${eventLabel(e.distance, e.stroke)}${roundTag(e.round)}${e.startTime ? ` · vers ${e.startTime}` : ''}`,
    [e.heat ? `Série ${e.heat}${e.lane != null ? `, couloir ${e.lane}` : ''}` : null, e.entryCs ? `engagé en ${formatTime(e.entryCs)}` : null].filter(Boolean).join(' · ') || null,
    progress && progress.date === e.date && progress.next != null
      ? `${e.eventNo != null ? `Épreuve ${e.eventNo} · ` : ''}${progress.next === e.eventNo ? 'c’est l’épreuve suivante' : `en cours : épreuve ${progress.next}`} · ${delayText(progress.delayMin)}`
      : null,
  ];
  return { title: `⏱ ${name} bientôt dans l’eau`, body: lines.filter(Boolean).join('\n') };
}

/** Programme publié : une ligne par épreuve (jour, heure estimée, série, couloir). */
export function entryLine(e: NotifyEntry): string {
  return [
    `${dayLabel(e.date)}${e.startTime ? ` vers ${e.startTime}` : ''}`,
    eventLabel(e.distance, e.stroke) + roundTag(e.round),
    e.heat ? `série ${e.heat}${e.lane != null ? `, couloir ${e.lane}` : ''}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
