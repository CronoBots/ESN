import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  agendaFiles,
  competitionCalendar,
  eventFile,
  foldLine,
  googleEventUrl,
  googleSubscribeUrl,
  groupCalendar,
  groupFile,
  outlookEventUrl,
  outlookSubscribeUrl,
  sessionRange,
  webcalUrl,
} from '../src/lib/agendaFile';
import { parseClubCalendar, placeFor, upcomingClubEvents, weeklySessions } from '../src/lib/clubCalendar';
import { appleMapsUrl, googleMapsUrl, parsePlaces, placeLabel, placeOf, wazeUrl } from '../src/lib/places';

const real = parseClubCalendar(JSON.parse(readFileSync('public/data/club-calendar.json', 'utf8')))!;

/** Club fictif : deux groupes, une pause de printemps, des séances exceptionnelles, deux compétitions. */
const cal = parseClubCalendar({
  title: 'Calendrier',
  groupNames: { A: 'Alex', B: 'Bea' },
  places: [{ name: 'Piscine du Parc', address: 'Rue du Bassin 1, 4000\u00a0Liège', geo: [50.6, 5.5] }],
  weekly: {
    from: '2027-03-01',
    until: '2027-04-30',
    place: 'Piscine du Parc',
    slots: [
      { day: 1, time: '18\u00a0h\u00a030 – 20\u00a0h', groups: ['A', 'B'] },
      { day: 3, time: '18\u00a0h\u00a030 – 20\u00a0h', groups: ['A'] },
      { day: 3, time: '18\u00a0h – 18\u00a0h\u00a045', groups: ['B'], label: 'Entraînement physique' },
    ],
    breaks: [{ from: '2027-04-05', until: '2027-04-11', note: 'Congé de printemps' }],
  },
  notices: [
    {
      title: 'Piscine fermée',
      text: 'Séances à la piscine voisine.',
      kind: 'horaires',
      from: '2027-03-15',
      until: '2027-03-17',
      sessions: [
        { date: '2027-03-15', time: '17 h – 18 h 30', groups: ['B'], place: 'Piscine voisine, Quai 2, 4020 Liège' },
        { date: '2027-03-17', time: '17 h – 18 h 30', groups: ['A', 'B'], place: 'Piscine voisine, Quai 2, 4020 Liège' },
      ],
    },
  ],
  events: [
    { start: '2027-03-20', end: '2027-03-21', city: 'Liège', name: 'Meeting du Parc', groups: ['B'], venue: 'Piscine du Parc, rue du Bassin 1, 4000 Liège', note: 'Temps limites', practical: ['Échauffement à 8 h'] },
    { start: '2027-04-17', city: 'Lieu à confirmer', name: 'Coupe, Printemps; 2027', groups: ['A'], note: 'Sous réserve de décision' },
  ],
  stages: [{ start: '2027-04-25', end: '2027-04-30', city: 'Vittel', name: 'Stage à Vittel', groups: [] }],
})!;

const unfold = (ics: string) => ics.replace(/\r\n /g, '');
const lines = (ics: string) => unfold(ics).split('\r\n');

describe('piscines (adresse et point GPS)', () => {
  it('lit les piscines bien formées, point GPS gardé seulement s’il est valide', () => {
    expect(parsePlaces([{ name: 'P', address: 'Rue 1, 4000 Liège', geo: [50.6, 5.5] }, { name: 'Q', address: 'Rue 2', geo: [120, 5] }, { name: '', address: 'x' }, 'x'])).toEqual([
      { name: 'P', address: 'Rue 1, 4000 Liège', geo: [50.6, 5.5] },
      { name: 'Q', address: 'Rue 2' },
    ]);
  });

  it('retrouve la piscine connue au début du lieu (majuscules, accents, espaces insécables)', () => {
    const p = placeOf(cal.places, 'PISCINE du parc, rue du Bassin 1, 4000 Liège');
    expect(p?.geo).toEqual([50.6, 5.5]);
    expect(placeFor(cal, 'Piscine du Parc')).toBe(p);
    // Inconnue : le nom, puis l'adresse après la première virgule
    expect(placeOf(cal.places, 'Piscine voisine, Quai 2, 4020 Liège')).toEqual({ name: 'Piscine voisine', address: 'Quai 2, 4020 Liège' });
    expect(placeOf(cal.places, 'Piscine de Vittel')).toEqual({ name: 'Piscine de Vittel', address: '' });
    expect(placeOf(cal.places, '  ')).toBeUndefined();
  });

  it('cartes : Plans à l’épingle exacte, Waze en guidage, Google Maps par le nom et l’adresse', () => {
    const p = cal.places![0];
    expect(placeLabel(p)).toBe('Piscine du Parc, Rue du Bassin 1, 4000\u00a0Liège');
    expect(appleMapsUrl(p)).toBe('maps://?ll=50.6,5.5&q=Piscine%20du%20Parc');
    expect(wazeUrl(p)).toBe('https://waze.com/ul?ll=50.6,5.5&navigate=yes');
    expect(googleMapsUrl(p)).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeLabel(p))}`);
    expect(appleMapsUrl({ name: 'Piscine', address: 'Rue 1, 4000 Liège' })).toBe(`maps://?q=${encodeURIComponent('Piscine, Rue 1, 4000 Liège')}`);
  });

  it('chaque compétition à venir du club qui a un lieu a sa piscine connue : code postal et point GPS en Belgique', () => {
    const withVenue = upcomingClubEvents(real, [], '2026-12-30').filter((e) => e.venue);
    expect(withVenue.length).toBeGreaterThanOrEqual(5);
    for (const e of withVenue) {
      const p = real.places?.find((x) => x === placeFor(real, e.venue));
      expect(p, e.name).toBeDefined();
      expect(p!.address, e.name).toMatch(/\b\d{4}\s\S/);
      const [lat, lon] = p!.geo!;
      expect(lat > 49.4 && lat < 51.6 && lon > 2.5 && lon < 6.5, e.name).toBe(true);
    }
    // La piscine habituelle des entraînements aussi
    expect(placeFor(real, real.weekly?.place)?.geo).toBeDefined();
  });
});

describe('fichiers de calendrier (.ics)', () => {
  it('heures d’une séance, fin absente : 1 h 30 après le début', () => {
    expect(sessionRange('18\u00a0h\u00a030 – 20\u00a0h\u00a030')).toEqual([1110, 1230]);
    expect(sessionRange('8 h – 10 h')).toEqual([480, 600]);
    expect(sessionRange('9h30')).toEqual([570, 660]);
    expect(sessionRange('horaire à préciser')).toBeNull();
    expect(sessionRange(undefined)).toBeNull();
  });

  it('lignes de 75 octets au plus, sans couper un caractère', () => {
    const long = `DESCRIPTION:${'Entraînement à la piscine olympique — ✓ '.repeat(8)}`;
    const folded = foldLine(long);
    expect(folded.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(long);
  });

  it('compétition : journées entières, piscine avec point GPS, infos pratiques, rappel la veille', () => {
    const ics = competitionCalendar(cal.events[0], cal, new Date('2027-01-01T10:00:00Z'));
    const l = lines(ics);
    expect(l[0]).toBe('BEGIN:VCALENDAR');
    expect(l).toContain('DTSTART;VALUE=DATE:20270320');
    expect(l).toContain('DTEND;VALUE=DATE:20270322');
    expect(l).toContain('SUMMARY:🏊 Meeting du Parc');
    expect(l).toContain('LOCATION:Piscine du Parc\\, Rue du Bassin 1\\, 4000 Liège');
    expect(l).toContain('GEO:50.6;5.5');
    expect(l.some((x) => x.startsWith('X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-ADDRESS="Rue du Bassin 1, 4000 Liège"') && x.endsWith(':geo:50.6,5.5'))).toBe(true);
    expect(l.find((x) => x.startsWith('DESCRIPTION:'))).toContain('Groupe de Bea\\nTemps limites\\nÉchauffement à 8 h');
    expect(l).toContain('TRIGGER:-PT6H');
    expect(l).toContain('STATUS:CONFIRMED');
    expect(l).toContain('DTSTAMP:20270101T100000Z');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.split('\r\n').every((x) => new TextEncoder().encode(x).length <= 75)).toBe(true);
    // Sous réserve : provisoire ; lieu à confirmer : pas de lieu ; virgule et point-virgule protégés
    const l2 = lines(competitionCalendar(cal.events[1], cal));
    expect(l2).toContain('STATUS:TENTATIVE');
    expect(l2.some((x) => x.startsWith('LOCATION'))).toBe(false);
    expect(l2).toContain('SUMMARY:🏊 Coupe\\, Printemps\\; 2027');
  });

  it('calendrier d’un groupe : séries hebdomadaires sans la pause, séances exceptionnelles, ses compétitions seulement', () => {
    const ics = groupCalendar(cal, 'B');
    const l = lines(ics);
    expect(l).toContain('X-WR-CALNAME:ESN · Groupe B (Bea)');
    expect(l).toContain('BEGIN:VTIMEZONE');
    // Lundi en bassin : du 1er mars, toutes les semaines, sauf le congé (5 avril) et les jours de la piscine fermée (15-17 mars)
    const mondays = unfold(ics).split('BEGIN:VEVENT').slice(1).find((v) => v.includes('BYDAY=MO'))!;
    expect(mondays).toContain('DTSTART;TZID=Europe/Brussels:20270301T183000');
    expect(mondays).toContain('DTEND;TZID=Europe/Brussels:20270301T200000');
    expect(mondays).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270430T235959Z');
    expect(mondays).toContain('EXDATE;TZID=Europe/Brussels:20270315T183000,20270405T183000');
    expect(mondays).toContain('SUMMARY:Entraînement ESN');
    // Mercredi : seulement l'entraînement physique pour le groupe B
    const wed = unfold(ics).split('BEGIN:VEVENT').slice(1).filter((v) => v.includes('BYDAY=WE'));
    expect(wed).toHaveLength(1);
    expect(wed[0]).toContain('SUMMARY:Entraînement physique ESN');
    expect(wed[0]).toContain('EXDATE;TZID=Europe/Brussels:20270317T180000,20270407T180000');
    // Séance exceptionnelle à une autre piscine
    expect(l).toContain('DTSTART;TZID=Europe/Brussels:20270315T170000');
    expect(l).toContain('DTEND;TZID=Europe/Brussels:20270315T183000');
    expect(l).toContain('LOCATION:Piscine voisine\\, Quai 2\\, 4020 Liège');
    // Compétition du groupe B et stage de tout le club ; pas la compétition du groupe A
    expect(ics).toContain('Meeting du Parc');
    expect(ics).toContain('Stage à Vittel');
    expect(ics).not.toContain('Coupe');
    expect(ics.split('\r\n').every((x) => new TextEncoder().encode(x).length <= 75)).toBe(true);
  });

  it('les séries du calendrier donnent exactement les séances de l’application', () => {
    // Développe chaque série (jours, pauses retirées) et compare aux séances habituelles affichées dans l'Agenda
    for (const g of ['A', 'B']) {
      const series = unfold(groupCalendar(cal, g)).split('BEGIN:VEVENT').slice(1).filter((v) => v.includes('RRULE:'));
      const fromFile = new Set<string>();
      for (const v of series) {
        const start = /DTSTART;TZID=Europe\/Brussels:(\d{8})T(\d{4})/.exec(v)!;
        const days = /BYDAY=([A-Z,]+)/.exec(v)![1].split(',');
        const ex = new Set((/EXDATE;TZID=Europe\/Brussels:([^\r\n]+)/.exec(v)?.[1] ?? '').split(',').filter(Boolean).map((x) => x.slice(0, 8)));
        for (let d = new Date(`${start[1].slice(0, 4)}-${start[1].slice(4, 6)}-${start[1].slice(6)}T12:00:00Z`); d <= new Date('2027-04-30T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) {
          const iso = d.toISOString().slice(0, 10);
          if (days.includes(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d.getUTCDay()]) && !ex.has(iso.replace(/-/g, ''))) fromFile.add(`${iso} ${start[2]}`);
        }
      }
      const fromApp = new Set(
        weeklySessions(cal, '2027-03-01', '2027-04-30')
          .filter((s) => s.groups.includes(g))
          .map((s) => `${s.date} ${String(Math.floor(sessionRange(s.time)![0] / 60)).padStart(2, '0')}${String(sessionRange(s.time)![0] % 60).padStart(2, '0')}`),
      );
      expect([...fromFile].sort(), `groupe ${g}`).toEqual([...fromApp].sort());
    }
  });

  it('fichiers publiés avec le site : un par groupe, compétition et stage, noms uniques', () => {
    const files = agendaFiles(real);
    const names = files.map((f) => f.fileName);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain(groupFile('B'));
    expect(names).toContain(eventFile(real.events[0]));
    expect(names.every((n) => /^agenda\/[a-z0-9-]+\.ics$/.test(n))).toBe(true);
    expect(files.every((f) => f.source.startsWith('BEGIN:VCALENDAR\r\n') && f.source.endsWith('END:VCALENDAR\r\n'))).toBe(true);
  });

  it('agendas en ligne : Google Agenda, Outlook et abonnement', () => {
    const o = { title: 'Meeting du Parc', start: '2027-03-20', end: '2027-03-21', location: 'Piscine du Parc, Rue du Bassin 1, 4000\u00a0Liège', details: 'Temps limites' };
    const g = new URL(googleEventUrl(o));
    expect(g.searchParams.get('dates')).toBe('20270320/20270322');
    expect(g.searchParams.get('location')).toBe('Piscine du Parc, Rue du Bassin 1, 4000 Liège');
    const out = new URL(outlookEventUrl(o));
    expect([out.searchParams.get('startdt'), out.searchParams.get('enddt'), out.searchParams.get('allday')]).toEqual(['2027-03-20', '2027-03-22', 'true']);
    const feed = 'https://cronobots.github.io/ESN/agenda/groupe-b.ics';
    expect(webcalUrl(feed)).toBe('webcal://cronobots.github.io/ESN/agenda/groupe-b.ics');
    expect(new URL(googleSubscribeUrl(feed)).searchParams.get('cid')).toBe('webcal://cronobots.github.io/ESN/agenda/groupe-b.ics');
    expect(new URL(outlookSubscribeUrl(feed, 'ESN · Groupe B')).searchParams.get('url')).toBe(feed);
  });

  it('le service worker laisse les calendriers au navigateur (jamais pris pour la page de l’application)', () => {
    const sw = readFileSync('src/sw-template.js', 'utf8');
    const skip = sw.indexOf("if (url.pathname.includes('/agenda/')) return;");
    expect(skip).toBeGreaterThan(0);
    expect(skip).toBeLessThan(sw.indexOf("if (req.mode === 'navigate')"));
  });
});
