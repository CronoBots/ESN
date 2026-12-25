import { describe, expect, it } from 'vitest';
import { gainedLabel, recapSeason, seasonRecap } from '../src/lib/seasonRecap';
import { computePbFlags } from '../src/lib/stats';
import type { NationalRank, Swim, Swimmer } from '../src/store/types';

// Nageuse et courses fictives
const swimmer: Swimmer = { id: 't1', firstName: 'Lina', lastName: 'TEST', birthYear: 2015, gender: 'F', club: 'Ecole Seraing Natation', relation: 'child', member: true, color: 2, createdAt: 0 } as Swimmer;
let n = 0;
const swim = (date: string, distance: number, stroke: Swim['stroke'], timeCs: number, over: Partial<Swim> = {}): Swim =>
  ({ id: `s${++n}`, swimmerId: 't1', date, distance, stroke, course: 'SCM', timeCs, status: 'OK', context: 'competition', round: 'TIMED', meetId: `m-${date}`, createdAt: 0, ...over }) as Swim;

const mine: Swim[] = [
  swim('2025-11-15', 100, 'BREAST', 11000),
  swim('2026-03-10', 50, 'FREE', 4000),
  // Saison 2026-2027
  swim('2026-10-04', 100, 'BREAST', 10500, { place: 2 }),
  swim('2026-10-04', 50, 'FREE', 4050),
  swim('2026-11-21', 100, 'BREAST', 10200, { place: 1 }),
  swim('2026-11-21', 200, 'IM', 21000),
  swim('2026-12-12', 50, 'FREE', 3900, { status: 'OK' }),
  swim('2026-12-13', 100, 'BACK', 9000, { timeCs: null, status: 'DSQ' }),
];

describe('bilan de la saison', () => {
  const flags = computePbFlags(mine, false);

  it('choisit la saison en cours, ou la précédente avant la première course', () => {
    expect(recapSeason(mine, '2026-12-25')).toBe('2026-2027');
    expect(recapSeason(mine.filter((s) => s.date < '2026-09-01'), '2026-09-20')).toBe('2025-2026');
    expect(recapSeason([], '2026-12-25')).toBeNull();
    // Deux saisons sans course : rien
    expect(recapSeason(mine.filter((s) => s.date < '2026-01-01'), '2027-10-01')).toBeNull();
  });

  it('compte les compétitions, courses, records perso, temps gagné et médailles', () => {
    const r = seasonRecap(mine, swimmer, flags, '2026-2027', '2026-12-25')!;
    expect(r.ongoing).toBe(true);
    expect(r.meets).toBe(3);
    expect(r.races).toBe(5);
    expect(r.meters).toBe(100 + 50 + 100 + 200 + 50);
    // 100 brasse 110.00 → 105.00 → 102.00 ; 50 libre 40.00 → 39.00 (le 40.50 n'est pas un record)
    expect(r.pbs).toBe(3);
    expect(r.gainedCs).toBe(500 + 300 + 100);
    expect(r.medals).toEqual({ gold: 1, silver: 1, bronze: 0, total: 2 });
    // Plus forte progression : 100 brasse, 110.00 → 102.00 (−7,3 %)
    expect(r.progress).toMatchObject({ distance: 100, stroke: 'BREAST', fromCs: 11000, toCs: 10200 });
    expect(r.progress!.pct).toBeCloseTo(7.27, 1);
  });

  it('garde le meilleur rang belge de la saison, pas celui d’une autre', () => {
    const rank = (season: string, value: number): NationalRank => ({ swimmerId: 't1', season, course: 'SCM', distance: 100, stroke: 'BREAST', label: 'Belgique · filles nées en 2015', rank: value });
    const r = seasonRecap(mine, swimmer, flags, '2026-2027', '2026-12-25', [rank('2026-2027', 14), rank('2026-2027', 9), rank('2025-2026', 3)])!;
    expect(r.rank?.rank).toBe(9);
  });

  it('ignore les courses à venir (programme publié) et une saison sans course', () => {
    const planned = [...mine, swim('2027-01-20', 400, 'FREE', 40000)];
    expect(seasonRecap(planned, swimmer, computePbFlags(planned, false), '2026-2027', '2026-12-25')!.races).toBe(5);
    expect(seasonRecap(mine, swimmer, flags, '2024-2025', '2026-12-25')).toBeNull();
  });

  it('écrit le temps gagné lisiblement', () => {
    expect(gainedLabel(900)).toBe('9,00\u00a0s');
    expect(gainedLabel(7525)).toBe('1\u00a0min\u00a015,25');
  });
});
