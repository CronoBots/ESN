import { describe, expect, it } from 'vitest';
import { bestRelay, relayAgeOk, relayTeams, type RelayCandidate } from '../src/lib/relays';

// Nageurs fictifs, records perso en 50 m (centièmes)
const c = (id: string, gender: 'F' | 'M', best: RelayCandidate['best']): RelayCandidate => ({ id, gender, best });
const girls = [
  c('lina', 'F', { FREE: 3100, BACK: 3600, BREAST: 4100, FLY: 3500 }),
  c('zoe', 'F', { FREE: 3200, BACK: 3550, BREAST: 4300, FLY: 3700 }),
  c('lea', 'F', { FREE: 3300, BACK: 3900, BREAST: 3900, FLY: 3800 }),
  c('ines', 'F', { FREE: 3400, BACK: 4000, BREAST: 4400, FLY: 3600 }),
  c('lou', 'F', { FREE: 3500, BACK: 4100, BREAST: 4500 }),
  c('emma', 'F', { FREE: 3600 }),
];
const boys = [c('hugo', 'M', { FREE: 3000, BACK: 3400, BREAST: 4000, FLY: 3300 }), c('noah', 'M', { FREE: 3050, BREAST: 3800 })];

describe('catégories d’âge des relais (règlement FFBN)', () => {
  it('les 8-9-10 ans restent entre eux', () => {
    for (const cat of ['open', 'u13', 'u15', 'u17'] as const) expect(relayAgeOk(10, cat)).toBe(false);
    expect(relayAgeOk(10, 'u11')).toBe(true);
    expect(relayAgeOk(11, 'u11')).toBe(false);
  });
  it('à partir de 11 ans : catégorie supérieure permise, jamais inférieure', () => {
    for (const cat of ['open', 'u13', 'u15', 'u17'] as const) expect(relayAgeOk(12, cat)).toBe(true);
    expect(relayAgeOk(13, 'u13')).toBe(false);
    expect(relayAgeOk(17, 'u17')).toBe(false);
    expect(relayAgeOk(17, 'open')).toBe(true);
    expect(relayAgeOk(undefined, 'open')).toBe(true);
    expect(relayAgeOk(undefined, 'u15')).toBe(false);
  });
});

describe('composition des relais', () => {
  it('nage libre : les 4 plus rapides, du plus rapide au moins rapide', () => {
    const r = bestRelay(girls, 'FREE', 'F')!;
    expect(r.legs.map((l) => l.swimmerId)).toEqual(['lina', 'zoe', 'lea', 'ines']);
    expect(r.totalCs).toBe(3100 + 3200 + 3300 + 3400);
  });

  it('4 nages : la meilleure répartition, pas le plus rapide de chaque nage pris isolément', () => {
    const r = bestRelay(girls, 'MEDLEY', 'F')!;
    // Dos Zoé 35.50, brasse Léa 39.00, papillon Inès 36.00, libre Lina 31.00 = 2:21.50
    expect(r.legs.map((l) => `${l.stroke}:${l.swimmerId}`)).toEqual(['BACK:zoe', 'BREAST:lea', 'FLY:ines', 'FREE:lina']);
    expect(r.totalCs).toBe(3550 + 3900 + 3600 + 3100);
  });

  it('mixte : 2 filles et 2 garçons', () => {
    const r = bestRelay([...girls, ...boys], 'FREE', 'X')!;
    expect(r.legs.map((l) => l.swimmerId).sort()).toEqual(['hugo', 'lina', 'noah', 'zoe']);
    const m = bestRelay([...girls, ...boys], 'MEDLEY', 'X')!;
    expect(m.legs.filter((l) => ['hugo', 'noah'].includes(l.swimmerId))).toHaveLength(2);
  });

  it('équipe B avec les nageurs restants ; pas d’équipe sans 4 nageurs', () => {
    const teams = relayTeams(girls, 'FREE', 'F');
    expect(teams).toHaveLength(1); // 6 nageuses : une seule équipe complète
    expect(relayTeams([...girls, c('mia', 'F', { FREE: 3700 }), c('ana', 'F', { FREE: 3800 })], 'FREE', 'F')[1].legs.map((l) => l.swimmerId)).toEqual([
      'lou',
      'emma',
      'mia',
      'ana',
    ]);
    expect(bestRelay(boys, 'FREE', 'M')).toBeNull();
  });
});
