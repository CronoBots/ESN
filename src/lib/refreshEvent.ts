/*
 * Actualisation demandée par l'utilisateur (bouton « Actualiser », geste « tirer vers le bas ») : les écrans
 * qui lisent eux-mêmes des données sur le réseau (calendrier du club, programme d'une compétition) les relisent.
 */
const EVENT = 'esn-actualiser';

/** Prévient les écrans ouverts que les données viennent d'être actualisées. */
export function announceRefresh(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

/** Relit des données à chaque actualisation demandée ; renvoie la fonction qui arrête l'écoute. */
export function onAppRefresh(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
