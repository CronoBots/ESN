import { describe, expect, it } from 'vitest';
import { sheetFromLenex } from '../src/lib/liveResults';
import type { LenexMeet, LenexSwim } from '../src/lib/lenex';

/*
 * Séries et finales portent le même numéro d'épreuve dans le fichier LENEX : la série 1 ne doit pas
 * recevoir les finalistes de la finale A (couloir en double). Nageurs fictifs.
 */
const swim = (p: Partial<LenexSwim>): LenexSwim =>
  ({ eventNo: 27, distance: 100, stroke: 'FREE', course: 'SCM', round: 'HEAT', status: 'OK', date: '2026-10-11', ...p }) as LenexSwim;
const meet: LenexMeet = {
  meet: { name: 'Meeting fictif', course: 'SCM', startDate: '2026-10-10' },
  athletes: [
    { firstName: 'Lina', lastName: 'Dupont', birthYear: 2015, swims: [swim({ heat: 1, lane: 2, timeCs: 8462 })] },
    { firstName: 'Zoé', lastName: 'Martin', birthYear: 2014, swims: [swim({ heat: 2, lane: 4, timeCs: 6835 }), swim({ round: 'FINAL', heat: 1, lane: 2, timeCs: 6668, startTime: '15:59', eventStart: '15:59' })] },
    { firstName: 'Emma', lastName: 'Leroy', birthYear: 2014, swims: [swim({ heat: 2, lane: 3, timeCs: 7001 }), swim({ round: 'FINAL', heat: 1, lane: 3, timeCs: 6950 })] },
  ],
};

describe('séries et finales d’une même épreuve', () => {
  it('les séries seules par défaut et pour une course de série', () => {
    for (const s of [sheetFromLenex(meet, 27), sheetFromLenex(meet, 27, 'HEAT')]) {
      expect(s!.header.round).toBe('HEAT');
      expect(s!.heats.map((h) => [h.heat, h.rows.map((r) => r.lane)])).toEqual([
        [1, [2]],
        [2, [3, 4]],
      ]);
      expect(s!.results[0].rows.map((r) => r.timeCs)).toEqual([6835, 7001, 8462]);
    }
  });

  it('la finale pour une course de finale, avec son heure', () => {
    const s = sheetFromLenex(meet, 27, 'FINAL')!;
    expect(s.header).toMatchObject({ round: 'FINAL', startTime: '15:59' });
    expect(s.heats).toHaveLength(1);
    expect(s.heats[0].rows.map((r) => r.name)).toEqual(['MARTIN, Zoé', 'LEROY, Emma']);
    expect(s.results[0].rows.map((r) => r.place)).toEqual([1, 2]);
  });
});

describe('classement LENEX par catégorie d’âge officielle', () => {
  const tim = (p: Partial<LenexSwim>) => swim({ eventNo: 12, distance: 200, stroke: 'FLY', round: 'TIM', ...p });
  const m: LenexMeet = {
    meet: { name: 'Championnats fictifs', course: 'SCM', startDate: '2026-12-05' },
    athletes: [
      { firstName: 'Hugo', lastName: 'Fictif', birthYear: 2014, swims: [tim({ timeCs: 16041, entryCs: 16235, place: 1, ageGroup: '12 ans', ageMin: 12, splits: [3612, 7700, 12100] })] },
      { firstName: 'Léo', lastName: 'Exemple', birthYear: 2014, swims: [tim({ status: 'DSQ', timeCs: 15773, comment: 'Départ anticipé', ageGroup: '12 ans', ageMin: 12 })] },
      { firstName: 'Noé', lastName: 'Martin', birthYear: 2015, swims: [tim({ timeCs: 16500, place: 1, ageGroup: '11 ans', ageMin: 11 })] },
      { firstName: 'Tom', lastName: 'Petit', birthYear: 2014, swims: [tim({ timeCs: 16800, place: 2, ageGroup: '12 ans', ageMin: 12 })] },
    ],
  };

  it('une catégorie par âge (dans l’ordre des âges), places officielles, disqualifié avec son temps et son motif', () => {
    const s = sheetFromLenex(m, 12)!;
    expect(s.results.map((g) => [g.category, g.rows.map((r) => [r.name, r.place, r.status])])).toEqual([
      ['11 ans', [['MARTIN, Noé', 1, 'OK']]],
      [
        '12 ans',
        [
          ['FICTIF, Hugo', 1, 'OK'],
          ['PETIT, Tom', 2, 'OK'],
          ['EXEMPLE, Léo', undefined, 'DSQ'],
        ],
      ],
    ]);
    const [hugo, , leo] = s.results[1].rows;
    expect(hugo).toMatchObject({ timeCs: 16041, entryCs: 16235, splits: [3612, 7700, 12100], splitStep: 50 });
    expect(leo).toMatchObject({ timeCs: undefined, swumCs: 15773, reason: 'Départ anticipé' });
  });
});
