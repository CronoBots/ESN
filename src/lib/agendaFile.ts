import { addDays } from './dates';
import { groupsLabel, isoWeekday, weeklySessions, type ClubCalendar, type ClubEvent, type ClubSession, type ClubStage } from './clubCalendar';
import { slug } from './ics';
import { placeLabel, placeOf, type Place } from './places';

/**
 * Calendriers à ajouter à l'agenda du téléphone ou de l'ordinateur (fichiers .ics, RFC 5545), publiés avec le site
 * dans `agenda/` à chaque mise à jour (vite.config.ts) :
 * - une compétition ou un stage du calendrier du club (journées entières, piscine avec son point GPS) ;
 * - le calendrier d'un groupe (`agenda/groupe-b.ics`) : entraînements habituels (une série par horaire, sans les
 *   congés ni les jours d'horaires exceptionnels), séances exceptionnelles, compétitions et stages du groupe. On s'y
 *   abonne : l'agenda le relit tout seul, et suit donc les changements annoncés par le club.
 */

export const APP_URL = 'https://cronobots.github.io/ESN/';
export const AGENDA_DIR = 'agenda';
const TZID = 'Europe/Brussels';
const PRODID = '-//ESN Compétition//Calendrier du club//FR';
const DOMAIN = 'esn-competition';

/** Heure de Bruxelles (heure d'été du dernier dimanche de mars au dernier dimanche d'octobre). */
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TZID}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

const BYDAY = ['', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/** Espaces insécables de l'application : espaces ordinaires dans l'agenda. */
const plain = (s: string) => s.replace(/[\u00a0\u202f\u2060]/g, (c) => (c === '\u2060' ? '' : ' '));
/** Texte d'une propriété (RFC 5545 § 3.3.11). */
export const icsText = (s: string) => plain(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Valeur de paramètre entre guillemets (sans guillemet possible). */
const param = (s: string) => `"${plain(s).replace(/"/g, "'")}"`;

/** Lignes de 75 octets au plus, la suite commence par une espace (RFC 5545 § 3.1). */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let n = 0;
  for (const ch of line) {
    const size = enc.encode(ch).length;
    if (n + size > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      n = 0;
    }
    cur += ch;
    n += size;
  }
  return [...out, cur].join('\r\n ');
}

const compact = (iso: string) => iso.replace(/-/g, '');
const pad = (n: number) => String(n).padStart(2, '0');
const clock = (min: number) => `${pad(Math.floor(min / 60))}${pad(min % 60)}00`;
const stampOf = (now: Date) => `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;

/** Début et fin d'une séance (« 18 h 30 – 20 h 30 ») en minutes depuis minuit ; fin absente : 1 h 30 après le début. */
export function sessionRange(time?: string): [number, number] | null {
  if (!time) return null;
  const marks = [...time.matchAll(/(\d{1,2})\s*h\s*(\d{2})?/gi)]
    .map((m) => Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0))
    .filter((m) => m < 24 * 60);
  if (!marks.length) return null;
  const start = marks[0];
  const end = marks[1] != null && marks[1] > start ? marks[1] : start + 90;
  return [start, Math.min(end, 24 * 60 - 1)];
}

/** Lieu dans l'agenda : adresse complète, point GPS (carte et temps de trajet dans le calendrier de l'iPhone). */
function locationLines(place: Place | undefined, fallback?: string): string[] {
  if (!place) return fallback ? [`LOCATION:${icsText(fallback)}`] : [];
  const out = [`LOCATION:${icsText(placeLabel(place))}`];
  if (place.geo) {
    const [lat, lon] = place.geo;
    out.push(`GEO:${lat};${lon}`);
    out.push(`X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-ADDRESS=${param(place.address)};X-APPLE-RADIUS=100;X-TITLE=${param(place.name)}:geo:${lat},${lon}`);
  }
  return out;
}

/** Identifiant stable d'une compétition ou d'un stage (nom du fichier, UID dans l'agenda). */
export const eventKey = (e: { start: string; name: string }) => `${e.start}-${slug(e.name) || 'evenement'}`;
export const eventFile = (e: { start: string; name: string }) => `${AGENDA_DIR}/${eventKey(e)}.ics`;
export const groupFile = (group: string) => `${AGENDA_DIR}/groupe-${slug(group) || 'club'}.ics`;
export const groupFeedName = (cal: ClubCalendar, group: string) => `ESN · Groupe ${group}${cal.groupNames[group] ? ` (${cal.groupNames[group]})` : ''}`;

/** Ce que dit l'agenda d'une compétition du club : groupes, bassin, conditions, infos pratiques, liens. */
export function eventDetails(ev: ClubEvent, cal: ClubCalendar): string {
  return [
    ev.groups.length ? groupsLabel(ev.groups, cal.groupNames) : '',
    ev.course === 'LCM' ? 'Bassin de 50 m' : ev.course === 'SCM' ? 'Bassin de 25 m' : '',
    ev.dates ? `Dates : ${ev.dates}` : '',
    ev.note ?? '',
    ...(ev.practical ?? []),
    ev.infoUrl ? `Invitation officielle : ${ev.infoUrl}` : '',
    `Programme et résultats : application ESN Compétition, ${APP_URL}`,
  ]
    .filter(Boolean)
    .map(plain)
    .join('\n');
}

export function stageDetails(st: ClubStage, cal: ClubCalendar): string {
  return [st.groups.length ? groupsLabel(st.groups, cal.groupNames) : '', st.note ?? '', `Infos du club : application ESN Compétition, ${APP_URL}`]
    .filter(Boolean)
    .map(plain)
    .join('\n');
}

/** Journée(s) entière(s), rappel la veille à 18 h. */
function allDayEvent(
  o: { uid: string; start: string; end?: string; title: string; place?: Place; city?: string; details: string; url?: string; tentative?: boolean },
  stamp: string,
): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${o.uid}@${DOMAIN}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compact(o.start)}`,
    `DTEND;VALUE=DATE:${compact(addDays(o.end ?? o.start, 1))}`,
    `SUMMARY:${icsText(o.title)}`,
    ...locationLines(o.place, o.city),
    `DESCRIPTION:${icsText(o.details)}`,
    ...(o.url ? [`URL:${o.url}`] : []),
    `STATUS:${o.tentative ? 'TENTATIVE' : 'CONFIRMED'}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-PT6H',
    `DESCRIPTION:${icsText(`Demain : ${o.title.replace(/^🏊 /, '')}`)}`,
    'END:VALARM',
    'END:VEVENT',
  ];
}

const realCity = (city: string) => (/à confirmer/i.test(city) ? undefined : city);

function competitionEvent(ev: ClubEvent, cal: ClubCalendar, stamp: string): string[] {
  return allDayEvent(
    {
      uid: eventKey(ev),
      start: ev.start,
      end: ev.end,
      title: `🏊 ${ev.name}`,
      place: placeOf(cal.places, ev.venue),
      city: realCity(ev.city),
      details: eventDetails(ev, cal),
      url: ev.infoUrl ?? APP_URL,
      tentative: /sous réserve/i.test(ev.note ?? ''),
    },
    stamp,
  );
}

function stageEvent(st: ClubStage, cal: ClubCalendar, stamp: string): string[] {
  return allDayEvent({ uid: `stage-${eventKey(st)}`, start: st.start, end: st.end, title: `🏊 ${st.name}`, city: st.city, details: stageDetails(st, cal), url: APP_URL }, stamp);
}

function calendar(events: string[][], feed?: { name: string; description: string }): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...(feed
      ? [
          `X-WR-CALNAME:${icsText(feed.name)}`,
          `X-WR-CALDESC:${icsText(feed.description)}`,
          `X-WR-TIMEZONE:${TZID}`,
          // Relu par l'agenda abonné (les applications plafonnent parfois à leur propre rythme)
          'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
          'X-PUBLISHED-TTL:PT6H',
          ...VTIMEZONE,
        ]
      : []),
    ...events.flat(),
    'END:VCALENDAR',
  ];
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

/** Fichier d'une compétition du calendrier du club. */
export const competitionCalendar = (ev: ClubEvent, cal: ClubCalendar, now = new Date()) => calendar([competitionEvent(ev, cal, stampOf(now))]);
/** Fichier d'un stage du club. */
export const stageCalendar = (st: ClubStage, cal: ClubCalendar, now = new Date()) => calendar([stageEvent(st, cal, stampOf(now))]);

const concerns = (groups: string[], group: string) => !groups.length || groups.includes(group);

/** Séance à l'heure de Bruxelles (journée entière si l'heure n'est pas connue). */
function timed(date: string, range: [number, number] | null): string[] {
  return range
    ? [`DTSTART;TZID=${TZID}:${compact(date)}T${clock(range[0])}`, `DTEND;TZID=${TZID}:${compact(date)}T${clock(range[1])}`]
    : [`DTSTART;VALUE=DATE:${compact(date)}`, `DTEND;VALUE=DATE:${compact(addDays(date, 1))}`];
}

/** Calendrier d'un groupe : entraînements (habituels et exceptionnels), compétitions et stages du groupe. */
export function groupCalendar(cal: ClubCalendar, group: string, now = new Date()): string {
  const stamp = stampOf(now);
  const coach = cal.groupNames[group];
  const who = `Groupe ${group}${coach ? ` · entraîneur : ${coach}` : ''}`;
  const events: string[][] = [];

  // Horaires habituels : une série par horaire (mêmes heures, même lieu, même nature), jours sans séance retirés
  const w = cal.weekly;
  if (w) {
    const held = weeklySessions(cal, w.from, w.until).filter((s) => s.groups.includes(group));
    const lines = new Map<string, { time: string; place?: string; label?: string; days: number[] }>();
    for (const s of w.slots) {
      if (!s.groups.includes(group) || !s.time) continue;
      const place = s.place ?? w.place;
      const key = `${s.time}|${place ?? ''}|${s.label ?? ''}`;
      const line = lines.get(key) ?? { time: s.time, place, label: s.label, days: [] };
      if (!line.days.includes(s.day)) line.days.push(s.day);
      lines.set(key, line);
    }
    for (const line of lines.values()) {
      const range = sessionRange(line.time);
      if (!range) continue;
      const days = [...line.days].sort((a, b) => a - b);
      const on = new Set(held.filter((s) => s.time === line.time && s.place === line.place && (s.label ?? '') === (line.label ?? '')).map((s) => s.date));
      const dates: string[] = [];
      for (let d = w.from; d <= w.until; d = addDays(d, 1)) if (days.includes(isoWeekday(d))) dates.push(d);
      const first = dates.find((d) => on.has(d));
      if (!first) continue;
      const skipped = dates.filter((d) => d > first && !on.has(d));
      events.push([
        'BEGIN:VEVENT',
        `UID:entrainement-${slug(group)}-${days.join('')}-${clock(range[0])}-${slug(line.label ?? 'bassin')}@${DOMAIN}`,
        `DTSTAMP:${stamp}`,
        ...timed(first, range),
        `RRULE:FREQ=WEEKLY;BYDAY=${days.map((d) => BYDAY[d]).join(',')};UNTIL=${compact(w.until)}T235959Z`,
        ...(skipped.length ? [`EXDATE;TZID=${TZID}:${skipped.map((d) => `${compact(d)}T${clock(range[0])}`).join(',')}`] : []),
        `SUMMARY:${icsText(`${line.label ?? 'Entraînement'} ESN`)}`,
        ...locationLines(placeOf(cal.places, line.place), line.place),
        `DESCRIPTION:${icsText(`${who}\nHoraires communiqués par le club ; ce calendrier suit les congés et les changements annoncés.`)}`,
        'END:VEVENT',
      ]);
    }
  }

  // Séances exceptionnelles (vacances, piscine fermée), annoncées dans les infos du club
  for (const n of cal.notices ?? [])
    for (const s of (n.sessions ?? []) as ClubSession[]) {
      if (!s.groups.includes(group)) continue;
      const range = sessionRange(s.time);
      events.push([
        'BEGIN:VEVENT',
        `UID:seance-${compact(s.date)}-${range ? clock(range[0]) : 'jour'}-${slug(group)}@${DOMAIN}`,
        `DTSTAMP:${stamp}`,
        ...timed(s.date, range),
        `SUMMARY:${icsText(`${s.label ?? 'Entraînement'} ESN`)}`,
        ...locationLines(placeOf(cal.places, s.place), s.place),
        `DESCRIPTION:${icsText(`${who}\n${n.title}${n.text ? `\n${n.text}` : ''}`)}`,
        'END:VEVENT',
      ]);
    }

  for (const ev of cal.events) if (concerns(ev.groups, group)) events.push(competitionEvent(ev, cal, stamp));
  for (const st of cal.stages ?? []) if (concerns(st.groups, group)) events.push(stageEvent(st, cal, stamp));

  return calendar(events, {
    name: groupFeedName(cal, group),
    description: `Entraînements, compétitions et stages du groupe ${group} de l’Ecole Seraing Natation, d’après les horaires et le calendrier communiqués par le club.`,
  });
}

/** Groupes qui ont un calendrier : ceux des horaires et des noms d'entraîneurs. */
export function feedGroups(cal: ClubCalendar): string[] {
  return [...new Set([...(cal.weekly?.slots.flatMap((s) => s.groups) ?? []), ...Object.keys(cal.groupNames)])].filter((g) => /^[A-Za-z0-9]{1,3}$/.test(g)).sort();
}

/** Tous les fichiers à publier avec le site : un par groupe, un par compétition et par stage. */
export function agendaFiles(cal: ClubCalendar, now = new Date()): { fileName: string; source: string }[] {
  return [
    ...feedGroups(cal).map((g) => ({ fileName: groupFile(g), source: groupCalendar(cal, g, now) })),
    ...cal.events.map((ev) => ({ fileName: eventFile(ev), source: competitionCalendar(ev, cal, now) })),
    ...(cal.stages ?? []).map((st) => ({ fileName: eventFile(st), source: stageCalendar(st, cal, now) })),
  ];
}

/* Liens vers les agendas en ligne (sans fichier) */

const DETAILS_MAX = 1500;
const short = (s: string) => (s.length > DETAILS_MAX ? `${s.slice(0, DETAILS_MAX - 1)}…` : s);

/** Google Agenda : nouvel événement prérempli (journées entières). */
export function googleEventUrl(o: { title: string; start: string; end?: string; location?: string; details: string }): string {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: plain(o.title), dates: `${compact(o.start)}/${compact(addDays(o.end ?? o.start, 1))}`, details: short(o.details) });
  if (o.location) q.set('location', plain(o.location));
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** Outlook (Hotmail, Outlook.com) : nouvel événement prérempli (journées entières). */
export function outlookEventUrl(o: { title: string; start: string; end?: string; location?: string; details: string }): string {
  const q = new URLSearchParams({ subject: plain(o.title), startdt: o.start, enddt: addDays(o.end ?? o.start, 1), allday: 'true', body: short(o.details) });
  if (o.location) q.set('location', plain(o.location));
  return `https://outlook.live.com/calendar/0/action/compose?${q.toString()}`;
}

/** Abonnement : l'agenda relit le fichier tout seul. */
export const webcalUrl = (url: string) => url.replace(/^https?:/, 'webcal:');
export const googleSubscribeUrl = (url: string) => `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl(url))}`;
export const outlookSubscribeUrl = (url: string, name: string) =>
  `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(url)}&name=${encodeURIComponent(plain(name))}`;

/** Lieu à écrire dans un agenda en ligne (adresse complète, sinon la ville). */
export const eventLocation = (ev: { venue?: string; city: string }, cal: ClubCalendar) => {
  const p = placeOf(cal.places, ev.venue);
  return p ? placeLabel(p) : realCity(ev.city);
};
