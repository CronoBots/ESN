import { describe, expect, it } from 'vitest';
import { messagePhase, parseClubMessage } from '../src/lib/clubMessage';

describe('message ponctuel aux abonnés', () => {
  const at = '2026-12-31T10:00:00+01:00';
  const phase = (utc: string) => messagePhase(at, Date.parse(utc));
  it('part à l’heure belge prévue, jamais avant ni bien après', () => {
    expect(phase('2026-12-29T15:00:00Z')).toBe('early');
    expect(phase('2026-12-31T07:59:00Z')).toBe('early');
    expect(phase('2026-12-31T08:20:00Z')).toBe('wait');
    expect(phase('2026-12-31T09:00:00Z')).toBe('send');
    expect(phase('2026-12-31T15:01:00Z')).toBe('late');
    expect(phase('2027-12-31T09:00:00Z')).toBe('late');
    expect(() => messagePhase('jeudi', 0)).toThrow();
  });
  it('rien à envoyer sans message ; message incomplet refusé', () => {
    expect(parseClubMessage(null)).toBeNull();
    expect(() => parseClubMessage('{"id":"a"}')).toThrow();
  });
});
