import { describe, expect, it } from 'vitest';
import { buildRace, hasMarks, measuredMarks, passages, placeAt, raceAt } from '../src/lib/raceSim';
import type { Swim } from '../src/store/types';

const swim = (p: Partial<Swim>): Swim =>
  ({ id: Math.random().toString(36), swimmerId: 'a', context: 'competition', date: '2026-11-13', distance: 100, stroke: 'FREE', course: 'SCM', timeCs: 8000, status: 'OK', round: 'TIM', timing: 'electronic', source: 'live', createdAt: 0, updatedAt: 0, ...p }) as Swim;

describe('course simulée : seulement des temps officiels', () => {
  it('passages publiés : tronçons exacts, aller puis retour, arrivée au temps officiel', () => {
    const r = buildRace(swim({ splits: [1700, 3700, 5800], splitEvery: 25 }), 'SCM')!;
    expect(r.laps.map((l) => [l.from, l.to, l.cs])).toEqual([[0, 25, 1700], [25, 50, 2000], [50, 75, 2100], [75, 100, 2200]]);
    expect(r.laps[1].speed).toBeCloseTo(1.25);
    expect(raceAt(r, 0)).toMatchObject({ m: 0, x: 0, dir: 1, done: false });
    expect(raceAt(r, 850)).toMatchObject({ m: 12.5, x: 0.5, dir: 1 });
    expect(raceAt(r, 2700)).toMatchObject({ m: 37.5, x: 0.5, dir: -1 });
    expect(raceAt(r, 9999)).toMatchObject({ m: 100, x: 0, done: true });
  });

  it('sans passage publié : un seul temps, vitesse moyenne régulière, rien d’inventé', () => {
    const r = buildRace(swim({}), 'SCM')!;
    expect(hasMarks(r)).toBe(false);
    expect(r.points).toEqual([{ m: 0, cs: 0 }, { m: 100, cs: 8000 }]);
    expect(raceAt(r, 4000)).toMatchObject({ m: 50, speed: 1.25 });
    expect(raceAt(buildRace(swim({ distance: 50, timeCs: 3500 }), 'LCM')!, 3500)).toMatchObject({ x: 1, dir: 1, done: true });
  });

  it('passages manquants : le tronçon va d’un temps officiel au suivant', () => {
    const r = buildRace(swim({ distance: 200, timeCs: 16000, splits: [3800, 8200] }), 'SCM')!;
    expect(r.laps.map((l) => [l.from, l.to, l.cs])).toEqual([[0, 50, 3800], [50, 100, 4400], [100, 200, 7800]]);
    expect(raceAt(r, 8200).m).toBeCloseTo(100);
    expect(raceAt(r, 12100)).toMatchObject({ m: 150, dir: 1 });
    expect(passages([r, buildRace(swim({ distance: 200, timeCs: 16000, splits: [3800, 8200, 12000] }), 'SCM')!])).toEqual([50, 100, 150, 200]);
  });

  it('place en cours de course : seulement à un passage publié pour tous', () => {
    const a = buildRace(swim({ splits: [3800], timeCs: 8000 }), 'SCM')!;
    const b = buildRace(swim({ splits: [3700], timeCs: 8100 }), 'SCM')!;
    expect(placeAt([a, b], 0, 3750)).toBeNull();
    expect(placeAt([a, b], 0, 5000)).toEqual({ place: 2, m: 50 });
    expect(placeAt([a, b], 1, 5000)).toEqual({ place: 1, m: 50 });
    expect(placeAt([a, b, buildRace(swim({}), 'SCM')!], 0, 5000)).toBeNull();
  });

  it('passages incohérents ignorés, temps d’arrivée répété dans les passages accepté', () => {
    expect(measuredMarks(swim({ splits: [9000], splitEvery: 50 }))).toBeNull();
    expect(measuredMarks(swim({ splits: [500], splitEvery: 50 }))).toBeNull();
    expect(measuredMarks(swim({ splits: [3800, 8000], splitEvery: 50 }))).toEqual([{ m: 50, cs: 3800 }]);
    expect(buildRace(swim({ timeCs: null }), 'SCM')).toBeNull();
  });

  it('un passage faux est écarté seul : les passages officiels justes restent', () => {
    const s = (splits: number[]) => swim({ distance: 400, timeCs: 36000, splits, splitEvery: 50 });
    // 150 m relevé avant le 100 m : seul le 150 m est faux
    expect(measuredMarks(s([4200, 8700, 5000, 18000, 22500, 27000, 31600]))!.map((x) => x.m)).toEqual([50, 100, 200, 250, 300, 350]);
    // Passage manquant : les autres gardés
    expect(measuredMarks(s([4200, 8700, undefined as unknown as number, 18000]))!.map((x) => x.m)).toEqual([50, 100, 200]);
    // Deux passages qui se contredisent sans qu'on sache lequel est faux : aucun des deux
    expect(measuredMarks(swim({ distance: 200, timeCs: 16000, splits: [8000, 7900], splitEvery: 50 }))).toBeNull();
  });
});
