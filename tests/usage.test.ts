import { describe, expect, it } from 'vitest';
import { isoWeek, platformOf, usageDue } from '../src/lib/usage';

describe('compteur anonyme', () => {
  it('reconnaît le type d’appareil', () => {
    expect(platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('iphone');
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ipad');
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('ordinateur');
    expect(platformOf('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe('android');
    expect(platformOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('ordinateur');
  });

  it('semaines ISO (passage d’année compris)', () => {
    expect(isoWeek('2026-12-25')).toBe('2026-W52');
    expect(isoWeek('2026-12-28')).toBe('2026-W53');
    expect(isoWeek('2027-01-04')).toBe('2027-W01');
    expect(isoWeek('2027-01-01')).toBe('2026-W53');
  });

  it('un envoi par jour au plus : premier de la semaine, du mois, nouveau téléphone', () => {
    const first = usageDue(null, '2026-12-25')!;
    expect([first.isNew, first.weekFirst, first.monthFirst]).toEqual([true, true, true]);
    expect(usageDue(first.mark, '2026-12-25')).toBeNull();
    const next = usageDue(first.mark, '2026-12-26')!;
    expect([next.isNew, next.weekFirst, next.monthFirst]).toEqual([false, false, false]);
    const monday = usageDue(next.mark, '2026-12-28')!;
    expect([monday.weekFirst, monday.monthFirst]).toEqual([true, false]);
    expect(usageDue(monday.mark, '2027-01-01')!.monthFirst).toBe(true);
  });
});
