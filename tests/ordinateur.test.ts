import { describe, expect, it } from 'vitest';
import { byPointer, splitColumns } from '../src/components/Desk';

describe('Ordinateur : deux colonnes équilibrées', () => {
  it('chaque bloc va dans la colonne la moins remplie, ordre gardé', () => {
    const blocs = [
      { nom: 'A', lignes: 11 },
      { nom: 'B', lignes: 2 },
      { nom: 'C', lignes: 2 },
      { nom: 'D', lignes: 3 },
      { nom: 'E', lignes: 1 },
    ];
    const [gauche, droite] = splitColumns(blocs, (b) => b.lignes);
    expect(gauche.map((x) => x.item.nom)).toEqual(['A']);
    expect(droite.map((x) => x.item.nom)).toEqual(['B', 'C', 'D', 'E']);
    // Position d'origine conservée (clés, ancres)
    expect(droite.map((x) => x.index)).toEqual([1, 2, 3, 4]);
  });

  it('blocs égaux : alternance gauche, droite', () => {
    const [g, d] = splitColumns([1, 2, 3, 4, 5], () => 1);
    expect(g.map((x) => x.item)).toEqual([1, 3, 5]);
    expect(d.map((x) => x.item)).toEqual([2, 4]);
  });

  it('poids nul ou négatif compté comme 1 (pas de colonne vide)', () => {
    const [g, d] = splitColumns(['a', 'b'], () => 0);
    expect(g).toHaveLength(1);
    expect(d).toHaveLength(1);
  });

  it('sans écran (tests) : consigne tactile', () => {
    expect(byPointer('Cliquez sur', 'Touchez')).toBe('Touchez');
  });
});
