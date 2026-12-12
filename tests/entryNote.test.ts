import { describe, expect, it } from 'vitest';
import { entryNote } from '../src/lib/entryTargets';

describe('fiche d’une course : engagement plus rapide que le record perso', () => {
  it('explique d’où vient le temps et rappelle la référence', () => {
    // Engagée en 45.93, record connu 46.68 (25 m)
    const note = entryNote(4593, 4668)!;
    expect(note).toContain('Engagé en 45.93');
    expect(note).toContain('temps annoncé par le club');
    expect(note).toContain('sous 46.68, c’est un PB');
  });

  it('rien à expliquer : engagement égal ou plus lent, ou un des deux temps inconnu', () => {
    expect(entryNote(4668, 4668)).toBeNull();
    expect(entryNote(4700, 4668)).toBeNull();
    expect(entryNote(null, 4668)).toBeNull();
    expect(entryNote(4593, undefined)).toBeNull();
  });
});
