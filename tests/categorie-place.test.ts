import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseResultSheet, placeCategory } from '../src/lib/heatSheet';
import { findSwimmerResult, parseSheetHeader } from '../src/lib/resultSheet';
import type { Swim, Swimmer } from '../src/store/types';

/*
 * Places données par catégorie d'âge (benjamines, minimes…) : deux nageurs du club peuvent être « 8e » dans deux
 * catégories. La catégorie est lue sur la feuille, gardée avec la course et montrée avec la place. Noms fictifs.
 */

// Le routeur lit window.location au chargement : remplacé (aucune navigation pendant ces tests)
vi.mock('../src/router', () => ({
  navigate: vi.fn(),
  goBack: vi.fn(),
  bindLayers: vi.fn(),
  isLayerAbove: () => false,
  pushLayer: () => 'couche',
  popLayer: vi.fn(),
  useRoute: () => ({ path: '/', query: new URLSearchParams() }),
  href: (p: string) => p,
}));

// Feuille au format de l'organisateur (Splash), une ligne de catégorie avant chaque classement
const SHEET = [
  'Epreuve 2                                          Dames, 50m Brasse                                      11 ans et plus',
  '12-12-26 - 9:51                                                                                           Liste des résultats',
  '  Rang                                            AN                                             Temps         Pts',
  'benjamine',
  '     1.    FICTIF, Zoé             14     Club A                                   35.88      494',
  '     2.    EXEMPLE, Ana            15     Club B                                   39.38      373',
  '     3.    MARTIN, Lou             15     Esn                                      44.34      261',
  'minime',
  '     1.    DURAND, Léa             13     Club B                                   37.88      420',
  '     2.    THOMAS, Eva             12     Club C                                   38.72      393',
  '     3.    ROBERT, Jade            12     Esn                                      41.53      318',
].join('\n');

describe('catégorie de la place, lue sur la feuille de résultats', () => {
  const results = parseResultSheet(SHEET).results;

  it('même place dans deux catégories : chacune la sienne', () => {
    expect(placeCategory(results, { place: 3, timeCs: 4434 }, 2015)).toMatch(/^benjamine$/i);
    expect(placeCategory(results, { place: 3, timeCs: 4153 }, 2012)).toMatch(/^minime$/i);
  });

  it('année de naissance qui ne correspond pas, ou ligne introuvable : pas de catégorie', () => {
    expect(placeCategory(results, { place: 3, timeCs: 4434 }, 2012)).toBeUndefined();
    expect(placeCategory(results, { place: 4, timeCs: 4434 })).toBeUndefined();
    expect(placeCategory(results, { timeCs: 4434 })).toBeUndefined();
  });
});

describe('200 m lu par pdf.js : temps et points collés, passages ensuite', () => {
  // Colonnes rapprochées par le lecteur du navigateur : « 3:04.14 258 » d'un bloc, parfois aussi le club
  const PDFJS = [
    'Epreuve 13   Dames, 200m Libre   11 ans et plus',
    'Rang   Nom   AN   Club   Temps   Pts   50m   100m   150m   200m',
    'benjamine   2014 - 2015',
    '1. FICTIF, Zoé   14   Club A   2:50.74 324   41.67   43.71',
    '2. EXEMPLE, Ana   15   Club Bien Plus Long 3:09.00 239   44.11   46.85',
    'minime   2012 - 2013',
    '1. DURAND, Léa   13   Club B   2:31.95 460   34.81   38.08',
    '2. MARTIN, Lou   13   Esn   3:04.14 258   43.25   46.84',
  ].join('\n');
  const results = parseResultSheet(PDFJS).results;

  it('le temps final et les points, pas le premier passage', () => {
    const rows = results.flatMap((g) => g.rows).map((r) => [r.place, r.timeCs, r.points, r.club]);
    expect(rows).toEqual([
      [1, 17074, 324, 'Club A'],
      [2, 18900, 239, 'Club Bien Plus Long'],
      [1, 15195, 460, 'Club B'],
      [2, 18414, 258, 'ESN'],
    ]);
  });

  it('catégorie retrouvée pour la place du club', () => {
    expect(placeCategory(results, { place: 2, timeCs: 18414 }, 2013)).toMatch(/^minime/i);
  });
});

describe('ex æquo : ligne sans rang, même temps que la ligne au-dessus', () => {
  const TIE = [
    'Epreuve 20   Dames, 100m 4 Nages   11 ans et plus',
    'Rang   Nom   AN   Club   Temps   Pts',
    'minime   2012 - 2013',
    '4.   FICTIF, Zoé   12   Club A   1:17.90   354',
    '5.   EXEMPLE, Ana   12   Club Bien Plus Long   1:17.94   353',
    'MARTIN, Lou   13   Esn   1:17.94   353',
    '7.   DURAND, Léa   13   Club B   1:21.14   313',
  ].join('\n');

  it('même place que la ligne classée au-dessus, pas la suivante', () => {
    const r = findSwimmerResult([TIE], { firstName: 'Lou', lastName: 'Martin', birthYear: 2013, gender: 'F' }, parseSheetHeader([TIE]));
    expect(r).toMatchObject({ place: 5, timeCs: 7794 });
    expect(placeCategory(parseResultSheet(TIE).results, { place: 5, timeCs: 7794 }, 2013)).toMatch(/^minime/i);
  });
});

describe('catégorie gardée avec la course', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 });
    vi.stubGlobal('indexedDB', undefined);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('ajoutée au résultat déjà lu, à la lecture suivante ; retirée si la course est disqualifiée', async () => {
    vi.resetModules();
    const store = await import('../src/store/store');
    const sw = store.actions.addSwimmer({ firstName: 'Lou', lastName: 'Martin', gender: 'F', birthYear: 2015, relation: 'followed' });
    const meet = { name: 'Meeting fictif', city: 'Testville', course: 'SCM' as const, startDate: '2026-12-12', endDate: '2026-12-13', liveId: '9001' };
    const result = { eventNo: 2, distance: 50, stroke: 'BREAST' as const, course: 'SCM' as const, round: 'TIM' as const, timeCs: 4434, status: 'OK' as const, place: 3, date: '2026-12-12' };
    store.actions.importClubResults(sw.id, [{ meet, source: 'live', swims: [result] }]);
    const mine = () => store.getState().swims.filter((s) => s.swimmerId === sw.id);
    expect(mine()).toHaveLength(1);
    expect(mine()[0].ageGroup).toBeUndefined();
    // Lecture suivante (nouvelle version) : la catégorie s'ajoute à la même course
    store.actions.importClubResults(sw.id, [{ meet, source: 'live', swims: [{ ...result, ageGroup: 'benjamine' }] }]);
    expect(mine()).toHaveLength(1);
    expect(mine()[0]).toMatchObject({ place: 3, ageGroup: 'benjamine' });
    // Disqualification publiée ensuite : plus de place ni de catégorie
    store.actions.importClubResults(sw.id, [{ meet, source: 'live', swims: [{ ...result, status: 'DSQ', place: undefined }] }]);
    expect(mine()[0]).toMatchObject({ status: 'DSQ' });
    expect(mine()[0].place).toBeUndefined();
    expect(mine()[0].ageGroup).toBeUndefined();
  });

  it('épreuve du programme du club complétée par le direct : place et catégorie corrigées à la relecture', async () => {
    vi.resetModules();
    const store = await import('../src/store/store');
    const sw = store.actions.addSwimmer({ firstName: 'Lou', lastName: 'Martin', gender: 'F', birthYear: 2013, relation: 'followed' });
    const meet = { name: 'Meeting fictif', city: 'Testville', course: 'SCM' as const, startDate: '2026-12-12', endDate: '2026-12-13', liveId: '9001' };
    const entry = { eventNo: 20, distance: 100, stroke: 'IM' as const, course: 'SCM' as const, round: 'TIM' as const, entryCs: 8000, status: 'OK' as const, date: '2026-12-13' };
    store.actions.importClubResults(sw.id, [{ meet, source: 'club', swims: [entry] }]);
    const result = { ...entry, timeCs: 7794, place: 6 };
    store.actions.importClubResults(sw.id, [{ meet, source: 'live', swims: [result] }]);
    const mine = () => store.getState().swims.filter((s) => s.swimmerId === sw.id);
    expect(mine()).toHaveLength(1);
    expect(mine()[0]).toMatchObject({ source: 'club', timeCs: 7794, place: 6 });
    // Version suivante de l'application : 5e ex æquo, en minime
    store.actions.importClubResults(sw.id, [{ meet, source: 'live', swims: [{ ...result, place: 5, ageGroup: 'minime' }] }]);
    expect(mine()).toHaveLength(1);
    expect(mine()[0]).toMatchObject({ timeCs: 7794, place: 5, ageGroup: 'minime', entryCs: 8000 });
  });
});

describe('programme : nageurs de l’ESN regroupés par catégorie', () => {
  const swimmer = (id: string, firstName: string, birthYear: number) =>
    ({ id, firstName, lastName: 'EXEMPLE', gender: 'F', birthYear, color: 0, relation: 'followed', favorite: false, member: true, createdAt: 0 }) as Swimmer;
  const names = new Map([swimmer('a', 'Alice', 2012), swimmer('b', 'Berthe', 2015), swimmer('c', 'Chloé', 2013), swimmer('d', 'Diane', 2014)].map((w) => [w.id, w]));
  let n = 0;
  const swim = (swimmerId: string, extra: Partial<Swim>) =>
    ({ id: `s${++n}`, swimmerId, meetId: 'm', date: '2026-12-12', distance: 50, stroke: 'BREAST', course: 'SCM', context: 'competition', status: 'OK', round: 'TIM', eventNo: 2, source: 'live', createdAt: n, updatedAt: n, ...extra }) as Swim;

  it('deux « 3e » : un titre par catégorie, la plus jeune d’abord, comme la feuille officielle', async () => {
    const { ProgramSwims } = await import('../src/components/MeetOverview');
    const swims = [
      swim('a', { timeCs: 4153, place: 3, ageGroup: 'minime' }),
      swim('b', { timeCs: 4434, place: 3, ageGroup: 'benjamine' }),
      swim('c', { timeCs: 4504, place: 13, ageGroup: 'minime' }),
      swim('d', { timeCs: 5550, place: 13, ageGroup: 'benjamine' }),
    ];
    const out = renderToStaticMarkup(createElement(ProgramSwims, { swims, round: 'TIM', names, pbs: new Map() }));
    const order = [...out.matchAll(/class="program-cat">([^<]+)<|class="program-who">([^<]+)</g)].map((m) => m[1] ?? m[2]);
    expect(order).toEqual(['Benjamine', 'Berthe E.', 'Diane E.', 'Minime', 'Alice E.', 'Chloé E.']);
  });

  it('une seule catégorie (ou aucune) : pas de titre', async () => {
    const { ProgramSwims } = await import('../src/components/MeetOverview');
    const out = renderToStaticMarkup(
      createElement(ProgramSwims, { swims: [swim('a', { timeCs: 4153, place: 3, ageGroup: 'minime' }), swim('c', { timeCs: 4504, place: 13 })], round: 'TIM', names, pbs: new Map() }),
    );
    expect(out).not.toContain('program-cat');
  });
});
