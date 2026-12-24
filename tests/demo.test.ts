import { describe, expect, it } from 'vitest';
import { buildDemoData } from '../src/lib/demo';
import { normalizeData } from '../src/store/store';
import { fromISO } from '../src/lib/dates';

describe('démonstration (nageurs fictifs)', () => {
  const today = '2026-12-24';
  const d = buildDemoData(today);

  it('est la même à chaque ouverture (tirage reproductible)', () => {
    expect(JSON.stringify({ ...buildDemoData(today), swimmers: [] })).toBe(JSON.stringify({ ...d, swimmers: [] }));
  });

  it('ne contient que des identifiants de démonstration, sans clé ni compétition en direct', () => {
    expect(d.swimmers.length).toBeGreaterThan(10);
    expect(d.swimmers.every((s) => s.id.startsWith('demo-'))).toBe(true);
    expect(d.meets.every((m) => m.id.startsWith('demo-') && !m.liveId)).toBe(true);
    expect(d.swims.every((x) => x.id.startsWith('demo-') && x.swimmerId.startsWith('demo-'))).toBe(true);
    expect(d.settings.club?.code).toBe('DEMO');
    expect(d.settings.liveSync.enabled).toBe(false);
    expect(d.settings.selectedSwimmerId).toBe(d.swimmers.find((s) => s.relation === 'child')?.id);
  });

  it('passe la validation des données sans rien perdre', () => {
    const n = normalizeData(JSON.parse(JSON.stringify(d)));
    expect(n.swimmers).toHaveLength(d.swimmers.length);
    expect(n.meets).toHaveLength(d.meets.length);
    expect(n.swims).toHaveLength(d.swims.length);
  });

  it('place les compétitions le week-end, la prochaine après aujourd’hui avec son programme', () => {
    for (const m of d.meets) expect([5, 6]).toContain(fromISO(m.startDate).getDay());
    const next = d.meets.filter((m) => m.startDate > today);
    expect(next).toHaveLength(1);
    const entries = d.swims.filter((x) => x.meetId === next[0].id);
    expect(entries.length).toBeGreaterThan(5);
    expect(entries.every((x) => x.timeCs == null && x.heat && x.lane && x.startTime)).toBe(true);
    // Aucun temps réalisé dans le futur
    expect(d.swims.filter((x) => x.timeCs != null && x.date > today)).toHaveLength(0);
  });

  it('donne des temps crédibles qui progressent avec l’âge', () => {
    const child = d.swimmers[0].id;
    const free50 = d.swims
      .filter((x) => x.swimmerId === child && x.distance === 50 && x.stroke === 'FREE' && x.course === 'SCM' && x.timeCs)
      .sort((a, b) => a.date.localeCompare(b.date));
    expect(free50.length).toBeGreaterThan(1);
    // 50 m nage libre d'une nageuse de 9 à 11 ans : entre 30 et 60 secondes
    for (const x of free50) expect(x.timeCs! / 100).toBeGreaterThan(30), expect(x.timeCs! / 100).toBeLessThan(60);
    expect(free50.at(-1)!.timeCs!).toBeLessThan(free50[0].timeCs!);
  });
});

describe('records perso calculés à la demande', () => {
  it('donnent les mêmes indicateurs que le calcul complet', async () => {
    const { lazyPbFlags } = await import('../src/store/hooks');
    const { computePbFlags } = await import('../src/lib/stats');
    const d = buildDemoData('2026-12-24');
    for (const include of [false, true]) {
      const full = computePbFlags(d.swims, include);
      const lazy = lazyPbFlags(d.swims, include);
      // Ordre mélangé : chaque nageur est calculé à sa première demande
      for (const x of [...d.swims].reverse()) expect(lazy.get(x.id)).toEqual(full.get(x.id));
      expect(lazy.get('course-inconnue')).toBeUndefined();
    }
  });
});
