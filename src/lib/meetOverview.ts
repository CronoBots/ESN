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
  /** Épreuves affichées (toutes, ou celles retenues par le filtre). */
  events: MeetEvent[];
  /** Nombre d'épreuves de la séance, filtre ou non. */
  total: number;
  /** Première épreuve de la séance : elle commence à l'heure de la séance. */
  first: MeetEvent;
}

/**
 * Séances (réunions) du programme, dans l'ordre : jour et heure de début, comme sur le programme officiel.
 * `keep` : épreuves à afficher (par exemple celles où nage l'ESN) ; une séance sans épreuve retenue disparaît.
 */
export function programSessions(events: MeetEvent[], keep?: (e: MeetEvent) => boolean): ProgramSession[] {
  const out: ProgramSession[] = [];
  for (const e of events) {
    const key = `${e.date ?? ''} ${e.session ?? e.sessionTime ?? ''}`;
    const last = out[out.length - 1];
    const s = last && last.key === key ? last : (out[out.length] = { key, date: e.date, time: e.sessionTime ?? e.time, events: [], total: 0, first: e });
    s.total++;
    if (!keep || keep(e)) s.events.push(e);
  }
  return out.filter((s) => s.events.length > 0);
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
