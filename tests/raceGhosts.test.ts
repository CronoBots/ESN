import { describe, expect, it } from 'vitest';
import { raceGhosts } from '../src/lib/raceGhosts';
import type { Swim, Swimmer } from '../src/store/types';

const lina = { id: 'l', firstName: 'Lina', lastName: 'Fictif', gender: 'F', birthYear: 2014, member: true } as Swimmer;
const mia = { ...lina, id: 'm', firstName: 'Mia' } as Swimmer;
const ev = { course: 'SCM' as const, distance: 100, stroke: 'FREE' as const };
const swim = (id: string, swimmerId: string, date: string, timeCs: number) =>
  ({ id, swimmerId, date, timeCs, ...ev, status: 'OK', context: 'competition', round: 'FINAL', source: 'club' }) as Swim;
const data = { swimmers: [lina, mia], swims: [swim('a', 'l', '2025-03-01', 8000), swim('b', 'm', '2026-03-01', 7000)], officialRecords: undefined };

describe('temps à battre dans le bassin', () => {
  it('niveaux FFBN et record du club à l’âge du nageur l’année de la course', () => {
    const { ghosts, levelInfo } = raceGhosts(data, lina, ev, 2026);
    expect(levelInfo?.age).toBe(12);
    expect(ghosts.map((g) => g.id)).toEqual(expect.arrayContaining(['Mistral', 'Trident']));
    expect(ghosts.find((g) => g.id === 'club-age')?.cs).toBe(7000);
    expect(ghosts.find((g) => g.id === 'club-age')?.holder).toEqual({ name: 'Mia Fictif', tag: '12 ans' });
    expect(ghosts.find((g) => g.id === 'Mistral')?.short).toBe('Mistral 12 ans');
  });

  it('course de 2025 : record de son âge d’alors, pas de niveau hors de la grille', () => {
    const { ghosts, levelInfo } = raceGhosts(data, lina, ev, 2025);
    expect(levelInfo).toBeNull();
    expect(ghosts.find((g) => g.id === 'club-age')?.cs).toBe(8000);
    expect(ghosts.find((g) => g.id === 'club-all')?.cs).toBe(7000);
    expect(ghosts.find((g) => g.id === 'club-all')?.short).toBe('Club tous âges');
  });
});
