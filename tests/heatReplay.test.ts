import { describe, expect, it } from 'vitest';
import { canReplay, heatMedals, heatRaces, shortName } from '../src/lib/heatReplay';
import type { SheetHeat } from '../src/lib/heatSheet';

const heat: SheetHeat = {
  heat: 1,
  rows: [
    { lane: 5, status: 'OK', name: 'DUPONT, Lina', timeCs: 7000, splits: [3300], splitStep: 50 },
    { lane: 3, status: 'DSQ', name: 'MARTIN, Zoé', swumCs: 7100 },
    { lane: 4, status: 'OK', name: 'DURAND, Mia', timeCs: 6900, splits: [undefined], splitStep: 50 },
    { lane: 6, status: 'DNS', name: 'PETIT, Eva' },
  ],
};
const ev = { distance: 100, stroke: 'FREE' as const, course: 'LCM' as const };

describe('revoir une série', () => {
  it('range les nageurs par ligne, garde le temps d’un disqualifié et met les forfaits à part', () => {
    const { races, out } = heatRaces(heat, ev);
    expect(races.map((r) => [r.row.lane, r.race.totalCs])).toEqual([[3, 7100], [4, 6900], [5, 7000]]);
    expect(out.map((r) => r.lane)).toEqual([6]);
  });

  it('utilise le passage publié, n’invente pas celui qui manque', () => {
    const { races } = heatRaces(heat, ev);
    expect(races[2].race.laps.map((l) => l.cs)).toEqual([3300, 3700]);
    expect(races[1].race.laps.map((l) => l.cs)).toEqual([6900]);
  });

  it('pas de reprise avant les résultats, ni pour un relais', () => {
    expect(canReplay(heat, false)).toBe(true);
    expect(canReplay(heat, true)).toBe(false);
    expect(canReplay({ heat: 1, rows: [{ lane: 1, status: 'OK', name: 'A', entryCs: 5000 }, { lane: 2, status: 'OK', name: 'B', entryCs: 5000 }] }, false)).toBe(false);
  });
});

describe('médailles d’une série', () => {
  const row = (name: string, yy: string, place?: number, status: 'OK' | 'DSQ' = 'OK') => ({ name, yy, place, status, timeCs: 7000 });
  it('catégories mélangées : plusieurs médailles d’or, chacun dans la sienne', () => {
    const medal = heatMedals([
      { category: 'Benjamines', rows: [row('DUPONT Lina', '14', 1), row('MARTIN Zoé', '14', 4)] },
      { category: 'Minimes', rows: [row('DURAND Mia', '12', 1), row('PETIT Eva', '12', 3)] },
    ]);
    expect(medal(row('DUPONT, Lina', '14'))).toEqual({ place: 1, category: 'Benjamines' });
    expect(medal(row('DURAND, Mia', '12'))).toEqual({ place: 1, category: 'Minimes' });
    expect(medal(row('PETIT, Eva', '12'))?.place).toBe(3);
    expect(medal(row('MARTIN, Zoé', '14'))).toBeUndefined();
  });

  it('classé aussi tous âges : la catégorie compte ; homonyme d’une autre année ou disqualifié : rien', () => {
    const medal = heatMedals([
      { category: 'Tous âges', rows: [row('DUPONT Lina', '14', 3)] },
      { category: 'Benjamines', rows: [row('DUPONT Lina', '14', 2)] },
    ]);
    expect(medal(row('DUPONT Lina', '14'))).toEqual({ place: 2, category: 'Benjamines' });
    expect(medal(row('DUPONT Lina', '10'))).toBeUndefined();
    expect(medal(row('DUPONT Lina', '14', undefined, 'DSQ'))).toBeUndefined();
  });
});

it('prénom abrégé, nom de famille entier', () => {
  expect(shortName('Clémentine DUPONT')).toBe('C. DUPONT');
  expect(shortName('Anne-Lise DE VRIES')).toBe('A.-L. DE VRIES');
  expect(shortName('Joud EL MARTIN')).toBe('J. EL MARTIN');
  expect(shortName('DUPONT Lina')).toBe('DUPONT Lina');
});
