import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { CLUB } from '../src/club';
import { clubName, historyMonth, keepClubRaces, keepsOtherClubs, meetsWithoutPlace, mergePublishedPlaces } from '../src/lib/roster';
import { clubHistorySwims } from '../src/lib/swimrankings';
import { clubRecords } from '../src/lib/clubRecords';
import { clubMeets } from '../src/lib/stats';
import { meetSummaries } from '../src/lib/meetRecap';
import type { Swim, Swimmer } from '../src/store/types';

/*
 * Membres actuels nés après 2000 : leurs temps nagés pour un autre club, avant l'ESN, sont gardés comme temps
 * personnels, jamais dans les records, les compétitions ni les statistiques du club (noms fictifs uniquement).
 */

const HEADER = `@@URL:https://www.swimrankings.net/index.php?page=athleteDetail&athleteId=1234567
@@GENDER:F
DUPONT, Emma (2012)
BEL - Ecole Seraing Natation`;
const TEXT = `${HEADER}
100m Libre\t25m\t1:05.00\t420\t12 oct 2023\tLiège\tMeeting d'automne\tBEL - Club Exemple Natation\t1\tFinale
100m Libre\t25m\t1:10.00\t400\t11 oct 2025\tSeraing\tMeeting Janus\tBEL - Ecole Seraing Natation\t2
@@50m Dos\t25m\tDSQ\t\t13 oct 2023\tLiège\tMeeting d'automne\tBEL - Club Exemple Natation\t\t\t\t6.4 - Virage`;

describe('qui garde les temps d’un autre club', () => {
  it('membres actuels nés après 2000 seulement', () => {
    expect(keepsOtherClubs({ birthYear: 2012 })).toBe(true);
    expect(keepsOtherClubs({ birthYear: 2001 })).toBe(true);
    expect(keepsOtherClubs({ birthYear: 2000 })).toBe(false);
    expect(keepsOtherClubs({ birthYear: 1985 })).toBe(false);
    expect(keepsOtherClubs({ birthYear: 2012, former: true })).toBe(false);
    expect(keepsOtherClubs({})).toBe(false);
    expect(clubName('BEL - Club Exemple Natation')).toBe('Club Exemple Natation');
    expect(clubName('Club Exemple')).toBe('Club Exemple');
  });
});

describe('publication de l’historique', () => {
  it('né après 2000 : les courses d’un autre club restent, avec leur club ; sinon elles sont retirées', () => {
    const kept = keepClubRaces(TEXT, CLUB.match, true);
    expect(kept).toMatchObject({ kept: 1, dropped: 0, other: 2, verified: true });
    expect(kept.text).toMatch(/Club Exemple/);
    expect(kept.text).toMatch(/^@@CLUBS$/m);
    const dropped = keepClubRaces(TEXT, CLUB.match);
    expect(dropped).toMatchObject({ kept: 1, dropped: 2, other: 0, verified: true });
    expect(dropped.text).not.toMatch(/Club Exemple/);
    // Une ancienne version de l'application relit le fichier publié : elle n'en garde que les courses de l'ESN
    expect(keepClubRaces(kept.text, CLUB.match).text).toBe(dropped.text);
  });

  it('lecture : les courses d’un autre club sont marquées, celles de l’ESN non', () => {
    const swims = clubHistorySwims(keepClubRaces(TEXT, CLUB.match, true).text, CLUB.match, true).swims;
    expect(swims.map((s) => [s.date, s.timeCs ?? s.status, s.otherClub])).toEqual([
      ['2023-10-12', 6500, 'Club Exemple Natation'],
      ['2023-10-13', 'DSQ', 'Club Exemple Natation'],
      ['2025-10-11', 7000, undefined],
    ]);
    expect(swims[0]).toMatchObject({ place: 1, round: 'FINAL' });
    // Membre qui ne les garde pas (ancien membre, né en 2000 ou avant) : retirées même si le fichier les contient
    expect(clubHistorySwims(TEXT, CLUB.match, false).swims.map((s) => s.date)).toEqual(['2025-10-11']);
  });
});

const swimmer = (id: string, birthYear: number): Swimmer =>
  ({ id, firstName: id, lastName: 'TEST', gender: 'F', birthYear, color: 0, relation: 'child', member: true }) as Swimmer;
let n = 0;
const swim = (swimmerId: string, meetId: string, date: string, timeCs: number, extra: Partial<Swim> = {}): Swim =>
  ({
    id: `s${n++}`,
    swimmerId,
    meetId,
    context: 'competition',
    date,
    distance: 100,
    stroke: 'FREE',
    course: 'SCM',
    timeCs,
    status: 'OK',
    round: 'TIM',
    source: 'swimrankings',
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }) as Swim;

describe('records et statistiques du club : temps de l’ESN seulement', () => {
  const swimmers = [swimmer('ana', 2012), swimmer('bea', 2011)];
  const swims = [
    swim('ana', 'm-autre', '2023-10-12', 6500, { otherClub: 'Club Exemple Natation', place: 1 }),
    swim('ana', 'm-esn', '2025-10-11', 7000),
    swim('bea', 'm-esn', '2025-10-11', 6900),
  ];

  it('un temps plus rapide nagé pour un autre club n’est jamais le record du club', () => {
    const rec = clubRecords(swims, swimmers, { course: 'SCM', gender: 'F' }).get('100-FREE');
    expect(rec).toMatchObject({ swimmer: { id: 'bea' }, swim: { timeCs: 6900 } });
  });

  it('la compétition nagée pour un autre club n’est pas une compétition du club', () => {
    expect([...clubMeets(swims, swimmers)]).toEqual(['m-esn']);
    const sum = meetSummaries(swims, swimmers, new Map());
    expect(sum.has('m-autre')).toBe(false);
    expect(sum.get('m-esn')).toMatchObject({ swimmers: 2 });
  });
});

describe('import dans l’application', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('la course d’un autre club est ajoutée avec son club ; elle compte dans les temps personnels', async () => {
    vi.resetModules();
    const { initStore, actions, getState } = await import('../src/store/store');
    const { computePbFlags } = await import('../src/lib/stats');
    await initStore();
    const id = actions.addSwimmer({ firstName: 'Emma', lastName: 'DUPONT', gender: 'F', birthYear: 2012, relation: 'child' }).id;
    const parsed = clubHistorySwims(keepClubRaces(TEXT, CLUB.match, true).text, CLUB.match, true);
    actions.importSwimrankings({ swimmerId: id }, parsed.swims, { select: false });
    const mine = getState().swims.filter((s) => s.swimmerId === id);
    expect(mine.map((s) => [s.date, s.otherClub]).sort()).toEqual([
      ['2023-10-12', 'Club Exemple Natation'],
      ['2023-10-13', 'Club Exemple Natation'],
      ['2025-10-11', undefined],
    ]);
    // 1:10.00 à l'ESN n'est pas un record personnel : 1:05.00 nagé avant, pour l'autre club
    const flags = computePbFlags(getState().swims, false);
    expect(flags.get(mine.find((s) => s.date === '2025-10-11')!.id)?.isPB).toBe(false);
    expect(flags.get(mine.find((s) => s.date === '2025-10-11')!.id)).toMatchObject({ prevBestCs: 6500 });
    expect(flags.get(mine.find((s) => s.date === '2023-10-12')!.id)?.isFirst).toBe(true);
  });
});

describe('moment du changement de club', () => {
  it('dernière course pour l’ancien club, première pour l’ESN ; aucun changement sans course d’un autre club', async () => {
    const { clubChanges, esnArrival } = await import('../src/lib/profile');
    const list = [
      swim('ana', 'm1', '2024-05-12', 7400, { otherClub: 'Club Exemple Natation' }),
      swim('ana', 'm2', '2025-10-11', 7000),
      swim('ana', 'm0', '2023-11-04', 7600, { otherClub: 'Club Exemple Natation' }),
      // Programme pas encore nagé : ne compte pas
      swim('ana', 'm3', '2026-12-12', 0, { timeCs: null }),
    ];
    expect(clubChanges(list)).toEqual([{ from: 'Club Exemple Natation', to: null, lastFrom: '2024-05-12', firstTo: '2025-10-11' }]);
    expect(esnArrival(list)).toMatchObject({ from: 'Club Exemple Natation', firstTo: '2025-10-11' });
    expect(clubChanges(list.map((s) => ({ ...s, otherClub: undefined })))).toEqual([]);
    expect(esnArrival([])).toBeUndefined();
    // Membre actuel engagé pour un autre club après ses débuts à l'ESN (double licence, trouvé en direct) : pas un départ
    const later = [...list, swim('ana', 'm9', '2026-12-13', 6900, { otherClub: 'Club Exemple Luxembourg' })];
    expect(clubChanges(later)).toEqual(clubChanges(list));
  });

  it('club en parallèle (licence française entre deux courses du club belge) : pas un changement de club', async () => {
    const { clubChanges, esnArrival } = await import('../src/lib/profile');
    const { changeStartingAt } = await import('../src/components/ClubChange');
    const A = 'Club Exemple Natation';
    const F = 'Cercle Nautique Exemple';
    const list = [
      swim('ana', 'm0', '2021-11-28', 9000, { otherClub: 'Premier Club Exemple' }),
      swim('ana', 'm1', '2023-10-08', 8000, { otherClub: A }),
      swim('ana', 'm2', '2026-01-24', 7600, { otherClub: F }),
      swim('ana', 'm3', '2026-02-07', 7500, { otherClub: A }),
      swim('ana', 'm4', '2026-04-12', 7450, { otherClub: F }),
      swim('ana', 'm5', '2026-07-22', 7400, { otherClub: A }),
      swim('ana', 'm6', '2026-10-17', 7300),
      swim('ana', 'm7', '2026-11-14', 7250),
    ];
    expect(clubChanges(list)).toEqual([
      { from: 'Premier Club Exemple', to: A, lastFrom: '2021-11-28', firstTo: '2023-10-08' },
      { from: A, to: null, lastFrom: '2026-07-22', firstTo: '2026-10-17' },
    ]);
    expect(esnArrival(list)).toMatchObject({ from: A, lastFrom: '2026-07-22' });
    // Une dernière course pour l'ancien club après l'arrivée (transfert en cours de saison) : l'arrivée reste datée
    const stray = [...list, swim('ana', 'm8', '2026-11-01', 7300, { otherClub: A })];
    expect(esnArrival(stray)).toMatchObject({ from: A, lastFrom: '2026-07-22', firstTo: '2026-10-17' });
    // Frise : le repère va à la première compétition (ou course affichée) du nouveau club
    const at = changeStartingAt(clubChanges(list), list, (s) => s.date);
    expect([...at.keys()].map((s) => s.meetId)).toEqual(['m1', 'm6']);
    // Première course du nouveau club masquée par un filtre : le repère passe à la suivante affichée
    expect([...changeStartingAt(clubChanges(list), [list[5], list[7]], (s) => s.date).keys()].map((s) => s.meetId)).toEqual(['m7']);
  });
});

describe('médailles gagnées pour un autre club', () => {
  it('comptées avec le détail ESN / autre club ; compétitions d’un autre club sans place repérées', async () => {
    const { countedMedalSwims, otherClubMedals } = await import('../src/lib/medals');
    const A = 'Club Exemple Natation';
    const list = [
      swim('ana', 'm1', '2024-05-12', 7400, { otherClub: A, place: 1 }),
      swim('ana', 'm1', '2024-05-12', 8400, { otherClub: A, place: 5, distance: 50 }),
      // Compétition d'un autre club sans aucune place relevée : médailles inconnues
      swim('ana', 'm2', '2024-06-02', 7300, { otherClub: A }),
      // Avant le début du compte des médailles : pas comptée, mais à relever (historique complet hors ESN)
      swim('ana', 'm0', '2016-05-01', 9000, { otherClub: A }),
      swim('ana', 'm3', '2025-10-11', 7000, { place: 2 }),
      swim('ana', 'm4', '2025-11-15', 6900, { place: 3 }),
    ];
    expect(countedMedalSwims(list, 'ana').map((s) => s.place)).toEqual([1, 2, 3]);
    expect(otherClubMedals(list, 'ana')).toEqual({ other: 1, pendingMeets: 2 });
    expect(otherClubMedals(list.filter((s) => !s.otherClub), 'ana')).toEqual({ other: 0, pendingMeets: 0 });
  });

  it('historique complet relevé (toutes les places d’avant 2017, autres clubs compris) : médailles depuis la 1re compétition', async () => {
    const { countedMedalSwims, medalsStart, MEDALS_SINCE, otherClubMedals } = await import('../src/lib/medals');
    const A = 'Club Exemple Natation';
    const list = [
      swim('bob', 'n1', '2012-05-12', 9400, { otherClub: A, place: 1 }),
      swim('bob', 'n2', '2014-03-02', 8800, { place: 4 }),
      swim('bob', 'n3', '2018-10-11', 7000, { place: 2 }),
    ];
    expect(medalsStart(list)).toBe('2012-05-12');
    expect(countedMedalSwims(list, 'bob').map((s) => s.meetId)).toEqual(['n1', 'n3']);
    // Une compétition d'avant sans place : compte depuis le début habituel (tout ou rien)
    const partial = [...list, swim('bob', 'n0', '2011-11-20', 9900, { otherClub: A })];
    expect(medalsStart(partial)).toBe(MEDALS_SINCE);
    expect(countedMedalSwims(partial, 'bob').map((s) => s.meetId)).toEqual(['n3']);
    expect(otherClubMedals(partial, 'bob')).toEqual({ other: 0, pendingMeets: 1 });
    expect(otherClubMedals(list, 'bob')).toEqual({ other: 1, pendingMeets: 0 });
  });

  it('liste à relever : compétitions sans place d’un autre club (toutes années) et de l’ESN d’avant le compte, jours réunis', () => {
    const text = `${HEADER}
100m Libre\t25m\t1:05.00\t420\t12 oct 2023\tLiège\tMeeting d'automne\tBEL - Club Exemple Natation
50m Libre\t25m\t30.00\t400\t13 oct 2023\tLiège\tMeeting d'automne\tBEL - Club Exemple Natation
100m Dos\t50m\t1:15.00\t410\t3 juil 2024\tAnvers\tOpen d'été\tBEL - Club Exemple Natation\t2\tFinale
100m Dos\t25m\t1:20.00\t380\t8 mai 2016\tNamur\tMeeting de printemps\tBEL - Club Exemple Natation
100m Libre\t25m\t1:02.00\t450\t11 oct 2025\tSeraing\tMeeting Janus\tBEL - Ecole Seraing Natation`;
    expect(historyMonth('3 juil. 2024')).toBe('2024-07');
    expect(historyMonth('7 fév 2026')).toBe('2026-02');
    expect(historyMonth('12 Jun 2024')).toBe('2024-06');
    // Autre club : toutes les années ; ESN : seulement avant le début du compte des médailles
    const pre = `${text}
100m Libre\t25m\t1:25.00\t300\t9 oct 2016\tSeraing\tMeeting Janus\tBEL - Ecole Seraing Natation`;
    expect(meetsWithoutPlace(pre, CLUB.match, '2017-09-01')).toEqual([
      { date: '8 mai 2016', city: 'Namur', meet: 'Meeting de printemps', club: 'Club Exemple Natation' },
      { date: '9 oct 2016', city: 'Seraing', meet: 'Meeting Janus', club: 'ESN' },
      { date: '12 oct 2023, 13 oct 2023', city: 'Liège', meet: "Meeting d'automne", club: 'Club Exemple Natation' },
    ]);
  });
});

describe('places relevées ailleurs', () => {
  it('reprises de la version publiée quand un fichier ancien est republié, sans rien remplacer', () => {
    const published = `${HEADER}
100m Libre\t25m\t1:05.00\t420\t12\u00a0oct\u00a02023\tLiège\tMeeting d'automne\tBEL - Club Exemple Natation\t24\tSéries\t31.20
100m Libre\t25m\t1:10.00\t400\t11 oct 2025\tSeraing\tMeeting Janus\tBEL - Ecole Seraing Natation\t2`;
    const local = `${HEADER}
100m Libre\t25m\t1:05.00\t420\t12 oct 2023\tLiège\tMeeting d'automne\tBEL - Club Exemple Natation
100m Libre\t25m\t1:10.00\t400\t11 oct 2025\tSeraing\tMeeting Janus\tBEL - Ecole Seraing Natation\t3`;
    const { text, restored } = mergePublishedPlaces(local, published);
    expect(restored).toBe(1);
    expect(text.split('\n')[4].split('\t').slice(8)).toEqual(['24', 'Séries', '31.20']);
    // Place déjà dans le fichier : gardée telle quelle
    expect(text.split('\n')[5].split('\t')[8]).toBe('3');
  });
});
