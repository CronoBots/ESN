import { describe, expect, it } from 'vitest';
import { isUnseen, RELEASES, visibleReleases } from '../src/lib/whatsNew';

describe('nouveautés de l’application', () => {
  it('de la plus récente à la plus ancienne, avec de quoi remplir la fenêtre de l’Accueil', () => {
    const dates = RELEASES.map((r) => r.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(visibleReleases(false)[0].items.length).toBeGreaterThan(2);
  });
  it('le contact n’est annoncé qu’aux familles qui l’ont', () => {
    const titles = (c: boolean) => visibleReleases(c).flatMap((r) => r.items).filter((i) => i.contact);
    expect(titles(true)).toHaveLength(1);
    expect(titles(false)).toHaveLength(0);
  });
  it('la fenêtre revient à chaque nouvelle mise à jour', () => {
    expect(isUnseen('2026-12-29', null)).toBe(true);
    expect(isUnseen('2026-12-29', '2026-12-29')).toBe(false);
    expect(isUnseen('2027-01-10', '2026-12-29')).toBe(true);
  });
  it('ni numéro ni adresse dans ce fichier public', () => {
    expect(JSON.stringify(RELEASES)).not.toMatch(/\d{3}[ .]?\d{2}[ .]?\d{2}|@/);
  });
});
