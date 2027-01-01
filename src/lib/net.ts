/**
 * Requête avec un délai maximum, lecture de la réponse comprise. Sans lui, une requête qui ne finit jamais (changement de
 * réseau, portail Wi-Fi d'une piscine) bloquait la recherche des résultats et « Actualiser » jusqu'à la fermeture.
 */
export function fetchSoon(url: string, init: RequestInit = {}, ms = 45000): Promise<Response> {
  if (typeof AbortController === 'undefined') return fetch(url, init);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms) as unknown as { unref?: () => void };
  timer.unref?.(); // Node (tests, robots) : le minuteur ne retient pas le programme
  return fetch(url, { ...init, signal: ctrl.signal });
}
