import { describe, expect, it } from 'vitest';
import { addMonths, agendaItems, agendaRange, agendaStep, itemsOn, monthWeeks, seasonMonths, weekDays } from '../src/lib/agenda';
import { parseClubCalendar } from '../src/lib/clubCalendar';
import type { Meet } from '../src/store/types';

const cal = parseClubCalendar({
  events: [{ start: '2027-01-23', end: '2027-01-24', city: 'Seraing', name: 'Janus', groups: ['A', 'B'] }],
  stages: [{ start: '2027-04-25', end: '2027-05-02', city: 'Vittel', name: 'Stage', groups: [] }],
  notices: [{ title: 'Fêtes', text: '', sessions: [{ date: '2026-12-28', time: '18 h – 20 h', groups: ['A'] }, { date: '2026-12-29', time: '18 h – 20 h', groups: ['C'] }] }],
  weekly: { title: 'Semaine', from: '2027-01-04', until: '2027-06-30', slots: [{ day: 1, time: '18 h – 20 h', groups: ['A'] }] },
})!;
const meet: Meet = { id: 'm1', name: 'Coupe', startDate: '2026-12-31', endDate: '2027-01-02', course: 'SCM', createdAt: 0 };
const of = (who: Parameters<typeof agendaItems>[0]['who'], from: string, to: string) =>
  agendaItems({ cal, meets: [meet], events: cal.events, who }, from, to).map((i) => `${i.kind} ${i.start}`);

describe('calendrier semaine / mois / saison', () => {
  it('semaine du lundi au dimanche, à cheval sur deux années', () => {
    expect(weekDays('2027-01-03')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  });

  it('mois : semaines complètes ; février 2027 commence un lundi et tient en quatre semaines', () => {
    expect(monthWeeks('2027-02-14')).toHaveLength(4);
    const jan = monthWeeks('2027-01-15').flat();
    expect([jan[0], jan[jan.length - 1]]).toEqual(['2026-12-28', '2027-01-31']);
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-01');
  });

  it('saison : de septembre à août', () => {
    const m = seasonMonths('2027-02-10');
    expect([m[0], m[11], m.length]).toEqual(['2026-09-01', '2027-08-01', 12]);
    expect(agendaRange('season', '2026-09-01')).toEqual({ from: '2026-09-01', to: '2027-08-31' });
  });

  it('période précédente et suivante', () => {
    expect(agendaStep('week', '2026-12-30', 1)).toBe('2027-01-04');
    expect(agendaStep('month', '2027-01-31', -1)).toBe('2026-12-01');
    expect(seasonMonths(agendaStep('season', '2027-02-10', -1))[0]).toBe('2025-09-01');
  });

  it('club : compétitions, stages, séances exceptionnelles et habituelles, dans l’ordre', () => {
    expect(of(undefined, '2026-12-28', '2027-01-04')).toEqual(['training 2026-12-28', 'training 2026-12-29', 'meet 2026-12-31', 'training 2027-01-04']);
    // Stage commencé le mois d'avant : encore là en mai
    expect(of(undefined, '2027-05-01', '2027-05-02')).toEqual(['stage 2027-04-25']);
  });

  it('nageur : seulement les séances de son groupe ; groupe inconnu ou ancien membre, aucune', () => {
    expect(of({ member: true, group: 'C' }, '2026-12-28', '2026-12-30')).toEqual(['training 2026-12-29']);
    expect(of({ member: true }, '2026-12-28', '2026-12-30')).toEqual([]);
    expect(of({ member: true, former: true, group: 'A' }, '2027-04-25', '2027-04-26')).toEqual([]);
  });

  it('séance habituelle : la piscine habituelle n’est pas répétée, un autre lieu l’est', () => {
    const c = parseClubCalendar({
      events: [],
      weekly: { from: '2027-01-04', until: '2027-06-30', place: 'Piscine habituelle', slots: [{ day: 1, time: '18 h – 20 h', groups: ['A'] }, { day: 2, time: '18 h – 20 h', groups: ['A'], place: 'Autre piscine' }] },
    })!;
    const items = agendaItems({ cal: c, meets: [], events: [] }, '2027-01-04', '2027-01-05');
    expect(items.map((i) => i.city)).toEqual([undefined, 'Autre piscine']);
  });

  it('une compétition de plusieurs jours est sur chacun de ses jours', () => {
    const items = agendaItems({ cal, meets: [meet], events: [] }, '2026-12-28', '2027-01-03');
    expect(['2026-12-30', '2026-12-31', '2027-01-02', '2027-01-03'].map((d) => itemsOn(items, d).filter((i) => i.meet).length)).toEqual([0, 1, 1, 0]);
  });
});
