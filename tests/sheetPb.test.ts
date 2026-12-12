import { describe, expect, it } from 'vitest';
import { recordBefore } from '../src/lib/stats';
import { isSheetPb, sheetFigures, type SheetRow } from '../src/lib/heatSheet';
import { sheetRecords } from '../src/lib/sheetRecords';
import type { Swim, Swimmer } from '../src/store/types';

let n = 0;
const swim = (swimmerId: string, date: string, timeCs: number | undefined, extra: Partial<Swim> = {}): Swim =>
  ({
    id: `s${++n}`,
    swimmerId,
    meetId: `m-${date}`,
    context: 'competition',
    date,
    distance: 50,
    stroke: 'BREAST',
    course: 'SCM',
    status: 'OK',
    round: 'TIM',
    timeCs,
    source: 'live',
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }) as Swim;
const swimmer = (id: string, firstName: string, lastName: string, birthYear: number): Swimmer =>
  ({ id, firstName, lastName, birthYear, gender: 'F', member: true, color: '#000', relation: 'other', favorite: false, createdAt: 0, updatedAt: 0 }) as unknown as Swimmer;
const row = (name: string, yy: string, club: string, timeCs: number, entryCs?: number): SheetRow => ({ status: 'OK', name, yy, club, timeCs, entryCs, place: 1 });

describe('PB sur une feuille de résultats : record connu plutôt que temps d’engagement', () => {
  const lou = swimmer('lou', 'Lou', 'EXEMPLE', 2013);
  const ana = swimmer('ana', 'Ana', 'MODELE', 2013);
  const race = swim('lou', '2099-12-12', undefined, { meetId: 'm1', eventNo: 4, round: 'TIM' });
  const swims = [
    swim('lou', '2099-05-30', 4668),
    swim('lou', '2099-11-15', 4811),
    swim('lou', '2099-05-30', 4300, { course: 'LCM' }), // autre bassin : ne compte pas
    swim('lou', '2099-12-20', 4000), // plus tard : ne compte pas
    race,
    swim('ana', '2099-10-01', 4400),
    swim('ana', '2099-12-12', 4504, { meetId: 'm1', eventNo: 4, round: 'TIM' }), // sa course du jour, importée
  ];

  it('record avant la course : même bassin, avant, sans la course du jour', () => {
    expect(recordBefore(swims, 'lou', race, false)).toBe(4668);
    expect(recordBefore(swims, 'ana', race, false)).toBe(4400);
    expect(recordBefore(swims, 'personne', race, false)).toBeUndefined();
  });

  it('plus lent que l’engagement mais sous son record : PB (46.38 contre 46.68, engagée en 45.93)', () => {
    const recordOf = sheetRecords(swims, [lou, ana], race, false);
    const mine = row('EXEMPLE, Lou', '13', 'Esn', 4638, 4593);
    expect(recordOf(mine)).toBe(4668);
    expect(isSheetPb(mine, recordOf(mine))).toBe(true);
    // Sans historique : le temps d'engagement reste la référence (autres clubs)
    expect(isSheetPb(mine)).toBe(false);
    // Une nageuse de l'ESN sous son engagement mais au-dessus de son record : pas de PB
    const other = row('MODELE, Ana', '13', 'Esn', 4504, 4600);
    expect(isSheetPb(other, recordOf(other))).toBe(false);
  });

  it('autres clubs : l’homonyme n’est pas pris pour la nageuse de l’ESN', () => {
    const recordOf = sheetRecords(swims, [lou, ana], race, false);
    expect(recordOf(row('EXEMPLE, Lou', '13', 'Club Exemple', 4500, 4600))).toBeUndefined();
    expect(recordOf(row('EXEMPLE, Lou', '12', 'Esn', 4500, 4600))).toBeUndefined();
  });

  it('nombre de PB de l’épreuve', () => {
    const recordOf = sheetRecords(swims, [lou, ana], race, false);
    const groups = [{ rows: [row('EXEMPLE, Lou', '13', 'Esn', 4638, 4593), row('AUTRE, Zoé', '13', 'Club Exemple', 4700, 4800)] }];
    expect(sheetFigures(groups).pb).toBe(1); // Zoé seule, à l'engagement
    expect(sheetFigures(groups, recordOf).pb).toBe(2); // Lou (record) et Zoé (engagement)
  });
});
