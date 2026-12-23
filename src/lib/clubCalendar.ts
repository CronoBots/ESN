import type { Course, Meet } from '../store/types';
import { addDays, daysBetween } from './dates';

/**
 * Calendrier des compétitions du club (public/data/club-calendar.json), tel que les entraîneurs le
 * communiquent : il annonce les compétitions avant que les organisateurs publient leurs listes de
 * départ. Dès qu'une compétition est publiée (programme des nageurs), c'est elle qui s'affiche.
 */
export interface ClubEvent {
  start: string;
  end?: string;
  /** Précision sur les dates (« 13-14 ou 14-15 novembre »). */
  dates?: string;
  city: string;
  name: string;
  course?: Course;
  /** Groupes d'entraînement concernés (A, B, C). */
  groups: string[];
  /** Conditions : temps limites, sélection… */
  note?: string;
}

/** Séance d'entraînement exceptionnelle (vacances, piscine fermée) : jour, heure, groupes. */
export interface ClubSession {
  date: string;
  /** « 18 h – 20 h ». */
  time?: string;
  groups: string[];
}

/**
 * Info du club pour les parents (courriels du club) : horaires exceptionnels, équipement, encadrement…
 * Affichée dans l'onglet Club de `from` à `until` (sans dates : toute la saison).
 */
export interface ClubNotice {
  title: string;
  text: string;
  from?: string;
  until?: string;
  sessions?: ClubSession[];
  url?: string;
  /** Texte du lien (« Boutique du club »). */
  urlLabel?: string;
}

/** Stage du club (pas une compétition : ni programme ni résultats attendus). */
export interface ClubStage {
  start: string;
  end?: string;
  city: string;
  name: string;
  groups: string[];
  note?: string;
}

export interface ClubCalendar {
  title: string;
  season: string;
  /** Version du calendrier (AAAA-MM-JJ). */
  version: string;
  /** Dernier jour couvert : la suite sera ajoutée quand le club la communique. */
  until: string;
  /** Prénom de l'entraîneur de chaque groupe (A → Guillaume), comme sur le calendrier du club. */
  groupNames: Record<string, string>;
  note?: string;
  events: ClubEvent[];
  /** Stages du club (facultatif). */
  stages?: ClubStage[];
  /** Infos pratiques du club (facultatif). */
  notices?: ClubNotice[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Date AAAA-MM-JJ qui existe vraiment (pas de 31 avril ni de mois 13). */
function isDate(s: unknown): s is string {
  if (typeof s !== 'string' || !ISO.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const isGroups = (g: unknown): g is string[] => Array.isArray(g) && g.every((x) => typeof x === 'string');
const isText = (t: unknown): t is string => typeof t === 'string' && !!t.trim();

function parseNotice(n: unknown): ClubNotice | null {
  const r = n as Partial<ClubNotice> | null;
  if (!r || !isText(r.title) || typeof r.text !== 'string') return null;
  if ((r.from != null && !isDate(r.from)) || (r.until != null && !isDate(r.until))) return null;
  const sessions = Array.isArray(r.sessions)
    ? r.sessions
        .filter((x): x is ClubSession => !!x && isDate(x.date) && isGroups(x.groups) && (x.time == null || typeof x.time === 'string'))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    : undefined;
  const url = typeof r.url === 'string' && /^https:\/\//.test(r.url) ? r.url : undefined;
  return {
    title: r.title,
    text: r.text,
    ...(r.from ? { from: r.from } : {}),
    ...(r.until ? { until: r.until } : {}),
    ...(sessions?.length ? { sessions } : {}),
    ...(url ? { url, ...(isText(r.urlLabel) ? { urlLabel: r.urlLabel } : {}) } : {}),
  };
}

/** Lecture du fichier publié ; une entrée invalide est écartée (jamais d'erreur affichée). */
export function parseClubCalendar(raw: unknown): ClubCalendar | null {
  const r = raw as Partial<ClubCalendar> | null;
  if (!r || !Array.isArray(r.events)) return null;
  const events = r.events.filter(
    (e): e is ClubEvent =>
      !!e && isDate(e.start) && (e.end == null || (isDate(e.end) && e.end >= e.start)) && typeof e.name === 'string' && typeof e.city === 'string' && Array.isArray(e.groups),
  );
  return {
    title: String(r.title ?? 'Calendrier du club'),
    season: String(r.season ?? ''),
    version: String(r.version ?? ''),
    until: isDate(r.until) ? r.until : events.reduce((d, e) => ((e.end ?? e.start) > d ? (e.end ?? e.start) : d), ''),
    groupNames:
      r.groupNames && typeof r.groupNames === 'object'
        ? Object.fromEntries(Object.entries(r.groupNames).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1].trim()))
        : {},
    note: r.note,
    events: events.sort((a, b) => (a.start < b.start ? -1 : 1)),
    stages: (Array.isArray(r.stages) ? r.stages : [])
      .filter((e): e is ClubStage => !!e && isDate(e.start) && (e.end == null || (isDate(e.end) && e.end >= e.start)) && isText(e.name) && typeof e.city === 'string' && isGroups(e.groups))
      .sort((a, b) => (a.start < b.start ? -1 : 1)),
    notices: (Array.isArray(r.notices) ? r.notices : []).map(parseNotice).filter((n): n is ClubNotice => !!n),
  };
}

/**
 * Infos du club à afficher aujourd'hui : celles datées d'abord (horaires exceptionnels), puis celles de toute la
 * saison. Les séances déjà passées sont retirées ; une info datée dont toutes les séances sont passées reste
 * jusqu'à sa date de fin (la reprise des entraînements, par exemple).
 */
export function currentNotices(cal: ClubCalendar | null, today: string): ClubNotice[] {
  if (!cal) return [];
  const shown = (cal.notices ?? [])
    .filter((n) => (n.from ?? '') <= today && (n.until ?? '9999-12-31') >= today)
    .map((n) => (n.sessions ? { ...n, sessions: n.sessions.filter((x) => x.date >= today) } : n));
  return [...shown.filter((n) => n.until), ...shown.filter((n) => !n.until)];
}

/** Stages pas encore terminés, dans l'ordre. */
export function upcomingStages(cal: ClubCalendar | null, today: string): ClubStage[] {
  return (cal?.stages ?? []).filter((st) => (st.end ?? st.start) >= today);
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
const words = (s: string) => new Set(norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4));
/** Mots du nom à comparer : sans « s » final (championnat/championnats) ni nombre (année). */
const nameStems = (s: string) => new Set([...words(s)].filter((w) => !/^\d+$/.test(w)).map((w) => w.replace(/s$/, '')));

/**
 * Compétition publiée (programme ou résultats déjà dans l'application) qui correspond à cette
 * entrée du calendrier : dates qui se chevauchent (à un jour près) et même ville, ou deux mots du
 * nom en commun (un mot courant comme « meeting » ne suffit pas : un autre meeting le même week-end).
 */
export function publishedMeet(ev: ClubEvent, meets: Meet[]): Meet | undefined {
  const evEnd = ev.end ?? ev.start;
  const city = words(ev.city);
  const name = nameStems(ev.name);
  return meets.find((m) => {
    const mEnd = m.endDate ?? m.startDate;
    if (daysBetween(evEnd, m.startDate) > 1 || daysBetween(mEnd, ev.start) > 1) return false;
    const mCity = words(m.city ?? '');
    const mName = words(m.name);
    const mStems = nameStems(m.name);
    return [...city].some((w) => mCity.has(w) || mName.has(w)) || [...name].filter((w) => mStems.has(w)).length >= 2;
  });
}

/**
 * Jour de compétition du club (la veille comprise, quand les listes de départ sont publiées) :
 * l'application cherche alors les résultats plus souvent, même avant que la compétition soit en ligne.
 */
export function isClubCompetitionDay(cal: ClubCalendar | null, today: string): boolean {
  return !!cal?.events.some((e) => addDays(e.start, -1) <= today && (e.end ?? e.start) >= today);
}

/** Compétitions du calendrier pas encore terminées et pas encore publiées, dans l'ordre. */
/** Compétition annoncée par le calendrier du club pour ce nageur : membre actuel, de l'un des groupes concernés (sans groupe : toutes). */
export function clubEventFor(ev: ClubEvent, sw: { member?: boolean; former?: boolean; group?: string }): boolean {
  if (!sw.member || sw.former) return false;
  return !ev.groups.length || !sw.group || ev.groups.includes(sw.group);
}

export function upcomingClubEvents(cal: ClubCalendar | null, meets: Meet[], today: string): ClubEvent[] {
  if (!cal) return [];
  return cal.events.filter((e) => (e.end ?? e.start) >= today && !publishedMeet(e, meets));
}

const of = (name: string) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(name) ? `d’${name}` : `de ${name}`);
const joinFr = (items: string[]) => (items.length === 1 ? items[0] : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`);

/**
 * En phrase : « Groupes de Guillaume et d’Emilie » avec les prénoms des entraîneurs,
 * sinon « Groupe A », « Groupes A et B », « Groupes A, B et C ».
 */
export function groupsLabel(groups: string[], names: Record<string, string> = {}): string {
  if (!groups.length) return '';
  const withNames = groups.every((g) => names[g]);
  return `${groups.length > 1 ? 'Groupes' : 'Groupe'} ${joinFr(withNames ? groups.map((g) => of(names[g])) : groups)}`;
}

/** Court, pour un badge : « Guillaume, Emilie » (la lettre quand un prénom manque). */
export function groupsShort(groups: string[], names: Record<string, string> = {}): string {
  return groups.map((g) => names[g] ?? g).join(', ');
}

/** Compétition « fictive » pour l'export vers l'agenda du téléphone (journées entières). */
export function eventAsMeet(ev: ClubEvent): Meet {
  return {
    id: `esn-${ev.start}-${norm(ev.city).replace(/[^a-z0-9]+/g, '-')}`,
    name: ev.name,
    city: ev.city,
    startDate: ev.start,
    endDate: ev.end,
    course: ev.course ?? 'SCM',
    createdAt: 0,
  };
}
