import { describe, expect, it } from 'vitest';
import { ageRanking, overallRanking, type SheetRow } from '../src/lib/heatSheet';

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
