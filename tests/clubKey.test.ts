import { describe, expect, it } from 'vitest';
import { inviteUrl, keyFromText, keyFromUrl, sameKey } from '../src/lib/clubKey';

// Clés fictives : la vraie clé du club n'est jamais dans le dépôt
describe('clé du club dans le lien d’invitation', () => {
  it('lit la clé d’un lien (adresse, page de l’application, ancien paramètre)', () => {
    expect(keyFromUrl('https://exemple.test/ESN/?cle=ESN-AAAA-BBBB-CCCC-DDDD')).toBe('ESN-AAAA-BBBB-CCCC-DDDD');
    expect(keyFromUrl('https://exemple.test/ESN/#/esn?cle=ESN-AAAA-BBBB-CCCC-DDDD')).toBe('ESN-AAAA-BBBB-CCCC-DDDD');
    expect(keyFromUrl('https://exemple.test/ESN/?code=ESN-AAAA-BBBB')).toBe('ESN-AAAA-BBBB');
    expect(keyFromUrl('https://exemple.test/ESN/')).toBeUndefined();
    expect(keyFromUrl('https://exemple.test/ESN/?cle=abc')).toBeUndefined();
    expect(keyFromUrl('pas une adresse')).toBeUndefined();
  });

  it('lit la clé d’un texte collé (message avec le lien, ou la clé seule)', () => {
    expect(keyFromText('Voici l’application du club : https://exemple.test/ESN/?cle=ESN-AAAA-BBBB-CCCC-DDDD à bientôt')).toBe('ESN-AAAA-BBBB-CCCC-DDDD');
    expect(keyFromText('  esn-aaaa-bbbb-cccc-dddd ')).toBe('esn-aaaa-bbbb-cccc-dddd');
    expect(keyFromText('https://exemple.test/ESN/')).toBeUndefined();
    expect(keyFromText('bonjour')).toBeUndefined();
  });

  it('lien d’invitation et comparaison des clés', () => {
    expect(inviteUrl('ESN-AAAA-BBBB-CCCC-DDDD', 'https://exemple.test/ESN/')).toBe('https://exemple.test/ESN/?cle=ESN-AAAA-BBBB-CCCC-DDDD');
    expect(inviteUrl(undefined, 'https://exemple.test/ESN/')).toBe('https://exemple.test/ESN/');
    expect(sameKey('esn aaaa-bbbb', 'ESN-AAAA-BBBB')).toBe(true);
    expect(sameKey('ESN-AAAA-BBBB', 'ESN-AAAA-BBBC')).toBe(false);
    expect(sameKey(undefined, 'ESN-AAAA-BBBB')).toBe(false);
  });
});
