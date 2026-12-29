import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { agendaItems } from '../src/lib/agenda';
import { absenceOpen, clubReminders, clubRemindersFor, currentNotices, dueTrainingReminders, eventAsMeet, freshClubNews, groupsLabel, groupsShort, isClubCompetitionDay, isNewInfo, nextWeeklyBreak, parseClubCalendar, publishedMeet, sessionStart, shownWeekly, upcomingClubEvents, upcomingStages, weekdaysLabel, weeklyByGroup, weeklyDaySessions, weeklySessions } from '../src/lib/clubCalendar';
import { buildMeetCalendar } from '../src/lib/ics';
import type { Meet } from '../src/store/types';

const cal = parseClubCalendar(JSON.parse(readFileSync('public/data/club-calendar.json', 'utf8')))!;
const meet = (over: Partial<Meet>): Meet => ({ id: 'm', name: 'Compétition', startDate: '2026-01-01', course: 'SCM', createdAt: 0, ...over });

describe('calendrier du club', () => {
  it('lit le fichier publié : toutes les compétitions, dans l’ordre', () => {
    // 1re partie de la saison 2026-2027 (la suite s'ajoute quand le club la communique)
    expect(cal.events.length).toBeGreaterThanOrEqual(7);
    expect(cal.until >= '2027-06-30').toBe(true);
    expect(cal.events.map((e) => e.start)).toEqual([...cal.events.map((e) => e.start)].sort());
    expect(cal.events.every((e) => e.groups.every((g) => /^[ABC]$/.test(g)))).toBe(true);
  });

  it('après Crisnée, la prochaine compétition est à Bastogne (championnats de Belgique 11-16 ans)', () => {
    const next = upcomingClubEvents(cal, [], '2026-11-18').slice(0, 4);
    expect(next.map((e) => `${e.start} ${e.city}`)).toEqual(['2026-11-20 Bastogne', '2026-11-28 Bastogne', '2026-12-05 Bastogne', '2026-12-12 Waremme']);
  });

  it('jours de compétition du club (veille comprise) : recherche plus fréquente', () => {
    // Bastogne, 20-22 novembre
    expect(['2026-11-19', '2026-11-20', '2026-11-22'].map((d) => isClubCompetitionDay(cal, d))).toEqual([true, true, true]);
    expect(['2026-11-18', '2026-11-23'].map((d) => isClubCompetitionDay(cal, d))).toEqual([false, false]);
    expect(isClubCompetitionDay(null, '2026-11-20')).toBe(false);
  });

  it('une compétition publiée remplace son annonce (mêmes dates, même ville ou même nom)', () => {
    // Crisnée : publiée sous un autre nom par l'organisateur
    const crisnee = meet({ name: 'Meeting Liège Natation Invite', city: 'Crisnée', startDate: '2026-11-13', endDate: '2026-11-15' });
    expect(publishedMeet(cal.events.find((e) => e.city === 'Crisnée')!, [crisnee])).toBe(crisnee);
    // Championnats publiés avec le nom de la fédération, sans ville
    const bk = meet({ name: 'Championnat de Belgique 2026', startDate: '2026-11-20', endDate: '2026-11-22' });
    const bkEvent = cal.events.find((e) => e.start === '2026-11-20')!;
    expect(publishedMeet(bkEvent, [bk])).toBe(bk);
    expect(upcomingClubEvents(cal, [bk], '2026-11-18').slice(0, 3).map((e) => e.start)).toEqual(['2026-11-28', '2026-12-05', '2026-12-12']);
    // Autre compétition le même week-end ailleurs : l'annonce reste
    expect(publishedMeet(bkEvent, [meet({ name: 'Meeting de Gand', city: 'Gent', startDate: '2026-11-21' })])).toBeUndefined();
  });

  it('les mêmes compétitions pour tout le monde, sans tri par âge', () => {
    // La prochaine compétition du club est la même pour un nageur de 8, 12 ou 17 ans
    const now = upcomingClubEvents(cal, [], '2026-11-18');
    expect(now[0].start).toBe('2026-11-20');
    expect(cal.events.every((e) => !('minAge' in e) && !('maxAge' in e))).toBe(true);
  });

  it('libellés et export vers l’agenda', () => {
    expect(groupsLabel(['A'])).toBe('Groupe A');
    expect(groupsLabel(['A', 'B'])).toBe('Groupes A et B');
    expect(groupsLabel(['A', 'B', 'C'])).toBe('Groupes A, B et C');
    // Avec le prénom de l'entraîneur de chaque groupe, comme sur le calendrier du club
    expect(cal.groupNames).toMatchObject({ A: 'Guillaume', B: 'Emilie', C: 'Sinclair' });
    expect(groupsLabel(['A'], cal.groupNames)).toBe('Groupe de Guillaume');
    expect(groupsLabel(['A', 'B'], cal.groupNames)).toBe('Groupes de Guillaume et d’Emilie');
    expect(groupsLabel(['A', 'B', 'C'], cal.groupNames)).toBe('Groupes de Guillaume, d’Emilie et de Sinclair');
    expect(groupsShort(['B', 'C'], cal.groupNames)).toBe('Emilie, Sinclair');
    // Prénom manquant : la lettre
    expect(groupsLabel(['A', 'D'], cal.groupNames)).toBe('Groupes A et D');
    expect(groupsShort(['A', 'D'], cal.groupNames)).toBe('Guillaume, D');
    const ics = buildMeetCalendar(eventAsMeet(cal.events.find((e) => e.start === '2026-12-12')!), [], []);
    expect(ics).toMatch(/DTSTART;VALUE=DATE:20261212/);
    expect(ics).toMatch(/DTEND;VALUE=DATE:20261214/);
    expect(ics).toMatch(/LOCATION:Waremme/);
  });

  it('écarte une entrée invalide sans tout refuser', () => {
    const c = parseClubCalendar({ events: [{ start: '2026-13-40', city: 'X', name: 'Y', groups: [] }, { start: '2026-12-01', city: 'Liège', name: 'Meeting', groups: ['A'] }] })!;
    expect(c.events.map((e) => e.city)).toEqual(['Liège']);
    expect(parseClubCalendar(null)).toBeNull();
  });

  it('deuxième partie de la saison : après Waremme, Janus puis les championnats FFBN', () => {
    const next = upcomingClubEvents(cal, [], '2026-12-23').slice(0, 3);
    expect(next.map((e) => `${e.start} ${e.city}`)).toEqual(['2027-01-23 Seraing', '2027-02-06 Seraing', '2027-02-13 Charleroi']);
    // Championnats de Belgique Jeunes en grand bassin à Anvers (information de la FRBN transmise par le club)
    const cbj = cal.events.find((e) => e.start === '2027-05-21')!;
    expect([cbj.city, cbj.course]).toEqual(['Anvers', 'LCM']);
  });

  it('infos du club : séances des fêtes à venir seulement, puis les infos de toute la saison', () => {
    const n = currentNotices(cal, '2026-12-23');
    expect(n[0].title).toMatch(/fêtes/);
    expect(n[0].sessions!.map((x) => x.date)).toEqual(['2026-12-23', '2026-12-28', '2026-12-29', '2026-12-30']);
    // Infos datées d'abord (fêtes, calendrier publié), puis celles de toute la saison
    expect(n.filter((x) => x.until).map((x) => x.title)).toEqual(['Entraînements des fêtes au Blanc Gravier', 'Calendrier de janvier à juin 2027']);
    expect(n.findIndex((x) => !x.until)).toBe(2);
    // Après la reprise du 4 janvier, l'avis des fêtes disparaît
    expect(currentNotices(cal, '2027-01-05').some((x) => /fêtes/.test(x.title))).toBe(false);
    // Stage de Vittel affiché jusqu'à son dernier jour
    expect(upcomingStages(cal, '2027-05-02').map((st) => st.city)).toEqual(['Vittel']);
    expect(upcomingStages(cal, '2027-05-03')).toEqual([]);
  });

  it('infos et stages invalides écartés, lien seulement en https', () => {
    const c = parseClubCalendar({
      events: [],
      stages: [{ start: '2027-04-25', end: '2027-04-01', city: 'X', name: 'Stage', groups: [] }, { start: '2027-04-25', city: 'Vittel', name: 'Stage', groups: ['A'] }],
      notices: [{ title: '', text: 'x' }, { title: 'Info', text: 'Texte', url: 'javascript:alert(1)', sessions: [{ date: '2027-01-02', groups: ['A'] }, { date: 'demain', groups: [] }] }],
    })!;
    expect(c.stages!.map((st) => st.city)).toEqual(['Vittel']);
    expect(c.notices).toEqual([{ title: 'Info', text: 'Texte', sessions: [{ date: '2027-01-02', groups: ['A'] }] }]);
    // Calendrier sans infos ni stages (ancien fichier) : rien à afficher
    expect(currentNotices(parseClubCalendar({ events: [] }), '2027-01-01')).toEqual([]);
  });

  it('infos pratiques du Janus et du Grand Prix (invitations officielles du club)', () => {
    const janus = cal.events.find((e) => e.start === '2027-01-23')!;
    expect(janus.venue).toMatch(/Piscine olympique de Seraing/);
    expect(janus.course).toBe('LCM');
    expect(janus.practical!.join(' ')).toMatch(/6\u00a0h\u00a030/);
    expect(janus.infoUrl).toMatch(/^https:\/\//);
    // Champs mal formés écartés sans refuser la compétition
    const c = parseClubCalendar({ events: [{ start: '2027-01-23', city: 'X', name: 'Y', groups: [], practical: 'texte', absenceBy: '2027-02-30', infoUrl: 'http://x', venue: 3 }] })!;
    expect(c.events[0]).toEqual({ start: '2027-01-23', city: 'X', name: 'Y', groups: [] });
  });

  it('absence à signaler : jusqu’à l’heure limite de la convocation', () => {
    const ev = { start: '2026-12-12', city: 'Waremme', name: 'Dernière Chance', groups: [], absenceBy: '2026-12-09T08:00' };
    expect(absenceOpen(ev, { date: '2026-12-09', time: '07:59' })).toBe(true);
    expect(absenceOpen(ev, { date: '2026-12-09', time: '08:00' })).toBe(false);
    expect(absenceOpen({ ...ev, absenceBy: '2026-12-09' }, { date: '2026-12-09', time: '23:00' })).toBe(true);
    expect(absenceOpen({ ...ev, absenceBy: undefined }, { date: '2026-12-01', time: '08:00' })).toBe(false);
  });

  it('« Nouveau » pendant 14 jours', () => {
    expect(isNewInfo('2026-12-17', '2026-12-23')).toBe(true);
    expect(isNewInfo('2026-12-17', '2026-12-31')).toBe(false);
    expect(isNewInfo('2026-12-24', '2026-12-23')).toBe(false);
    expect(isNewInfo(undefined, '2026-12-23')).toBe(false);
  });

  it('rappels du club pour un nageur : séance de son groupe, absence, infos pratiques, nouveautés', () => {
    const c = parseClubCalendar({
      groupNames: {},
      events: [{ start: '2027-01-23', end: '2027-01-24', city: 'Seraing', name: 'Janus', groups: ['A', 'B'], venue: 'Piscine', practical: ['Échauffement 6 h 30'], absenceBy: '2027-01-20T08:00' }],
      stages: [{ start: '2027-04-25', city: 'Vittel', name: 'Stage', groups: [], date: '2027-01-10' }],
      notices: [
        { title: 'Fêtes', text: 'Piscine fermée.', from: '2027-01-01', until: '2027-01-31', date: '2027-01-14', sessions: [{ date: '2027-01-16', time: '18 h', groups: ['A'] }, { date: '2027-01-18', groups: ['A'] }, { date: '2027-01-17', groups: ['C'] }] },
        { title: 'Règle', text: 'x', date: '2027-01-10', groups: ['C'] },
      ],
    })!;
    const now = { date: '2027-01-15', time: '10:00' };
    const kinds = (sw: object) => clubReminders(c, sw, now).map((r) => r.kind);
    // Groupe A : séance (et une autre cette semaine), absence, infos pratiques, stage nouveau ; la règle du groupe C non
    const a = clubReminders(c, { member: true, group: 'A' }, now);
    expect(a.map((r) => r.kind)).toEqual(['session', 'absence', 'practical', 'new']);
    expect(a[0]).toMatchObject({ kind: 'session', more: 1 });
    // Groupe C : pas de compétition, sa séance du 17, la règle de son groupe et le stage
    expect(kinds({ member: true, group: 'C' })).toEqual(['session', 'new', 'new']);
    // Groupe inconnu : rien de deviné pour les séances (l'info des fêtes, pour tous, reste une nouveauté)
    expect(kinds({ member: true })).toEqual(['absence', 'practical', 'new', 'new']);
    // Pas membre, ancien membre : rien
    expect(kinds({ member: false, group: 'A' })).toEqual([]);
    expect(kinds({ member: true, former: true, group: 'A' })).toEqual([]);
    // Délai d'absence dépassé : plus de rappel
    expect(clubReminders(c, { member: true, group: 'B' }, { date: '2027-01-21', time: '09:00' }).map((r) => r.kind)).toEqual(['practical', 'new', 'new']);
  });

  it('rappels de plusieurs nageurs : ordre chronologique, nouveautés ensuite, séance finie retirée', () => {
    const c = parseClubCalendar({
      season: '2026-2027',
      events: [{ start: '2027-01-23', city: 'Seraing', name: 'Janus', groups: [], absenceBy: '2027-01-20T18:00' }],
      notices: [
        { title: 'Ancienne', text: 'x', date: '2027-01-08' },
        { title: 'Récente', text: 'x', date: '2027-01-14' },
        { title: 'Fêtes', text: 'x', until: '2027-01-31', date: '2026-12-01', sessions: [{ date: '2027-01-15', time: '18 h – 20 h', groups: ['C'] }, { date: '2027-01-16', time: '18 h – 20 h', groups: ['A', 'C'] }] },
      ],
    })!;
    const kids = [{ firstName: 'Ana', member: true, group: 'A' }, { firstName: 'Bo', member: true, group: 'C' }];
    const lines = (time: string) =>
      clubRemindersFor(c, kids, { date: '2027-01-15', time }).map(
        ({ reminder: r, who }) => `${r.kind === 'session' ? r.session.date : r.kind === 'new' ? r.notice!.title : r.kind} ${who.map((k) => k.firstName).join('+')}`,
      );
    expect(lines('10:00')).toEqual(['2027-01-15 Bo', '2027-01-16 Ana', 'absence Ana+Bo', 'Récente Ana+Bo', 'Ancienne Ana+Bo']);
    expect(lines('19:59')[0]).toBe('2027-01-15 Bo');
    expect(lines('20:00')[0]).toBe('2027-01-16 Ana+Bo');
  });

  it('notifications : seulement les infos et stages datés d’il y a 3 jours au plus', () => {
    expect(freshClubNews(cal, '2026-12-23')).toEqual([]);
    const news = freshClubNews(cal, '2026-12-18');
    expect(news.map((n) => n.title)).toEqual(['Calendrier de janvier à juin 2027']);
    expect(news[0]).toMatchObject({ key: 'club|2026-12-17|Calendrier de janvier à juin 2027', groups: [] });
    const c = parseClubCalendar({ events: [], notices: [{ title: 'Séances', text: 'Piscine fermée. Détail.', date: '2027-01-02', groups: ['B'], sessions: [{ date: '2027-01-03', groups: ['B'] }] }] });
    expect(freshClubNews(c, '2027-01-03')).toEqual([{ key: 'club|2027-01-02|Séances', title: 'Séances', body: 'Piscine fermée.', groups: ['B'] }]);
    expect(freshClubNews(c, '2027-01-06')).toEqual([]);
  });
});


describe('rappel des entraînements', () => {
  const c = parseClubCalendar({
    ...JSON.parse(readFileSync('public/data/club-calendar.json', 'utf8')),
    // Séances annoncées seules : les horaires habituels du fichier sont testés à part
    weekly: undefined,
    notices: [
      {
        title: 'Entraînements à la piscine Test',
        text: 'Piscine fermée.',
        sessions: [
          { date: '2027-01-05', time: '18 h – 20 h', groups: ['A', 'C'] },
          { date: '2027-01-06', time: '8h30 - 10h', groups: ['B'] },
          { date: '2027-01-07', groups: ['A'] },
        ],
      },
    ],
  });
  const at = (day: string, hm: string) => {
    const [h, m] = hm.split(':').map(Number);
    return dueTrainingReminders(c, day, h * 60 + m).map((r) => `${r.mode} ${r.date} ${r.groups.join('')} ${r.title}`);
  };

  it('lit l’heure de début de la séance', () => {
    expect(sessionStart('18 h – 20 h')).toBe(18 * 60);
    expect(sessionStart('8h30 - 10h')).toBe(8 * 60 + 30);
    expect(sessionStart('à préciser')).toBeNull();
    expect(sessionStart(undefined)).toBeNull();
  });

  it('la veille entre 18 h et 22 h, le jour même 3 heures avant le début, jamais après', () => {
    expect(at('2027-01-04', '17:59')).toEqual([]);
    expect(at('2027-01-04', '18:17')).toEqual(['eve 2027-01-05 AC Entraînement demain · 18 h\u00a0–\u00a020 h']);
    expect(at('2027-01-04', '22:00')).toEqual([]);
    expect(at('2027-01-05', '14:59')).toEqual([]);
    expect(at('2027-01-05', '15:17')[0]).toMatch(/^day 2027-01-05 AC Entraînement aujourd’hui/);
    expect(at('2027-01-05', '18:00').filter((r) => r.startsWith('day'))).toEqual([]);
    // Séance du matin : pas avant 6 h ; la veille au soir, celle du lendemain
    expect(at('2027-01-06', '05:59')).toEqual([]);
    expect(at('2027-01-06', '06:17')).toEqual(['day 2027-01-06 B Entraînement aujourd’hui · 8h30 - 10h']);
    // Sans heure : à midi
    expect(at('2027-01-07', '11:59')).toEqual([]);
    expect(at('2027-01-07', '12:17')).toEqual(['day 2027-01-07 A Entraînement aujourd’hui']);
  });

  it('une clé par séance et par mode : chaque rappel ne part qu’une fois', () => {
    const eve = dueTrainingReminders(c, '2027-01-04', 19 * 60);
    const day = dueTrainingReminders(c, '2027-01-05', 16 * 60).filter((r) => r.mode === 'day');
    expect(eve[0].key).not.toBe(day[0].key);
    expect(dueTrainingReminders(c, '2027-01-04', 20 * 60)[0].key).toBe(eve[0].key);
    expect(eve[0].body).toBe('Entraînements à la piscine Test');
  });
});

describe('horaires habituels des entraînements', () => {
  // Données fictives : créneaux et pauses inventés pour le test
  const withWeekly = parseClubCalendar({
    ...JSON.parse(readFileSync('public/data/club-calendar.json', 'utf8')),
    weekly: {
      title: 'Entraînements de la semaine',
      from: '2027-01-04',
      until: '2027-06-30',
      place: 'Piscine olympique de Seraing',
      slots: [
        { day: 1, time: '18 h – 20 h', groups: ['A', 'B'] },
        { day: 3, time: '17 h 30 – 19 h', groups: ['C'] },
        { day: 6, time: '8 h – 10 h', groups: ['A'] },
        { day: 9, time: '8 h', groups: ['A'] },
        { day: 2, time: '', groups: ['B'] },
      ],
      breaks: [{ from: '2027-02-15', until: '2027-02-19', note: 'Congé de détente' }],
    },
  })!;

  it('lit les créneaux valides, dans l’ordre de la semaine', () => {
    expect(withWeekly.weekly!.slots.map((s) => s.day)).toEqual([1, 3, 6]);
    expect(parseClubCalendar({ events: [], weekly: { from: '2027-01-04', until: '2027-01-01', slots: [{ day: 1, time: '18 h', groups: ['A'] }] } })!.weekly).toBeUndefined();
  });

  it('génère les séances de la semaine, sans les pauses ni les jours d’horaires exceptionnels', () => {
    expect(weeklySessions(withWeekly, '2027-01-04', '2027-01-10').map((s) => `${s.date} ${s.groups.join('')}`)).toEqual(['2027-01-04 AB', '2027-01-06 C', '2027-01-09 A']);
    expect(weeklySessions(withWeekly, '2027-02-15', '2027-02-19')).toEqual([]);
    expect(weeklySessions(withWeekly, '2027-02-13', '2027-02-13')[0].place).toBe('Piscine olympique de Seraing');
    // Avant le début des horaires habituels : rien
    expect(weeklySessions(withWeekly, '2026-12-28', '2027-01-03')).toEqual([]);
    // Séances exceptionnelles annoncées (fêtes au Blanc Gravier) : les horaires habituels s'effacent ces jours-là
    const early = parseClubCalendar({ ...withWeekly, weekly: { ...withWeekly.weekly!, from: '2026-12-01' } })!;
    expect(weeklySessions(early, '2026-12-21', '2026-12-30')).toEqual([]);
    expect(weeklySessions(early, '2026-12-14', '2026-12-14').length).toBe(1);
  });

  it('rappelle la séance habituelle la veille et la montre dans Mon espace', () => {
    const due = dueTrainingReminders(withWeekly, '2027-01-03', 18 * 60 + 17);
    expect(due.map((d) => [d.title, d.groups.join(''), d.body])).toEqual([['Entraînement demain · 18 h\u00a0–\u00a020 h', 'AB', 'Piscine olympique de Seraing']]);
    expect(due[0].key).toBe('entrainement|eve|2027-01-04|18 h – 20 h|A,B');
    const rem = clubReminders(withWeekly, { member: true, group: 'A' }, { date: '2027-01-04', time: '08:00' });
    expect(rem[0]).toMatchObject({ kind: 'session', session: { date: '2027-01-04', time: '18 h – 20 h' } });
    // Groupe C : sa prochaine séance est mercredi, pas aujourd'hui ni demain : rien
    expect(clubReminders(withWeekly, { member: true, group: 'C' }, { date: '2027-01-04', time: '08:00' }).some((r) => r.kind === 'session')).toBe(false);
  });

  it('annonce la prochaine pause', () => {
    expect(nextWeeklyBreak(withWeekly, '2027-02-01')?.note).toBe('Congé de détente');
    expect(nextWeeklyBreak(withWeekly, '2027-01-04')).toBeUndefined();
    // Montrés 14 jours avant leur début, jusqu'à leur fin
    expect(shownWeekly(withWeekly, '2026-12-20')).toBeUndefined();
    expect(shownWeekly(withWeekly, '2026-12-21')?.from).toBe('2027-01-04');
    expect(shownWeekly(withWeekly, '2027-07-01')).toBeUndefined();
  });
});

describe('horaires habituels par groupe', () => {
  const w = parseClubCalendar({
    events: [],
    weekly: {
      from: '2027-01-04',
      until: '2027-06-30',
      slots: [
        { day: 1, time: '18 h 30 – 20 h 30', groups: ['A', 'B'] },
        { day: 2, time: '18 h 30 – 20 h 30', groups: ['A', 'B'] },
        { day: 2, time: '18 h 45 – 20 h 30', groups: ['C'] },
        { day: 3, time: '18 h 45 – 20 h 30', groups: ['C'] },
        { day: 4, time: '18 h 45 – 20 h 30', groups: ['C'] },
        { day: 5, time: '18 h 30 – 20 h 30', groups: ['A', 'B'] },
        { day: 6, time: '8 h – 10 h', groups: ['A', 'B'] },
        { day: 6, time: '8 h – 10 h', groups: ['C'], place: 'Autre piscine' },
      ],
    },
  })!.weekly!;

  it('un bloc par groupe, même aux mêmes créneaux ; un horaire par ligne avec ses jours', () => {
    const blocks = weeklyByGroup(w);
    expect(blocks.map((b) => b.group)).toEqual(['A', 'B', 'C']);
    expect(blocks[1].lines).toEqual(blocks[0].lines);
    expect(blocks[0].lines).toEqual([
      { days: [1, 2, 5], time: '18 h 30 – 20 h 30' },
      { days: [6], time: '8 h – 10 h' },
    ]);
    expect(blocks[2].lines.map((l) => `${weekdaysLabel(l.days)} ${l.place ?? ''}`.trim())).toEqual(['Du mardi au jeudi', 'Samedi Autre piscine']);
  });

  it('jours en clair', () => {
    expect(weekdaysLabel([5, 1, 2, 3])).toBe('Lundi, mardi, mercredi et vendredi');
    expect(weekdaysLabel([2, 3, 4, 5])).toBe('Du mardi au vendredi');
    expect(weekdaysLabel([6, 7])).toBe('Samedi et dimanche');
    expect(weekdaysLabel([])).toBe('');
  });
});

describe('entraînement physique (créneau nommé)', () => {
  const c = parseClubCalendar({
    events: [],
    weekly: {
      title: 'Entraînements de la semaine',
      from: '2027-01-04',
      until: '2027-06-30',
      place: 'Piscine habituelle',
      slots: [
        { day: 2, time: '18 h 30 – 20 h 30', groups: ['A', 'B'] },
        { day: 2, time: '18 h 45 – 20 h 30', groups: ['C'] },
        { day: 2, time: '18 h – 18 h 45', groups: ['C'], label: 'Entraînement physique' },
        { day: 3, time: '18 h 30 – 20 h 30', groups: ['A', 'B'] },
        { day: 3, groups: ['B'], label: 'Entraînement physique' },
        { day: 4, groups: ['A'] },
      ],
    },
  })!;

  it('heure facultative seulement pour un créneau nommé ; bassin d’abord dans le bloc du groupe', () => {
    expect(c.weekly!.slots).toHaveLength(5);
    const [, b, cc] = weeklyByGroup(c.weekly!);
    expect(b.lines.map((l) => `${weekdaysLabel(l.days)} ${l.time ?? '-'} ${l.label ?? ''}`.trim())).toEqual(['Mardi et mercredi 18 h 30 – 20 h 30', 'Mercredi - Entraînement physique']);
    expect(cc.lines.map((l) => l.label ?? 'bassin')).toEqual(['bassin', 'Entraînement physique']);
  });

  it('un seul rappel par jour et par groupe, à l’heure de la première séance', () => {
    expect(weeklyDaySessions(c, '2027-01-05', '2027-01-06').map((s) => `${s.date} ${s.groups.join('')} ${s.time}`)).toEqual([
      '2027-01-05 AB 18 h 30 – 20 h 30',
      '2027-01-05 C 18 h – 18 h 45 (physique), 18 h 45 – 20 h 30',
      '2027-01-06 A 18 h 30 – 20 h 30',
      '2027-01-06 B 18 h 30 – 20 h 30, physique (horaire à préciser)',
    ]);
    const due = dueTrainingReminders(c, '2027-01-05', 15 * 60 + 5).map((r) => `${r.groups.join('')} ${r.title}`);
    expect(due).toEqual(['C Entraînement aujourd’hui · 18 h\u00a0–\u00a018 h 45 (physique), 18 h 45\u00a0–\u00a020 h 30']);
    // Calendrier : la séance nommée garde son nom, sans heure : « horaire à préciser »
    const items = agendaItems({ cal: c, meets: [], events: [] }, '2027-01-06', '2027-01-06');
    expect(items.map((i) => `${i.title} ${i.time}`)).toContain('Entraînement physique horaire à préciser');
  });
});

describe('infos du club : résumé et points', () => {
  it('garde un résumé et des points bien formés', () => {
    const c = parseClubCalendar({
      events: [],
      notices: [
        { title: 'Équipement', text: 'Texte du club.', summary: 'L’essentiel', points: ['Un.', '', 3, 'Deux.'] },
        { title: 'Autre', text: 'Texte.', summary: '  ', points: [] },
      ],
    })!;
    expect((c.notices ?? []).map((n) => [n.summary, n.points])).toEqual([
      ['L’essentiel', ['Un.', 'Deux.']],
      [undefined, undefined],
    ]);
  });
});

describe('équipement du club', () => {
  it('garde les articles nommés, une boutique https et un code de réduction', () => {
    const c = parseClubCalendar({
      events: [],
      equipment: {
        title: 'Équipement',
        date: '2026-10-16',
        sections: [
          { title: 'En compétition', items: [{ name: 'Maillot', tag: 'Obligatoire' }, { name: '' }, null] },
          { title: 'Vide', items: [] },
        ],
        shop: { url: 'https://boutique.example/club', label: 'Boutique' },
        discount: { code: ' CLUB ', text: '−10 %', except: 'Sauf bonnets.' },
        notes: ['Dites que vous êtes du club.', ''],
      },
    })!;
    expect(c.equipment).toEqual({
      title: 'Équipement',
      date: '2026-10-16',
      sections: [{ title: 'En compétition', items: [{ name: 'Maillot', tag: 'Obligatoire' }] }],
      shop: { url: 'https://boutique.example/club', label: 'Boutique' },
      discount: { code: 'CLUB', text: '−10 %', except: 'Sauf bonnets.' },
      notes: ['Dites que vous êtes du club.'],
    });
  });

  it('écarte une boutique sans https et un équipement vide', () => {
    expect(parseClubCalendar({ events: [], equipment: { title: 'É', sections: [], shop: { url: 'http://x' } } })!.equipment).toBeUndefined();
    expect(parseClubCalendar({ events: [], equipment: { sections: [{ title: 'A', items: [{ name: 'B' }] }] } })!.equipment).toBeUndefined();
  });
});
