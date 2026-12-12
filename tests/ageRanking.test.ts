import { describe, expect, it } from 'vitest';
import { ageRanking, eventAgeGroup, overallRanking, parseResultSheet, type SheetRow } from '../src/lib/heatSheet';

const row = (name: string, yy: string | undefined, timeCs: number | undefined, status: SheetRow['status'] = 'OK'): SheetRow => ({ status, name, yy, club: 'Esn', timeCs });

describe('classement par âge calculé (organisateur : un seul classement tous âges)', () => {
  const rows = [
    row('A, Lou', '13', 4434),
    row('B, Ana', '15', 4436),
    row('C, Zoé', '15', 4448),
    row('D, Mia', '13', 4504),
    row('E, Léa', '15', 4448),
    row('F, Eva', '11', 4513),
    row('G, Ines', '15', undefined, 'DSQ'),
  ];

  it('groupes par année de naissance, les plus jeunes d’abord, places au temps avec ex æquo', () => {
    const g = ageRanking(rows, 2026);
    expect(g.map((x) => [x.category, x.born, x.rows.length])).toEqual([
      ['11 ans', 2015, 4],
      ['13 ans', 2013, 2],
      ['15 ans', 2011, 1],
    ]);
    expect(g[0].rows.map((r) => [r.name, r.place])).toEqual([
      ['B, Ana', 1],
      ['C, Zoé', 2],
      ['E, Léa', 2],
      ['G, Ines', undefined],
    ]);
    expect(g[1].rows.map((r) => r.place)).toEqual([1, 2]);
  });

  it('classement officiel tous âges inchangé, avec la place parmi son âge', () => {
    const o = overallRanking(ageRanking(rows, 2026));
    expect(o.map((r) => [r.name, r.overall, r.category, r.place])).toEqual([
      ['A, Lou', 1, '13 ans', 1],
      ['B, Ana', 2, '11 ans', 1],
      ['C, Zoé', 3, '11 ans', 2],
      ['E, Léa', 3, '11 ans', 2],
      ['D, Mia', 5, '13 ans', 2],
      ['F, Eva', 6, '15 ans', 1],
      ['G, Ines', undefined, '11 ans', undefined],
    ]);
  });

  it('rien à calculer : une seule année, ou des relais sans année', () => {
    expect(ageRanking([row('A, Lou', '13', 4434), row('D, Mia', '13', 4504)], 2026)).toEqual([]);
    expect(ageRanking([row('ESN 1', undefined, 30000), row('ESN 2', undefined, 31000)], 2026)).toEqual([]);
  });
});

describe('catégorie officielle de plusieurs années : pas de podium par année', () => {
  const two = [row('A, Lou', '14', 4434), row('B, Ana', '15', 4436), row('C, Zoé', '14', 4448), row('D, Mia', '15', 4504)];

  it('« 11 - 12 ans » : nées en 2014 et en 2015 se disputent le même podium', () => {
    expect(ageRanking(two, 2026, '11 - 12 ans')).toEqual([]);
    expect(ageRanking(two, 2026, 'Benjamines')).toEqual([]);
  });

  it('tranche inconnue et deux années seulement : pas de découpage ; tous âges déclaré : découpage', () => {
    expect(ageRanking(two, 2026)).toEqual([]);
    expect(ageRanking(two, 2026, 'Tous âges').map((g) => g.born)).toEqual([2015, 2014]);
    expect(ageRanking(two, 2026, 'Open')).toHaveLength(2);
  });
});

describe('tranche d’âge écrite dans le titre de l’épreuve', () => {
  it('colonne après le nom de l’épreuve, ou après une virgule', () => {
    expect(eventAgeGroup('Epreuve 21   Garçons, 400m Libre   13 - 14 ans')).toBe('13 - 14 ans');
    expect(eventAgeGroup('Epreuve 27, Filles, 400m Libre, 13 ans')).toBe('13 ans');
    expect(eventAgeGroup('Epreuve 7   Filles, 400m Libre   2014 - 2015')).toBe('2014 - 2015');
    expect(eventAgeGroup('Epreuve 7   Filles, 400m Libre')).toBeUndefined();
    expect(eventAgeGroup('Epreuve 7   Filles, 400m Libre   12/12/2026 - 10:30')).toBeUndefined();
    expect(eventAgeGroup('Epreuve 1 10-01-26 - 09:30 Dames, 50m Dos')).toBeUndefined();
  });

  it('un seul classement sans catégorie imprimée prend celle du titre', () => {
    const t = [
      'Epreuve 7   Filles, 400m Libre   11 - 12 ans',
      'Rang   Nom   AN   Club   Temps',
      '1.   PETIT, Inès   14   TAN   5:48.10',
      '2.   EXEMPLE, Ana   15   CLUBB   6:04.72',
      '3.   MARTIN, Lou   14   ENW   6:10.00',
    ].join('\n');
    const r = parseResultSheet(t).results;
    expect(r).toHaveLength(1);
    expect(r[0].category).toBe('11 - 12 ans');
    expect(ageRanking(r[0].rows, 2026, r[0].category)).toEqual([]);
  });
});
