import { describe, expect, it } from 'vitest';
import { canReplay, heatRaces } from '../src/lib/heatReplay';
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
    const { races, out } = heatRaces(heat, ev, null);
    expect(races.map((r) => [r.row.lane, r.race.totalCs])).toEqual([[3, 7100], [4, 6900], [5, 7000]]);
    expect(out.map((r) => r.lane)).toEqual([6]);
  });

  it('utilise le passage publié, estime seulement ce qui manque', () => {
    const { races } = heatRaces(heat, ev, null);
    expect(races[2].race.laps.map((l) => [l.cs, l.measured])).toEqual([[3300, true], [3700, true]]);
    expect(races[1].race.laps.every((l) => l.measured)).toBe(false);
  });

  it('pas de reprise avant les résultats, ni pour un relais', () => {
    expect(canReplay(heat, false)).toBe(true);
    expect(canReplay(heat, true)).toBe(false);
    expect(canReplay({ heat: 1, rows: [{ lane: 1, status: 'OK', name: 'A', entryCs: 5000 }, { lane: 2, status: 'OK', name: 'B', entryCs: 5000 }] }, false)).toBe(false);
  });
});
