import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData, Swimmer } from '../src/store/types';
import { parseSheetHeader } from '../src/lib/resultSheet';
import { eventSeconds, parseMeetProgram, scheduleEvents } from '../src/lib/heatSheet';
import { meetEventLabel } from '../src/lib/meetOverview';
import { parseMeetSchedule } from '../src/lib/liveResults';

/*
 * Heures du programme quand les listes des séries ne donnent que le jour (championnats publiés sur
 * live.swimrankings.net) : sessions lues sur la page de la compétition, heure estimée de chaque série.
 * Compétition, nageurs, clubs et temps fictifs uniquement.
 */

// Lecteur PDF simulé : le « PDF » est un texte, une ligne par morceau
const fakePdfjs = vi.hoisted(() => () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: ({ data }: { data: Uint8Array }) => {
    const lines = new TextDecoder().decode(data).split('\n');
    const page = {
      getTextContent: async () => ({ items: lines.map((str, i) => ({ str, transform: [1, 0, 0, 1, 0, 1000 - i * 12], width: str.length * 5 })) }),
    };
    return { promise: Promise.resolve({ numPages: 1, getPage: async () => page }), destroy: async () => {} };
  },
}));
vi.mock('pdfjs-dist/legacy/build/pdf.min.mjs', () => fakePdfjs());
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({ default: 'pdf.worker.js' }));

const row = (cells: string[], cls = 'trList1') => `<tr class="${cls}">${cells.map((c) => `<td class="leftText">${c}</td>`).join('')}</tr>`;
const session = (title: string) => `<tr><td class="title1" colspan="8">${title}</td></tr>`;
const event = (no: number, who: string, name: string, cat: string, time = '') =>
  row([`${no}.`, who, name, 'Finale directe', cat, `<a href="StartList_${no}.pdf" target="_blank">Séries</a>`, '.........', time]);

/** Page d'une compétition fictive : tableau par nage (sans numéro), puis les sessions. */
const PAGE = [
  '<table>',
  '<tr><td class="title1">Libre</td></tr>',
  row(['', '100m', 'Finale directe', '11 - 12', 'Séries']),
  row(['31.', 'Mixte', '4 x 50m Libre', 'Finale directe', '11 - 12 ans', 'Séries']),
  '</table><table>',
  session('1 - samedi 5 décembre 2026 - 05/12/2026 - 8:30'),
  event(1, 'Garçons', '100m Libre', '11 - 12 ans'),
  event(2, 'Filles', '100m Libre', '11 - 12 ans'),
  '<tr class="trList1"><td></td><td class="leftText" colspan="6">Pause</td><td class="rightText"></td></tr>',
  event(31, 'Mixte', '4 x 50m Libre', '11 - 12 ans'),
  '</table><table>',
  session('3 - dimanche 6 décembre 2026 - 06/12/2026 - 14:00'),
  event(32, 'Filles', '50m Dos', '11 - 12 ans'),
  event(33, 'Filles', '200m Brasse', '11 - 12 ans', '15:10'),
  '</table>',
].join('');

const sheet = (no: number, day: string, title: string, heats: string[][]) =>
  [
    'Championnats fictifs',
    'Fictiville, 5 - 6/12/2026',
    `Epreuve ${no}   ${title}   11 - 12 ans`,
    `${day}   Liste des séries`,
    ...heats.flatMap((rows, i) => [`Série ${i + 1} de ${heats.length}`, ...rows]),
  ].join('\n');

const START_1 = sheet(1, '05/12/2026', 'Garçons, 100m Libre', [
  ['3 MARTIN, Hugo   14   CLUBA   1:20.00', '4 DURAND, Léo   14   CLUBB   1:15.00'],
  ['3 PETIT, Noé   14   CLUBA   1:10.00', '4 MOREAU, Tom   14   CLUBC   1:05.00'],
]);
const START_2 = sheet(2, '05/12/2026', 'Filles, 100m Libre', [
  ['3 LAMBERT, Zoé   14   CLUBA   1:30.00', '4 ROUX, Inès   14   CLUBB   1:25.00'],
  ['4 FICTIF, Alice   14   ESN   1:12.40', '5 BLANC, Mia   14   CLUBC   1:14.00'],
]);
const START_32 = sheet(32, '06/12/2026', 'Filles, 50m Dos', [['4 FICTIF, Alice   14   ESN   38.20', '5 NOIR, Lou   14   CLUBA   39.00']]);
const START_33 = sheet(33, '06/12/2026', 'Filles, 200m Brasse', [['4 FICTIF, Alice   14   ESN   3:30.00']]);

describe('page de la compétition : sessions et ordre des épreuves', () => {
  it('lit le jour et l’heure de chaque session, les épreuves dans l’ordre, la distance des relais', () => {
    expect(parseMeetSchedule(PAGE)).toEqual([
      {
        date: '2026-12-05',
        start: '08:30',
        events: [
          { no: 1, distance: 100 },
          { no: 2, distance: 100 },
          { no: 31, distance: 200 },
        ],
      },
      {
        date: '2026-12-06',
        start: '14:00',
        events: [
          { no: 32, distance: 50 },
          { no: 33, distance: 200, time: '15:10' },
        ],
      },
    ]);
  });

  it('page sans sessions datées : rien', () => {
    expect(parseMeetSchedule('<tr><td class="title1">Libre</td></tr>' + row(['1.', 'Filles', '100m Libre']))).toEqual([]);
  });
  it('programme complet : sexe, nage, relais, catégorie d’âge, tour et heure de chaque épreuve', () => {
    const p = parseMeetProgram(PAGE);
    expect(p.map((e) => [e.no, e.who, e.gender, e.relay, e.distance, e.stroke, e.round, e.category, e.date, e.time, e.session, e.sessionTime])).toEqual([
      [1, 'Garçons', 'M', 1, 100, 'FREE', 'TIM', '11 - 12 ans', '2026-12-05', undefined, 1, '08:30'],
      [2, 'Filles', 'F', 1, 100, 'FREE', 'TIM', '11 - 12 ans', '2026-12-05', undefined, 1, '08:30'],
      [31, undefined, 'X', 4, 50, 'FREE', 'TIM', '11 - 12 ans', '2026-12-05', undefined, 1, '08:30'],
      [32, 'Filles', 'F', 1, 50, 'BACK', 'TIM', '11 - 12 ans', '2026-12-06', undefined, 2, '14:00'],
      [33, 'Filles', 'F', 1, 200, 'BREAST', 'TIM', '11 - 12 ans', '2026-12-06', '15:10', 2, '14:00'],
    ]);
    expect(meetEventLabel(p[0]).replace(/\u00a0/g, ' ')).toBe('Garçons, 100 m Libre');
  });

  it('épreuve à éliminatoires : la finale, qui garde son numéro, est une ligne à part', () => {
    const page = [
      session('1 - samedi 5 décembre 2026 - 05/12/2026 - 9:00'),
      row(['5.', 'Dames', '200m 4 nages', 'Eliminatoire', '13 ans et plus', 'Séries', 'Résultats', '10:40']),
      session('2 - samedi 5 décembre 2026 - 05/12/2026 - 16:00'),
      row(['5.', 'Dames', '200m 4 nages', 'Finale', '13 ans et plus', 'Séries', '.........', '16:10']),
    ].join('');
    expect(parseMeetProgram(page).map((e) => [e.no, e.round, e.stroke, e.time, e.session])).toEqual([
      [5, 'HEAT', 'IM', '10:40', 1],
      [5, 'FINAL', 'IM', '16:10', 2],
    ]);
    // Les sessions (heures estimées) ne gardent que la première ligne de l'épreuve
    expect(parseMeetSchedule(page).map((x) => x.events.map((e) => e.no))).toEqual([[5]]);
  });

  it('dates de session à tirets et année sur deux chiffres (« 12-12-26 ») : sessions et programme lus', () => {
    const page = [
      // Tableau « Autres épreuves » sans date, avant les sessions : pas compté
      '<tr><td class="title1" colspan="7">Autres épreuves</td><td></td></tr>',
      row(['100.', 'Tous', '50m Libre', 'Finale directe', '6 - 7 ans', 'Séries', 'Résultats', '9:00']),
      session('1 - session1 samedi AM - 12-12-26 - 9:00'),
      row(['100.', 'Tous', '50m Libre', 'Finale directe', '6 - 7 ans', 'Séries', 'Résultats', '9:00']),
      row(['1.', 'Tous', '200m Dos', 'Finale directe', '8 - 10 ans', 'Séries', 'Résultats', '9:02']),
      session('4 - session 4 dimanche AM - 13-12-26 - 9:00'),
      row(['40.', 'Filles', '100m Brasse', 'Finale directe', '11 ans et plus', 'Séries', '.........', '9:00']),
    ].join('');
    expect(parseMeetSchedule(page)).toEqual([
      { date: '2026-12-12', start: '09:00', events: [{ no: 100, distance: 50, time: '09:00' }, { no: 1, distance: 200, time: '09:02' }] },
      { date: '2026-12-13', start: '09:00', events: [{ no: 40, distance: 100, time: '09:00' }] },
    ]);
    expect(parseMeetProgram(page).map((e) => [e.no, e.gender, e.distance, e.stroke, e.category, e.date, e.time, e.session])).toEqual([
      [100, 'X', 50, 'FREE', '6 - 7 ans', '2026-12-12', '09:00', 1],
      [1, 'X', 200, 'BACK', '8 - 10 ans', '2026-12-12', '09:02', 1],
      [40, 'F', 100, 'BREAST', '11 ans et plus', '2026-12-13', '09:00', 2],
    ]);
  });

  it('page en anglais : nage, sexe et catégorie d’âge lus, intitulés en français', () => {
    const page = [
      session('1 - Saturday AM - 12/12/2026 - 8:30'),
      row(['1.', 'Women', '400m Medley', 'Timed Final', '2016 and older', 'Startlist', 'Results', '8:30']),
      row(['2.', 'Men', '100m Breaststroke', 'Timed Final', 'Open', 'Startlist', '.........', '8:46']),
      row(['3.', 'Men', '50m Butterfly', 'Heats', 'Open', 'Startlist', '.........', '9:10']),
      row(['16.', 'Mixed', '4 x 100m Medley', 'Timed Final', 'Open', 'Startlist', '.........', '17:53']),
      session('2 - Saturday PM - 12/12/2026 - 14:00'),
      row(['3.', 'Men', '50m Butterfly', 'Final', 'Open', 'Startlist', '.........', '14:00']),
      row(['7.', 'Women', '200m Backstroke', 'Timed Final', '2014 and younger', 'Startlist', '.........', '14:10']),
      row(['8.', 'Men', '50m Freestyle', 'Timed Final', 'Open', 'Startlist', '.........', '14:30']),
    ].join('');
    const p = parseMeetProgram(page);
    expect(p.map((e) => [e.no, e.gender, e.who, e.relay, e.distance, e.stroke, e.round, e.category])).toEqual([
      [1, 'F', undefined, 1, 400, 'IM', 'TIM', 'Nés en 2016 et avant'],
      [2, 'M', undefined, 1, 100, 'BREAST', 'TIM', 'Open'],
      [3, 'M', undefined, 1, 50, 'FLY', 'HEAT', 'Open'],
      [16, 'X', undefined, 4, 100, 'IM', 'TIM', 'Open'],
      [3, 'M', undefined, 1, 50, 'FLY', 'FINAL', 'Open'],
      [7, 'F', undefined, 1, 200, 'BACK', 'TIM', 'Nés en 2014 et après'],
      [8, 'M', undefined, 1, 50, 'FREE', 'TIM', 'Open'],
    ]);
    expect(meetEventLabel(p[0]).replace(/\u00a0/g, ' ')).toBe('Dames, 400 m 4 nages');
    expect(meetEventLabel(p[1]).replace(/\u00a0/g, ' ')).toBe('Messieurs, 100 m Brasse');
  });
});

describe('liste des séries sans heure', () => {
  it('garde le jour imprimé seul sous l’épreuve', () => {
    const h = parseSheetHeader([START_32]);
    expect(h.date).toBe('2026-12-06');
    expect(h.startTime).toBeUndefined();
    expect(h.startDate).toBe('2026-12-05');
  });

  it('durée d’une épreuve : séries au temps le plus lent + 45 s, relais compris, temps type sans engagement', () => {
    expect(eventSeconds(START_1, 100)).toBe(80 + 45 + 70 + 45);
    expect(eventSeconds('Série 1 de 1\n3 CLUBA 11-12 ans   CLUBA   2:40.00', 200)).toBe(160 + 45);
    expect(eventSeconds('Série 1 de 1\n3 DUPONT, Hugo   14   CLUBA   NT', 100)).toBe(140 + 45);
    expect(eventSeconds('Aucune série', 100)).toBe(0);
  });

  it('heure de chaque épreuve : début de la session puis la durée des précédentes ; l’heure donnée recale la suite', () => {
    const plan = scheduleEvents(parseMeetSchedule(PAGE), new Map([[1, START_1], [2, START_2]]));
    expect(plan.get(1)).toEqual({ date: '2026-12-05', time: '08:30' });
    expect(plan.get(2)).toEqual({ date: '2026-12-05', time: '08:34' });
    // Épreuve 2 : 1:30.00 + 45 s puis 1:14.00 + 45 s ; la pause n'est pas comptée
    expect(plan.get(31)).toEqual({ date: '2026-12-05', time: '08:38' });
    expect(plan.get(33)).toEqual({ date: '2026-12-06', time: '15:10' });
    // Durée d'une épreuve inconnue (résultats publiés, feuille illisible) : la suite de la session n'a que son jour
    const partial = scheduleEvents(parseMeetSchedule(PAGE), new Map([[2, START_2]]), (no) => no === 1);
    expect(partial.get(1)).toEqual({ date: '2026-12-05', time: '08:30' });
    expect(partial.get(2)).toEqual({ date: '2026-12-05' });
    expect(partial.get(32)).toEqual({ date: '2026-12-06', time: '14:00' });
    // … sauf l'heure donnée par l'organisateur
    expect(scheduleEvents(parseMeetSchedule(PAGE), new Map(), (no) => no === 32).get(33)).toEqual({ date: '2026-12-06', time: '15:10' });
  });
});

const swimmer = (id: string, firstName: string, lastName: string): Swimmer => ({
  id,
  firstName,
  lastName,
  gender: 'F',
  birthYear: 2014,
  color: 0,
  relation: 'followed',
  favorite: false,
  createdAt: 0,
  member: true,
});

async function fresh() {
  vi.resetModules();
  const store = await import('../src/store/store');
  const live = await import('../src/lib/liveResults');
  return { ...store, ...live };
}

let site: Record<string, string | number>;
beforeEach(() => {
  site = {};
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  vi.stubGlobal('fetch', async (url: string) => {
    const a = site[url.replace('https://live.swimrankings.net', '')];
    if (a === undefined) return new Response('', { status: 404 });
    if (typeof a === 'number') return new Response('', { status: a });
    return new Response(a);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('programme des championnats : jour et heure de passage de chaque course', () => {
  const meet = { id: '7301', status: 'upcoming' as const, name: 'Championnats fictifs', course: 'SCM' as const, startDate: '2026-12-05', endDate: '2026-12-06' };
  const alice = swimmer('a1', 'Alice', 'FICTIF');

  beforeEach(() => {
    site['/7301/'] = PAGE;
    site['/7301/StartList_1.pdf'] = START_1;
    site['/7301/StartList_2.pdf'] = START_2;
    site['/7301/StartList_31.pdf'] = 'Epreuve 31   Mixte, 4 x 50m Libre\n05/12/2026   Liste des séries\nSérie 1 de 1\n3 CLUBA 11-12 ans   CLUBA   2:40.00';
    site['/7301/StartList_32.pdf'] = START_32;
    site['/7301/StartList_33.pdf'] = START_33;
  });

  it('chaque course a son jour (dimanche compris) et l’heure publiée, sinon le début de la session', async () => {
    const r = (await (await fresh()).readMeetPdfs(meet, [alice], /seraing|\besn\b/i))!;
    const swims = r.found.get('a1')!.map((s) => [s.eventNo, s.date, s.startTime, s.sessionStart, s.heat]);
    // Épreuve 2 : l'organisateur ne donne que le début de la session, aucune heure n'est calculée
    expect(swims).toEqual([
      [2, '2026-12-05', undefined, '08:30', 2],
      [32, '2026-12-06', '14:00', undefined, 1],
      [33, '2026-12-06', '15:10', undefined, 1],
    ]);
  });

  it('une liste des séries illisible : le jour seulement pour les épreuves qui la suivent (pas d’heure trop tôt)', async () => {
    site['/7301/StartList_1.pdf'] = 503;
    const r = (await (await fresh()).readMeetPdfs(meet, [alice], /seraing|\besn\b/i))!;
    expect(r.found.get('a1')!.map((s) => [s.eventNo, s.date, s.startTime])).toEqual([
      [2, '2026-12-05', undefined],
      [32, '2026-12-06', '14:00'],
      [33, '2026-12-06', '15:10'],
    ]);
    expect(r.complete).toBe(false);
  });

  it('résultats des premières épreuves publiés : aucune heure calculée pour les suivantes', async () => {
    // L'épreuve 1 est classée ; sa liste des séries reste en ligne à côté des résultats
    site['/7301/'] = PAGE.replace('<a href="StartList_1.pdf" target="_blank">Séries</a>', '<a href="StartList_1.pdf" target="_blank">Séries</a> <a href="ResultList_1.pdf" target="_blank">Résultats</a>');
    site['/7301/ResultList_1.pdf'] = 'Epreuve 1   Garçons, 100m Libre   11 - 12 ans\n05/12/2026   Liste des résultats\n1. MOREAU, Tom   14   CLUBC   1:04.10';
    const r = (await (await fresh()).readMeetPdfs({ ...meet, status: 'live' }, [alice], /seraing|\besn\b/i))!;
    expect(r.found.get('a1')!.map((s) => [s.eventNo, s.startTime])).toEqual([
      [2, undefined],
      [32, '14:00'],
      [33, '15:10'],
    ]);
    // Liste des séries de l'épreuve classée retirée : durée inconnue, le jour seulement pour la suite de la session
    delete site['/7301/StartList_1.pdf'];
    const r2 = (await (await fresh()).readMeetPdfs({ ...meet, status: 'live' }, [alice], /seraing|\besn\b/i))!;
    expect(r2.found.get('a1')!.map((s) => [s.eventNo, s.date, s.startTime])).toEqual([
      [2, '2026-12-05', undefined],
      [32, '2026-12-06', '14:00'],
      [33, '2026-12-06', '15:10'],
    ]);
  });

  it('jour même : avancement recalé pour les rappels, sans toucher aux heures affichées', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // Épreuve 1 (8:30 → 8:34 prévus) classée ; page actualisée à 8:41 : 7 minutes de retard
      vi.setSystemTime(new Date(2026, 11, 5, 8, 45));
      const results = (nos: number[], updated: string) =>
        nos.reduce((page, no) => page.replace(`<a href="StartList_${no}.pdf" target="_blank">Séries</a>`, `<a href="StartList_${no}.pdf" target="_blank">Séries</a> <a href="ResultList_${no}.pdf">Résultats</a>`), PAGE) +
        `<div id="lastupdate">Dernière actualisation 05/12/2026 ${updated}</div>`;
      site['/7301/'] = results([1], '8:41');
      site['/7301/ResultList_1.pdf'] = 'Epreuve 1   Garçons, 100m Libre   11 - 12 ans\n05/12/2026   Liste des résultats\n1. MOREAU, Tom   14   CLUBC   1:04.10';
      const app = await fresh();
      const live = { ...meet, status: 'live' as const };
      const r = (await app.readMeetPdfs(live, [alice], /seraing|\besn\b/i))!;
      // Jamais d'heure recalée sur les courses
      expect(r.found.get('a1')!.map((s) => [s.eventNo, s.startTime])).toEqual([
        [2, undefined],
        [32, '14:00'],
        [33, '15:10'],
      ]);
      const p = (await app.loadMeetProgram('7301', true))!;
      expect(p.progress).toEqual({ date: '2026-12-05', lastDone: 1, next: 2, delayMin: 7 });
      expect([1, 2, 31].map((no) => p.times?.get(no))).toEqual(['08:30', '08:41', '08:45']);

      // 8:52 : l'application voit paraître le classement de l'épreuve 2 (fin prévue 8:38) ; à 9:01, la page a
      // été actualisée à 9:00 par une autre feuille : la première lecture, plus tôt, fait foi (14 minutes de retard)
      vi.setSystemTime(new Date(2026, 11, 5, 8, 52));
      site['/7301/'] = results([1, 2], '8:51');
      site['/7301/ResultList_2.pdf'] = 'Epreuve 2   Filles, 100m Libre   11 - 12 ans\n05/12/2026   Liste des résultats\n1. FICTIF, Alice   14   ESN   1:10.20';
      await app.readMeetPdfs(live, [alice], /seraing|\besn\b/i);
      vi.setSystemTime(new Date(2026, 11, 5, 9, 1));
      site['/7301/'] = results([1, 2], '9:00');
      await app.readMeetPdfs(live, [alice], /seraing|\besn\b/i);
      vi.setSystemTime(new Date(2026, 11, 5, 9, 3));
      const p2 = (await app.loadMeetProgram('7301', true))!;
      expect(p2.progress).toEqual({ date: '2026-12-05', lastDone: 2, next: 31, delayMin: 14 });
      expect(p2.times?.get(31)).toBe('08:52');
    } finally {
      vi.useRealTimers();
    }
  });

  it('programme déjà importé (tout le samedi, sans heure) : jour et heure corrigés', async () => {
    const app = await fresh();
    app.actions.replaceAll({
      version: 1,
      swimmers: [alice],
      meets: [],
      swims: [],
      goals: [],
      settings: { theme: 'auto', includeTraining: false, defaultCourse: 'SCM', onboarded: true, celebrate: true, liveSync: { enabled: true, processed: {} } },
    } as AppData);
    const report = { name: meet.name, course: meet.course, startDate: meet.startDate, endDate: meet.endDate, liveId: meet.id };
    const base = { eventNo: 32, distance: 50, stroke: 'BACK' as const, course: 'SCM' as const, round: 'TIM' as const, status: 'OK' as const, heat: 1, lane: 4, entryCs: 3820 };
    app.actions.importClubResults('a1', [{ meet: report, swims: [{ ...base, date: '2026-12-05' }] }]);
    const r = (await app.readMeetPdfs(meet, [alice], /seraing|\besn\b/i))!;
    app.actions.importClubResults('a1', [{ meet: report, swims: r.found.get('a1')! }]);
    const swims = app.getState().swims.filter((s) => s.swimmerId === 'a1');
    expect(swims.find((s) => s.eventNo === 32)).toMatchObject({ date: '2026-12-06', startTime: '14:00' });
    expect(swims.filter((s) => s.eventNo === 32)).toHaveLength(1);
  });
});
