import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AppData, Meet, Swim, Swimmer } from '../src/store/types';

/*
 * Onglets (Accueil, Agenda, Résultats, Nageur, Club) : écrans vus par un parent ou par le club. Rendu côté serveur, sans navigateur ; noms et temps fictifs.
 */

const h = vi.hoisted(() => ({ state: null as unknown, hooks: 0, downloads: [] as string[], query: '' }));

// Compte les hooks appelés par un écran (même nombre à chaque rendu, sinon React plante)
vi.mock('react', async (orig) => {
  const R = await orig<typeof import('react')>();
  return {
    ...R,
    useMemo: ((...a: Parameters<typeof R.useMemo>) => (h.hooks++, R.useMemo(...a))) as typeof R.useMemo,
    useState: ((...a: Parameters<typeof R.useState>) => (h.hooks++, R.useState(...a))) as typeof R.useState,
  };
});
// Données de l'application : fixées par chaque test
vi.mock('../src/store/store', async (orig) => ({ ...(await orig<object>()), useData: () => h.state }));
// Le routeur lit window.location au chargement : remplacé (aucune navigation pendant ces tests)
vi.mock('../src/router', () => ({
  navigate: vi.fn(),
  goBack: vi.fn(),
  bindLayers: vi.fn(),
  isLayerAbove: () => false,
  pushLayer: () => 'couche',
  popLayer: vi.fn(),
  useRoute: () => ({ path: '/', query: new URLSearchParams(h.query) }),
  href: (p: string) => p,
}));
// Bandeau d'installation (Accueil) : lit window, absent du rendu serveur
vi.mock('../src/screens/Install', async (orig) => ({ ...(await orig<object>()), InstallBanner: () => null }));
// « Ajouter au calendrier » : le fichier .ics est gardé au lieu d'être téléchargé
vi.mock('../src/lib/ics', async (orig) => ({
  ...(await orig<object>()),
  downloadFile: (_name: string, content: string) => h.downloads.push(content),
}));

const { normalizeData } = await import('../src/store/store');
const { AgendaScreen, ResultsScreen, MeetDetail } = await import('../src/screens/Meets');
const { Poolside } = await import('../src/screens/Poolside');
const { Relays } = await import('../src/screens/Relays');
const { Records } = await import('../src/screens/Records');
const { ClubHome } = await import('../src/screens/ClubHome');
const { Today } = await import('../src/screens/Today');
const { Settings } = await import('../src/screens/Settings');
const { SwimmerProfile, SwimmerHistory } = await import('../src/screens/Swimmer');

const swimmer = (id: string, firstName: string, extra: Partial<Swimmer> = {}) =>
  ({ id, firstName, lastName: 'EXEMPLE', gender: 'F', birthYear: 2014, color: 0, relation: 'followed', favorite: false, member: true, createdAt: 0, ...extra }) as Swimmer;
const meet = (id: string, startDate: string) => ({ id, name: `Meeting ${id}`, city: 'Ville-Test', startDate, course: 'SCM', createdAt: 0 }) as Meet;
let n = 0;
const swim = (swimmerId: string, meetId: string | undefined, date: string, extra: Partial<Swim> = {}) => {
  n++;
  return { id: `c${n}`, swimmerId, meetId, date, distance: 100, stroke: 'FREE', course: 'SCM', context: 'competition', status: 'OK', round: 'TIM', timeCs: 8000 + n, source: 'live', createdAt: n, updatedAt: n, ...extra } as Swim;
};
const setData = (d: Partial<AppData>) => {
  h.state = normalizeData(d);
};

/** HTML rendu d'un écran. */
const html = <P extends object>(Comp: (p: P) => ReactNode, props: P) => renderToStaticMarkup(createElement(Comp as never, props));

/** localStorage minimal (les tests tournent sous Node). */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const lina = swimmer('lina', 'Lina', { relation: 'child' });
const arthur = swimmer('arthur', 'Arthur');
const zoe = swimmer('zoe', 'Zoé');

describe('onglets : Accueil, Agenda, Résultats, Nageur, Club', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    h.hooks = 0;
    h.query = '';
  });

  it('onglet Club : les nageurs et le club, sans les compétitions (Agenda, Résultats)', () => {
    setData({
      swimmers: [lina, arthur, zoe],
      meets: [meet('m1', '2025-10-11'), meet('m2', '2025-11-15')],
      swims: [swim('lina', 'm1', '2025-10-11', { place: 2 }), swim('arthur', 'm1', '2025-10-11'), swim('zoe', 'm2', '2025-11-15')],
      settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
    });
    const page = html(ClubHome, {});
    expect(page).toContain('Nageurs de l’ESN');
    // Le partage de l'application est dans Réglages, plus dans l'onglet Club
    expect(page).not.toContain('Partager l’application aux parents');
    expect(page).not.toContain('Dernières compétitions');
    expect(page).not.toContain('Prochaines compétitions');
    expect(page).not.toContain('Records du club');
  });

  it('réglages : partager l’application aux parents, dans la section Application', () => {
    setData({ swimmers: [lina], meets: [], swims: [], settings: { selectedSwimmerId: 'lina' } as AppData['settings'] });
    vi.stubGlobal('window', {}); // navigateur sans écran « installé »
    let page: string;
    try {
      page = html(Settings, {});
    } finally {
      vi.unstubAllGlobals();
    }
    expect(page).toContain('Partager l’application aux parents');
    expect(page.indexOf('>Application<')).toBeLessThan(page.indexOf('Partager l’application aux parents'));
  });

  it('résultats : mes nageurs par défaut quand on en suit, ou tout le club', () => {
    setData({
      swimmers: [lina, arthur],
      meets: [meet('m1', '2025-10-11'), meet('m2', '2025-11-15')],
      swims: [swim('lina', 'm1', '2025-10-11'), swim('arthur', 'm2', '2025-11-15')],
      settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
    });
    const mine = html(ResultsScreen, {});
    expect(mine).toContain('Compétitions de Lina');
    expect(mine).not.toContain('Résultats du club');
    // Les compétitions des autres nageurs du club : dans « Tout le club », pas en double
    expect(mine).not.toContain('Autres compétitions du club');
    localStorage.setItem('esn-resultats-vue', 'club');
    const club = html(ResultsScreen, {});
    expect(club).toContain('Tout le club');
    expect(club).toContain('Résultats du club');
    expect(club).toContain('Meeting m1');
    expect(club).toContain('Meeting m2');
  });

  it('à venir : dans « Mes nageurs », seulement les compétitions du nageur choisi', () => {
    // m3 : le club y va (Arthur inscrit), pas Lina ; m4 : Lina inscrite ailleurs le même week-end
    setData({
      swimmers: [lina, arthur],
      meets: [meet('m3', '2099-12-12'), meet('m4', '2099-12-12')],
      swims: [swim('arthur', 'm3', '2099-12-12', { timeCs: undefined }), swim('lina', 'm4', '2099-12-12', { timeCs: undefined })],
      settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
    });
    localStorage.setItem('esn-agenda-scope', 'club');
    const club = html(AgendaScreen, {});
    expect(club).toContain('Meeting m3');
    expect(club).toContain('Meeting m4');
    localStorage.setItem('esn-agenda-scope', 'mine');
    const mine = html(AgendaScreen, {});
    expect(mine).toContain('Meeting m4');
    expect(mine).not.toContain('Meeting m3');
    // Rien au programme : la phrase le dit et renvoie à « Tout le club »
    setData({
      swimmers: [lina, arthur],
      meets: [meet('m3', '2099-12-12')],
      swims: [swim('arthur', 'm3', '2099-12-12', { timeCs: undefined })],
      settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
    });
    const none = html(AgendaScreen, {});
    expect(none).not.toContain('Meeting m3');
    expect(none).toContain('Aucune compétition au programme de Lina');
  });

  it('en cours : la compétition commencée a sa propre section, au-dessus de « Compétitions à venir »', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 11, 12, 9, 2));
    try {
      const m5 = { ...meet('m5', '2099-12-12'), endDate: '2099-12-13' };
      setData({
        swimmers: [lina],
        meets: [m5, meet('m6', '2099-12-20')],
        swims: [swim('lina', 'm5', '2099-12-12', { timeCs: undefined }), swim('lina', 'm6', '2099-12-20', { timeCs: undefined })],
        settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
      });
      localStorage.setItem('esn-agenda-scope', 'mine');
      const page = html(AgendaScreen, {});
      const at = (t: string) => page.indexOf(t);
      expect(at('En cours')).toBeGreaterThan(-1);
      expect(at('En cours')).toBeLessThan(at('Meeting m5'));
      expect(at('Meeting m5')).toBeLessThan(at('Compétitions à venir'));
      // Entre les deux, le calendrier du mois cite aussi m6 : « En cours » ne l'a pas, « À venir » l'a
      const calendar = at('Calendrier de Lina');
      expect(page.slice(at('En cours'), calendar)).not.toContain('Meeting m6');
      expect(calendar).toBeLessThan(at('Compétitions à venir'));
      expect(page.slice(at('Compétitions à venir'))).toContain('Meeting m6');
      expect(page).toContain('Jour 1 sur 2');
      // Plus rien après : « aucune autre », la compétition en cours reste affichée
      setData({
        swimmers: [lina],
        meets: [m5],
        swims: [swim('lina', 'm5', '2099-12-12', { timeCs: undefined })],
        settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
      });
      const only = html(AgendaScreen, {});
      expect(only).toContain('Meeting m5');
      expect(only).toContain('Aucune autre compétition au programme de Lina');
    } finally {
      vi.useRealTimers();
    }
  });

  it('bord de bassin : ordre de passage du club, à l’appel puis ensuite, courses terminées', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 11, 12, 9, 50));
    try {
      const m = { ...meet('m7', '2099-12-12'), endDate: '2099-12-13' };
      const planned = { timeCs: undefined, heat: 3, lane: 4 };
      setData({
        swimmers: [lina, arthur, zoe],
        meets: [m],
        swims: [
          swim('lina', 'm7', '2099-12-12', { ...planned, eventNo: 8, startTime: '10:00' }),
          swim('arthur', 'm7', '2099-12-12', { ...planned, eventNo: 12, startTime: '10:40' }),
          swim('zoe', 'm7', '2099-12-12', { eventNo: 2, startTime: '09:10', timeCs: 4500 }),
          swim('lina', 'm7', '2099-12-13', { ...planned, eventNo: 30, startTime: '09:30' }),
          // Séries nagées, finale publiée le soir
          swim('zoe', 'm7', '2099-12-12', { eventNo: 4, round: 'HEAT', startTime: '09:20', timeCs: 6900, place: 5 }),
          swim('zoe', 'm7', '2099-12-12', { eventNo: 104, round: 'FINAL', startTime: '17:05', timeCs: undefined, heat: 1, lane: 3 }),
        ],
        settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
      });
      // Accès depuis la page de la compétition en cours
      expect(html(MeetDetail, { id: 'm7' })).toContain('Bord de bassin');
      const page = html(Poolside, { id: 'm7' });
      const at = (t: string) => page.indexOf(t);
      expect(at('À l’appel · 1')).toBeGreaterThan(-1);
      expect(at('À l’appel · 1')).toBeLessThan(at('Ensuite · 2'));
      expect(at('Ensuite · 2')).toBeLessThan(at('Terminé · 2'));
      expect(page).toContain('S3');
      expect(page).toContain('L4');
      expect(page).toContain('45.00');
      expect(page).toContain('Qualifiée : finale · ≈ 17:05 · S1 · L3');
      // Deux jours : le choix du jour ; aujourd'hui par défaut (la course de dimanche n'est pas listée)
      expect(page).toContain('dim. 13/12');
      expect(page).not.toContain('Ép. 30');
    } finally {
      vi.useRealTimers();
    }
  });

  it('relais : meilleures équipes d’après les records perso en 50 m (bassin de la compétition)', () => {
    const girls = ['lina', 'zoe', 'lea', 'ines', 'lou'].map((id, i) => swimmer(id, id.charAt(0).toUpperCase() + id.slice(1), { gender: 'F', color: i }));
    setData({
      swimmers: girls,
      meets: [meet('m8', '2099-12-12')],
      swims: [
        ...girls.map((g, i) => swim(g.id, 'old', '2099-05-30', { distance: 50, stroke: 'FREE', timeCs: 3100 + i * 100 })),
        // Bassin de 50 m : pas pris pour un relais en 25 m
        swim('lou', 'old', '2099-05-30', { distance: 50, stroke: 'FREE', course: 'LCM', timeCs: 2900 }),
        ...girls.map((g) => swim(g.id, 'm8', '2099-12-12', { timeCs: undefined })),
      ],
      settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
    });
    const page = html(Relays, { id: 'm8' });
    expect(page).toContain('Équipe A');
    expect(page).not.toContain('Équipe B'); // 5 nageuses : une seule équipe complète
    expect(page).toContain('2:10.00'); // 31.00 + 32.00 + 33.00 + 34.00
    expect(page).not.toContain('Lou EXEMPLE');
  });

  it('records et classements du club : dans Résultats ; la page Meilleurs temps reste celle du nageur', () => {
    setData({ swimmers: [lina], meets: [meet('m1', '2025-10-11')], swims: [swim('lina', 'm1', '2025-10-11')], settings: { selectedSwimmerId: 'lina' } as AppData['settings'] });
    const results = html(ResultsScreen, {});
    expect(results).toContain('Records du club');
    expect(results).toContain('Classements du club');
    // Ancienne préférence « Tout le club » de l'onglet Records : sans effet sur les meilleurs temps
    localStorage.setItem('esn-records-vue', 'club');
    const bests = html(Records, {});
    expect(bests).toContain('Meilleurs temps</');
    expect(bests).not.toContain('Classements du club');
  });

  it('accueil : rappels, prochaine compétition avec le programme de chacun, derniers résultats, mes nageurs', () => {
    const hugo = swimmer('hugo', 'Hugo', { relation: 'child', birthYear: 2015 });
    setData({
      swimmers: [lina, hugo, arthur],
      meets: [meet('m1', '2025-10-11'), meet('m9', '2099-12-12')],
      swims: [
        swim('lina', 'm1', '2025-10-11', { place: 2 }),
        swim('hugo', 'm1', '2025-10-11', { distance: 50 }),
        swim('lina', 'm9', '2099-12-12', { timeCs: undefined, startTime: '09:37' }),
        swim('hugo', 'm9', '2099-12-12', { timeCs: undefined, startTime: '09:58', distance: 50 }),
        swim('arthur', 'm1', '2025-10-11'),
      ],
      settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
    });
    const page = html(Today, {});
    const at = (t: string) => page.indexOf(t);
    expect(page).toContain('Hugo et Lina');
    // Une seule carte pour la compétition, avec le programme de chacun
    expect(page.split('Meeting m9').length - 1).toBe(1);
    expect(page).toContain('09:37');
    expect(page).toContain('09:58');
    // Frère et sœur à la même compétition passée : une carte
    expect(at('Derniers résultats')).toBeGreaterThan(at('Prochaine compétition'));
    expect(page.split('tl-title">Meeting m1<').length - 1).toBe(1);
    expect(page).toContain('Voir le récap complet');
    expect(at('Mes nageurs')).toBeGreaterThan(at('Derniers résultats'));
    // Arthur n'est pas suivi
    expect(page).not.toContain('Arthur');
    // Carte « L'application est réorganisée » : plus affichée une fois lue
    localStorage.setItem('esn-vu-nouveaux-onglets', '1');
    expect(html(Today, {})).not.toContain('L’application est réorganisée');
  });

  it('accueil sans nageur suivi : choisir les nageurs', () => {
    setData({ swimmers: [arthur, zoe], meets: [], swims: [], settings: {} as AppData['settings'] });
    const page = html(Today, {});
    expect(page).toContain('Quels nageurs suivre ?');
  });

  it('club : infos, horaires, nageurs de l’ESN (page à part) et contact, sans compétitions', () => {
    setData({ swimmers: [lina, arthur], meets: [], swims: [], settings: { selectedSwimmerId: 'lina' } as AppData['settings'] });
    const page = html(ClubHome, {});
    expect(page).toContain('Rechercher un nageur');
    expect(page).toContain('Contact et accès');
    expect(page).not.toContain('Prochaine compétition');
  });

  it('fiche d’un nageur : chaque information une seule fois', () => {
    setData({
      swimmers: [lina],
      meets: [meet('m1', '2025-10-11'), meet('m2', '2025-11-15')],
      swims: [swim('lina', 'm1', '2025-10-11', { place: 2 }), swim('lina', 'm2', '2025-11-15', { distance: 50, timeCs: 3900 })],
      settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
    });
    const page = html(SwimmerProfile, { id: 'lina' });
    expect(page).toContain('Dernière compétition');
    // Meilleurs temps complets : onglet Records ; derniers records : dans la dernière compétition ;
    // médailles et classement belge : chiffres clés de la fiche
    for (const doublon of ['Derniers records', 'Meilleurs temps', 'Classements nationaux', 'Médailles', 'Records du club'])
      expect(page).not.toContain(`section-title">${doublon}<`);
    expect(page).toContain('pcard-kpi-label">Médailles<');
  });

  it('historique : le chiffre clé « Médailles » ouvre les courses médaillées', () => {
    setData({
      swimmers: [lina],
      meets: [meet('m1', '2025-10-11'), meet('m2', '2025-11-15')],
      swims: [swim('lina', 'm1', '2025-10-11', { place: 2 }), swim('lina', 'm2', '2025-11-15', { place: 7, distance: 50, timeCs: 3900 })],
      settings: { selectedSwimmerId: 'lina' } as AppData['settings'],
    });
    const all = html(SwimmerHistory, { id: 'lina' });
    expect(all).toContain('2 courses');
    h.query = 'filtre=medailles';
    const medals = html(SwimmerHistory, { id: 'lina' });
    expect(medals).toContain('Médailles');
    expect(medals).toContain('1 courses');
    expect(medals).not.toContain('50\u00a0m Libre');
  });
});
