import type { Course, Meet } from '../store/types';
import { addDays, daysBetween } from './dates';
import { parsePlaces, placeOf, type Place } from './places';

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
  /** Piscine : nom et adresse (invitation de l'organisateur, courriel du club). */
  venue?: string;
  /** Infos pratiques, sans nom de nageur : échauffements, début des sessions, catégories, accès… */
  practical?: string[];
  /** Heure limite pour signaler une absence au club (convocation) : « 2026-12-09T08:00 » ou « 2026-12-09 ». */
  absenceBy?: string;
  /** Invitation officielle de l'organisateur (programme, règlement), en https. */
  infoUrl?: string;
  /** Programme officiel sans aucun relais (signalé sur la page Relais). */
  noRelays?: boolean;
}

/** Séance d'entraînement exceptionnelle (vacances, piscine fermée) : jour, heure, groupes. */
export interface ClubSession {
  date: string;
  /** « 18 h – 20 h ». */
  time?: string;
  groups: string[];
  /** Piscine, si elle n'est pas la piscine habituelle. */
  place?: string;
  /** Autre chose que la séance en bassin : « Entraînement physique ». */
  label?: string;
}

/** Créneau habituel d'entraînement : jour de la semaine (1 = lundi … 7 = dimanche), heure, groupes. */
export interface WeeklySlot {
  day: number;
  /** « 18 h – 20 h » ; absent seulement pour un créneau nommé dont l'heure n'est pas encore connue. */
  time?: string;
  groups: string[];
  place?: string;
  /** Autre chose que la séance en bassin : « Entraînement physique ». */
  label?: string;
}

/** Semaine sans entraînement habituel (congé scolaire, piscine fermée). */
export interface WeeklyBreak {
  from: string;
  until: string;
  /** « Congé de détente ». */
  note?: string;
}

/**
 * Horaires habituels des groupes (communiqués par le club) : chaque semaine de `from` à `until`, sauf pendant les
 * pauses et pendant les périodes d'horaires exceptionnels annoncées dans les infos du club (séances datées), qui
 * les remplacent.
 */
export interface WeeklySchedule {
  title: string;
  from: string;
  until: string;
  /** Piscine habituelle. */
  place?: string;
  slots: WeeklySlot[];
  breaks?: WeeklyBreak[];
}

/**
 * Info du club pour les parents (courriels du club) : horaires exceptionnels, équipement, encadrement…
 * Affichée dans l'onglet Club de `from` à `until` (sans dates : toute la saison).
 */
/** Nature d'une info du club : choisit son icône. */
export type NoticeKind = 'horaires' | 'competition' | 'stage' | 'equipement' | 'encadrement' | 'regle' | 'info';
export const NOTICE_KINDS: NoticeKind[] = ['horaires', 'competition', 'stage', 'equipement', 'encadrement', 'regle', 'info'];

export interface ClubNotice {
  title: string;
  text: string;
  kind?: NoticeKind;
  /** Date de l'info (courriel du club) : « Nouveau » pendant 14 jours, notification à la publication. */
  date?: string;
  /** Groupes concernés (vide : tout le monde). */
  groups?: string[];
  from?: string;
  until?: string;
  sessions?: ClubSession[];
  url?: string;
  /** Texte du lien (« Boutique du club »). */
  urlLabel?: string;
  /** Page de l'application à ouvrir (« /meets »). */
  to?: string;
  toLabel?: string;
  /** L'essentiel en quelques mots, visible sans ouvrir l'info (« Bon à savoir »). */
  summary?: string;
  /** Le texte en points courts, affichés à la place du texte. */
  points?: string[];
}

/** Article de l'équipement du club (« Maillot Arena », « Sweat ESN »). */
export interface EquipmentItem {
  name: string;
  detail?: string;
  /** Mention courte en évidence (« Obligatoire », « Offert »). */
  tag?: string;
}

/** Équipement du club : tenue de compétition, vêtements du club, boutique et réduction du sponsor. */
export interface ClubEquipment {
  title: string;
  /** L'essentiel en quelques mots, sous le titre. */
  summary?: string;
  /** Date de l'info (courriel du club) : « Nouveau » pendant 14 jours. */
  date?: string;
  sections: { title: string; items: EquipmentItem[] }[];
  shop?: { url: string; label?: string; note?: string };
  discount?: { code: string; text: string; except?: string };
  notes?: string[];
}

/** Stage du club (pas une compétition : ni programme ni résultats attendus). */
export interface ClubStage {
  start: string;
  end?: string;
  city: string;
  name: string;
  groups: string[];
  note?: string;
  /** Date de l'info (courriel du club) : « Nouveau » pendant 14 jours, notification à la publication. */
  date?: string;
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
  /** Horaires habituels des entraînements (facultatif). */
  weekly?: WeeklySchedule;
  /** Équipement du club (facultatif). */
  equipment?: ClubEquipment;
  /** Piscines des compétitions et des entraînements : adresse et point GPS (facultatif). */
  places?: Place[];
  /** Dernière lecture des courriels du club (AAAA-MM-JJ). */
  infosUpdated?: string;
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
const texts = (x: unknown): string[] => (Array.isArray(x) ? x.filter(isText) : []);

function parseNotice(n: unknown): ClubNotice | null {
  const r = n as Partial<ClubNotice> | null;
  if (!r || !isText(r.title) || typeof r.text !== 'string') return null;
  if ((r.from != null && !isDate(r.from)) || (r.until != null && !isDate(r.until))) return null;
  const sessions = Array.isArray(r.sessions)
    ? r.sessions
        .filter((x): x is ClubSession => !!x && isDate(x.date) && isGroups(x.groups) && (x.time == null || typeof x.time === 'string'))
        .map((x) => ({
          date: x.date,
          groups: x.groups,
          ...(isText(x.time) ? { time: x.time } : {}),
          ...(isText(x.place) ? { place: x.place } : {}),
          ...(isText(x.label) ? { label: x.label } : {}),
        }))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    : undefined;
  const url = typeof r.url === 'string' && /^https:\/\//.test(r.url) ? r.url : undefined;
  const to = typeof r.to === 'string' && /^\/[a-z]/.test(r.to) ? r.to : undefined;
  const groups = isGroups(r.groups) && r.groups.length ? r.groups : undefined;
  return {
    title: r.title,
    text: r.text,
    ...(r.kind && NOTICE_KINDS.includes(r.kind) ? { kind: r.kind } : {}),
    ...(isDate(r.date) ? { date: r.date } : {}),
    ...(groups ? { groups } : {}),
    ...(to ? { to, ...(isText(r.toLabel) ? { toLabel: r.toLabel } : {}) } : {}),
    ...(r.from ? { from: r.from } : {}),
    ...(r.until ? { until: r.until } : {}),
    ...(sessions?.length ? { sessions } : {}),
    ...(url ? { url, ...(isText(r.urlLabel) ? { urlLabel: r.urlLabel } : {}) } : {}),
    ...(isText(r.summary) ? { summary: r.summary } : {}),
    ...(texts(r.points).length ? { points: texts(r.points) } : {}),
  };
}

/** Équipement du club : sections d'articles nommés, lien https vers la boutique, code de réduction. */
function parseEquipment(raw: unknown): ClubEquipment | undefined {
  const r = raw as Partial<ClubEquipment> | null;
  if (!r || typeof r !== 'object' || !isText(r.title)) return undefined;
  const sections = (Array.isArray(r.sections) ? r.sections : [])
    .map((sec) => ({
      title: isText(sec?.title) ? sec.title : '',
      items: (Array.isArray(sec?.items) ? sec.items : [])
        .filter((it): it is EquipmentItem => !!it && isText(it.name))
        .map((it) => ({ name: it.name, ...(isText(it.detail) ? { detail: it.detail } : {}), ...(isText(it.tag) ? { tag: it.tag } : {}) })),
    }))
    .filter((sec) => sec.title && sec.items.length);
  const shop = r.shop && typeof r.shop.url === 'string' && /^https:\/\//.test(r.shop.url) ? r.shop : undefined;
  const discount = r.discount && isText(r.discount.code) && isText(r.discount.text) ? r.discount : undefined;
  const notes = texts(r.notes);
  if (!sections.length && !shop && !discount) return undefined;
  return {
    title: r.title,
    ...(isText(r.summary) ? { summary: r.summary } : {}),
    ...(isDate(r.date) ? { date: r.date } : {}),
    sections,
    ...(shop ? { shop: { url: shop.url, ...(isText(shop.label) ? { label: shop.label } : {}), ...(isText(shop.note) ? { note: shop.note } : {}) } } : {}),
    ...(discount ? { discount: { code: discount.code.trim(), text: discount.text, ...(isText(discount.except) ? { except: discount.except } : {}) } } : {}),
    ...(notes.length ? { notes } : {}),
  };
}

/** « 2026-12-09T08:00 » ou « 2026-12-09 » (date qui existe, heure valide). */
export function isDeadline(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = /^(\d{4}-\d{2}-\d{2})(?:T([01]\d|2[0-3]):[0-5]\d)?$/.exec(s);
  return !!m && isDate(m[1]);
}

/** Horaires habituels : gardés s'ils sont bien formés (créneaux invalides écartés). */
function parseWeekly(raw: unknown): WeeklySchedule | undefined {
  const r = raw as Partial<WeeklySchedule> | null;
  if (!r || !isDate(r.from) || !isDate(r.until) || r.until < r.from || !Array.isArray(r.slots)) return undefined;
  const slots = r.slots
    .filter(
      (x): x is WeeklySlot =>
        !!x && Number.isInteger(x.day) && x.day >= 1 && x.day <= 7 && (isText(x.time) || (x.time == null && isText(x.label))) && isGroups(x.groups) && x.groups.length > 0,
    )
    .map((x) => ({
      day: x.day,
      ...(isText(x.time) ? { time: x.time } : {}),
      groups: x.groups,
      ...(isText(x.place) ? { place: x.place } : {}),
      ...(isText(x.label) ? { label: x.label } : {}),
    }))
    .sort((a, b) => a.day - b.day || (sessionStart(a.time) ?? 0) - (sessionStart(b.time) ?? 0));
  if (!slots.length) return undefined;
  const breaks = (Array.isArray(r.breaks) ? r.breaks : [])
    .filter((b): b is WeeklyBreak => !!b && isDate(b.from) && isDate(b.until) && b.until >= b.from)
    .map((b) => ({ from: b.from, until: b.until, ...(isText(b.note) ? { note: b.note } : {}) }))
    .sort((a, b) => (a.from < b.from ? -1 : 1));
  return {
    title: isText(r.title) ? r.title : 'Entraînements de la semaine',
    from: r.from,
    until: r.until,
    ...(isText(r.place) ? { place: r.place } : {}),
    slots,
    ...(breaks.length ? { breaks } : {}),
  };
}

/** Champs facultatifs d'une compétition : gardés seulement s'ils sont bien formés. */
function cleanEvent(e: ClubEvent): ClubEvent {
  const { venue, practical, absenceBy, infoUrl, noRelays, ...rest } = e;
  const lines = Array.isArray(practical) ? practical.filter(isText) : [];
  return {
    ...rest,
    ...(isText(venue) ? { venue } : {}),
    ...(lines.length ? { practical: lines } : {}),
    ...(isDeadline(absenceBy) ? { absenceBy } : {}),
    ...(typeof infoUrl === 'string' && /^https:\/\//.test(infoUrl) ? { infoUrl } : {}),
    ...(noRelays === true ? { noRelays } : {}),
  };
}

/** Lecture du fichier publié ; une entrée invalide est écartée (jamais d'erreur affichée). */
export function parseClubCalendar(raw: unknown): ClubCalendar | null {
  const r = raw as Partial<ClubCalendar> | null;
  if (!r || !Array.isArray(r.events)) return null;
  const events = r.events
    .filter(
      (e): e is ClubEvent =>
        !!e && isDate(e.start) && (e.end == null || (isDate(e.end) && e.end >= e.start)) && typeof e.name === 'string' && typeof e.city === 'string' && Array.isArray(e.groups),
    )
    .map(cleanEvent);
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
    ...(parseWeekly(r.weekly) ? { weekly: parseWeekly(r.weekly) } : {}),
    ...(parseEquipment(r.equipment) ? { equipment: parseEquipment(r.equipment) } : {}),
    ...(parsePlaces(r.places).length ? { places: parsePlaces(r.places) } : {}),
    ...(isDate(r.infosUpdated) ? { infosUpdated: r.infosUpdated } : {}),
  };
}

/** Jours pendant lesquels une info du club est marquée « Nouveau ». */
export const NEW_DAYS = 14;
/** Info du club reçue il y a moins de 14 jours. */
export const isNewInfo = (date: string | undefined, today: string) => !!date && date <= today && daysBetween(date, today) < NEW_DAYS;

/** Concerne ce groupe (sans groupe indiqué : tout le monde). */
const forGroup = (groups: string[] | undefined, group: string | undefined) => !groups?.length || (!!group && groups.includes(group));

/** Piscine d'une compétition ou d'un entraînement (« Piscine olympique de Seraing… ») : adresse et point GPS connus. */
export const placeFor = (cal: ClubCalendar | null | undefined, text: string | undefined): Place | undefined => placeOf(cal?.places, text);

/** Entrée du calendrier du club qui correspond à une compétition publiée (infos pratiques). */
export function clubEventOf(cal: ClubCalendar | null, meet: Meet): ClubEvent | undefined {
  return cal?.events.find((e) => publishedMeet(e, [meet]));
}

/** Une compétition a des infos pratiques à montrer. */
export const hasPractical = (ev: ClubEvent | undefined): ev is ClubEvent => !!ev && !!(ev.venue || ev.practical?.length || ev.absenceBy || ev.infoUrl);

/** Délai d'absence pas encore dépassé (une date seule vaut jusqu'à la fin du jour). */
export function absenceOpen(ev: ClubEvent, now: { date: string; time: string }): boolean {
  if (!ev.absenceBy) return false;
  const [d, t] = ev.absenceBy.split('T');
  return d > now.date || (d === now.date && (!t || t > now.time));
}

/** Ce que le club rappelle à la famille d'un nageur, du plus urgent au moins urgent. */
export type ClubReminder =
  | { kind: 'session'; title: string; session: ClubSession; more: number }
  | { kind: 'absence'; event: ClubEvent }
  | { kind: 'practical'; event: ClubEvent }
  | { kind: 'new'; notice?: ClubNotice; stage?: ClubStage };

/**
 * Rappels du club pour un nageur (membre actuel) : prochaine séance exceptionnelle de son groupe (7 jours),
 * absence à signaler avant la prochaine compétition de son groupe, infos pratiques de celle-ci (10 jours),
 * infos et stages nouveaux qui le concernent. Au plus 4.
 */
export function clubReminders(
  cal: ClubCalendar | null,
  sw: { member?: boolean; former?: boolean; group?: string },
  now: { date: string; time: string },
): ClubReminder[] {
  if (!cal || !sw.member || sw.former) return [];
  const today = now.date;
  const out: ClubReminder[] = [];
  const notices = currentNotices(cal, today);
  // Séances exceptionnelles de son groupe (groupe inconnu : on ne devine pas)
  let sessionNotice: ClubNotice | undefined;
  if (sw.group) {
    for (const n of notices) {
      const mine = (n.sessions ?? []).filter((x) => x.groups.includes(sw.group!) && daysBetween(today, x.date) < 7 && !sessionOver(x, now));
      if (mine.length) {
        out.push({ kind: 'session', title: n.title, session: mine[0], more: mine.length - 1 });
        sessionNotice = n;
        break;
      }
    }
    // Sinon, sa prochaine séance habituelle si elle a lieu aujourd'hui ou demain
    if (!sessionNotice) {
      const next = weeklyDaySessions(cal, today, addDays(today, 1)).find((x) => x.groups.includes(sw.group!) && !sessionOver(x, now));
      if (next) out.push({ kind: 'session', title: next.place ?? cal.weekly!.title, session: next, more: 0 });
    }
  }
  // Prochaine compétition de son groupe, dans les 3 semaines
  const next = cal.events.find((e) => (e.end ?? e.start) >= today && clubEventFor(e, sw) && daysBetween(today, e.start) <= 21);
  if (next && absenceOpen(next, now)) out.push({ kind: 'absence', event: next });
  if (next && daysBetween(today, next.start) <= 10 && (next.venue || next.practical?.length)) out.push({ kind: 'practical', event: next });
  // Nouveautés qui le concernent
  for (const n of notices) if (n !== sessionNotice && isNewInfo(n.date, today) && forGroup(n.groups, sw.group)) out.push({ kind: 'new', notice: n });
  for (const st of upcomingStages(cal, today)) if (isNewInfo(st.date, today) && forGroup(st.groups, sw.group)) out.push({ kind: 'new', stage: st });
  return out.slice(0, 4);
}

/** Séance du jour déjà finie (heure de fin écrite : « 18 h – 20 h ») : on passe à la suivante. */
function sessionOver(s: ClubSession, now: { date: string; time: string }): boolean {
  if (s.date !== now.date) return s.date < now.date;
  const hours = s.time?.match(/\d{1,2}\s*h(?:\s*\d{2})?/gi) ?? [];
  const end = hours.length > 1 ? sessionStart(hours[hours.length - 1]) : null;
  const [h, m] = now.time.split(':').map(Number);
  return end != null && h * 60 + m >= end;
}

/** Moment d'un rappel, à comparer : séance (jour et heure), limite d'absence, début de la compétition ; nouveautés sans moment. */
function reminderMoment(r: ClubReminder): string {
  switch (r.kind) {
    case 'session':
      return `${r.session.date}T${String(sessionStart(r.session.time) ?? 0).padStart(4, '0')}`;
    case 'absence': {
      const [d, t] = r.event.absenceBy!.split('T');
      return `${d}T${String(t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : 24 * 60 - 1).padStart(4, '0')}`;
    }
    case 'practical':
      return `${r.event.start}T0000`;
    case 'new':
      return '9999';
  }
}

/** Un rappel ne s'affiche qu'une fois, même s'il concerne plusieurs nageurs suivis (frères et sœurs du même groupe). */
export function reminderKey(r: ClubReminder): string {
  switch (r.kind) {
    case 'session':
      return `s-${r.session.date}-${r.session.time ?? ''}-${r.title}`;
    case 'absence':
    case 'practical':
      return `${r.kind}-${r.event.start}-${r.event.name}`;
    case 'new':
      return `n-${r.notice?.title ?? r.stage?.name}`;
  }
}

/**
 * Rappels de tous les nageurs suivis, dans l'ordre chronologique (ce qui arrive le plus tôt d'abord), puis les
 * nouveautés, la plus récente en tête. `who` : les nageurs concernés.
 */
export function clubRemindersFor<S extends { member?: boolean; former?: boolean; group?: string }>(
  cal: ClubCalendar | null,
  swimmers: S[],
  now: { date: string; time: string },
): { reminder: ClubReminder; who: S[] }[] {
  const out = new Map<string, { reminder: ClubReminder; who: S[] }>();
  for (const sw of swimmers)
    for (const r of clubReminders(cal, sw, now)) {
      const known = out.get(reminderKey(r));
      if (known) known.who.push(sw);
      else out.set(reminderKey(r), { reminder: r, who: [sw] });
    }
  const published = (r: ClubReminder) => (r.kind === 'new' ? (r.notice?.date ?? r.stage?.date ?? '') : '');
  return [...out.values()].sort(
    (a, b) => reminderMoment(a.reminder).localeCompare(reminderMoment(b.reminder)) || published(b.reminder).localeCompare(published(a.reminder)),
  );
}

/**
 * Infos et stages à annoncer par notification : datés d'il y a 3 jours au plus (une info plus ancienne,
 * déjà connue, n'est jamais envoyée). La clé sert à ne l'envoyer qu'une fois.
 */
export function freshClubNews(cal: ClubCalendar | null, today: string): { key: string; title: string; body: string; groups: string[]; to?: string }[] {
  if (!cal) return [];
  const recent = (d?: string) => !!d && d <= today && daysBetween(d, today) <= 3;
  const notices = (cal.notices ?? [])
    .filter((n) => recent(n.date) && (n.until ?? '9999-12-31') >= today)
    .map((n) => {
      const next = n.sessions?.find((x) => x.date >= today);
      // Avec des séances à venir : la première phrase seulement (le détail est dans l'application)
      const body = next ? (/^.*?\.(?=\s|$)/.exec(n.text)?.[0] ?? n.text) : n.text;
      // Écran ouvert en touchant la notification : celui de l'info (« Voir l'Agenda »…), sinon l'onglet Club
      return { key: `club|${n.date}|${n.title}`, title: n.title, body, groups: n.groups ?? [], ...(n.to ? { to: n.to } : {}) };
    });
  const stages = (cal.stages ?? [])
    .filter((st) => recent(st.date) && (st.end ?? st.start) >= today)
    .map((st) => ({ key: `club|${st.date}|${st.name}`, title: st.name, body: [st.city, st.note].filter(Boolean).join(' · '), groups: st.groups }));
  return [...notices, ...stages];
}

/** Rappel d'un entraînement : la veille au soir, ou le jour même quelques heures avant. */
export type TrainingMode = 'eve' | 'day';

/** Heure de début d'une séance (« 18 h – 20 h », « 9h30-11h »), en minutes depuis minuit ; null si absente. */
export function sessionStart(time?: string): number | null {
  const m = time ? /(\d{1,2})\s*h\s*(\d{2})?/i.exec(time) : null;
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Heures d'envoi des rappels (heure de Bruxelles, minutes depuis minuit). */
export const TRAINING_EVE_FROM = 18 * 60;
const TRAINING_EVE_UNTIL = 22 * 60;
const TRAINING_DAY_BEFORE = 3 * 60;
const TRAINING_DAY_EARLIEST = 6 * 60;
const TRAINING_DAY_NO_TIME = 12 * 60;

export interface TrainingReminder {
  /** Clé d'envoi unique (une seule fois par séance et par mode). */
  key: string;
  mode: TrainingMode;
  date: string;
  groups: string[];
  title: string;
  body: string;
}

/**
 * Rappels d'entraînement à envoyer maintenant (`now` : minutes depuis minuit, heure de Bruxelles), pour les
 * séances annoncées par le club (infos « horaires ») et les séances habituelles (horaires de la semaine) : la veille entre 18 h et 22 h, le jour même 3 heures avant
 * le début (pas avant 6 h ; à midi si l'heure n'est pas donnée), jusqu'au début de la séance. Un robot en retard
 * envoie donc encore le rappel, jamais après coup.
 */
export function dueTrainingReminders(cal: ClubCalendar | null, today: string, now: number): TrainingReminder[] {
  if (!cal) return [];
  const tomorrow = addDays(today, 1);
  const out: TrainingReminder[] = [];
  const all = [
    ...(cal.notices ?? []).flatMap((n) => (n.sessions ?? []).map((s) => ({ s, title: n.title }))),
    ...weeklyDaySessions(cal, today, tomorrow).map((s) => ({ s, title: s.place ?? cal.weekly!.title })),
  ];
  for (const { s, title } of all) {
    const start = sessionStart(s.time);
    const time = s.time ? ` · ${s.time.replace(/ – /g, '\u00a0–\u00a0')}` : '';
    const base = { date: s.date, groups: s.groups, body: title };
    const key = (mode: TrainingMode) => `entrainement|${mode}|${s.date}|${s.time ?? ''}|${s.groups.join(',')}`;
    if (s.date === tomorrow && now >= TRAINING_EVE_FROM && now < TRAINING_EVE_UNTIL)
      out.push({ ...base, key: key('eve'), mode: 'eve', title: `Entraînement demain${time}` });
    if (s.date === today) {
      const from = start == null ? TRAINING_DAY_NO_TIME : Math.max(start - TRAINING_DAY_BEFORE, TRAINING_DAY_EARLIEST);
      if (now >= from && now < (start ?? TRAINING_EVE_UNTIL)) out.push({ ...base, key: key('day'), mode: 'day', title: `Entraînement aujourd’hui${time}` });
    }
  }
  return out;
}

/** Jour de la semaine d'une date (1 = lundi … 7 = dimanche). */
export function isoWeekday(iso: string): number {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Pause des horaires habituels en cours ce jour-là (congé, piscine fermée). */
export function weeklyBreakOn(cal: ClubCalendar | null, date: string): WeeklyBreak | undefined {
  return cal?.weekly?.breaks?.find((b) => b.from <= date && date <= b.until);
}

/**
 * Jours couverts par des horaires exceptionnels (infos du club avec des séances datées), de la première à la
 * dernière séance annoncée : les horaires habituels ne s'appliquent pas ces jours-là.
 */
function exceptionalDay(cal: ClubCalendar, date: string): boolean {
  return (cal.notices ?? []).some((n) => !!n.sessions?.length && n.sessions[0].date <= date && date <= n.sessions[n.sessions.length - 1].date);
}

/**
 * Séances habituelles de `from` à `to` (inclus), d'après les horaires de la semaine, sans les pauses ni les jours
 * d'horaires exceptionnels. Dans l'ordre du jour et de l'heure.
 */
export function weeklySessions(cal: ClubCalendar | null, from: string, to: string): ClubSession[] {
  const w = cal?.weekly;
  if (!cal || !w || to < from) return [];
  const out: ClubSession[] = [];
  for (let d = from < w.from ? w.from : from; d <= to && d <= w.until; d = addDays(d, 1)) {
    if (weeklyBreakOn(cal, d) || exceptionalDay(cal, d)) continue;
    const day = isoWeekday(d);
    for (const slot of w.slots)
      if (slot.day === day)
        out.push({
          date: d,
          ...(slot.time ? { time: slot.time } : {}),
          groups: slot.groups,
          ...((slot.place ?? w.place) ? { place: slot.place ?? w.place } : {}),
          ...(slot.label ? { label: slot.label } : {}),
        });
  }
  return out;
}

/** « 18 h – 18 h 45 (physique) », « physique (horaire à préciser) », « 18 h 45 – 20 h 30 ». */
function sessionPart(s: ClubSession): string {
  const what = s.label?.replace(/^entraînement\s+/i, '').toLowerCase();
  if (!what) return s.time ?? '';
  return s.time ? `${s.time} (${what})` : `${what} (horaire à préciser)`;
}

/**
 * Séances habituelles réunies par jour et par groupe (entraînement physique puis bassin : un seul rappel, à l'heure de
 * la première), puis les groupes qui ont exactement la même journée ensemble.
 */
export function weeklyDaySessions(cal: ClubCalendar | null, from: string, to: string): ClubSession[] {
  const all = weeklySessions(cal, from, to);
  const out: ClubSession[] = [];
  for (const date of [...new Set(all.map((s) => s.date))]) {
    const ofDay = all.filter((s) => s.date === date);
    for (const g of [...new Set(ofDay.flatMap((s) => s.groups))].sort()) {
      const mine = ofDay
        .filter((s) => s.groups.includes(g))
        .sort((a, b) => (sessionStart(a.time) ?? 24 * 60) - (sessionStart(b.time) ?? 24 * 60));
      const time = mine.map(sessionPart).filter(Boolean).join(', ');
      const place = mine.every((s) => s.place === mine[0].place) ? mine[0].place : undefined;
      const same = out.find((o) => o.date === date && o.time === time && o.place === place);
      if (same) same.groups = [...same.groups, g];
      else out.push({ date, ...(time ? { time } : {}), groups: [g], ...(place ? { place } : {}) });
    }
  }
  return out;
}

/** Un horaire d'un groupe et ses jours (1 = lundi … 7 = dimanche). */
export interface WeeklyLine {
  days: number[];
  time?: string;
  place?: string;
  label?: string;
}

/** Un groupe et ses horaires. */
export interface WeeklyGroup {
  group: string;
  lines: WeeklyLine[];
}

/**
 * Horaires habituels par groupe (un bloc par groupe, même si deux groupes ont les mêmes créneaux), un horaire par
 * ligne avec tous ses jours (« Lundi, mardi, mercredi et vendredi · 18 h 30 – 20 h 30 »).
 */
export function weeklyByGroup(w: WeeklySchedule): WeeklyGroup[] {
  return [...new Set(w.slots.flatMap((s) => s.groups))].sort().map((group) => {
    const lines: WeeklyLine[] = [];
    for (const s of w.slots) {
      if (!s.groups.includes(group)) continue;
      const same = lines.find((l) => l.time === s.time && l.place === s.place && l.label === s.label);
      if (same) {
        if (!same.days.includes(s.day)) same.days.push(s.day);
      } else lines.push({ days: [s.day], ...(s.time ? { time: s.time } : {}), ...(s.place ? { place: s.place } : {}), ...(s.label ? { label: s.label } : {}) });
    }
    // Séances en bassin d'abord, puis les autres (entraînement physique)
    return { group, lines: [...lines.filter((l) => !l.label), ...lines.filter((l) => l.label)] };
  });
}

const WEEKDAYS = ['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

/** « Du mardi au vendredi » (au moins 3 jours qui se suivent), sinon « Lundi, mardi, mercredi et vendredi ». */
export function weekdaysLabel(days: number[]): string {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (!d.length) return '';
  const label = d.length >= 3 && d[d.length - 1] - d[0] === d.length - 1 ? `du ${WEEKDAYS[d[0]]} au ${WEEKDAYS[d[d.length - 1]]}` : joinFr(d.map((x) => WEEKDAYS[x]));
  return label[0].toUpperCase() + label.slice(1);
}

/** Horaires habituels à montrer : en cours, ou qui commencent dans les 14 jours. */
export function shownWeekly(cal: ClubCalendar | null, today: string): WeeklySchedule | undefined {
  const w = cal?.weekly;
  return w && w.until >= today && daysBetween(today, w.from) <= 14 ? w : undefined;
}

/** Prochaine pause des horaires habituels (en cours ou dans les 21 jours). */
export function nextWeeklyBreak(cal: ClubCalendar | null, today: string): WeeklyBreak | undefined {
  return cal?.weekly?.breaks?.find((b) => b.until >= today && daysBetween(today, b.from) <= 21);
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
  // Au plus un jour d'écart : bornes calculées une fois, puis simple comparaison de dates AAAA-MM-JJ
  // (l'historique complet compte des centaines de compétitions, relues à chaque affichage)
  const latestStart = addDays(ev.end ?? ev.start, 1);
  const earliestEnd = addDays(ev.start, -1);
  const city = words(ev.city);
  const name = nameStems(ev.name);
  return meets.find((m) => {
    const mEnd = m.endDate ?? m.startDate;
    if (m.startDate > latestStart || mEnd < earliestEnd) return false;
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
