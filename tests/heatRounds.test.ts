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
    { firstName: 'Zoé', lastName: 'Martin', birthYear: 2014, swims: [swim({ heat: 2, lane: 4, timeCs: 6835 }), swim({ round: 'FINAL', heat: 1, lane: 2, timeCs: 6668, startTime: '15:59' })] },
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
