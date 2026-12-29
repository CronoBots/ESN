/**
 * Message ponctuel à tous les abonnés (vœux…) : son texte est dans la base privée (esn_private.settings, ligne
 * club_message), jamais dans le dépôt. Retirer cette ligne annule l'envoi.
 */
export interface ClubMessage {
  /** Une seule fois par identifiant. */
  id: string;
  title: string;
  body: string;
  /** Date et heure de l'envoi à tous (ISO, avec le décalage). */
  sendAt: string;
  /** Essai immédiat vers un seul appareil : empreinte de son abonnement. */
  test?: string;
}

const MIN = 60_000;

/** `wait` : bientôt l'heure, le robot attend ; `late` : plus de 6 heures de retard, le message n'a plus de sens. */
export function messagePhase(sendAt: string, now: number): 'early' | 'wait' | 'send' | 'late' {
  const at = Date.parse(sendAt);
  if (!Number.isFinite(at)) throw new Error('date d’envoi du message invalide');
  if (now < at - 60 * MIN) return 'early';
  if (now < at) return 'wait';
  return now <= at + 360 * MIN ? 'send' : 'late';
}

export function parseClubMessage(text: string | null): ClubMessage | null {
  if (!text) return null;
  const m = JSON.parse(text) as ClubMessage;
  if (!m.id || !m.title || !m.body || !m.sendAt) throw new Error('message du club incomplet');
  return m;
}
