import { describe, expect, it } from 'vitest';
import { clubCase, heatsWithTimes, parseResultSheet, parseStartSheet } from '../src/lib/heatSheet';
import { knownResult } from '../src/lib/sheetRecords';
import type { Swim, Swimmer } from '../src/store/types';

const start = [
  'Epreuve 7   Filles, 400m Libre',
  'Série 1 de 2',
  '1   FICTIF, Zoé   14   Esn   6:37.11',
  '2   EXEMPLE, Ana   15   Clubb   6:29.33',
  '3   MARTIN, Lou   14   Enw   6:15.13',
  'Série 2 de 2',
  '1   PETIT, Inès   14   Tan   5:50.00',
].join('\n');

describe('feuille de résultats illisible', () => {
  it('ne donne pas un classement partiel quand la plupart des lignes ne sont pas lues', () => {
    // Mise en page inconnue : lignes sans rang lisible
    const t = [
      'Epreuve 7   Filles, 400m Libre',
      'Rang   Nom   AN   Club   Temps',
      '1.   PETIT, Inès   14   TAN   5:48.10',
      '#   EXEMPLE, Ana   15   CLUBB   6:04.72',
      '#   MARTIN, Lou   14   ENW   6:10.00',
      '#   FICTIF, Zoé   14   ESN   6:30.00',
    ].join('\n');
    const s = parseResultSheet(t);
    expect(s.unreadable).toBe(true);
    expect(s.results).toEqual([]);
  });

  it('une feuille lue en entier reste lisible', () => {
    const t = [
      'Epreuve 7   Filles, 400m Libre',
      'Rang   Nom   AN   Club   Temps',
      '1.   PETIT, Inès   14   TAN   5:48.10',
      '2.   EXEMPLE, Ana   15   CLUBB   6:04.72',
      '3.   MARTIN, Lou   14   ENW   6:10.00',
      'disq.   FICTIF, Zoé   14   ESN   6:30.00',
    ].join('\n');
    const s = parseResultSheet(t);
    expect(s.unreadable).toBeUndefined();
    expect(s.results[0].rows).toHaveLength(4);
  });

  it('sigles de club écrits comme un mot : en majuscules', () => {
    expect(clubCase('Esn')).toBe('ESN');
    expect(clubCase('Flipper club natation')).toBe('Flipper club natation');
    expect([clubCase('Cnspa'), clubCase('Mosan'), clubCase('Helios'), clubCase('Aquabla')]).toEqual(['CNSPA', 'Mosan', 'Helios', 'Aquabla']);
    expect(parseStartSheet(start).heats[0].rows.map((r) => r.club)).toEqual(['ESN', 'Clubb', 'ENW']);
  });

  it('séries complétées par le classement et par les courses connues de l’ESN', () => {
    const heats = parseStartSheet(start).heats;
    const results = [{ rows: [{ place: 1, status: 'OK' as const, name: 'MARTIN, Lou', yy: '14', club: 'ENW', timeCs: 36010 }] }];
    const zoe = { id: 'z', firstName: 'Zoé', lastName: 'Fictif', birthYear: 2014 } as unknown as Swimmer;
    const swim = { id: 's', swimmerId: 'z', status: 'OK', timeCs: 36472 } as unknown as Swim;
    const out = heatsWithTimes(heats, results, knownResult([{ swim, swimmer: zoe }]));
    const [z, a, l] = out[0].rows;
    expect(z).toMatchObject({ lane: 1, timeCs: 36472, entryCs: 39711 });
    expect(a.timeCs).toBeUndefined();
    expect(l).toMatchObject({ lane: 3, timeCs: 36010, entryCs: 37513 });
    expect(l.place).toBeUndefined();
    // Rien de connu : mêmes séries
    expect(heatsWithTimes(heats, [], () => undefined)).toBe(heats);
  });
});
