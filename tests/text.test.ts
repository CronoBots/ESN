import { describe, expect, it } from 'vitest';
import { listName, placeName } from '../src/lib/text';

/* Noms fictifs. */
describe('noms et lieux de la liste des records du club', () => {
  it('« NOM Prénom » devient « Prénom NOM », comme dans le reste de l’application', () => {
    expect(listName('DUPONT Emma')).toBe('Emma DUPONT');
    expect(listName('VAN DE VELDE Anne-Sophie')).toBe('Anne-Sophie VAN DE VELDE');
    expect(listName('DURAND P.')).toBe('P. DURAND');
    expect(listName('Emma Dupont')).toBe('Emma Dupont');
    expect(listName('DUPONT')).toBe('DUPONT');
  });

  it('lieu en capitales ou collé à sa parenthèse', () => {
    expect(placeName('SINT AMANDSBERG')).toBe('Sint Amandsberg');
    expect(placeName('Gent(Sint-Amandsberg)')).toBe('Gent (Sint-Amandsberg)');
    expect(placeName('LA LOUVIERE')).toBe('La Louviere');
    expect(placeName('Liège')).toBe('Liège');
  });
});

describe('élision devant un prénom', () => {
  it('« d’Adèle », « qu’Emma », « qu’Hugo » (h muet), mais « de Léa », « que Yanis » (y consonne)', async () => {
    const { deName, queName } = await import('../src/lib/text');
    expect(deName('Adèle')).toBe('d’Adèle');
    expect(deName('Léa')).toBe('de Léa');
    expect(queName('Emma')).toBe('qu’Emma');
    expect(queName('Louis')).toBe('que Louis');
    expect(queName('Hugo')).toBe('qu’Hugo');
    expect(queName('Yanis')).toBe('que Yanis');
    expect(deName('Yasmine')).toBe('de Yasmine');
    expect(deName('Yves')).toBe('d’Yves');
  });
});
