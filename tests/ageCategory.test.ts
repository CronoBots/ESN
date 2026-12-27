import { describe, expect, it } from 'vitest';
import { ageCategory } from '../src/lib/ageCategory';

/* Catégories de la liste officielle des records du club : Canetons 9-10, Benjamins 11-12, Minimes 13-14,
   Cadets 15-16, Juniors 17-18, Seniors. */
describe('catégorie d’âge FFBN de la fiche', () => {
  it('limites de chaque catégorie, au féminin et au masculin', () => {
    expect(ageCategory(9, 'F')).toBe('Caneton');
    expect(ageCategory(10, 'M')).toBe('Caneton');
    expect(ageCategory(11, 'F')).toBe('Benjamine');
    expect(ageCategory(12, 'M')).toBe('Benjamin');
    expect(ageCategory(13, 'F')).toBe('Minime');
    expect(ageCategory(14, 'M')).toBe('Minime');
    expect(ageCategory(15, 'F')).toBe('Cadette');
    expect(ageCategory(16, 'M')).toBe('Cadet');
    expect(ageCategory(17, 'F')).toBe('Junior');
    expect(ageCategory(18, 'M')).toBe('Junior');
    expect(ageCategory(19, 'F')).toBe('Senior');
    expect(ageCategory(42, 'M')).toBe('Senior');
  });

  it('rien sans année de naissance', () => {
    expect(ageCategory(null, 'F')).toBeUndefined();
    expect(ageCategory(undefined)).toBeUndefined();
  });
});
