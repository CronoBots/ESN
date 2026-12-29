import { describe, expect, it } from 'vitest';
import { overallRanking, parseResultSheet, splitLine, splitsOf } from '../src/lib/heatSheet';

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
        '10 ans', // catégorie du titre de l’épreuve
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
        '13 - 14 ans',
        [
          [1, 'CLUBA 1', undefined, 'CLUBA', 29319, 28719, 424],
          [2, 'CLUBB', undefined, 'CLUBB', 29700, 29578, 408],
          ['DSQ', 'CLUBC', undefined, 'CLUBC', undefined, 30100, undefined],
        ],
      ],
    ]);
  });

  it('passages au tour (somme = temps final), plusieurs dans une colonne ; disqualifié : temps nagé et motif sur deux lignes', () => {
    const t = [
      'Epreuve 23   Filles, 200m Brasse   13 - 14 ans',
      'Q   PLNAME   YB   CLUB   COUNTR   I-TIME   S-TIME   WA   50m   100m   150m   200m',
      '13 ans',
      '1. FICTIF, Zoé   13   CLUBA   BEL   2:49.22   2:45.72   38.39   41.88   42.77   42.68',
      '2. EXEMPLE, Ana   13   CLUBB   BEL   NT   2:52.94   312   40.00   43.00 45.00   44.94',
      'disq.MARTIN, Lou   13   CLUBC   BEL   2:50.00   2:44.04   37.11   41.39   47.84   37.70',
      'SW 7.6 - /A l’arrivée ou au virage n’a pas touché le mur des 2 mains simultanément ou mains',
      'superposées.',
      'disq.PETIT, Inès   13   CLUBA   BEL   3:01.09   39.83   46.43',
      'SW 10.2 - N’a pas couvert la totalité de la distance de l’épreuve',
    ].join('\n');
    const [zoe, ana, lou, ines] = parseResultSheet(t).results[0].rows;
    expect(zoe).toMatchObject({ timeCs: 16572, splits: [3839, 8027, 12304], splitStep: 50 });
    expect(ana).toMatchObject({ timeCs: 17294, points: 312, splits: [4000, 8300, 12800] });
    expect(lou).toMatchObject({ status: 'DSQ', timeCs: undefined, swumCs: 16404, entryCs: 17000 });
    expect(lou.reason).toBe('A l’arrivée ou au virage n’a pas touché le mur des 2 mains simultanément ou mains superposées.');
    // Course non terminée : le passage n'est pas pris pour son temps
    expect(ines).toMatchObject({ status: 'DSQ', reason: 'N’a pas couvert la totalité de la distance de l’épreuve' });
    expect(ines.swumCs).toBeUndefined();
    expect(splitLine(zoe)).toBe('par 50\u00a0m : 38.39\u00a0· 41.88\u00a0· 42.77\u00a0· 42.68');
  });

  it('longues distances : passages sur des lignes à part, relevés aux 100 m', () => {
    const t = [
      'Epreuve 21   Garçons, 400m Libre   13 - 14 ans',
      'Q   PL NAME   YB   CLUB   COUN   I-TIME   S-TIME   WA',
      '13 ans',
      '1. FICTIF, Hugo   13   CLUBA   BEL   5:30.00   5:20.50   370',
      '50m:   34.63   34.63   150m:   250m:   350m:',
      '100m:   1:12.96   38.33   200m:   2:32.71   300m:   3:56.00   400m:   5:20.50',
      '2. EXEMPLE, Léo   13   CLUBB   BEL   5:40.00   5:35.00   330',
      '100m:   1:20.00   1:20.00   200m:   2:45.00   300m:   4:10.00   400m:   5:35.00',
    ].join('\n');
    const [hugo, leo] = parseResultSheet(t).results[0].rows;
    expect(hugo).toMatchObject({ splits: [3463, 7296, undefined, 15271, undefined, 23600], splitStep: 50 });
    expect(leo).toMatchObject({ splits: [8000, 16500, 25000], splitStep: 100 });
    expect(splitLine(hugo)).toBe('50\u00a0m 34.63\u00a0· 100\u00a0m 1:12.96\u00a0· 200\u00a0m 2:32.71\u00a0· 300\u00a0m 3:56.00');
    expect(splitLine(leo)).toBe('par 100\u00a0m : 1:20.00\u00a0· 1:25.00\u00a0· 1:25.00\u00a0· 1:25.00');
    // Fin de course sans passages (200 m) : temps cumulés, l'arrivée n'est pas donnée pour un 50 m
    const lea = { status: 'OK' as const, name: 'X', timeCs: 16871, splits: [3830, 8243], splitStep: 50 };
    expect(splitLine(lea, 200)).toBe('50\u00a0m 38.30\u00a0· 100\u00a0m 1:22.43');
    expect(splitLine({ ...lea, timeCs: 12600 }, 150)).toMatch(/^par 50/);
  });

  it('passages cumulés, ou qui ne collent pas au temps final', () => {
    expect(splitsOf([3000, 6200], 6200, 100)).toEqual({ splits: [3000], splitStep: 50 });
    expect(splitsOf([3000, 3200], 6200, 100)).toEqual({ splits: [3000], splitStep: 50 });
    expect(splitsOf([3000, 3500], 6200, 100)).toEqual({});
    expect(splitsOf([1500, 1600, 1700], 4800, 100)).toEqual({});
  });

  it('feuille entièrement en anglais (« Rank   YB   Time   Pts ») : catégories, ex æquo, statuts, motifs et titre en français', () => {
    const t = [
      'Coupe fictive',
      'Fictiville, 12 - 13/12/2026',
      'Event 4   Men, 100m Breaststroke   2016 and older',
      '12/12/2026 - 10:13   Results',
      'Points: AQUA 2026',
      'Rank   YB   Time   Pts   50m   100m',
      'YOB 2014 - 2015',
      '1.   FICTIF, Hugo   14   Club Alpha   1:20.00   300   38.00   42.00',
      '2.   EXEMPLE, Léo   15   Club Beta   1:21.00   290   38.50   42.50',
      // Ex æquo : la place n'est pas réimprimée
      'MODELE, Noé   14   Club Gamma   1:21.00   290   38.40   42.60',
      '4.   ESSAI, Tom   15   Club Alpha   1:25.00   250   40.00   45.00',
      'DSQ   TEST, Max   14   Club Beta',
      'B1 - More than one downward butterfly kick prior to first breaststroke kick after the start or turn (SW',
      '7.1) (Time: 10:31)',
      'WDR   NUL, Paul   15   Club Gamma',
      'Splash Meet Manager, 11.85476   Registered to Club Organisateur   12/12/2026 13:17 - Page 1',
      'Coupe fictive',
      'Fictiville, 12 - 13/12/2026',
      // Page suivante sans en-tête des colonnes
      'Event 4, Men, 100m Breaststroke',
      '2009 and older',
      '1.   ANCIEN, Marc   07   Club Delta   1:10.00   400   33.00   37.00',
      'DSQ   RAPIDE, Luc   08   Club Alpha',
      'S1 - Initiating a start before the signal (SW 4.4) (Time: 10:40)',
    ].join('\n');
    const s = parseResultSheet(t);
    expect(s.unreadable).toBeUndefined();
    expect(s.title).toBe('Messieurs, 100m Brasse');
    expect(s.results.map((g) => [g.category, g.rows.map((r) => [r.place ?? r.status, r.name, r.timeCs, r.reason])])).toEqual([
      [
        'Nés en 2014 – 2015',
        [
          [1, 'FICTIF, Hugo', 8000, undefined],
          [2, 'EXEMPLE, Léo', 8100, undefined],
          [2, 'MODELE, Noé', 8100, undefined],
          [4, 'ESSAI, Tom', 8500, undefined],
          ['DSQ', 'TEST, Max', undefined, 'Plus d’un battement de jambes de papillon avant le premier mouvement de jambes de brasse, après le départ ou un virage (SW 7.1)'],
          ['DNS', 'NUL, Paul', undefined, undefined],
        ],
      ],
      [
        'Nés en 2009 et avant',
        [
          [1, 'ANCIEN, Marc', 7000, undefined],
          ['DSQ', 'RAPIDE, Luc', undefined, 'Départ avant le signal (SW 4.4)'],
        ],
      ],
    ]);
  });

  it('motif en anglais inconnu : gardé tel quel, sans l’heure de la décision', () => {
    const t = [
      'Event 7   Women, 50m Freestyle   Open',
      'Rank   YB   Time   Pts',
      '1.   FICTIF, Zoé   12   Club Alpha   35.00   300',
      'DSQ   EXEMPLE, Léa   12   Club Beta',
      'F9 - Some rare infraction (SW 5.9) (Time: 11:02)',
    ].join('\n');
    const s = parseResultSheet(t);
    expect(s.title).toBe('Dames, 50m Libre');
    expect(s.results[0].category).toBe('Open');
    expect(s.results[0].rows[1].reason).toBe('Some rare infraction (SW 5.9)');
  });
});

