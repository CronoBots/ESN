import { describe, expect, it } from 'vitest';
import { chartRanges } from '../src/lib/chartRanges';
import { searchAll } from '../src/lib/search';
import type { Meet, Swim, Swimmer } from '../src/store/types';

const sw = (id: string, firstName: string, lastName: string, more: Partial<Swimmer> = {}): Swimmer => ({
  id, firstName, lastName, gender: 'F', birthYear: 2014, color: 0, relation: 'followed', favorite: false, member: true, createdAt: 0, ...more,
});
const lina = sw('a', 'Élina', 'Exemple', { favorite: true });
const swimmers = [sw('c', 'Elias', 'Ancien', { former: true }), sw('b', 'Elise', 'Modèle'), lina];
const swim = (distance: number, stroke: string) => ({ id: `${distance}${stroke}`, swimmerId: 'a', course: 'SCM', distance, stroke, timeCs: 7000, date: '2026-11-01' }) as unknown as Swim;
const bests = new Map([['SCM:50-BACK', swim(50, 'BACK')], ['SCM:100-BACK', swim(100, 'BACK')], ['SCM:200-IM', swim(200, 'IM')]]);
const meets: Meet[] = [
  { id: 'm1', name: 'Coupe d’hiver', city: 'Liège', startDate: '2025-11-08', course: 'SCM', createdAt: 0 },
  { id: 'm2', name: 'Coupe d’hiver', city: 'Liège', startDate: '2026-11-07', course: 'SCM', createdAt: 0 },
];
const find = (q: string) => searchAll(q, { swimmers, meets, mine: [lina], bests: () => bests, cal: null, today: '2026-12-27' });

describe('recherche dans toute l’application', () => {
  it('vide : rien', () => expect(find('  ').swimmers).toEqual([]));

  it('nageurs sans accents : les miens, puis les actifs, puis les anciens', () => {
    expect(find('eli').swimmers.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(find('exemple élina').swimmers.map((s) => s.id)).toEqual(['a']);
  });

  it('épreuves : distance entière, nage abrégée, avec ou sans prénom', () => {
    expect(find('100 dos').events.map((e) => e.to)).toEqual(['/event/a/SCM/100/BACK']);
    expect(find('50m dos').events).toHaveLength(1);
    expect(find('elina 4n').events.map((e) => e.to)).toEqual(['/event/a/SCM/200/IM']);
    // Un prénom seul ne déroule pas toutes ses épreuves
    expect(find('elina').events).toEqual([]);
  });

  it('compétitions : ville, mois et année, la plus récente d’abord', () => {
    expect(find('liege').meets.map((m) => m.id)).toEqual(['m2', 'm1']);
    expect(find('novembre 2025').meets.map((m) => m.id)).toEqual(['m1']);
  });

  it('pages : par leurs autres mots', () => {
    expect(find('calendrier').pages[0].to).toBe('/agenda');
    expect(find('minima').pages[0].to).toBe('/championships');
  });
});

describe('période d’une courbe', () => {
  const d = (...dates: string[]) => dates.map((date) => ({ date }));
  it('proposée seulement si elle change quelque chose', () => {
    expect(chartRanges(d('2026-10-01', '2026-11-01'), '2026-12-27')).toEqual([]);
    expect(chartRanges(d('2024-10-01', '2026-03-01', '2026-10-01', '2026-11-01'), '2026-12-27').map((r) => r.id)).toEqual(['all', 'year', 'season']);
    expect(chartRanges(d('2024-10-01', '2026-03-01', '2026-10-01'), '2026-12-27').map((r) => r.id)).toEqual(['all', 'year']);
  });
});
