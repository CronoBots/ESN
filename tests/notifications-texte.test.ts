import { describe, expect, it } from 'vitest';
import * as txt from '../src/lib/notifyText';
import type { Message, NotifyEntry, NotifyResult } from '../src/lib/notifyText';
import { livePlan, pageUpdatedAt, hhmm, toMinutes } from '../src/lib/liveProgress';
import type { MeetSession } from '../src/lib/heatSheet';

/*
 * Notifications du robot : texte d'un résultat (comparaison au record, course suivante, bilan du jour), du
 * rappel avant une course (avancement de la compétition), et horaire recalé sur l'avancement réel.
 * Nageur, compétition et temps fictifs.
 */

// Les libellés d'épreuve gardent une espace insécable (« 100 m ») : comparés ici en espaces simples
const plain = (s: string) => s.replace(/\u00a0/g, ' ');
const msg = (m: Message): Message => ({ title: plain(m.title), body: plain(m.body) });
const resultMessage = (...a: Parameters<typeof txt.resultMessage>) => msg(txt.resultMessage(...a));
const resultsMessage = (...a: Parameters<typeof txt.resultsMessage>) => msg(txt.resultsMessage(...a));
const soonMessage = (...a: Parameters<typeof txt.soonMessage>) => msg(txt.soonMessage(...a));
const entryLine = (e: NotifyEntry) => plain(txt.entryLine(e));
const { delayText } = txt;

const NAME = 'Hugo FICTIF';
const r = (x: Partial<NotifyResult>): NotifyResult => ({ eventNo: 8, distance: 100, stroke: 'BREAST', round: 'TIM', date: '2026-12-05', status: 'OK', timeCs: 8737, place: 5, ...x });
const next: NotifyEntry = { eventNo: 12, distance: 200, stroke: 'FLY', round: 'TIM', date: '2026-12-05', startTime: '11:43', heat: 2, lane: 4, entryCs: 16235 };

describe('notification d’un résultat', () => {
  it('plus lent que son record : l’écart et l’ancien record, puis sa course suivante (heure, série, couloir)', () => {
    expect(resultMessage(NAME, r({}), 8578, { today: '2026-12-05', next })).toEqual({
      title: 'Hugo FICTIF',
      body: '100 m Brasse · 1:27.37 · 5e place\nÀ 1.59 de son record (1:25.78)\nEnsuite : 200 m Papillon vers 11:43 · série 2, couloir 4',
    });
  });

  it('record perso : le gain et l’ancien record ; titre sans emoji (le nom seul), quelle que soit la place', () => {
    const m = resultMessage(NAME, r({ place: 3, timeCs: 8510 }), 8578, { today: '2026-12-05', next });
    expect(m.title).toBe('Hugo FICTIF');
    expect(m.body.split('\n').slice(0, 2)).toEqual(['100 m Brasse · 1:25.10 · 3e place', 'Record perso −0.68 (avant : 1:25.78)']);
    // Séries : « 2e des séries » ; finale : précisée
    expect(resultMessage(NAME, r({ round: 'HEAT', place: 2 }), 8578).body.split('\n')[0]).toBe('100 m Brasse · 1:27.37 · 2e des séries');
    expect(resultMessage(NAME, r({ round: 'FINAL', place: 1 }), 8578).body.split('\n')[0]).toBe('100 m Brasse (finale) · 1:27.37 · 1re place');
    expect(txt.medalOf({ status: 'OK', place: 3, round: 'TIM' })).toBe(true);
    expect(txt.medalOf({ status: 'OK', place: 2, round: 'HEAT' })).toBe(false);
  });

  it('premier temps : comparé au temps d’engagement ; égalité ; disqualification', () => {
    expect(resultMessage(NAME, r({ entryCs: 9000 }), undefined).body.split('\n')[1]).toBe('Premier temps · engagé en 1:30.00');
    expect(resultMessage(NAME, r({}), undefined).body.split('\n')[1]).toBe('Premier temps sur cette épreuve');
    expect(resultMessage(NAME, r({}), 8737).body.split('\n')[1]).toBe('Égale son record perso (1:27.37)');
    const dq = resultMessage(NAME, r({ status: 'DSQ', timeCs: undefined, place: undefined }), 8578);
    expect(dq).toEqual({ title: 'Hugo FICTIF', body: '100 m Brasse · Disqualification' });
  });

  it('dernière course du jour : son bilan, puis sa course du lendemain', () => {
    const day = [
      { pb: true, medal: false },
      { pb: false, medal: true },
      { pb: true, medal: true },
    ];
    expect(resultMessage(NAME, r({}), 8578, { today: '2026-12-05', day }).body.split('\n')[2]).toBe('Sa journée : 3 courses · 2 records perso · 2 podiums');
    const sunday = { ...next, date: '2026-12-06', startTime: '08:53', heat: 6, lane: 3 };
    expect(resultMessage(NAME, r({}), 8578, { today: '2026-12-05', next: sunday, day }).body.split('\n').slice(2)).toEqual([
      'Sa journée : 3 courses · 2 records perso · 2 podiums',
      'Ensuite : 200 m Papillon dim. 6/12 vers 08:53 · série 6, couloir 3',
    ]);
    // Une seule course dans la journée : pas de bilan
    expect(resultMessage(NAME, r({}), 8578, { today: '2026-12-05', day: day.slice(0, 1) }).body.split('\n')).toHaveLength(2);
  });

  it('plusieurs résultats d’un coup : une ligne par course, records comptés dans le titre', () => {
    const m = resultsMessage(
      NAME,
      [
        { r: r({}), best: 8578 },
        { r: r({ eventNo: 12, distance: 200, stroke: 'FLY', timeCs: 16000, place: 2 }), best: 16235 },
        { r: r({ eventNo: 25, distance: 100, stroke: 'BACK', timeCs: 8089, place: 9 }), best: undefined },
      ],
      { today: '2026-12-05' },
    );
    expect(m.title).toBe('Hugo FICTIF');
    expect(m.body).toBe('3 résultats · 1 record perso\n100 m Brasse 1:27.37 · 5e · à 1.59 du record\n200 m Papillon 2:40.00 · 2e · record perso −2.35\n100 m Dos 1:20.89 · 9e · 1er temps');
  });
});

describe('rappel avant une course et avancement de la compétition', () => {
  it('épreuve, heure estimée, série, couloir, engagement, puis où en est la piscine', () => {
    expect(soonMessage(NAME, next, { date: '2026-12-05', lastDone: 9, next: 10, delayMin: 12 })).toEqual({
      title: 'Hugo FICTIF',
      body: 'Bientôt dans l’eau : 200 m Papillon vers 11:43\nSérie 2, couloir 4 · engagé en 2:42.35\nÉpreuve 12 · en cours : épreuve 10 · 12 min de retard sur l’horaire estimé',
    });
    expect(soonMessage(NAME, next, { date: '2026-12-05', lastDone: 11, next: 12, delayMin: -2 }).body.split('\n')[2]).toBe('Épreuve 12 · c’est l’épreuve suivante · dans les temps');
    // Avancement d'un autre jour : pas de ligne
    expect(soonMessage(NAME, next, { date: '2026-12-06', lastDone: 3, next: 4, delayMin: 0 }).body.split('\n')).toHaveLength(2);
    expect(delayText(-8)).toBe('8 min d’avance sur l’horaire estimé');
  });

  it('programme publié : jour, heure estimée, épreuve, série et couloir', () => {
    expect(entryLine(next)).toBe('sam. 5/12 vers 11:43 · 200 m Papillon · série 2, couloir 4');
    expect(entryLine({ ...next, startTime: undefined, heat: undefined, round: 'FINAL' })).toBe('sam. 5/12 · 200 m Papillon (finale)');
  });
});

describe('horaire recalé sur l’avancement réel', () => {
  // Session fictive : 3 épreuves de 100 m, chacune 2 séries (1:20.00 et 1:10.00) : 4 minutes chacune
  const sheet = 'Série 1 de 2\n3 A, B   14   CLUBA   1:20.00\nSérie 2 de 2\n3 C, D   14   CLUBB   1:10.00';
  const sessions: MeetSession[] = [{ date: '2026-12-05', start: '09:00', events: [1, 2, 3].map((no) => ({ no, distance: 100 })) }];
  const sheets = new Map([1, 2, 3].map((no) => [no, sheet]));
  const none = () => false;

  it('heure de la page de la compétition (« Dernière actualisation »)', () => {
    expect(pageUpdatedAt('<div id="lastupdate">Dernière actualisation 05/12/2026 9:12</div>')).toEqual({ date: '2026-12-05', minutes: 552 });
    expect(pageUpdatedAt('Rien')).toBeNull();
    expect(hhmm(toMinutes('09:12') + 75)).toBe('10:27');
  });

  it('sans résultat publié : l’horaire estimé', () => {
    const p = livePlan(sessions, sheets, none, none, null);
    expect([1, 2, 3].map((no) => p.events.get(no)?.time)).toEqual(['09:00', '09:04', '09:08']);
    expect(p.progress).toBeUndefined();
  });

  it('épreuve 1 terminée à 9:12 au lieu de 9:04 : 8 minutes de retard reportées sur la suite', () => {
    const p = livePlan(sessions, sheets, (no) => no === 1, none, { date: '2026-12-05', minutes: toMinutes('09:12') });
    expect([1, 2, 3].map((no) => p.events.get(no)?.time)).toEqual(['09:00', '09:12', '09:16']);
    expect(p.progress).toEqual({ date: '2026-12-05', lastDone: 1, next: 2, delayMin: 8 });
  });

  it('en avance ; écart invraisemblable ignoré ; autre jour ignoré', () => {
    const early = livePlan(sessions, sheets, (no) => no <= 2, none, { date: '2026-12-05', minutes: toMinutes('09:05') });
    expect(early.events.get(3)?.time).toBe('09:05');
    expect(early.progress?.delayMin).toBe(-3);
    expect(livePlan(sessions, sheets, (no) => no === 1, none, { date: '2026-12-05', minutes: toMinutes('15:00') }).progress).toBeUndefined();
    expect(livePlan(sessions, sheets, (no) => no === 1, none, { date: '2026-12-06', minutes: toMinutes('09:12') }).progress).toBeUndefined();
  });

  it('session terminée : pas d’épreuve suivante', () => {
    const p = livePlan(sessions, sheets, () => true, none, { date: '2026-12-05', minutes: toMinutes('09:14') });
    expect(p.progress).toEqual({ date: '2026-12-05', lastDone: 3, delayMin: 2 });
  });
});

describe('rappel « À l’appel » groupé (entraîneur qui suit son groupe)', () => {
  const e = (startTime: string, eventNo: number, heat: number, lane: number, extra: Partial<NotifyEntry> = {}): NotifyEntry => ({
    eventNo,
    distance: 50,
    stroke: 'BREAST',
    round: 'TIM',
    date: '2026-12-13',
    startTime,
    heat,
    lane,
    ...extra,
  });

  it('une ligne courte par nageur, dans l’ordre de passage ; le retard en titre', () => {
    const m = txt.callMessage(
      [
        { name: 'Hugo F.', e: e('10:58', 12, 2, 5, { distance: 100, stroke: 'FREE' }) },
        { name: 'Lina E.', e: e('10:42', 10, 3, 4) },
      ],
      { date: '2026-12-13', lastDone: 8, next: 9, delayMin: 7 },
    );
    expect(m.title).toBe('À l’appel : 2 nageurs · 7 min de retard');
    expect(m.body).toBe('10:42 · Lina E. · S3 L4 · 50 BR\n10:58 · Hugo F. · S2 L5 · 100 NL');
  });

  it('au-delà de 4 nageurs : les 3 premiers, puis le nombre des autres ; à l’heure, pas de retard affiché', () => {
    const list = ['A.', 'B.', 'C.', 'D.', 'E.'].map((name, i) => ({ name, e: e(`10:4${i}`, 10, i + 1, 4) }));
    const m = txt.callMessage(list, { date: '2026-12-13', lastDone: 8, next: 9, delayMin: 2 });
    expect(m.title).toBe('À l’appel : 5 nageurs');
    expect(m.body.split('\n')).toEqual(['10:40 · A. · S1 L4 · 50 BR', '10:41 · B. · S2 L4 · 50 BR', '10:42 · C. · S3 L4 · 50 BR', '+ 2 autres nageurs']);
  });
});
