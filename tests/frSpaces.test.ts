import { describe, expect, it } from 'vitest';
import { frSpaces } from '../src/lib/text';

describe('typographie française des infos du club', () => {
  it('espace fine insécable avant la ponctuation double et dans les guillemets', () => {
    expect(frSpaces('La piscine est fermée : les entraînements ; reprise ! Quand ?')).toBe(
      'La piscine est fermée\u202f: les entraînements\u202f; reprise\u202f! Quand\u202f?',
    );
    expect(frSpaces('« Rappel »')).toBe('«\u202fRappel\u202f»');
    expect(frSpaces('Le 24\u00a0janvier : 8\u00a0h')).toBe('Le 24\u00a0janvier\u202f: 8\u00a0h');
  });
  it('laisse intacts les liens et les heures', () => {
    expect(frSpaces('https://resultats.glprod.be/ à 18:30')).toBe('https://resultats.glprod.be/ à 18:30');
  });
});
