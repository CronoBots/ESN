/**
 * Clé du club (fichiers chiffrés de public/data) : jamais écrite dans le dépôt. Les familles la reçoivent
 * dans le lien d'invitation (…/ESN/?cle=ESN-…), le téléphone la garde ensuite (réglages, IndexedDB) et
 * l'application la remet dans le lien et le QR code qu'un parent partage.
 *
 * Transition : jusqu'au 15 février 2027, le déploiement injecte la clé dans l'application (VITE_CLUB_KEY)
 * pour les téléphones déjà installés, qui la gardent à la mise à jour suivante ; ensuite, seul le lien
 * d'invitation la donne.
 */
import { normalizeCode } from './roster';

/** Clé injectée au déploiement pendant la transition (absente ensuite). */
export const TRANSITION_KEY: string | undefined = import.meta.env.VITE_CLUB_KEY || undefined;

/** Paramètres acceptés dans un lien : « cle » ; « code » pour les anciens liens. */
const PARAMS = ['cle', 'code'];

/** Clé contenue dans une adresse (…/?cle=… ou …/#/…?cle=…), sinon undefined. */
export function keyFromUrl(href: string): string | undefined {
  try {
    const url = new URL(href);
    const hashQuery = url.hash.includes('?') ? url.hash.slice(url.hash.indexOf('?') + 1) : '';
    for (const params of [url.searchParams, new URLSearchParams(hashQuery)])
      for (const name of PARAMS) {
        const v = params.get(name)?.trim();
        if (v && normalizeCode(v).length >= 8) return v;
      }
  } catch {
    /* adresse invalide */
  }
  return undefined;
}

/** Clé dans un texte collé : le lien d'invitation, ou la clé seule (« ESN-XXXX-… »). */
export function keyFromText(text: string): string | undefined {
  const t = text.trim();
  const link = /https?:\/\/\S+/.exec(t)?.[0];
  if (link) return keyFromUrl(link);
  const code = /\bESN(?:[-\s]?[A-Z0-9]{4}){2,4}\b/i.exec(t)?.[0];
  return code ?? undefined;
}

/** Clé du lien qui a ouvert l'application (lue une seule fois, avant que l'adresse ne soit nettoyée). */
export const LINK_KEY: string | undefined = typeof location === 'undefined' ? undefined : keyFromUrl(location.href);

/** Lien d'invitation : adresse de l'application avec la clé du club. */
export function inviteUrl(code: string | undefined, base = typeof location === 'undefined' ? '' : `${location.origin}${location.pathname}`): string {
  return code ? `${base}?cle=${encodeURIComponent(code.trim())}` : base;
}

export const sameKey = (a: string | undefined, b: string | undefined) => !!a && !!b && normalizeCode(a) === normalizeCode(b);
