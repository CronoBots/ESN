import { describe, expect, it } from 'vitest';
import { parseResultSheet } from '../src/lib/heatSheet';

const cats = (t: string) => parseResultSheet(t).results.map((g) => [g.category, g.rows.map((r) => r.place ?? r.status)]);

describe('catégories d’une feuille de résultats sans ligne de catégorie lisible', () => {
  it('places qui repartent de 1 : nouvelle catégorie ; nom du haut de page pour celle qui continue', () => {
    const t = [
      'Epreuve 7   Filles, 400m Libre',
      'Rang   Nom   AN   Club   Temps   Pts',
      '1.   FICTIF, Zoé   14   CLUBA   5:10.81   406',
      '2.   EXEMPLE, Ana   15   CLUBA   5:39.69   311',
      '3.   MARTIN, Lou   15   CLUBB   6:04.72   251',
      'disq.   PETIT, Inès   15   CLUBC',
      '1.   DURAND, Léa   12   CLUBB   4:57.52   463',
      '2.   BERNARD, Mia   12   CLUBC   5:03.09   438',
      'Splash Meet Manager, 11.0   Page 1',
      'Epreuve 7, Filles, 400m Libre, Minime',
      'Rang   Nom   AN   Club   Temps   Pts',
      '3.   THOMAS, Eva   13   CLUBA   5:07.82   418',
      '4.   ROBERT, Jade   13   CLUBC   5:20.80   369',
      '1.   RICHARD, Rose   10   CLUBA   5:22.30   364',
      '2.   DUBOIS, Nina   11   CLUBB   5:24.91   355',
    ].join('\n');
    expect(cats(t)).toEqual([
      ['Nées en 2014 – 2015', [1, 2, 3, 'DSQ']],
      ['Minime', [1, 2, 3, 4]],
      ['Nées en 2010 – 2011', [1, 2]],
    ]);
  });

  it('nouvelle catégorie en haut de page : la précédente garde ses nageurs', () => {
    const t = [
      'Epreuve 7   Filles, 400m Libre',
      'Rang   Nom   AN   Club   Temps',
      '1.   FICTIF, Zoé   14   CLUBA   5:10.81',
      '2.   EXEMPLE, Ana   15   CLUBA   5:39.69',
      'Splash Meet Manager, 11.0   Page 1',
      'Epreuve 7, Filles, 400m Libre, Minime',
      'Rang   Nom   AN   Club   Temps',
      '1.   DURAND, Léa   12   CLUBB   4:57.52',
      '2.   THOMAS, Eva   13   CLUBA   5:07.82',
    ].join('\n');
    expect(cats(t)).toEqual([
      ['Nées en 2014 – 2015', [1, 2]],
      ['Minime', [1, 2]],
    ]);
  });

  it('ex æquo : même place, même temps, même catégorie ; ligne de catégorie sur deux colonnes', () => {
    const t = [
      'Epreuve 7   Filles, 400m Libre',
      'Rang   Nom   AN   Club   Temps',
      'Benjamines   2014 - 2015',
      '1.   FICTIF, Zoé   14   CLUBA   5:10.81',
      '1.   EXEMPLE, Ana   15   CLUBA   5:10.81',
      '3.   MARTIN, Lou   15   CLUBB   6:04.72',
      'Minimes   2012 - 2013',
      '1.   DURAND, Léa   12   CLUBB   4:57.52',
    ].join('\n');
    expect(cats(t)).toEqual([
      ['Benjamines 2014 - 2015', [1, 1, 3]],
      ['Minimes 2012 - 2013', [1]],
    ]);
  });
});

describe('ligne de catégorie suivie de l’état de la feuille', () => {
  it('« Minime   Liste résultats provisoire » puis « Minime » en haut de page : une seule liste', () => {
    const t = [
      'Epreuve 7   Filles, 400m Libre',
      'Rang   Nom   AN   Club   Temps',
      'Benjamine   Liste résultats provisoire',
      '1.   FICTIF, Zoé   14   CLUBA   5:10.81',
      '2.   EXEMPLE, Ana   15   CLUBA   5:39.69',
      'Minime   Liste résultats provisoire',
      '1.   DURAND, Léa   12   CLUBB   4:57.52',
      '2.   BERNARD, Mia   12   CLUBC   5:03.09',
      'Splash Meet Manager, 11.0   Page 1',
      'Epreuve 7, Filles, 400m Libre, Minime',
      'Rang   Nom   AN   Club   Temps',
      '3.   THOMAS, Eva   13   CLUBA   5:07.82',
      'Cadette   Liste résultats provisoire',
      '1.   RICHARD, Rose   10   CLUBA   5:22.30',
    ].join('\n');
    expect(cats(t)).toEqual([
      ['Benjamine', [1, 2]],
      ['Minime', [1, 2, 3]],
      ['Cadette', [1]],
    ]);
  });
});

describe('résultats provisoires', () => {
  it('repérés sur la feuille', () => {
    const t = ['Epreuve 7   Filles, 400m Libre', 'Rang   Nom   AN   Club   Temps', 'Minime   Liste résultats provisoire', '1.   DURAND, Léa   12   CLUBB   4:57.52'].join('\n');
    expect(parseResultSheet(t).provisional).toBe(true);
    expect(parseResultSheet(t.replace(' provisoire', '')).provisional).toBeUndefined();
  });
});
