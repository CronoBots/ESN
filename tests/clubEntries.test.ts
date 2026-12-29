import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announcedTotals, entriesReport, entryTime, mergeEntries, parseClubEntries } from '../src/lib/clubEntries';
import { sessionsNote } from '../src/lib/sessions';
import { buildMeetCalendar } from '../src/lib/ics';
import { entryTargets } from '../src/lib/entryTargets';
import { parseQualifying } from '../src/lib/qualifying';
import { decryptEntries, encryptEntries } from '../src/lib/roster';
import type { Swim } from '../src/store/types';

/*
 * Inscriptions du club à une compétition (fichier « inscription_ESN_pour_… », texte pdftotext -layout).
 * Compétition, nageurs et temps fictifs, au format du fichier réel.
 */
const TEXT = `                                        Meeting fictif de la Ville de Testville
                                        TST - Testville (25m) - Du samedi 12 décembre 2026 au dimanche 13 décembre 2026
                                        PISCINE DE TESTVILLE



Samedi 12 Décembre 2026 session1 sa       Dimanche 13 Décembre 2026 session 4 dim                        Entraîneurs
08:00   Echauffement                      08:00  Echauffement
                                                                                                            A DESIGNER
09:00   1   200m Dos Dames                09:00  27 200m 4 Nages Dames
        2   50m Brasse Dames                     28 50m Dos Dames                                        Délégués
        3   50m Brasse Messieurs                 29 50m Dos Messieurs                                       A DESIGNER
        9   4 x 50m 4 Nages Dames                35 4 x 200m Nage Libre Dames
Samedi 12 Décembre 2026 session 2 sa      Dimanche 13 Décembre 2026 session 5 dim
12:00   Echauffement                      12:00  Echauffement
13:00   10 200m Nage Libre Dames          13:00  36 100m 4 Nages Dames
        11 100m Nage Libre Dames                 40 100m Dos Messieurs


DUPONT Lina                             ESN/100001/15             11 ans
                                                                    50m : ()                    R-Club : 00:40,15   R-Dis : 00:37,36
  2 50m Brasse                                     00:43,17 25m     25m : 00:43,17 (13/11/26)   R-ClubTC : 00:33,64 R-Fran : 00:36,20
                                                                    50m : ()                    R-Club : 01:05,65   R-Dis : 01:04,67    R-BEL : 01:03,31
 11 100m Nage Libre                                59:59,99 Fic     25m : ()                    R-ClubTC : 00:59,13 R-Fran : 01:04,51
                                                                    50m : ()                    R-Club : 02:35,05
 10 200m Nage Libre Canetons - 13:00 13:00 59:59,99 Fic             25m : ()                    R-ClubTC : 02:02,82
\fVAN DER BERG MARTINEZ Alexandr ESN/100002/13          13 ans
                                                 50m : 00:42,10 (24/01/26)   R-Club : 01:07,48   R-Dis : 01:03,00
40 100m Dos                   01:15,54 25m       25m : 01:15,54 (30/05/26)   R-ClubTC : 01:00,36 R-Fran : 01:01,00
                                                 50m : ()                    R-Club : 00:33,00   R-Dis : 00:30,00
29 50m Dos                    00:35,10 50m       25m : ()                    R-ClubTC : 00:27,00 R-Fran : 00:29,00



                                                                                                                2 nageurs - 5 départs
`;

describe('inscriptions du club : lecture du fichier', () => {
  const meet = parseClubEntries(TEXT);

  it('compétition, ville, organisateur, bassin et dates', () => {
    expect(meet).toMatchObject({ name: 'Meeting fictif de la Ville de Testville', city: 'Testville', organizer: 'TST', course: 'SCM', startDate: '2026-12-12', endDate: '2026-12-13' });
    expect(announcedTotals(TEXT)).toEqual({ swimmers: 2, starts: 5 });
    expect(meet.athletes.reduce((n, a) => n + a.entries.length, 0)).toBe(5);
  });

  it('nageurs : nom en capitales (plusieurs mots), prénom, année tirée de la licence, sexe du programme ; nom long collé à la licence', () => {
    expect(meet.athletes.map((a) => [a.lastName, a.firstName, a.birthYear, a.gender])).toEqual([
      ['DUPONT', 'Lina', 2015, 'F'],
      ['VAN DER BERG MARTINEZ', 'Alexandr', 2013, 'M'],
    ]);
  });

  it('épreuves : jour et heure de la session (deux colonnes du programme), temps d’engagement, « Fic » = sans temps, catégorie', () => {
    const [lina, alex] = meet.athletes;
    expect(lina.entries[0]).toMatchObject({ eventNo: 2, distance: 50, stroke: 'BREAST', date: '2026-12-12', startTime: '09:00', entryCs: 4317, entryCourse: 'SCM' });
    expect(lina.entries[1]).toMatchObject({ eventNo: 11, distance: 100, stroke: 'FREE', date: '2026-12-12', startTime: '13:00' });
    expect(lina.entries[1].entryCs).toBeUndefined();
    expect(lina.entries[2]).toMatchObject({ eventNo: 10, distance: 200, stroke: 'FREE', category: 'Canetons', startTime: '13:00' });
    expect(alex.entries[0]).toMatchObject({ eventNo: 40, stroke: 'BACK', date: '2026-12-13', startTime: '13:00' });
    // Temps d'engagement nagé en 50 m
    expect(alex.entries[1]).toMatchObject({ eventNo: 29, date: '2026-12-13', startTime: '09:00', entryCs: 3510, entryCourse: 'LCM' });
  });

  it('records officiels de son âge : club, club toutes catégories, district, francophone, Belgique', () => {
    expect(meet.athletes[0].entries[1].records).toEqual({ club: 6565, clubAll: 5913, district: 6467, francophone: 6451, belgian: 6331 });
    expect(meet.athletes[0].entries[2].records).toEqual({ club: 15505, clubAll: 12282 });
    expect(entryTime('59:59,99')).toBeUndefined();
    expect(entryTime('10:26,55')).toBe(62655);
  });

  it('format d’import : programme pas encore nagé, records gardés', () => {
    const r = entriesReport(meet, meet.athletes[0]);
    expect(r.source).toBe('club');
    expect(r.meet).toMatchObject({ name: meet.name, city: 'Testville', course: 'SCM' });
    expect(r.swims[0]).toMatchObject({ eventNo: 2, round: 'TIM', status: 'OK', entryCs: 4317, date: '2026-12-12', sessionStart: '09:00', records: { club: 4015 } });
    // Début de session : jamais présenté comme l'heure de passage
    expect(r.swims.every((s) => !('startTime' in s))).toBe(true);
    expect(r.swims[0]).not.toHaveProperty('timeCs');
    expect(r.swims[0]).not.toHaveProperty('heat');
    // Programme tiré de la liste de départ de l'organisateur : série et couloir (couloir 0 compris)
    const a = { ...meet.athletes[0], entries: [{ ...meet.athletes[0].entries[0], heat: 5, lane: 0 }] };
    expect(entriesReport(meet, a).swims[0]).toMatchObject({ heat: 5, lane: 0 });
  });

  it('fichier publié : la même compétition est remplacée, les anciennes retirées ; chiffré et relu', async () => {
    const old = { ...meet, startDate: '2026-09-01', endDate: undefined, city: 'Ailleurs' };
    let file = mergeEntries(null, old, '2026-09-01');
    file = mergeEntries(file, meet, '2026-11-25');
    expect(file.meets.map((m) => m.city)).toEqual(['Testville']); // l'ancienne (terminée depuis plus de 30 jours) est retirée
    file = mergeEntries(file, { ...meet, athletes: meet.athletes.slice(0, 1) }, '2026-11-26');
    expect(file.meets).toHaveLength(1);
    expect(file.meets[0].athletes).toHaveLength(1);
    const enc = await encryptEntries(file, 'CODE-TEST', 1000);
    expect(enc.format).toBe('esn-entries');
    expect(JSON.stringify(enc)).not.toMatch(/DUPONT|Lina/);
    expect(await decryptEntries(enc, 'CODE-TEST')).toEqual(file);
  });
});

/** Autre présentation du club (séries et finales, texte pdftotext -table) : engagement et R-Club sur la même ligne. */
const TABLE = `                      Meeting fictif

                      TST - Testville (50m) - Du samedi    23   janvier 2027 au dimanche    24    janvier   2027

Samedi  23 Janvier 2027 Samedi 23/01/2          Dimanche 24 Janvier 2027 Dimanche 24/01/2                    Entraîneurs
06:30   Echauffement                            06:30  Echauffement                                          a designer
08:00   1   50m Nage Libre Dames - Séries       08:00  14  50m Nage Libre Messieurs - Séries
        5   100m Dos Dames - Séries                    18  100m Dos Messieurs - Séries                       Officiels
Samedi  23 Janvier 2027 Samedi 23/01/2          Dimanche 24 Janvier 2027 Dimanche 24/01/2
14:30   1   50m Nage Libre Dames - Finale       14:30  14  50m Nage Libre Messieurs - Finale
        5   100m Dos Dames - Finale                    18  100m Dos Messieurs - Finale

DUPONT MARTIN CassandrESN/100001/15                       12 ans
1 50m Nage Libre - Séries -     08:00  08:00 00:34,50   25m  50m  :  ()                R-Club : 00:30,11    R-Dis :  00:28,25
                                                             25m  :  00:34,50 (12/12/26)    R-ClubTC : 00:27,44  R-Fran   : 00:28,20
5 100m Dos - Séries                          01:26,45   25m  50m  :  ()                R-Club : 01:12,02    R-Dis :  01:07,18    R-BEL  :  01:05,93
                                                             25m  :  01:26,45 (12/12/26)    R-ClubTC : 01:04,62  R-Fran   : 01:07,84
DURAND   Tom                  ESN/100002/12          15 ans
18 100m Dos - Séries                         01:08,33   25m  50m  :  01:11,94  (20/03/26)  R-Club : 01:00,36    R-Dis :  00:57,44
                                                             25m  :  01:08,33 (05/12/26)    R-ClubTC : 00:55,65  R-Fran   : 00:57,40

                                                                        2 nageurs          -  3  départs
`;

describe('inscriptions du club : présentation avec séries et finales', () => {
  const meet = parseClubEntries(TABLE);
  it('nageurs, jours et heures des séries (pas des finales), aucune catégorie inventée', () => {
    expect(announcedTotals(TABLE)).toEqual({ swimmers: 2, starts: 3 });
    expect(meet).toMatchObject({ city: 'Testville', course: 'LCM', startDate: '2027-01-23', endDate: '2027-01-24' });
    expect(meet.athletes.map((a) => [a.lastName, a.firstName, a.gender])).toEqual([['DUPONT MARTIN', 'Cassandr', 'F'], ['DURAND', 'Tom', 'M']]);
    expect(meet.athletes.flatMap((a) => a.entries).map((e) => [e.eventNo, e.stroke, e.date, e.startTime, e.entryCs, e.entryCourse, e.category])).toEqual([
      [1, 'FREE', '2027-01-23', '08:00', 3450, 'SCM', undefined],
      [5, 'BACK', '2027-01-23', '08:00', 8645, 'SCM', undefined],
      [18, 'BACK', '2027-01-24', '08:00', 6833, 'SCM', undefined],
    ]);
  });
  it('records répartis sur deux lignes, chacun avec sa course', () => {
    expect(meet.athletes[0].entries.map((e) => e.records)).toEqual([
      { club: 3011, district: 2825, clubAll: 2744, francophone: 2820 },
      { club: 7202, district: 6718, belgian: 6593, clubAll: 6462, francophone: 6784 },
    ]);
  });
});

describe('temps à viser sur une épreuve du programme', () => {
  const data = parseQualifying({
    updated: 'x',
    championships: [
      {
        id: 'bk-11-14-test',
        name: 'Championnats de Belgique 11-14 ans',
        course: 'LCM',
        until: '2027-08-31',
        edition: 2027,
        limitsEdition: 2026,
        window: { from: '2026-01-01', to: '2027-07-01' },
        accepts: ['SCM', 'LCM'],
        source: 'https://example.org',
        limits: { F: { '100-FREE': { '13': '1:06.67' } }, M: {} },
      },
    ],
  });
  const sw = { id: 'z', gender: 'F' as const, birthYear: 2014 }; // 13 ans en 2027
  const swim = (p: Partial<Swim>): Swim =>
    ({ id: Math.random().toString(36), swimmerId: 'z', context: 'competition', date: '2026-11-13', distance: 100, stroke: 'FREE', course: 'SCM', timeCs: null, status: 'OK', round: 'TIM', timing: 'electronic', source: 'club', createdAt: 0, updatedAt: 0, ...p }) as Swim;
  const short = () => 'Belgique 11-14 ans';

  it('limite à atteindre et record du club de son âge, du plus accessible au plus difficile, avec l’écart', () => {
    const pb = swim({ timeCs: 6779, source: 'swimrankings' });
    const entry = swim({ date: '2026-12-12', entryCs: 6779, records: { club: 6216 } });
    const t = entryTargets(entry, sw, [pb, entry], data, '2026-11-25', short);
    expect(t).toEqual([
      { kind: 'limit', cs: 6667, label: 'Belgique 11-14 ans', gapCs: 112 },
      { kind: 'club', cs: 6216, label: 'record du club 12 ans', gapCs: 563 },
    ]);
  });

  it('seulement à portée (10 %), rien sans aucun temps, rien de déjà atteint', () => {
    const far = swim({ date: '2026-12-12', entryCs: 9000, records: { club: 6216 } });
    expect(entryTargets(far, sw, [far], data, '2026-11-25', short)).toEqual([]);
    const nt = swim({ date: '2026-12-12', records: { club: 6216 } });
    expect(entryTargets(nt, sw, [nt], data, '2026-11-25', short)).toEqual([]);
    const pb = swim({ timeCs: 6100, source: 'swimrankings' });
    const done = swim({ date: '2026-12-12', entryCs: 6100, records: { club: 6216 } });
    expect(entryTargets(done, sw, [pb, done], data, '2026-11-25', short)).toEqual([]);
    // Épreuve déjà nagée : plus de temps à viser
    expect(entryTargets(swim({ timeCs: 6500 }), sw, [], data, '2026-11-25', short)).toEqual([]);
  });
});

describe('programme du club, puis résultats de l’organisateur', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 });
    vi.stubGlobal('indexedDB', undefined);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('le début de session n’est pas une heure de passage : effacé là où il l’était, puis la vraie heure est gardée', async () => {
    vi.resetModules();
    const store = await import('../src/store/store');
    const meet = parseClubEntries(TEXT);
    const sw = store.actions.addSwimmer({ firstName: 'Lina', lastName: 'Dupont', gender: 'F', birthYear: 2015, relation: 'followed' });
    const report = entriesReport(meet, meet.athletes[0]);
    // Ancienne version de l'application : le début de session enregistré comme heure de la course
    store.actions.importClubResults(sw.id, [{ ...report, swims: report.swims.map((s, i) => ({ ...s, sessionStart: undefined, startTime: meet.athletes[0].entries[i].startTime })) }]);
    const times = () => store.getState().swims.map((s) => [s.eventNo, s.startTime, s.sessionStart]).sort((a, b) => Number(a[0]) - Number(b[0]));
    expect(times()).toEqual([[2, '09:00', undefined], [10, '13:00', undefined], [11, '13:00', undefined]]);
    store.actions.importClubResults(sw.id, [report]);
    expect(times()).toEqual([[2, undefined, '09:00'], [10, undefined, '13:00'], [11, undefined, '13:00']]);
    expect(sessionsNote(store.getState().swims, false)).toBe('Sessions\u00a0: dès\u00a009:00, dès\u00a013:00. Heure de chaque course avec les listes de départ.');
    // Pas de rappel 30 min avant une heure inconnue
    expect(buildMeetCalendar(store.getState().meets[0], store.getState().swims, store.getState().swimmers)).not.toContain('VALARM');
    // Liste de départ : la vraie heure, gardée si le fichier du club est relu
    store.actions.importClubResults(sw.id, [{ ...report, swims: [{ ...report.swims[0], startTime: '09:00', heat: 1, lane: 4 }] }]);
    store.actions.importClubResults(sw.id, [report]);
    expect(times()[0]).toEqual([2, '09:00', '09:00']);
    expect(sessionsNote([store.getState().swims.find((s) => s.eventNo === 2)!], false)).toBeNull();
  });

  it('le résultat publié sous un autre nom de compétition (même ville, mêmes dates) remplit le programme, sans doublon', async () => {
    vi.resetModules();
    const store = await import('../src/store/store');
    const meet = parseClubEntries(TEXT);
    const sw = store.actions.addSwimmer({ firstName: 'Lina', lastName: 'Dupont', gender: 'F', birthYear: 2015, relation: 'followed' });
    expect(store.actions.importClubResults(sw.id, [entriesReport(meet, meet.athletes[0])]).added).toBe(3);
    // Livetiming de l'organisateur : autre nom, même ville
    store.actions.importClubResults(sw.id, [
      {
        meet: { name: 'Last Chance Testville 2026', city: 'Testville', course: 'SCM', startDate: '2026-12-12', endDate: '2026-12-13', liveId: '1' },
        source: 'live',
        swims: [{ eventNo: 2, distance: 50, stroke: 'BREAST', course: 'SCM', round: 'TIM', timeCs: 4290, status: 'OK', place: 3, date: '2026-12-12' }],
      },
    ]);
    const mine = store.getState().swims.filter((s) => s.swimmerId === sw.id);
    expect(store.getState().meets).toHaveLength(1);
    expect(mine).toHaveLength(3);
    expect(mine.find((s) => s.eventNo === 2)).toMatchObject({ timeCs: 4290, place: 3, records: { club: 4015 } });
    // Engagement retiré du fichier republié : retiré du programme
    const meetId = mine[0].meetId!;
    expect(store.actions.dropClubEntries([meetId], new Set([`${sw.id}|2`, `${sw.id}|11`]))).toBe(1);
    expect(store.getState().swims.filter((s) => s.swimmerId === sw.id).map((s) => s.eventNo).sort()).toEqual([11, 2]);
  });
});
