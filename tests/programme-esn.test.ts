import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MeetEvent } from '../src/lib/lenex';
import type { Swim, Swimmer } from '../src/store/types';
import { programDayStart, programFocus, programSessions, programTime, programWindow } from '../src/lib/meetOverview';

/*
 * Programme d'une compétition : seulement les épreuves où nage l'ESN (et celle en cours), l'heure de chaque
 * épreuve, et pour chaque nageur sa série, sa ligne et l'heure de sa série. Noms et temps fictifs.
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

const { ProgramSwims } = await import('../src/components/MeetOverview');

const ev = (no: number, extra: Partial<MeetEvent> = {}): MeetEvent => ({
  no,
  gender: 'F',
  distance: 50,
  stroke: 'BACK',
  relay: 1,
  round: 'TIM',
  date: '2026-12-13',
  session: 1,
  sessionTime: '09:00',
  ...extra,
});

describe('programme : séances et filtre des épreuves de l’ESN', () => {
  const events = [
    ev(27, { time: '09:06' }),
    ev(28, { time: '09:47' }),
    ev(29),
    ev(30, { date: '2026-12-13', session: 2, sessionTime: '14:00', time: '14:00' }),
    ev(31, { session: 2, sessionTime: '14:00', time: '14:20' }),
  ];

  it('sans filtre : toutes les épreuves, par séance', () => {
    const s = programSessions(events);
    expect(s.map((x) => [x.time, x.events.map((e) => e.no), x.total])).toEqual([
      ['09:00', [27, 28, 29], 3],
      ['14:00', [30, 31], 2],
    ]);
  });

  it('épreuves de l’ESN seulement : une séance sans épreuve retenue disparaît, le total de la séance reste connu', () => {
    const esn = new Set([28]);
    const s = programSessions(events, (e) => esn.has(e.no!));
    expect(s).toHaveLength(1);
    expect(s[0].events.map((e) => e.no)).toEqual([28]);
    expect(s[0].kept).toBe(1);
    expect(s[0].total).toBe(3);
    expect(s[0].first.no).toBe(27);
  });

  it('heure de chaque épreuve : recalée le jour même, sinon celle du programme ; heure de séance pour la première seulement', () => {
    const [s1] = programSessions(events);
    expect(programTime(events[1], s1)).toBe('09:47');
    expect(programTime(events[1], s1, '09:58')).toBe('09:58');
    // Pas d'heure propre : rien (sauf la première épreuve, qui commence avec la séance)
    expect(programTime(events[2], s1)).toBeUndefined();
    expect(programTime(ev(1), { time: '09:00', first: ev(1) })).toBeUndefined();
    const first = ev(1);
    expect(programTime(first, { time: '09:00', first })).toBe('09:00');
    // Fichier LENEX : l'épreuve sans heure porte celle de la séance, affichée pour la première seulement
    const a = ev(1, { time: '09:00' });
    const b = ev(2, { time: '09:00' });
    expect(programTime(a, { time: '09:00', first: a })).toBe('09:00');
    expect(programTime(b, { time: '09:00', first: a })).toBeUndefined();
  });
});

describe('programme : centré sur l’épreuve en cours', () => {
  const list = Array.from({ length: 20 }, (_, i) => ev(i + 1));
  const done = (upTo: number) => (e: MeetEvent) => e.no! <= upTo;

  it('épreuve en cours : les deux dernières classées avant elle, elle, puis les trois suivantes', () => {
    const focus = programFocus(list, { current: list[9], done: done(9), live: true });
    expect(focus).toBe(9);
    const w = programWindow(list.length, focus);
    expect(list.slice(w.from, w.to).map((e) => e.no)).toEqual([8, 9, 10, 11, 12, 13]);
  });

  it('sans épreuve en cours connue : celle qui suit la dernière nagée', () => {
    expect(programFocus(list, { done: done(4), live: true })).toBe(4);
    // Rien de nagé (compétition à venir) : le début du programme, toujours six épreuves
    const f = programFocus(list, { done: () => false, live: false });
    expect(f).toBe(0);
    expect(programWindow(list.length, f)).toEqual({ from: 0, to: 6 });
    expect(programWindow(list.length, 1)).toEqual({ from: 0, to: 6 });
  });

  it('tout est nagé : les dernières pendant la compétition, le début une fois terminée', () => {
    expect(programFocus(list, { done: () => true, live: true })).toBe(19);
    expect(programWindow(list.length, 19)).toEqual({ from: 17, to: 20 });
    expect(programFocus(list, { done: () => true, live: false })).toBe(0);
  });

  it('revoir les épreuves précédentes (par cinq) et la suite du programme', () => {
    expect(programWindow(list.length, 9, { earlier: 5 })).toEqual({ from: 2, to: 13 });
    expect(programWindow(list.length, 9, { earlier: 10 })).toEqual({ from: 0, to: 13 });
    expect(programWindow(list.length, 9, { rest: true })).toEqual({ from: 7, to: 20 });
  });

  it('le lendemain : les épreuves du jour d’abord, celles de samedi repliées', () => {
    // Samedi 12 : n° 1 à 10 ; dimanche 13 : n° 11 à 20
    const days = list.map((e) => ({ ...e, date: e.no! <= 10 ? '2026-12-12' : '2026-12-13' }));
    // Dimanche matin, rien de nagé ce jour : la première épreuve du jour, sans les dernières de samedi
    const f = programFocus(days, { done: (e) => e.date! < '2026-12-13', live: true });
    expect(f).toBe(10);
    const dayStart = programDayStart(days, f, '2026-12-13');
    expect(dayStart).toBe(10);
    expect(programWindow(days.length, f, { dayStart })).toEqual({ from: 10, to: 16 });
    // Plus tard dans la journée : les deux dernières classées, par cinq ensuite, sans repasser sur samedi
    expect(programWindow(days.length, 15, { dayStart })).toEqual({ from: 13, to: 19 });
    expect(programWindow(days.length, 15, { dayStart, earlier: 5 })).toEqual({ from: 10, to: 19 });
    // Samedi soir (programme de dimanche pas commencé) : les derniers résultats de samedi restent visibles
    expect(programDayStart(days, f, '2026-12-12')).toBeUndefined();
    // Compétition d'un jour, ou premier jour : rien à replier
    expect(programDayStart(list, 4, '2026-12-13')).toBeUndefined();
    expect(programDayStart(days, 3, '2026-12-12')).toBeUndefined();
  });

  it('séances : seule la partie affichée, le compte des épreuves de l’ESN reste celui de la séance', () => {
    const events = [ev(1), ev(2), ev(3), ev(4, { session: 2, sessionTime: '14:00' }), ev(5, { session: 2, sessionTime: '14:00' })];
    const esn = new Set([2, 3, 5]);
    const shown = new Set([3, 5]);
    const s = programSessions(events, (e) => esn.has(e.no!), (e) => shown.has(e.no!));
    expect(s.map((x) => [x.events.map((e) => e.no), x.kept, x.total])).toEqual([
      [[3], 2, 3],
      [[5], 1, 2],
    ]);
  });
});

describe('programme : une ligne par nageur de l’ESN', () => {
  const swimmer = (id: string, firstName: string) =>
    ({ id, firstName, lastName: 'EXEMPLE', gender: 'F', birthYear: 2014, color: 0, relation: 'followed', favorite: false, member: true, createdAt: 0 }) as Swimmer;
  const names = new Map([swimmer('a', 'Alice'), swimmer('b', 'Berthe'), swimmer('c', 'Chloé'), swimmer('d', 'Diane'), swimmer('e', 'Elsa')].map((w) => [w.id, w]));
  let n = 0;
  const swim = (swimmerId: string, extra: Partial<Swim>) =>
    ({ id: `s${++n}`, swimmerId, meetId: 'm', date: '2026-12-13', distance: 50, stroke: 'BACK', course: 'SCM', context: 'competition', status: 'OK', round: 'TIM', eventNo: 28, source: 'live', createdAt: n, updatedAt: n, ...extra }) as Swim;
  const html = (swims: Swim[], pbs = new Map<string, { isPB: boolean }>()) =>
    renderToStaticMarkup(createElement(ProgramSwims, { swims, round: 'TIM', names, pbs }));

  it('avant la course : série, ligne et heure de passage de sa série, pour chaque nageur (pas de « +N »)', () => {
    const out = html([
      swim('a', { heat: 5, lane: 3, startTime: '09:52' }),
      swim('b', { heat: 6, lane: 2, startTime: '09:54' }),
      swim('c', { heat: 6, lane: 5, startTime: '09:54' }),
      swim('d', { heat: 7, lane: 4, startTime: '09:56' }),
      swim('e', { entryCs: 4210 }),
    ]);
    expect(out.match(/class="program-swim"/g)).toHaveLength(5);
    expect(out).not.toContain('program-more');
    expect(out).toContain('Alice E.');
    expect(out).toContain('série 5 · ligne 3');
    expect(out).toContain('09:52');
    expect(out).toContain('aria-label="vers 09:56"');
    // Série pas encore publiée : son temps d'engagement, colonne d'heure vide (alignement)
    expect(out).toContain('engagement 42.10');
    expect(out).not.toContain('program-place');
  });

  it('après la course : place aux couleurs du podium, PB, temps ; forfait ; plus de série ni d’heure', () => {
    const ok = swim('a', { heat: 5, lane: 3, startTime: '09:52', timeCs: 3512, place: 1 });
    const out = html([ok, swim('b', { heat: 6, lane: 2, timeCs: 3790, place: 8 }), swim('c', { heat: 6, status: 'DNS' })], new Map([[ok.id, { isPB: true }]]));
    expect(out).toContain('place-pill place-1');
    expect(out).toContain('1re');
    expect(out).toContain('8e');
    expect(out).toContain('35.12');
    expect(out).toContain('badge pb');
    expect(out).toContain('forfait');
    expect(out).not.toContain('série');
    expect(out).not.toContain('program-at');
  });

  it('nos nageurs (enfant, nageur suivi) ressortent : ligne marquée, cœur ; les autres non', () => {
    const mine = new Map(names);
    mine.set('a', { ...names.get('a')!, relation: 'child' });
    mine.set('c', { ...names.get('c')!, favorite: true });
    const out = renderToStaticMarkup(
      createElement(ProgramSwims, { swims: [swim('a', { heat: 5 }), swim('b', { heat: 6 }), swim('c', { heat: 6 })], round: 'TIM', names: mine, pbs: new Map() }),
    );
    expect(out.match(/class="program-swim fav"/g)).toHaveLength(2);
    expect(out.match(/class="program-swim"/g)).toHaveLength(1);
    expect(out.match(/program-fav/g)).toHaveLength(2);
    expect(out).toContain('Suivi : </span>Alice E.');
    // Nageur choisi dans « Mon espace » (ni enfant ni suivi) : mis en avant aussi
    const chosen = renderToStaticMarkup(createElement(ProgramSwims, { swims: [swim('b', { heat: 6 }), swim('d', { heat: 7 })], round: 'TIM', names, pbs: new Map(), mine: new Set(['d']) }));
    expect(chosen.match(/class="program-swim fav"/g)).toHaveLength(1);
    expect(chosen).toContain('Suivi : </span>Diane E.');
  });
});
