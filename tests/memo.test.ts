import { describe, expect, it } from 'vitest';
import { memoLast } from '../src/lib/memo';
import { formatNumber } from '../src/lib/time';
import { compareFr } from '../src/lib/text';

describe('memoLast', () => {
  it('réutilise le résultat tant que les arguments sont les mêmes objets', () => {
    let calls = 0;
    const f = memoLast((a: number[], b: string) => (calls++, a.length + b), 2);
    const x = [1, 2];
    const y = [3];
    expect(f(x, 'a')).toBe('2a');
    expect(f(x, 'a')).toBe('2a');
    expect(calls).toBe(1);
    f(y, 'a');
    expect(f(x, 'a')).toBe('2a'); // encore en mémoire (taille 2)
    expect(calls).toBe(2);
    f([1, 2], 'a'); // tableau égal mais autre objet : recalcul
    expect(calls).toBe(3);
  });
});

describe('formatNumber et compareFr', () => {
  it('formate à la belge et trie les accents à la française', () => {
    expect(formatNumber(1234.56, 1)).toBe('1 234,6');
    expect(formatNumber(2.5)).toBe('3');
    expect(['Zoé', 'Élise', 'Emma'].sort(compareFr)).toEqual(['Élise', 'Emma', 'Zoé']);
  });
});
