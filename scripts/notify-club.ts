/**
 * Robot des infos du club : à chaque publication du calendrier du club (fichier public/data/club-calendar.json
 * poussé sur main), envoie les infos et les stages nouveaux (datés d'il y a 3 jours au plus, chacun une seule
 * fois) aux téléphones abonnés au type « Infos du club ». Une info d'un groupe ne va qu'aux téléphones qui
 * suivent un nageur de ce groupe (liste chiffrée du club). Le message part une fois le site déployé, pour que
 * la notification ouvre une page à jour.
 *
 * Avec l'argument « entrainements » (.github/workflows/trainings.yml, toutes les heures) : rappel de chaque séance
 * annoncée par le club (infos « horaires ») aux téléphones qui ont choisi le rappel la veille (vers 18 h) ou le jour
 * même (3 heures avant), seulement pour les groupes de leurs nageurs suivis. Chaque rappel part une seule fois.
 *
 * Avec l'argument « message » (.github/workflows/club-message.yml) : message ponctuel à tous les abonnés (vœux…), lu
 * dans la base privée ; essai vers un seul appareil d'abord, puis envoi à l'heure prévue. Son texte n'est jamais affiché.
 *
 * Lancé par .github/workflows/club-news.yml, regroupé pour Node par rolldown. Variables :
 *   ESN_PUSH_TOKEN      jeton du robot (base des abonnements)       — secret GitHub
 *   VAPID_PRIVATE_KEY   clé privée des notifications                — secret GitHub
 *   NOTIFY_DRY=1        essai : rien n'est envoyé ni marqué, les messages sont affichés
 *   NOTIFY_TODAY        jour de référence (essai), « 2026-12-23 »
 *   NOTIFY_NOW          heure de référence (essai, rappels d'entraînement), « 17:30 »
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import webpush from 'web-push';
import { inParallel, sendPush } from './push-send';
import { decryptRoster } from '../src/lib/roster';
// @ts-expect-error script Node sans types
import { robotClubKey } from './club-key.mjs';
import { dueTrainingReminders, freshClubNews, parseClubCalendar } from '../src/lib/clubCalendar';
import { messagePhase, parseClubMessage } from '../src/lib/clubMessage';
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
/** Heure à Bruxelles, en minutes depuis minuit. */
function brusselsMinutes(): number {
  const [h, m] = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date())
    .split(':')
    .map(Number);
  return h * 60 + m;
}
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

/** Groupe (A, B, C) de chaque nageur de la liste du club, par son code (le même que celui des abonnements). */
async function rosterGroups(): Promise<Map<string, string>> {
  // Clé du club : base Supabase (jeton du robot) ou ESN_CODE ; sans elle (essai), pas de tri par groupe
  const clubKey = await robotClubKey(TOKEN).catch(() => '');
  const roster = clubKey ? await decryptRoster(json('public/data/club-roster.json'), clubKey) : { members: [] };
  const groupOf = new Map<string, string>();
  for (const m of roster.members) {
    if (m.former || !m.group) continue;
    for (const who of [m, ...(m.aliases ?? [])]) groupOf.set(await swimmerKey(who), m.group);
  }
  return groupOf;
}

interface Message {
  key: string;
  title: string;
  body: string;
  groups: string[];
  /** Type d'abonnement qui reçoit ce message. */
  kind: string;
  /** Écran ouvert en touchant la notification. */
  url: string;
}

/** Envoi de chaque message (une seule fois) aux téléphones abonnés à son type et qui suivent un nageur de ses groupes. */
async function send(messages: Message[], groupOf: Map<string, string>, ttl: number, device?: string): Promise<{ sent: number; subs: number; claimed: number }> {
  const reaches = (s: Pick<Sub, 'swimmers'>, groups: string[]) => !groups.length || s.swimmers.some((k) => groups.includes(groupOf.get(k) ?? ''));
  const all = await rpc<Sub[]>('esn_robot_subscriptions', { p_token: TOKEN });
  // Essai : le seul appareil dont l'abonnement a cette empreinte
  const subs = device === undefined ? all : all.filter((s) => createHash('sha256').update(s.endpoint).digest('hex').slice(0, 16) === device);
  if (device !== undefined && subs.length !== 1) throw new Error('appareil d’essai introuvable');
  webpush.setVapidDetails('https://cronobots.github.io/ESN/', VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY ?? '');
  let sent = 0;
  let claimed = 0;
  const dropped = new Set<string>();
  for (const n of messages) {
    // Une seule fois par message, même si le robot repasse ou si le fichier est republié
    if (!(await rpc<boolean>('esn_robot_claim', { p_token: TOKEN, p_key: createHash('sha1').update(n.key).digest('hex') }))) continue;
    claimed++;
    const tag = `club-${createHash('sha1').update(n.key).digest('hex').slice(0, 12)}`;
    await inParallel(subs, async (s) => {
      if (dropped.has(s.endpoint) || !(s.kinds ?? []).includes(n.kind) || !reaches(s, n.groups)) return;
      const outcome = await sendPush(s, { title: n.title, body: n.body, tag, url: n.url }, { TTL: ttl, urgency: 'normal' });
      if (outcome === 'sent') sent++;
      if (outcome === 'gone' || outcome === 'dead') dropped.add(s.endpoint);
      // Abonnement expiré ou supprimé sur le téléphone : retiré de la base
      if (outcome === 'gone') await rpc('esn_robot_drop', { p_token: TOKEN, p_endpoint: s.endpoint }).catch(() => undefined);
    });
  }
  return { sent, claimed, subs: subs.filter((s) => messages.some((n) => (s.kinds ?? []).includes(n.kind))).length };
}

function dryRun(messages: Message[]) {
  for (const m of messages) console.log(`[essai] ${m.title}\n        ${m.body}\n        → ${m.kind}, groupes : ${m.groups.join(', ') || 'tous'}, ouvre ${m.url}`);
}

async function news() {
  const today = process.env.NOTIFY_TODAY ?? brusselsDay();
  const fresh = freshClubNews(parseClubCalendar(json('public/data/club-calendar.json')), today);
  if (!fresh.length) {
    console.log('Infos du club : rien de nouveau à annoncer.');
    return;
  }
  const messages = fresh.map((n) => ({ ...n, ...messageOf(n), kind: 'club', url: n.to?.startsWith('/') ? `./#${n.to}` : './#/esn' }));
  if (DRY) return dryRun(messages);
  if (!TOKEN) throw new Error('jeton du robot absent');
  const groupOf = await rosterGroups();
  if (!(await waitDeployed(fresh.map((n) => n.key), today))) console.warn('Site pas encore à jour après 15 minutes : envoi quand même.');
  const { sent, subs } = await send(messages, groupOf, 24 * 3600);
  console.log(`Infos du club : ${fresh.length} nouveauté(s), ${sent} envoi(s) vers ${subs} téléphone(s) abonné(s).`);
}

async function trainings() {
  const today = process.env.NOTIFY_TODAY ?? brusselsDay();
  const [h, m] = (process.env.NOTIFY_NOW ?? '').split(':').map(Number);
  const now = process.env.NOTIFY_NOW ? h * 60 + (m || 0) : brusselsMinutes();
  const due = dueTrainingReminders(parseClubCalendar(json('public/data/club-calendar.json')), today, now);
  if (!due.length) {
    console.log('Rappels d’entraînement : aucun à envoyer maintenant.');
    return;
  }
  // Rappel d'une séance : l'Accueil la montre en tête (« À ne pas manquer »)
  const messages = due.map((r) => ({ key: r.key, title: r.title, body: r.body, groups: r.groups, kind: `training-${r.mode}`, url: './#/' }));
  if (DRY) return dryRun(messages);
  if (!TOKEN) throw new Error('jeton du robot absent');
  // Un rappel n'a plus de sens après la séance : il expire au bout de 6 heures
  const { sent, subs } = await send(messages, await rosterGroups(), 6 * 3600);
  console.log(`Rappels d’entraînement : ${due.length} séance(s), ${sent} envoi(s) vers ${subs} téléphone(s) abonné(s).`);
}

async function message() {
  if (!TOKEN) throw new Error('jeton du robot absent');
  const read = async () => parseClubMessage(await rpc<string | null>('esn_robot_message', { p_token: TOKEN }));
  let m = await read();
  if (!m) return console.log('Message du club : aucun.');
  const toSend = (key: string): Message[] => [{ key, title: m!.title, body: m!.body, groups: [], kind: 'club', url: './#/' }];
  if (DRY) return console.log(`[essai] message ${m.id} : ${messagePhase(m.sendAt, Date.now())}`);
  if (m.test) {
    try {
      const { sent, claimed } = await send(toSend(`message|${m.id}|essai`), new Map(), 6 * 3600, m.test);
      // « ::notice » : résultat lisible sur la page du passage (nombre seulement)
      if (claimed && !sent) throw new Error('essai refusé par le service de notifications du téléphone');
      if (claimed) console.log(`::notice::Essai accepté par le service de notifications (${sent} appareil).`);
    } catch (e) {
      // L'heure de l'envoi à tous est arrivée : un essai impossible (abonnement renouvelé) ne le bloque pas
      if (messagePhase(m.sendAt, Date.now()) === 'wait') throw e;
      console.warn(`::warning::Essai impossible : ${(e as Error).message}`);
    }
  }
  if (messagePhase(m.sendAt, Date.now()) === 'wait') {
    await sleep(Math.max(0, Date.parse(m.sendAt) - Date.now()) + 1000);
    // Relu à l'heure dite : corrigé ou annulé entre-temps
    m = await read();
    if (!m) return console.log('Message du club : annulé.');
  }
  const phase = messagePhase(m.sendAt, Date.now());
  if (phase !== 'send') return console.log(`Message du club : pas d’envoi à tous maintenant (${phase}).`);
  const { sent, subs } = await send(toSend(`message|${m.id}`), new Map(), 12 * 3600);
  console.log(`::notice::Message du club : ${sent} envoi(s) vers ${subs} téléphone(s) abonné(s) (0 : déjà fait).`);
}

const MODE = process.argv[2] === 'entrainements' ? 'trainings' : process.argv[2] === 'message' ? 'message' : 'news';

(MODE === 'trainings' ? trainings() : MODE === 'message' ? message() : news()).catch((e) => {
  console.error(`${MODE === 'trainings' ? 'Rappels d’entraînement' : MODE === 'message' ? 'Message du club' : 'Infos du club'} : ${(e as Error).message}`);
  process.exitCode = 1;
});
