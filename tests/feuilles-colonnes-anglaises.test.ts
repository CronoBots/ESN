import { describe, expect, it } from 'vitest';
import { overallRanking, parseResultSheet } from '../src/lib/heatSheet';

/*
 * Listes de résultats de Splash Meet Manager à colonnes anglaises (championnats francophones) : temps
 * d'engagement avant le temps réalisé, nationalité après le club, rang ou « disq. » collés au nom, année
 * collée au prénom, motifs de disqualification, suite d'une catégorie sur la page suivante, relais.
 * Noms, clubs et temps fictifs.
 */

const rows = (t: string) => parseResultSheet(t).results.map((g) => [g.category, g.rows.map((r) => [r.place ?? r.status, r.name, r.yy, r.club, r.timeCs, r.entryCs, r.points])]);

describe('liste résultats à colonnes anglaises', () => {
  it('« QU PL NAME … I-TIM S-TIME WA » : le temps réalisé, pas l’engagement ; le club sans la nationalité', () => {
    const t = [
      'Championnats fictifs 25m',
      'Epreuve 17   Filles, 100m Papillon   10 ans',
      '15/11/2026   Liste résultats',
      'Points: AQUA 2026',
      'QU PL NAME   YB   CLUB   COUNTRY   I-TIM   S-TIME   WA   50m   100m',
      '1. FICTIF, Hugo   16   CLUBA   BEL   1:39.41   1:18.04   308   36.53   41.51',
      '2. EXEMPLE, Léa   16   CLUBB BEL   NT   1:20.10   290   37.00   43.10',
    ].join('\n');
    expect(rows(t)).toEqual([
      [
        undefined,
        [
          [1, 'FICTIF, Hugo', '16', 'CLUBA', 7804, 9941, 308],
          [2, 'EXEMPLE, Léa', '16', 'CLUBB', 8010, undefined, 290],
        ],
      ],
    ]);
  });

  it('« Q PLNAME » : rang et disqualification collés au nom, année collée au prénom, motif de disqualification', () => {
    const t = [
      'Epreuve 23   Filles, 200m Brasse   13 - 14 ans',
      'Q   PLNAME   YB   CLUB   COUNTR   I-TIME   S-TIME   WA   50m   100m   150m   200m',
      '13 ans',
      '1.FICTIF-EXEMPLE, Zoé 13   CLUBA   BEL   2:49.22   2:45.72   38.39   41.88   42.77   42.68',
      '2.EXEMPLE, Ana   13   CLUBB   BEL   3:01.13   2:52.94   40.00   43.00   45.00   44.94',
      'disq.MARTIN, Lou13   CLUBC   BEL   2:54.97',
      'SW 4.4 - Départ anticipé',
      'disq.PETIT, Inès13   CLUBA BEL   2:44.36   2:44.04   37.11   41.39   47.84   37.70',
      'SW 7.6 - A l’arrivée ou au virage n’a pas touché le mur des 2 mains simultanément ou mains',
      'superposées.',
      '14 ans',
      '1. ROBERT, Eva   12   CLUBB   BEL   2:40.00   2:38.50   40.00   41.00   39.00   38.50',
    ].join('\n');
    expect(rows(t)).toEqual([
      [
        '13 ans',
        [
          [1, 'FICTIF-EXEMPLE, Zoé', '13', 'CLUBA', 16572, 16922, undefined],
          [2, 'EXEMPLE, Ana', '13', 'CLUBB', 17294, 18113, undefined],
          ['DSQ', 'MARTIN, Lou', '13', 'CLUBC', undefined, 17497, undefined],
          ['DSQ', 'PETIT, Inès', '13', 'CLUBA', undefined, 16436, undefined],
        ],
      ],
      ['14 ans', [[1, 'ROBERT, Eva', '12', 'CLUBB', 15850, 16000, undefined]]],
    ]);
  });

  it('catégorie coupée par un saut de page : la suite reste dans la même catégorie', () => {
    const t = [
      'Epreuve 27   Filles, 400m Libre   13 - 14 ans',
      'Q   PL NAME   YB   CLUB   COUN   I-TIME   S-TIME   WA',
      '13 ans',
      '1. FICTIF, Zoé13   CLUBA   BEL   5:16.95   5:20.50   370',
      '50m:   34.63   34.63   150m:   250m:   350m:',
      'Splash Meet Manager, 11.00000   Registered to Club fictif   15/11/2026 17:51 - Page 1',
      '\f',
      'Championnats fictifs 25m',
      'Bastogne, 15 - 16/11/2026',
      'Epreuve 27, Filles, 400m Libre, 13 ans',
      'Q   PL NAME   YB   CLUB   COUN   I-TIME   S-TIME   WA',
      '2. EXEMPLE, Ana13   CLUBB   BEL   5:30.51   5:37.94   316',
      '14 ans',
      '1. ROBERT, Eva12   CLUBB   BEL   5:15.76   5:18.49   377',
    ].join('\n');
    const res = parseResultSheet(t).results;
    expect(res.map((g) => [g.category, g.rows.map((r) => r.place)])).toEqual([
      ['13 ans', [1, 2]],
      ['14 ans', [1]],
    ]);
    // Général : toutes catégories, au temps
    expect(overallRanking(res).map((r) => [r.overall, r.name, r.category])).toEqual([
      [1, 'ROBERT, Eva', '14 ans'],
      [2, 'FICTIF, Zoé', '13 ans'],
      [3, 'EXEMPLE, Ana', '13 ans'],
    ]);
  });

  it('relais : une ligne par équipe, les relayeurs en dessous ignorés', () => {
    const t = [
      'Epreuve 31   Filles, 4 x 100m 4 nages   13 - 14 ans',
      '15/11/2026   Liste résultats',
      'Q   PL   YB   CLUB   COUN   I-TIME   S-TIME   WA',
      '1. CLUBA 1   CLUBA BEL   4:47.19   4:53.19   424',
      'FICTIF, Zoé   11   36.66   1:16.97   EXEMPLE, Ana   12   32.99   1:10.81',
      '2. CLUBB   CLUBB   BEL   4:55.78   4:57.00   408',
      'MARTIN, Lou   11   36.56   1:16.29   PETIT, Inès   12   30.92   1:10.39',
      'disq. CLUBC   CLUBC   BEL   5:01.00',
    ].join('\n');
    expect(rows(t)).toEqual([
      [
        undefined,
        [
          [1, 'CLUBA 1', undefined, 'CLUBA', 29319, 28719, 424],
          [2, 'CLUBB', undefined, 'CLUBB', 29700, 29578, 408],
          ['DSQ', 'CLUBC', undefined, 'CLUBC', undefined, 30100, undefined],
        ],
      ],
    ]);
  });
});
