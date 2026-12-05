import { describe, expect, it } from 'vitest';
import { eventInProgress, podiumGap, sheetFigures, type SheetRow } from '../src/lib/heatSheet';

/*
 * Fiche d'une épreuve : écart avec les places qui comptent, chiffres du classement, épreuve en cours.
 * Nageurs et temps fictifs.
 */
const row = (p: Partial<SheetRow>): SheetRow => ({ status: 'OK', name: 'FICTIF, Zoé', ...p });
const cat = [
  row({ place: 1, timeCs: 6500, entryCs: 6700 }),
  row({ place: 2, timeCs: 6623, entryCs: 6600 }),
  row({ place: 3, timeCs: 6700 }),
  row({ place: 4, timeCs: 6745, entryCs: 6900 }),
  row({ status: 'DSQ', swumCs: 6400, reason: 'Départ anticipé' }),
  row({ status: 'DNS' }),
];

describe('écart au podium', () => {
  it('1re place : avance sur la 2e ; 2e et 3e : retard sur la 1re ; au-delà : retard sur le podium', () => {
    expect(podiumGap(cat, cat[0])).toBe('1.23 d’avance');
    expect(podiumGap(cat, cat[1])).toBe('à 1.23 de la 1re place');
    expect(podiumGap(cat, cat[2])).toBe('à 2.00 de la 1re place');
    expect(podiumGap(cat, cat[3])).toBe('à 0.45 du podium');
  });

  it('rien pour un disqualifié, ni pour un vainqueur seul dans sa catégorie', () => {
    expect(podiumGap(cat, cat[4])).toBeNull();
    expect(podiumGap([cat[0]], cat[0])).toBeNull();
  });

  it('ex æquo à la 1re place : pas d’avance sur l’autre vainqueur', () => {
    const tie = [row({ place: 1, timeCs: 6500 }), row({ place: 1, timeCs: 6500 }), row({ place: 3, timeCs: 6600 })];
    expect(podiumGap(tie, tie[0])).toBe('1.00 d’avance');
  });
});

describe('chiffres d’un classement', () => {
  it('classés, PB (engagement battu), disqualifiés, forfaits', () => {
    expect(sheetFigures([{ rows: cat }])).toEqual({ ranked: 4, pb: 2, dsq: 1, out: 1 });
  });
});

describe('épreuve en cours', () => {
  const ev = (no: number, date: string, session: number) => ({ no, date, session });
  const events = [ev(1, '2026-12-05', 1), ev(2, '2026-12-05', 1), ev(3, '2026-12-05', 1), ev(4, '2026-12-05', 2), ev(5, '2026-12-06', 3)];

  it('celle qui suit la dernière épreuve classée du jour', () => {
    expect(eventInProgress(events, new Set([1]), '2026-12-05')?.no).toBe(2);
    // Classement publié en avance sur une épreuve précédente restée sans feuille : la suivante de la dernière classée
    expect(eventInProgress(events, new Set([2]), '2026-12-05')?.no).toBe(3);
  });

  it('pas pendant la pause entre deux sessions, ni avant la première épreuve, ni un autre jour', () => {
    expect(eventInProgress(events, new Set([1, 2, 3]), '2026-12-05')).toBeUndefined();
    expect(eventInProgress(events, new Set(), '2026-12-05')).toBeUndefined();
    expect(eventInProgress(events, new Set([1, 2]), '2026-12-06')).toBeUndefined();
  });
});
