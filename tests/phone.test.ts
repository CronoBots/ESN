import { describe, expect, it } from 'vitest';
import { phoneDigits, phoneLabel } from '../src/lib/phone';

describe('numéro de contact', () => {
  it('format WhatsApp et affichage', () => {
    for (const p of ['0400123456', '0400 12 34 56', '+32 400 12 34 56', '0032400123456']) {
      expect(phoneDigits(p)).toBe('32400123456');
      expect(phoneLabel(p)).toBe('0400\u00a012\u00a034\u00a056');
    }
    expect(phoneLabel('+352 621 000 000')).toBe('+352621000000');
  });
});
