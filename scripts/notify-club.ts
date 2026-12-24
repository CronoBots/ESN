/**
 * Robot des infos du club : à chaque publication du calendrier du club (fichier public/data/club-calendar.json
 * poussé sur main), envoie les infos et les stages nouveaux (datés d'il y a 3 jours au plus, chacun une seule
 * fois) aux téléphones abonnés au type « Infos du club ». Une info d'un groupe ne va qu'aux téléphones qui
 * suivent un nageur de ce groupe (liste chiffrée du club). Le message part une fois le site déployé, pour que
 * la notification ouvre une page à jour.
 *
 * Lancé par .github/workflows/club-news.yml, regroupé pour Node par rolldown. Variables :
 *   ESN_PUSH_TOKEN      jeton du robot (base des abonnements)       — secret GitHub
 *   VAPID_PRIVATE_KEY   clé privée des notifications                — secret GitHub
 *   NOTIFY_DRY=1        essai : rien n'est envoyé ni marqué, les messages sont affichés
 *   NOTIFY_TODAY        jour de référence (essai), « 2026-12-23 »
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import webpush from 'web-push';
import { decryptRoster } from '../src/lib/roster';
// @ts-expect-error script Node sans types
import { robotClubKey } from './club-key.mjs';
import { freshClubNews, parseClubCalendar } from '../src/lib/clubCalendar';
import { PUSH_API, swimmerKey, VAPID_PUBLIC_KEY } from '../src/lib/pushKey';

const TOKEN = process.env.ESN_PUSH_TOKEN ?? '';
const DRY = process.env.NOTIFY_DRY === '1';
const SITE_FILE = 'https://cronobots.github.io/ESN/data/club-calendar.json';
const UA = 'ESN-Competition/1.0 (application du club, infos du club)';

interface Sub {
  endpoint: string;
  p256dh: string;
  auth: string;
  swimmers: string[];
  kinds: string[] | null;
}

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${PUSH_API.url}/${name}`, {
    method: 'POST',
    headers: { apikey: PUSH_API.key, Authorization: `Bearer ${PUSH_API.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name} : ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

const json = (path: string) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
/** Jour à Bruxelles (AAAA-MM-JJ). */
const brusselsDay = () => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Brussels' }).format(new Date());
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Attend que le site déployé publie ces infos (au plus 15 minutes). */
async function waitDeployed(keys: string[], today: string): Promise<boolean> {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`${SITE_FILE}?t=${Date.now()}`, { headers: { 'User-Agent': UA }, cache: 'no-store' });
      if (res.ok) {
        const online = new Set(freshClubNews(parseClubCalendar(await res.json()), today).map((n) => n.key));
        if (keys.every((k) => online.has(k))) return true;
      }
    } catch {
      /* site pas encore joignable : nouvel essai */
    }
    await sleep(30000);
  }
  return false;
}

/** Message court : titre de l'info, puis son texte coupé proprement. */
function messageOf(n: { title: string; body: string }): { title: string; body: string } {
  const body = n.body.length > 170 ? `${n.body.slice(0, 167).replace(/\s+\S*$/, '')}…` : n.body;
  return { title: `Infos du club · ${n.title}`, body };
}

async function main() {
  const today = process.env.NOTIFY_TODAY ?? brusselsDay();
  const news = freshClubNews(parseClubCalendar(json('public/data/club-calendar.json')), today);
  if (!news.length) {
    console.log('Infos du club : rien de nouveau à annoncer.');
    return;
  }
  // Groupe de chaque nageur de la liste du club, par son code (le même que celui des abonnements)
  // Clé du club : base Supabase (jeton du robot) ou ESN_CODE ; sans elle (essai), pas de tri par groupe
  const clubKey = await robotClubKey(TOKEN).catch(() => '');
  const roster = clubKey ? await decryptRoster(json('public/data/club-roster.json'), clubKey) : { members: [] };
  const groupOf = new Map<string, string>();
  for (const m of roster.members) {
    if (m.former || !m.group) continue;
    for (const who of [m, ...(m.aliases ?? [])]) groupOf.set(await swimmerKey(who), m.group);
  }
  const reaches = (s: Pick<Sub, 'swimmers'>, groups: string[]) => !groups.length || s.swimmers.some((k) => groups.includes(groupOf.get(k) ?? ''));

  if (DRY) {
    for (const n of news) {
      const m = messageOf(n);
      console.log(`[essai] ${m.title}\n        ${m.body}\n        → groupes : ${n.groups.join(', ') || 'tous'}`);
    }
    return;
  }
  if (!TOKEN) throw new Error('jeton du robot absent');
  if (!(await waitDeployed(news.map((n) => n.key), today))) console.warn('Site pas encore à jour après 15 minutes : envoi quand même.');

  const subs = (await rpc<Sub[]>('esn_robot_subscriptions', { p_token: TOKEN })).filter((s) => (s.kinds ?? []).includes('club'));
  webpush.setVapidDetails('https://cronobots.github.io/ESN/', VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY ?? '');
  let sent = 0;
  const dropped = new Set<string>();
  for (const n of news) {
    // Une seule fois par info, même si le fichier est republié
    if (!(await rpc<boolean>('esn_robot_claim', { p_token: TOKEN, p_key: createHash('sha1').update(n.key).digest('hex') }))) continue;
    const m = messageOf(n);
    const tag = `club-${createHash('sha1').update(n.key).digest('hex').slice(0, 12)}`;
    for (const s of subs) {
      if (dropped.has(s.endpoint) || !reaches(s, n.groups)) continue;
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: m.title, body: m.body, tag, url: './#/esn' }),
          { TTL: 24 * 3600, urgency: 'normal' },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // Abonnement expiré ou supprimé sur le téléphone : retiré de la base
        if (code === 404 || code === 410) {
          dropped.add(s.endpoint);
          await rpc('esn_robot_drop', { p_token: TOKEN, p_endpoint: s.endpoint }).catch(() => undefined);
        } else console.warn(`Envoi refusé (${code ?? (e as Error).message})`);
      }
    }
  }
  console.log(`Infos du club : ${news.length} nouveauté(s), ${sent} envoi(s) vers ${subs.length} téléphone(s) abonné(s).`);
}

main().catch((e) => {
  console.error(`Infos du club : ${(e as Error).message}`);
  process.exitCode = 1;
});
