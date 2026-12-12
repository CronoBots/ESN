import { describe, expect, it } from 'vitest';
import { byEvent, poolsidePlan } from '../src/lib/poolside';
import { poolsideText } from '../src/lib/poolsideText';
import type { ProgramEvent } from '../src/lib/heatSheet';
import type { Swim, Swimmer } from '../src/store/types';

const DAY = '2099-12-12';
let n = 0;
const swim = (swimmerId: string, eventNo: number, startTime: string, extra: Partial<Swim> = {}): Swim =>
  ({
    id: `s${++n}`,
    swimmerId,
    meetId: 'm1',
    context: 'competition',
    date: DAY,
    startTime,
    distance: 50,
    stroke: 'BREAST',
    course: 'SCM',
    status: 'OK',
    round: 'TIM',
    eventNo,
    heat: 1,
    lane: 4,
    source: 'live',
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }) as Swim;
const ev = (no: number, time: string): ProgramEvent => ({ no, time, date: DAY, session: 1, distance: 50, stroke: 'BREAST', relay: 1, round: 'TIM' });
const events = [ev(2, '09:00'), ev(4, '09:20'), ev(6, '09:35'), ev(8, '09:55'), ev(10, '10:15'), ev(12, '10:35')];
const at = (h: number, m: number) => h * 60 + m;

describe('bord de bassin : ordre de passage du club', () => {
  const swims = [
    swim('lina', 12, '10:40'),
    swim('arthur', 2, '09:10', { timeCs: 4500 }),
    swim('zoe', 6, '09:40', { heat: 2, lane: 3 }),
    swim('lina', 8, '10:00'),
    swim('arthur', 10, '10:20'),
    swim('zoe', 4, '09:25'),
    swim('leo', 6, '09:38', { heat: 1, lane: 5 }),
  ];
  const program = { events, results: new Set([2, 4]) };

  it('dans l’eau, à l’appel (moins de 25 min), ensuite, terminé ; dans l’ordre des séries', () => {
    const plan = poolsidePlan(swims, { day: DAY, today: DAY, nowMin: at(9, 50), program });
    expect(plan.current?.no).toBe(6);
    expect(plan.delayMin).toBe(0);
    const state = (no: number) => plan.items.filter((i) => i.swim.eventNo === no).map((i) => i.state);
    expect(state(2)).toEqual(['done']);
    // Résultats de l'épreuve 4 publiés, temps pas encore relu
    expect(plan.items.find((i) => i.swim.eventNo === 4)).toMatchObject({ state: 'done', pending: true });
    expect(state(6)).toEqual(['water', 'water']);
    expect(state(8)).toEqual(['call']);
    expect(state(10)).toEqual(['next']);
    expect(state(12)).toEqual(['next']);
    // Série 1 avant la série 2 de la même épreuve, puis regroupées sous l'épreuve
    const six = plan.items.filter((i) => i.swim.eventNo === 6).map((i) => i.swim.swimmerId);
    expect(six).toEqual(['leo', 'zoe']);
    expect(byEvent(plan.items).map((g) => g.length)).toEqual([1, 1, 2, 1, 1, 1]);
  });

  it('retard : l’épreuve suivante aurait dû commencer, les heures sont recalées', () => {
    const plan = poolsidePlan(swims, { day: DAY, today: DAY, nowMin: at(10, 5), program });
    expect(plan.delayMin).toBe(10);
    const ten = plan.items.find((i) => i.swim.eventNo === 10)!;
    expect(ten).toMatchObject({ planned: '10:20', at: '10:30', state: 'call' });
    expect(plan.items.find((i) => i.swim.eventNo === 12)).toMatchObject({ at: '10:50', state: 'next' });
  });

  it('avant la compétition (veille) : tout au programme, sans état en direct', () => {
    const plan = poolsidePlan(swims.filter((s) => s.timeCs == null), { day: DAY, today: '2099-12-11', nowMin: at(20, 0), program });
    expect(plan.current).toBeUndefined();
    expect(plan.items.every((i) => i.state === 'next')).toBe(true);
    expect(plan.items.map((i) => i.swim.eventNo)).toEqual([4, 6, 6, 8, 10, 12]);
  });

  it('sans programme de l’organisateur : l’heure de la série seule décide de l’appel', () => {
    const plan = poolsidePlan(swims, { day: DAY, today: DAY, nowMin: at(9, 50), program: null });
    expect(plan.current).toBeUndefined();
    // L'heure de la série est passée, pas encore de résultat : dans l'eau
    expect(plan.items.filter((i) => i.swim.eventNo === 6).map((i) => i.state)).toEqual(['water', 'water']);
    expect(plan.items.find((i) => i.swim.eventNo === 8)!.state).toBe('call');
    expect(plan.items.find((i) => i.swim.eventNo === 12)!.state).toBe('next');
  });

  it('feuille de route à partager : épreuves, heure, série et ligne ; temps des courses nagées', () => {
    const plan = poolsidePlan(swims, { day: DAY, today: DAY, nowMin: at(9, 50), program });
    const names = new Map(
      ['lina', 'arthur', 'zoe', 'leo'].map((id) => [id, { id, firstName: id.charAt(0).toUpperCase() + id.slice(1), lastName: 'EXEMPLE' } as Swimmer]),
    );
    const text = poolsideText({ name: 'Meeting Test' }, DAY, plan.items, names);
    expect(text).toContain('Meeting Test · sam. 12/12');
    expect(text).toContain('≈ 09:38 · Ép. 6 · 50 m Brasse');
    expect(text).toContain('  Leo E. : série 1, ligne 5');
    expect(text).toContain('  Arthur E. : 45.00');
    expect(text).toContain('https://cronobots.github.io/ESN/');
  });
});
