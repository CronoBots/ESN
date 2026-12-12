import { describe, expect, it } from 'vitest';
import * as txt from '../src/lib/notifyText';
import type { Message, NotifyEntry, NotifyResult } from '../src/lib/notifyText';
import { lastDoneEvent, livePlan, paceRate, pageUpdatedAt, hhmm, toMinutes } from '../src/lib/liveProgress';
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
    expect(pageUpdatedAt('Dernière actualisation 12-12-26 17:10')).toEqual({ date: '2026-12-12', minutes: 1030 });
    expect(pageUpdatedAt('<span>Last updated 12/12/2026 17:37</span>')).toEqual({ date: '2026-12-12', minutes: 1057 });
    expect(pageUpdatedAt('Dernière actualisation 31-02-26 9:12')).toBeNull();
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

describe('horaire recalé sur le rythme réel de la session', () => {
  // Session fictive de 12 épreuves de 10 minutes (4 séries à 1:45.00 + 45 s), de 9:00 à 11:00
  const sheet = Array.from({ length: 4 }, (_, i) => `Série ${i + 1} de 4\n3 A, B   14   CLUBA   1:45.00`).join('\n');
  const nos = Array.from({ length: 12 }, (_, i) => i + 1);
  const sessions: MeetSession[] = [
    { date: '2026-12-05', start: '09:00', events: nos.map((no) => ({ no, distance: 100 })) },
    { date: '2026-12-05', start: '14:00', events: [{ no: 13, distance: 100 }] },
  ];
  const sheets = new Map([...nos, 13].map((no) => [no, sheet]));
  const none = () => false;
  const upTo = (n: number) => (no: number) => no <= n;
  const at = (minutes: string) => ({ date: '2026-12-05', minutes: toMinutes(minutes) });

  it('rythme : durée réelle sur durée estimée, pris en compte peu à peu et borné', () => {
    // 1 heure prévue, 1 h 12 réelle : 20 % plus lent, pris aux deux tiers (pleinement après 1 h 30)
    expect(paceRate(540, 600, 612)).toBe(1.133);
    expect(paceRate(540, 630, 648)).toBe(1.2);
    expect(paceRate(540, 600, 594)).toBe(0.933);
    // Moins de 15 minutes de programme : un retard au départ, pas un rythme
    expect(paceRate(540, 550, 560)).toBe(1);
    // Borné : de 20 % plus rapide à 20 % plus lent
    expect(paceRate(540, 630, 720)).toBe(1.2);
    expect(paceRate(540, 630, 580)).toBe(0.8);
  });

  it('session plus lente que prévu : le retard grandit pour les épreuves lointaines', () => {
    // 6 épreuves finies à 10:12 au lieu de 10:00
    const p = livePlan(sessions, sheets, upTo(6), none, at('10:12'));
    expect(p.progress).toEqual({ date: '2026-12-05', lastDone: 6, next: 7, delayMin: 12 });
    expect([6, 7, 8, 12].map((no) => p.events.get(no)?.time)).toEqual(['09:50', '10:12', '10:23', '11:09']);
    // Heures prévues gardées à côté ; session suivante inchangée
    expect(p.planned.get(12)?.time).toBe('10:50');
    expect(p.events.get(13)?.time).toBe('14:00');
    // Départ d'une série de l'épreuve 9 prévu à 10:25 → 10:40 ; une épreuve terminée ou d'une autre session ne bouge pas
    expect(p.shift(9, '10:25')).toBe('10:40');
    expect(p.shift(3, '09:25')).toBe('09:25');
    expect(p.shift(13, '14:05')).toBe('14:05');
  });

  it('session plus rapide que prévu : l’avance grandit aussi', () => {
    const p = livePlan(sessions, sheets, upTo(6), none, at('09:54'));
    expect(p.progress?.delayMin).toBe(-6);
    expect([7, 12].map((no) => p.events.get(no)?.time)).toEqual(['09:54', '10:41']);
  });

  it('début de session : l’écart seul, reporté tel quel', () => {
    const p = livePlan(sessions, sheets, upTo(1), none, at('09:14'));
    expect([2, 12].map((no) => p.events.get(no)?.time)).toEqual(['09:14', '10:54']);
  });

  it('dernière épreuve terminée du jour : dans la dernière session qui a des résultats', () => {
    expect(lastDoneEvent(sessions, upTo(6), '2026-12-05')).toBe(6);
    expect(lastDoneEvent(sessions, (no) => no <= 13, '2026-12-05')).toBe(13);
    expect(lastDoneEvent(sessions, upTo(6), '2026-12-06')).toBeUndefined();
    expect(lastDoneEvent(sessions, none, '2026-12-05')).toBeUndefined();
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
