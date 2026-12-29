import { describe, expect, it } from 'vitest';
import { buildRace, clubPacing, groupLaps, hasMarks, measuredMarks, raceAt, scaleRace, tableStep } from '../src/lib/raceSim';
import type { Swim } from '../src/store/types';

const swim = (p: Partial<Swim>): Swim =>
  ({ id: Math.random().toString(36), swimmerId: 'a', context: 'competition', date: '2026-11-13', distance: 100, stroke: 'FREE', course: 'SCM', timeCs: 8000, status: 'OK', round: 'TIM', timing: 'electronic', source: 'live', createdAt: 0, updatedAt: 0, ...p }) as Swim;

describe('course simulée', () => {
  it('passages relevés : vitesse exacte de chaque longueur, aller puis retour, arrivée au temps officiel', () => {
    const r = buildRace(swim({ splits: [1700, 3700, 5800], splitEvery: 25 }), 'SCM')!;
    expect(r.laps.map((l) => [l.from, l.to, l.cs, l.measured])).toEqual([[0, 25, 1700, true], [25, 50, 2000, true], [50, 75, 2100, true], [75, 100, 2200, true]]);
    expect(r.laps[1].speed).toBeCloseTo(1.25);
    expect(raceAt(r, 0)).toMatchObject({ m: 0, x: 0, dir: 1, done: false });
    expect(raceAt(r, 850)).toMatchObject({ m: 12.5, x: 0.5, dir: 1 });
    // Deuxième longueur : retour vers le départ
    expect(raceAt(r, 2700)).toMatchObject({ m: 37.5, x: 0.5, dir: -1 });
    // Quatre longueurs : arrivée au mur du départ
    expect(raceAt(r, 9999)).toMatchObject({ m: 100, x: 0, done: true });
  });

  it('50 m : deux longueurs en petit bassin, une seule en grand bassin (arrivée en face)', () => {
    const s = swim({ distance: 50, timeCs: 3500 });
    expect(raceAt(buildRace(s, 'SCM')!, 3500)).toMatchObject({ x: 0, done: true });
    const long = buildRace(s, 'LCM')!;
    expect(raceAt(long, 3500)).toMatchObject({ x: 1, dir: 1, done: true });
    // Deux tronçons de 25 m pour montrer le ralentissement, estimés
    expect(long.laps).toHaveLength(2);
    expect(long.laps.every((l) => !l.measured)).toBe(true);
    expect(long.laps[0].speed).toBeGreaterThan(long.laps[1].speed);
    expect(long.laps[0].cs + long.laps[1].cs).toBeCloseTo(3500);
  });

  it('passages tous les 50 m en petit bassin : gardés tels quels, les 25 m entre deux estimés', () => {
    const r = buildRace(swim({ splits: [3800], splitEvery: 50 }), 'SCM')!;
    expect(r.points.find((p) => p.m === 50)).toMatchObject({ cs: 3800, measured: true });
    expect(r.laps.map((l) => l.measured)).toEqual([false, false, false, false]);
    expect(raceAt(r, 3800).m).toBeCloseTo(50);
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

  it('bassin de 25 m : le tableau montre les passages officiels des 50 m tels quels', () => {
    const r = buildRace(swim({ splits: [3700] }), 'SCM')!;
    expect(hasMarks(r)).toBe(true);
    expect(groupLaps(r, tableStep([r])).map((l) => [l.to, l.cs, l.measured])).toEqual([[50, 3700, true], [100, 4300, true]]);
    const none = buildRace(swim({}), 'SCM')!;
    expect(tableStep([none])).toBe(25);
    expect(tableStep([none, r])).toBe(50);
    const fine = buildRace(swim({ splits: [1700, 3700, 5800], splitEvery: 25 }), 'SCM')!;
    expect(tableStep([fine])).toBe(25);
  });

  it('fin de course sans passage : répartie selon l’allure du club, sans toucher aux passages officiels', () => {
    const pacing = { races: 9, marks: [{ m: 50, part: 0.2 }, { m: 100, part: 0.45 }, { m: 150, part: 0.75 }] };
    const r = buildRace(swim({ distance: 200, timeCs: 16000, splits: [3800, 8200] }), 'LCM', pacing)!;
    expect(r.laps.map((l) => [Math.round(l.cs), l.measured])).toEqual([[3800, true], [4400, true], [4255, false], [3545, false]]);
  });

  it('allure du club : moyenne d’au moins 5 courses avec passages', () => {
    const list = Array.from({ length: 5 }, () => swim({ splits: [3840], splitEvery: 50 }));
    expect(clubPacing(list.slice(1), 100, 'FREE')).toBeNull();
    const p = clubPacing(list, 100, 'FREE')!;
    expect(p).toMatchObject({ races: 5 });
    expect(p.marks[0].part).toBeCloseTo(0.48);
    expect(buildRace(swim({ timeCs: 10000 }), 'LCM', p)!.laps.map((l) => Math.round(l.cs))).toEqual([4800, 5200]);
  });

  it('longue distance : tableau regroupé, 16 lignes au plus ; toutes les épreuves arrivent au bon temps', () => {
    for (const [distance, course] of [[25, 'SCM'], [200, 'SCM'], [400, 'SCM'], [800, 'SCM'], [1500, 'SCM'], [1500, 'LCM']] as const) {
      const r = buildRace(swim({ distance, timeCs: distance * 80 }), course)!;
      const rows = groupLaps(r);
      expect(rows.length).toBeLessThanOrEqual(16);
      expect(rows[rows.length - 1].to).toBe(distance);
      expect(rows.reduce((n, l) => n + l.cs, 0)).toBeCloseTo(distance * 80);
      expect(raceAt(r, distance * 80).done).toBe(true);
    }
  });
});

describe('temps enregistré avant la course', () => {
  it('même course, étirée au temps d’avant : écart régulier jusqu’à l’arrivée', () => {
    const now = buildRace({ distance: 100, stroke: 'FREE', timeCs: 7000, splits: [3300], splitEvery: 50 }, 'LCM')!;
    const old = scaleRace(now, 7700);
    expect(old.totalCs).toBe(7700);
    expect(old.laps[0].cs).toBeCloseTo(3630);
    expect(raceAt(old, 3630).m).toBeCloseTo(50);
    expect(raceAt(now, 3630).m).toBeGreaterThan(50);
    expect(raceAt(old, 7700).done).toBe(true);
  });
});
