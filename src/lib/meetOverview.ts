import type { MeetEvent, MeetOverview } from './lenex';
import { eventLabel, STROKE_BY_ID } from './events';

/** « Messieurs, 800 m Libre », « Dames, 4 × 50 m 4 nages », « Mixte, 100 m Libre ». */
export function meetEventLabel(e: MeetEvent): string {
  const who = e.who ?? (e.gender === 'F' ? 'Dames' : e.gender === 'M' ? 'Messieurs' : 'Mixte');
  const what =
    e.relay > 1
      ? `${e.relay} × ${e.distance} m${e.stroke ? ` ${STROKE_BY_ID[e.stroke].label.toLowerCase()}` : ''}`
      : e.stroke
        ? eventLabel(e.distance, e.stroke)
        : `${e.distance} m`;
  return `${who}, ${what}`;
}

export interface ClubMedals {
  club: string;
  code?: string;
  total: [number, number, number];
  men: [number, number, number];
  women: [number, number, number];
}

/** Tableau des médailles par club (or, puis argent, puis bronze), comme les statistiques de Splash. */
export function medalTable(overview: MeetOverview): ClubMedals[] {
  const by = new Map<string, ClubMedals>();
  for (const m of overview.medals) {
    const c = by.get(m.club) ?? { club: m.club, code: m.code, total: [0, 0, 0], men: [0, 0, 0], women: [0, 0, 0] };
    c.total[m.place - 1]++;
    if (m.gender === 'F') c.women[m.place - 1]++;
    else if (m.gender === 'M') c.men[m.place - 1]++;
    by.set(m.club, c);
  }
  return [...by.values()].sort((a, b) => b.total[0] - a.total[0] || b.total[1] - a.total[1] || b.total[2] - a.total[2] || a.club.localeCompare(b.club));
}


export interface ProgramSession {
  key: string;
  date?: string;
  /** Heure de début de la séance. */
  time?: string;
  /** Épreuves affichées : celles retenues par le filtre (`keep`), dans la partie du programme montrée (`show`). */
  events: MeetEvent[];
  /** Nombre d'épreuves de la séance retenues par le filtre (toutes, sans filtre). */
  kept: number;
  /** Nombre d'épreuves de la séance. */
  total: number;
  /** Première épreuve de la séance : elle commence à l'heure de la séance. */
  first: MeetEvent;
}

/**
 * Séances (réunions) du programme, dans l'ordre : jour et heure de début, comme sur le programme officiel.
 * `keep` : épreuves retenues (par exemple celles où nage l'ESN) ; `show` : partie du programme affichée (autour
 * de l'épreuve en cours). Une séance sans épreuve affichée disparaît.
 */
export function programSessions(events: MeetEvent[], keep?: (e: MeetEvent) => boolean, show?: (e: MeetEvent) => boolean): ProgramSession[] {
  const out: ProgramSession[] = [];
  for (const e of events) {
    const key = `${e.date ?? ''} ${e.session ?? e.sessionTime ?? ''}`;
    const last = out[out.length - 1];
    const s = last && last.key === key ? last : (out[out.length] = { key, date: e.date, time: e.sessionTime ?? e.time, events: [], kept: 0, total: 0, first: e });
    s.total++;
    if (keep && !keep(e)) continue;
    s.kept++;
    if (!show || show(e)) s.events.push(e);
  }
  return out.filter((s) => s.events.length > 0);
}

/**
 * Épreuve où se situer dans le programme (index dans `events`) : celle en cours, sinon celle qui suit la dernière
 * épreuve nagée (`done` : classement publié, ou jour passé). Tout est nagé : la dernière pendant la compétition,
 * le début du programme une fois la compétition terminée.
 */
export function programFocus(events: MeetEvent[], opts: { current?: MeetEvent; done: (e: MeetEvent) => boolean; live: boolean }): number {
  const now = opts.current ? events.indexOf(opts.current) : -1;
  if (now >= 0) return now;
  let last = -1;
  events.forEach((e, i) => {
    if (opts.done(e)) last = i;
  });
  if (last + 1 < events.length) return last + 1;
  return opts.live ? Math.max(0, events.length - 1) : 0;
}

/** Programme montré d'abord : les `before` épreuves juste avant l'épreuve où se situer, elle, puis les `after` suivantes. */
export const PROGRAM_BEFORE = 2;
export const PROGRAM_AFTER = 3;

/**
 * Partie du programme affichée, [from, to[ : autour de l'épreuve où se situer (`focus`), toujours le même nombre
 * d'épreuves (au début du programme : les premières) ; `earlier` épreuves précédentes en plus ; `rest` : jusqu'au bout.
 * `dayStart` : première épreuve du jour, quand la compétition a commencé un jour précédent (le lendemain) ; les
 * épreuves des jours précédents restent repliées, sauf `past` (toutes montrées).
 */
export function programWindow(
  length: number,
  focus: number,
  opts: { earlier?: number; rest?: boolean; dayStart?: number; past?: boolean } = {},
): { from: number; to: number } {
  const base = Math.max(0, opts.dayStart ?? 0, focus - PROGRAM_BEFORE);
  return {
    from: opts.dayStart != null && opts.past ? 0 : Math.max(opts.dayStart ?? 0, base - (opts.earlier ?? 0)),
    to: opts.rest ? length : Math.min(length, base + PROGRAM_BEFORE + 1 + PROGRAM_AFTER),
  };
}

/**
 * Le lendemain (compétition sur plusieurs jours) : indice de la première épreuve du jour où se situer, si des
 * épreuves de jours précédents la précèdent ; sinon undefined (rien à replier).
 */
export function programDayStart(events: { date?: string }[], focus: number, today: string): number | undefined {
  const day = events[focus]?.date;
  if (!day || day !== today) return undefined;
  const i = events.findIndex((e) => e.date === day);
  return i > 0 && events.slice(0, i).every((e) => !e.date || e.date < day) ? i : undefined;
}

/**
 * Heure d'une épreuve du programme : l'heure recalée du jour (`estimated`), sinon celle de l'organisateur. Une
 * épreuve sans heure propre porte celle de sa séance dans le fichier : affichée pour la première seulement.
 */
export function programTime(e: MeetEvent, s: Pick<ProgramSession, 'time' | 'first'>, estimated?: string): string | undefined {
  if (estimated) return estimated;
  if (e.time && (e.time !== s.time || e === s.first)) return e.time;
  return e === s.first ? s.time : undefined;
}
