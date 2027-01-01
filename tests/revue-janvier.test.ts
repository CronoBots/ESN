/** Revue de janvier 2027 : un test par défaut corrigé (nageurs, compétitions et temps fictifs). */
import { describe, expect, it, vi } from 'vitest';
import { medalSwims } from '../src/lib/medals';
import { meetQualifications, meetRecap } from '../src/lib/meetRecap';
import type { Championship } from '../src/lib/qualifying';
import { bestRelay, type RelayCandidate } from '../src/lib/relays';
import { parseLenex } from '../src/lib/lenex';
import { buildMeetCalendar } from '../src/lib/ics';
import { clubRecordLines } from '../src/lib/clubRecordLines';
import { actions, getState } from '../src/store/store';
import { inParallel, sendPush } from '../scripts/push-send';
import type { Meet, Swim, Swimmer } from '../src/store/types';

const sw = (o: Partial<Swimmer> = {}): Swimmer => ({
  id: 'a', firstName: 'Lou', lastName: 'DUPONT', gender: 'F', birthYear: 2014, color: 0, relation: 'followed', favorite: false, member: true, createdAt: 0, ...o,
});
let n = 0;
const swim = (o: Partial<Swim>): Swim => ({
  id: `s${n++}`, swimmerId: 'a', meetId: 'm', context: 'competition', date: '2026-11-21', distance: 100, stroke: 'FREE', course: 'SCM',
  timeCs: 6500, status: 'OK', round: 'TIM', source: 'live', createdAt: 0, updatedAt: 0, ...o,
});

// Écrans lus sans navigateur : juste ce qu'il faut pour les charger
vi.stubGlobal('window', { location: { hash: '', pathname: '/', search: '' }, addEventListener() {}, removeEventListener() {}, history: { state: null, replaceState() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }) });
vi.stubGlobal('document', { addEventListener() {}, documentElement: { classList: { toggle() {}, add() {} }, dataset: {}, style: {} }, visibilityState: 'visible', querySelector: () => null });
vi.stubGlobal('history', { state: null, replaceState() {}, scrollRestoration: 'auto' });
vi.stubGlobal('location', { hash: '', pathname: '/', search: '', href: 'https://exemple.test/', origin: 'https://exemple.test' });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
const { matches } = await import('../src/screens/Club');
const { toastMs } = await import('../src/components/ui');

describe('recherche d’un nageur', () => {
  it('« nom prénom » comme « prénom nom », et l’année de naissance', () => {
    for (const q of ['dupont lou', 'Lou Dupont', 'lou', '2014', 'dupont 2014', '']) expect(matches(sw(), q), q).toBe(true);
    for (const q of ['dupont emma', '2012']) expect(matches(sw(), q), q).toBe(false);
  });
});

describe('médailles et temps limites', () => {
  it('place de série : pas de médaille dès que le nageur est en finale, même disqualifié ou pas encore passé', () => {
    const heat = swim({ round: 'HEAT', place: 1 });
    expect(medalSwims([heat])).toHaveLength(1);
    expect(medalSwims([heat, swim({ round: 'FINAL', status: 'DSQ', timeCs: null })])).toEqual([]);
  });

  it('récap du samedi : la série n’est pas un podium quand la finale est nagée le dimanche', () => {
    const swims = [swim({ round: 'HEAT', place: 1 }), swim({ round: 'FINAL', place: 5, date: '2026-11-22' })];
    expect(meetRecap('m', swims, [sw()], new Map(), '2026-11-21').board.flatMap((b) => b.medals)).toEqual([]);
  });

  it('temps limite atteint en série, finale plus rapide le même jour : signalé une fois', () => {
    const c = {
      id: 'c', name: 'Championnat', course: 'SCM', until: '2027-02-10', edition: 2027, limitsEdition: 2027, accepts: ['SCM'], source: '',
      window: { from: '2026-09-01', to: '2027-02-01' }, limits: { F: { '100-FREE': { '13': 6600 } }, M: {} }, provisional: false,
    } as unknown as Championship;
    const heat = swim({ round: 'HEAT', timeCs: 6500 });
    const final = swim({ round: 'FINAL', timeCs: 6450 });
    expect(meetQualifications([heat, final], [heat, final], [sw()], [c]).map((q) => q.swim.id)).toEqual([heat.id]);
  });
});

it('relais mixte 4 nages : équipe trouvée même si les 8 plus rapides sont des garçons', () => {
  const c = (id: string, gender: 'F' | 'M', t: number): RelayCandidate => ({ id, gender, best: { BACK: t, BREAST: t, FLY: t, FREE: t } });
  const cands = [...Array.from({ length: 9 }, (_, i) => c(`g${i}`, 'M', 3000 + i)), ...Array.from({ length: 4 }, (_, i) => c(`f${i}`, 'F', 4000 + i))];
  expect(bestRelay(cands, 'MEDLEY', 'X')?.legs.map((l) => l.swimmerId).sort()).toEqual(['f0', 'f1', 'g0', 'g1']);
});

it('LENEX : « 17 ans et plus » plus précis que « toutes catégories », quel que soit l’ordre du fichier', () => {
  const all = '<AGEGROUP agegroupid="1" agemin="-1" agemax="-1"><RANKINGS><RANKING place="5" resultid="11"/></RANKINGS></AGEGROUP>';
  const open = '<AGEGROUP agegroupid="2" agemin="17" agemax="-1"><RANKINGS><RANKING place="2" resultid="11"/></RANKINGS></AGEGROUP>';
  const xml = (groups: string) => `<?xml version="1.0"?><LENEX version="3.0"><MEETS><MEET name="Fictif" city="Testville" course="SCM"><SESSIONS><SESSION number="1" date="2026-11-28"><EVENTS>
<EVENT eventid="1" number="1" round="TIM" gender="F"><SWIMSTYLE distance="100" stroke="FREE" relaycount="1"/><AGEGROUPS>${groups}</AGEGROUPS></EVENT></EVENTS></SESSION></SESSIONS>
<CLUBS><CLUB name="Club Test"><ATHLETES><ATHLETE athleteid="1" firstname="Lou" lastname="Dupont" gender="F" birthdate="2008-01-01"><RESULTS><RESULT resultid="11" eventid="1" swimtime="00:01:05.00"/></RESULTS></ATHLETE></ATHLETES></CLUB></CLUBS></MEET></MEETS></LENEX>`;
  for (const g of [all + open, open + all]) expect(parseLenex(xml(g))!.athletes[0].swims[0].place).toBe(2);
});

it('calendrier : une course sans heure n’est pas perdue', () => {
  const meet: Meet = { id: 'm', name: 'Meeting fictif', course: 'SCM', startDate: '2026-11-21', createdAt: 0 };
  const ics = buildMeetCalendar(meet, [swim({ startTime: '09:30' }), swim({ stroke: 'BACK' })], [sw()]);
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(ics).toMatch(/DESCRIPTION:Heure pas encore connue.*Lou 100\sm Dos/);
});

it('record du club : pas deux fois la même ligne quand l’absolu est celui des 18 ans et plus', () => {
  const entry = (section: string) => ({ section, gender: 'F', distance: 100, stroke: 'FREE', timeCs: 5800, holder: 'MARTIN Zoé', date: '2020-01-01' });
  const lines = clubRecordLines({ swims: [], swimmers: [sw({ birthYear: 2005 })], officialRecords: { records: [entry('seniors'), entry('all')] } } as never, sw({ birthYear: 2005 }), 'SCM', 100, 'FREE', 2026);
  expect(lines.map((l) => l.label)).toEqual(['filles, tous âges']);
});

it('message à l’écran : affiché le temps de le lire', () => {
  expect(toastMs('Tout est à jour')).toBe(2600);
  expect(toastMs('x'.repeat(90))).toBe(6600);
  expect(toastMs('x'.repeat(500))).toBe(9000);
});

describe('données du téléphone', () => {
  it('« Effacer toutes les données » garde la clé du club', () => {
    actions.updateSettings({ club: { code: 'ESN-TEST-AAAA-BBBB-CCCC' } as never });
    actions.resetAll(true);
    expect(getState().settings.club).toBeUndefined();
    expect(getState().settings.lockedOut?.code).toBe('ESN-TEST-AAAA-BBBB-CCCC');
    actions.resetAll();
    expect(getState().settings.lockedOut).toBeUndefined();
  });
});

describe('envoi des notifications', () => {
  const t = { endpoint: 'https://exemple.test/a', p256dh: '', auth: '' };
  const msg = { title: 'T', body: 'B', tag: 't', url: './' };
  const o = { TTL: 60, urgency: 'normal' as const };
  const run = (codes: (number | undefined | 'ok')[]) => {
    let calls = 0;
    const send = async (_t: unknown, _p: string, opt: { timeout: number }) => {
      expect(opt.timeout).toBeGreaterThan(0);
      const c = codes[Math.min(calls++, codes.length - 1)];
      if (c !== 'ok') throw Object.assign(new Error('refus'), { statusCode: c });
    };
    return sendPush(t, msg, o, { send, pauses: [0, 0] }).then((r) => `${r}:${calls}`);
  };
  it('service saturé ou en panne : nouvel essai ; expiré : retiré ; muet : abandonné', async () => {
    expect(await run([429, 503, 'ok'])).toBe('sent:3');
    expect(await run([410])).toBe('gone:1');
    expect(await run([403])).toBe('refused:1');
    expect(await run([undefined])).toBe('dead:2');
  });
  it('un téléphone bloqué ne retient pas les suivants', async () => {
    const done: number[] = [];
    await inParallel([0, 1, 2, 3], async (i) => {
      if (i === 0) await new Promise((r) => setTimeout(r, 30));
      done.push(i);
    }, 2);
    expect(done).toEqual([1, 2, 3, 0]);
  });
});
