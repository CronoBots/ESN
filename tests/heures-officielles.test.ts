import { describe, expect, it } from 'vitest';
import { officialStart, parseMeetProgram } from '../src/lib/heatSheet';
import { parseLenex } from '../src/lib/lenex';
import { sheetFromLenex } from '../src/lib/liveResults';
import { parseResultSheet } from '../src/lib/heatSheet';
import { splitsFromText } from '../src/lib/swimrankings';

/*
 * Rien d'inventé : heure publiée de la série, sinon de l'épreuve, sinon début de la session ; passages officiels
 * avec leurs trous ; engagement et temps nagé sans titre de colonne. Noms, clubs et temps fictifs.
 */

const heat = (id: number, no: number, time?: string) => `<HEAT heatid="${id}" number="${no}"${time ? ` daytime="${time}"` : ''} />`;
const event = (id: number, no: number, heats: string, time?: string) =>
  `<EVENT eventid="${id}" number="${no}" gender="F" round="TIM"${time ? ` daytime="${time}"` : ''}><SWIMSTYLE distance="100" relaycount="1" stroke="FREE" /><HEATS>${heats}</HEATS></EVENT>`;
const result = (ev: number, ht: number, id: number) => `<RESULT eventid="${ev}" heatid="${ht}" resultid="${id}" lane="3" swimtime="00:01:10.00" entrytime="00:01:12.00" />`;
const LEF = `<LENEX><MEETS><MEET name="Meeting fictif" city="Fictiville" course="SCM"><SESSIONS><SESSION number="1" date="2026-12-05" daytime="09:00"><EVENTS>
${event(1, 1, heat(11, 1, '09:00') + heat(12, 2, '9:03'), '09:00')}${event(2, 2, heat(21, 1), '09:20')}${event(3, 3, heat(31, 1, '00:00'))}
</EVENTS></SESSION></SESSIONS><CLUBS><CLUB name="Club A"><ATHLETES><ATHLETE firstname="Alice" lastname="Fictif" birthdate="2014-01-01" gender="F"><RESULTS>
${result(1, 12, 101)}${result(2, 21, 102)}${result(3, 31, 103)}</RESULTS></ATHLETE></ATHLETES></CLUB></CLUBS></MEET></MEETS></LENEX>`;

describe('heures publiées par l’organisateur', () => {
  it('fichier LENEX : heure de la série, sinon de l’épreuve, sinon début de la session', () => {
    const m = parseLenex(LEF)!;
    expect(m.athletes[0].swims.map((s) => [s.eventNo, s.startTime, s.sessionStart])).toEqual([
      [1, '09:03', undefined],
      [2, '09:20', undefined],
      [3, undefined, '09:00'],
    ]);
    expect(sheetFromLenex(m, 1, 'TIM')!.heats.map((h) => [h.heat, h.start])).toEqual([[2, '09:03']]);
    // Pas d'heure de série dans le fichier : aucune n'est calculée
    expect(sheetFromLenex(m, 2, 'TIM')!.heats[0].start).toBeUndefined();
  });

  it('page de la compétition : la finale ne prend pas l’heure des séries du même numéro', () => {
    const row = (...c: string[]) => `<tr class="trList1">${c.map((x) => `<td>${x}</td>`).join('')}</tr>`;
    const session = (t: string) => `<tr><td class="title1" colspan="8">${t}</td></tr>`;
    const p = parseMeetProgram(
      [
        session('1 - samedi 5 décembre 2026 - 05/12/2026 - 9:00'),
        row('5.', 'Dames', '200m 4 nages', 'Eliminatoire', '13 ans et plus', 'Séries', '', '10:40'),
        session('2 - samedi 5 décembre 2026 - 05/12/2026 - 16:00'),
        row('5.', 'Dames', '200m 4 nages', 'Finale', '13 ans et plus', 'Séries', '', '16:10'),
        row('6.', 'Dames', '50m Dos', 'Finale directe', '13 ans et plus', 'Séries', '', ''),
      ].join(''),
    );
    expect(officialStart(p, 5, 'HEAT')).toEqual({ startTime: '10:40' });
    expect(officialStart(p, 5, 'FINAL')).toEqual({ startTime: '16:10' });
    expect(officialStart(p, 6, 'TIM')).toEqual({ sessionStart: '16:00' });
    expect(officialStart(p, 6, 'TIM', '16:25')).toEqual({ startTime: '16:25' });
    expect(officialStart(undefined, 6, 'TIM')).toEqual({});
  });
});

describe('données officielles lues telles quelles', () => {
  it('passage non publié : un trou, jamais une valeur calculée', () => {
    expect(splitsFromText('32.10 - 1:45.33', 200, 14200)?.splits.slice(0, 3)).toEqual([3210, undefined, 10533]);
  });

  it('engagement, temps nagé puis points sans titre de colonne : le second est le temps nagé', () => {
    const s = parseResultSheet(['Epreuve 4   Garçons, 100m Libre', 'Rang   Nom   AN   Club', 'Minime   Liste résultats', '1.   MARTIN, Hugo   08   CLUB A   58.82   58.76   508'].join('\n'));
    const r = s.results.flatMap((g) => g.rows)[0];
    expect([r.entryCs, r.timeCs, r.points]).toEqual([5882, 5876, 508]);
  });
});
