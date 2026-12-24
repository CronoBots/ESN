import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/**
 * L'historique du dépôt a été réécrit le 24/12/2026 : anciennes versions des fichiers chiffrés du club (lisibles
 * avec l'ancienne clé, publique) et ancienne clé retirées. Un clone d'avant cette date ne doit jamais être fusionné
 * dans main : il ramènerait tout. Repère : premier commit réécrit de l'ancien historique.
 */
const OLD = '6def26ff17bf7e3e5e2f0eae714452c98742ded2';

const git = (...args: string[]) => {
  try {
    execFileSync('git', args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

describe('historique nettoyé', () => {
  it('l’ancien historique (avant le 24/12/2026) ne revient pas dans la branche', () => {
    // Clone récent ou partiel : l'ancien commit est inconnu, rien à vérifier
    if (!git('cat-file', '-e', `${OLD}^{commit}`)) return;
    expect(
      git('merge-base', '--is-ancestor', OLD, 'HEAD'),
      'Ancien historique fusionné (clone d’avant le 24/12/2026) : ne poussez pas. Sauvegardez le travail non publié, puis « git fetch origin && git reset --hard origin/main » (ou reclonez le dépôt) et reportez-le.',
    ).toBe(false);
  });
});
