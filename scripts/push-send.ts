import webpush from 'web-push';

/** Abonnement d'un téléphone, tel que lu dans la base. */
export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Envoyé ; abonnement à retirer ; service muet (inutile d'insister) ; refusé. */
export type PushOutcome = 'sent' | 'gone' | 'dead' | 'refused';

/** Un service de notifications qui ne répond pas ne retient jamais les autres familles. */
const TIMEOUT_MS = 8000;
const PAUSES_MS = [800, 2500];

type Send = (t: PushTarget, payload: string, options: { TTL: number; urgency: 'high' | 'normal'; timeout: number }) => Promise<unknown>;

const webSend: Send = (t, payload, options) => webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, payload, options);

/** Envoi d'un message à un téléphone : délai maximum, nouveaux essais si le service est saturé (429) ou en panne (5xx). */
export async function sendPush(
  target: PushTarget,
  message: { title: string; body: string; tag: string; url: string },
  options: { TTL: number; urgency: 'high' | 'normal' },
  { send = webSend, pauses = PAUSES_MS }: { send?: Send; pauses?: number[] } = {},
): Promise<PushOutcome> {
  const payload = JSON.stringify({ title: message.title, body: message.body, tag: message.tag, url: message.url });
  for (let attempt = 0; ; attempt++) {
    try {
      await send(target, payload, { ...options, timeout: TIMEOUT_MS });
      return 'sent';
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) return 'gone';
      const retry = code === undefined || code === 429 || code >= 500;
      // Sans réponse du tout : un seul nouvel essai
      if (retry && attempt < (code === undefined ? Math.min(1, pauses.length) : pauses.length)) {
        await new Promise((r) => setTimeout(r, pauses[attempt]));
        continue;
      }
      console.warn(`Envoi refusé (${code ?? (e as Error).message})`);
      return code === undefined ? 'dead' : 'refused';
    }
  }
}

/** Traite une liste à plusieurs en même temps (8 par défaut). */
export async function inParallel<T>(items: T[], work: (item: T) => Promise<void>, width = 8): Promise<void> {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(width, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
    }),
  );
}
