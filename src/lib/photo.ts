import type { Swimmer } from '../store/types';

/*
 * Photo d'un nageur du club, telle que swimrankings.net la publie sur sa fiche :
 * …/data/images/athletes/<3 derniers chiffres>/<identifiant>.jpg (ex. 1234567 → athletes/567/1234567.jpg).
 * Chargée directement par le navigateur depuis swimrankings, jamais copiée ni enregistrée par l'application
 * (le service worker ne garde que les fichiers de l'application elle-même). Pas de photo : les initiales.
 */

const BASE = 'https://www.swimrankings.net/data/images/athletes';

/**
 * Adresses possibles de la photo, dans l'ordre d'essai : seulement pour un nageur actif de la liste du club
 * qui a un identifiant swimrankings. Identifiant finissant par 0xx (ex. 1234067) : dossier « 067 » ou « 67 »
 * selon swimrankings (non confirmé), les deux sont essayés.
 */
export function swimmerPhotoUrls(s: Partial<Pick<Swimmer, 'member' | 'former' | 'swimrankingsId'>>): string[] {
  const id = s.member && !s.former ? s.swimrankingsId?.trim() : undefined;
  if (!id || !/^\d{4,}$/.test(id)) return [];
  const last = id.slice(-3);
  return [...new Set([last, String(Number(last))])].map((folder) => `${BASE}/${folder}/${id}.jpg`);
}

/** Adresses déjà en échec pendant cette session (pas de photo, ou refusée) : pas redemandées. */
const failed = new Set<string>();
/** Adresses affichées avec succès pendant cette session. */
const loaded = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => {
  version++;
  listeners.forEach((l) => l());
};
export const photoFailed = (url: string) => failed.has(url);
export function markPhotoFailed(url: string) {
  if (failed.has(url)) return;
  failed.add(url);
  changed();
}
export function markPhotoLoaded(url: string) {
  if (loaded.has(url)) return;
  loaded.add(url);
  changed();
}
/** Abonnement aux photos chargées ou en échec (pour savoir qu'un nageur n'a pas de photo). */
export function subscribePhotos(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
export const photosVersion = () => version;

/**
 * Photo d'un nageur : « shown » (affichée), « pending » (en cours de chargement) ou « none » (pas de photo :
 * pas d'identifiant swimrankings, ou aucune adresse trouvée).
 */
export type PhotoState = 'shown' | 'pending' | 'none';
export function photoState(s: Partial<Pick<Swimmer, 'member' | 'former' | 'swimrankingsId'>>): PhotoState {
  const urls = swimmerPhotoUrls(s);
  if (urls.some((u) => loaded.has(u))) return 'shown';
  return urls.some((u) => !failed.has(u)) ? 'pending' : 'none';
}

/**
 * Nageur actif du club sans photo : la fiche explique comment l'ajouter (application SplashMe, qui met la photo sur
 * la fiche swimrankings). Les autres nageurs (autres clubs, anciens membres) n'ont jamais de photo dans l'application.
 */
export const canAddPhoto = (s: Partial<Pick<Swimmer, 'member' | 'former' | 'swimrankingsId'>>) => !!s.member && !s.former && photoState(s) === 'none';
