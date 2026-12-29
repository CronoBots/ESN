/**
 * Robot des notifications : les jours de compétition du club, lit les résultats officiels et le programme
 * (fichier LENEX de live.swimrankings.net, sinon feuilles PDF ; livetiming de la fédération) et envoie à
 * chaque téléphone abonné, selon les types choisis : chaque résultat de ses nageurs suivis (temps, place,
 * record personnel) ou seulement les records perso, et le programme (engagements, qualification en finale).
 *
 * Lancé par le relais du direct (scripts/live-relay.mjs), à chaque passage. Regroupé pour Node par
 * rolldown (voir .github/workflows/live-relay.yml). Variables :
 *   ESN_PUSH_TOKEN      jeton du robot (base des abonnements)       — secret GitHub
 *   VAPID_PRIVATE_KEY   clé privée des notifications                — secret GitHub
 *   NOTIFY_DRY=1        essai : rien n'est envoyé ni marqué, les notifications sont affichées
 *   NOTIFY_LIVE_IDS     compétitions de live.swimrankings.net en plus (essai), « 11570,11666 »
 *   NOTIFY_TODAY        jour de référence (essai), « 2026-11-14 »
 *   NOTIFY_PDF_BASES    pages de livetiming en plus (essai), « https://…/CB-test/ »
 *   NOTIFY_RESEND_TO    renvoi ponctuel (workflow « Renvoi des notifications ») : empreinte d'un seul abonnement
 *                       (16 premiers caractères du SHA-256 de son adresse) ; ses résultats du jour au format
 *                       actuel, sans rien marquer comme envoyé, ni programme ni rappel
 *   NOTIFY_RESEND_SWIMMERS  avec le renvoi : codes des nageurs concernés (sinon tous ceux de l'abonnement)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import webpush from 'web-push';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { CLUB } from '../src/club';
import { decryptHistory, decryptRoster, keepsOtherClubs, type RosterMember } from '../src/lib/roster';
import { clubHistorySwims } from '../src/lib/swimrankings';
import { parseLenex, unzipFirst } from '../src/lib/lenex';
import { memberLine, memberRow } from '../src/lib/clubLine';
import { findSwimmerEntry, findSwimmerResult, parseSheetHeader, splitByEvent, wholeStartList, type SheetHeader } from '../src/lib/resultSheet';
import { groupLines } from '../src/lib/pdfText';
import { closeSwimmer, normName, sameSwimmer } from '../src/lib/results';
import { estimateHeatStarts, officialStart, parseMeetProgram, parseMeetSchedule, parseStartSheet } from '../src/lib/heatSheet';
import { lastDoneEvent, livePlan, pageUpdatedAt, toMinutes, type DayTime, type MeetProgress } from '../src/lib/liveProgress';
import { callMessage, entryLine, isPb, medalOf, resultMessage, resultsMessage, soonMessage, type NotifyEntry } from '../src/lib/notifyText';
import { PUSH_API, swimmerKey, VAPID_PUBLIC_KEY } from '../src/lib/pushKey';
// @ts-expect-error script Node sans types
import { activeEvents, eventKey, withLinks } from './mirror-live.mjs';
// @ts-expect-error script Node sans types
import { robotClubKey } from './club-key.mjs';
import type { Course, Round, Stroke } from '../src/store/types';

const TOKEN = process.env.ESN_PUSH_TOKEN ?? '';
const DRY = process.env.NOTIFY_DRY === '1';
const RESEND_TO = (process.env.NOTIFY_RESEND_TO ?? '').trim().toLowerCase();
const RESEND_SWIMMERS = new Set((process.env.NOTIFY_RESEND_SWIMMERS ?? '').split(',').map((k) => k.trim()).filter(Boolean));
/** Empreinte d'un abonnement (rien de son adresse n'apparaît dans le journal ni dans le workflow). */
const endpointPrint = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex').slice(0, 16);
const UA = 'ESN-Competition/1.0 (application du club, notifications des résultats)';
const CACHE = '.notify-cache';
/** Jour et minute du jour, heure belge. */
function brussels(ms: number): DayTime {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
const today = process.env.NOTIFY_TODAY || brussels(Date.now()).date;
/** Heure belge actuelle, en minutes (essai : NOTIFY_NOW « 11:20 »). */
const nowMinutes = process.env.NOTIFY_NOW ? toMinutes(process.env.NOTIFY_NOW) : brussels(Date.now()).minutes;
const MIN = 60000;
/** Rappel « bientôt dans l'eau » : au plus tôt 25 minutes avant le moment attendu de la série. */
const SOON_MIN = 25;

/** Un résultat officiel d'un nageur du club. */
interface Result {
  meetKey: string;
  meetName: string;
  member: { lastName: string; firstName: string; birthYear?: number };
  key: string;
  eventNo?: number;
  distance: number;
  stroke: Stroke;
  course: Course;
  round: Round;
  date: string;
  status: 'OK' | 'DSQ' | 'DNS' | 'DNF';
  timeCs?: number;
  place?: number;
  entryCs?: number;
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

/**
 * Téléchargement avec cache sur disque (requête conditionnelle : une feuille inchangée n'est pas relue).
 * `maxAge` : une copie plus récente est reprise sans rien demander au site (moins de requêtes). `first` :
 * première lecture de ce fichier (publication d'une feuille de résultats, à 2 minutes près).
 */
async function cachedEntry(url: string, parse: (buf: ArrayBuffer) => Promise<string>, maxAge = 0): Promise<{ text: string; first: number } | null> {
  mkdirSync(CACHE, { recursive: true });
  const file = `${CACHE}/${createHash('sha1').update(url).digest('hex')}.json`;
  const prev = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { lm?: string; etag?: string; text: string; at?: number; first?: number }) : null;
  const first = prev?.first ?? Date.now();
  if (prev && maxAge && prev.at && Date.now() - prev.at < maxAge) return { text: prev.text, first };
  const headers: Record<string, string> = { 'User-Agent': UA };
  if (prev?.etag) headers['If-None-Match'] = prev.etag;
  if (prev?.lm) headers['If-Modified-Since'] = prev.lm;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  const save = (text: string) =>
    writeFileSync(file, JSON.stringify({ lm: res.headers.get('last-modified') ?? prev?.lm, etag: res.headers.get('etag') ?? prev?.etag, text, at: Date.now(), first }));
  if (res.status === 304 && prev) {
    save(prev.text);
    return { text: prev.text, first };
  }
  if (!res.ok) return null;
  const text = await parse(await res.arrayBuffer());
  save(text);
  return { text, first };
}
const cached = (url: string, parse: (buf: ArrayBuffer) => Promise<string>, maxAge = 0) => cachedEntry(url, parse, maxAge).then((e) => e?.text ?? null);

async function pdfText(buf: ArrayBuffer): Promise<string> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), verbosity: 0 }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) out.push(...groupLines((await (await doc.getPage(i)).getTextContent()).items as never), '');
  return out.join('\n');
}

/** Au programme d'une compétition (liste de départ publiée), pas encore nagé. */
interface Entry {
  meetKey: string;
  meetName: string;
  member: { lastName: string; firstName: string; birthYear?: number };
  key: string;
  eventNo?: number;
  distance: number;
  stroke: Stroke;
  round: Round;
  date: string;
  startTime?: string;
  /** Moment attendu d'après l'avancement (déclenche le rappel, jamais écrit). */
  due?: string;
  heat?: number;
  lane?: number;
  entryCs?: number;
}

interface MeetRead {
  results: Result[];
  entries: Entry[];
  /** Avancement de la session en cours (feuilles PDF avec sessions). */
  progress?: MeetProgress;
  /** Page de l'application ouverte en touchant la notification. */
  url: string;
}

/** Ligne trouvée sans contrôle du club : gardée si c'est celle du membre sous une autre équipe (son année imprimée). */
function onTeam<T extends { line: string }>(x: T | null, m: RosterMember): T | null {
  return x && memberRow(x.line, m) ? x : null;
}

/** Compétition de live.swimrankings.net : fichier LENEX (résultats et programme), sinon ses feuilles PDF. */
async function liveMeet(liveId: string, members: RosterMember[]): Promise<MeetRead> {
  const xml = await cached(`https://live.swimrankings.net/${liveId}/results.lxf`, async (buf) => {
    const b = new Uint8Array(buf);
    return b.length > 4 && b[0] === 0x50 && b[1] === 0x4b ? unzipFirst(buf) : '';
  }).catch(() => null);
  const l = xml ? parseLenex(xml) : null;
  const url = `./#/live/${liveId}`;
  if (!l) return { ...(await pdfMeet(`https://live.swimrankings.net/${liveId}/`, `live:${liveId}`, members, '')), url };
  const out: MeetRead = { results: [], entries: [], url };
  // Noms des membres : tri rapide des centaines de nageurs du fichier
  const names = new Set(members.flatMap((x) => [normName(x.lastName), normName(x.firstName)]));
  for (const a of l.athletes) {
    // Nageur de l'ESN ; sinon membre actuel de la liste du club engagé sous une autre équipe (sélection, autre
    // club), même nom et même année
    const own = CLUB.member.test((a.club ?? '').trim());
    if (!own && !names.has(normName(a.lastName)) && !names.has(normName(a.firstName))) continue;
    const m = own ? (members.find((x) => sameSwimmer(a, x)) ?? members.find((x) => closeSwimmer(a, x))) : members.find((x) => sameSwimmer(a, x) && memberLine(a, x));
    if (!own && !m) continue;
    const member = m ?? { lastName: a.lastName, firstName: a.firstName, birthYear: a.birthYear };
    const key = await swimmerKey(member);
    const base = { meetKey: `live:${liveId}`, meetName: l.meet.name, member, key };
    for (const s of a.swims) {
      const date = s.date ?? l.meet.startDate;
      if (s.status === 'OK' && s.timeCs == null) {
        out.entries.push({ ...base, eventNo: s.eventNo, distance: s.distance, stroke: s.stroke, round: s.round, date, startTime: s.startTime, heat: s.heat, lane: s.lane, entryCs: s.entryCs });
        continue;
      }
      out.results.push({ ...base, eventNo: s.eventNo, distance: s.distance, stroke: s.stroke, course: s.course, round: s.round, date, status: s.status, timeCs: s.timeCs, place: s.place, entryCs: s.entryCs });
    }
  }
  return out;
}

/**
 * Feuilles PDF d'une compétition (Splash Meet Manager) : résultats publiés, programme des épreuves pas encore
 * nagées, et horaire : sessions de la page (jour, heure de début, ordre des épreuves) et durée des séries,
 * recalé sur la dernière épreuve aux résultats publiés (retard ou avance de la piscine).
 */
async function pdfMeet(base: string, meetKey: string, members: RosterMember[], meetName: string): Promise<MeetRead> {
  const page = await fetch(base, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }).then((r) => (r.ok ? r.text() : ''));
  const sheets = (kind: string) => new Map([...page.matchAll(new RegExp(`href="(${kind}_(\\d+)\\.pdf)"`, 'g'))].map((m) => [Number(m[2]), m[1]]));
  const resultFiles = sheets('ResultList');
  const startFiles = sheets('StartList');
  const name = (/<title>([^<]*)<\/title>/i.exec(page)?.[1] ?? meetName).replace(/\s*-\s*SPLASH Meet Manager.*$/i, '').trim() || meetName;
  const out: MeetRead = { results: [], entries: [], url: './#/resultats?vue=mine' };
  // Listes des séries de toutes les épreuves (programme, temps d'engagement, durée des épreuves). Une liste
  // d'une épreuve terminée ne change plus : reprise du cache pendant 6 heures ; les autres, 10 minutes.
  const starts = new Map<number, { text: string; h: SheetHeader }>();
  const unreadable = new Set<number>();
  for (const [no, f] of startFiles) {
    const e = await cachedEntry(base + f, pdfText, resultFiles.has(no) ? 360 * MIN : 10 * MIN).catch(() => null);
    if (e) starts.set(no, { text: e.text, h: parseSheetHeader([e.text]) });
    else unreadable.add(no);
  }
  // Pas encore de feuille par épreuve : liste de départ de toute la compétition (« StartList_1col.pdf »), coupée par épreuve
  const whole = startFiles.size ? undefined : wholeStartList(page);
  if (whole) {
    const e = await cachedEntry(base + whole, pdfText, 10 * MIN).catch(() => null);
    for (const [no, text] of splitByEvent(e?.text ?? '')) starts.set(no, { text, h: parseSheetHeader([text]) });
  }
  // Résultats : une feuille publiée est relue au plus toutes les 20 minutes (corrections)
  const finished = new Map<number, { text: string; h: SheetHeader; first: number }>();
  for (const [no, f] of resultFiles) {
    const e = await cachedEntry(base + f, pdfText, 20 * MIN).catch(() => null);
    if (e) finished.set(no, { text: e.text, h: parseSheetHeader([e.text]), first: e.first });
  }

  // Horaire : sessions de la page (l'heure imprimée sur une liste des séries fait foi pour son épreuve)
  const program = parseMeetProgram(page);
  const schedule = parseMeetSchedule(page).map((s) => ({
    ...s,
    events: s.events.map((e) => (e.time || !starts.get(e.no)?.h.startTime ? e : { ...e, time: starts.get(e.no)!.h.startTime })),
  }));
  // Fin de la dernière épreuve terminée aujourd'hui : première lecture de ses résultats, ou mise à jour de la page si elle est antérieure
  const lastDone = lastDoneEvent(schedule, (no) => resultFiles.has(no), today);
  const seen = lastDone != null && finished.get(lastDone) ? brussels(finished.get(lastDone)!.first) : null;
  const updated = pageUpdatedAt(page);
  const doneAt = [seen, updated].filter((x): x is DayTime => x?.date === today).sort((a, b) => a.minutes - b.minutes)[0] ?? null;
  const plan = schedule.length
    ? livePlan(schedule, new Map([...starts].map(([no, x]) => [no, x.text])), (no) => resultFiles.has(no), (no) => unreadable.has(no), doneAt)
    : null;
  out.progress = plan?.progress;

  for (const [no, { text, h }] of finished) {
    if (!h.distance || !h.stroke) continue;
    const flat = normName(text);
    for (const m of members) {
      if ((h.gender && h.gender !== m.gender) || !flat.includes(normName(m.lastName))) continue;
      const r = findSwimmerResult([text], m, h, CLUB.lines) ?? onTeam(findSwimmerResult([text], m, h), m);
      if (!r || (r.status === 'OK' && r.timeCs == null)) continue;
      const start = starts.get(no);
      out.results.push({
        meetKey,
        meetName: name,
        member: m,
        key: await swimmerKey(m),
        eventNo: h.eventNo ?? no,
        distance: h.distance,
        stroke: h.stroke,
        course: r.course ?? 'SCM',
        round: h.round,
        date: h.date ?? plan?.events.get(h.eventNo ?? no)?.date ?? today,
        status: r.status,
        timeCs: r.timeCs,
        place: r.place,
        entryCs: start ? (findSwimmerEntry(start.text, m, CLUB.lines) ?? onTeam(findSwimmerEntry(start.text, m), m))?.entryCs : undefined,
      });
    }
  }
  // Programme : listes de départ des épreuves sans résultat, heure de passage de la série (horaire recalé)
  for (const [no, { text, h }] of starts) {
    if (resultFiles.has(no) || !h.distance || !h.stroke) continue;
    const flat = normName(text);
    const eventNo = h.eventNo ?? no;
    const slot = plan?.events.get(eventNo);
    // Départ de chaque série d'après l'heure prévue de l'épreuve, puis recalé (retard ou avance, rythme de la session)
    const plannedStart = plan?.planned.get(eventNo)?.time ?? h.startTime;
    const heats = plannedStart ? estimateHeatStarts({ ...parseStartSheet(text), header: { ...h, startTime: plannedStart } }, h.distance).heats : [];
    for (const m of members) {
      if ((h.gender && h.gender !== m.gender) || !flat.includes(normName(m.lastName))) continue;
      const e = findSwimmerEntry(text, m, CLUB.lines) ?? onTeam(findSwimmerEntry(text, m), m);
      if (!e) continue;
      const heatStart = heats.find((x) => x.heat === e.heat)?.start;
      out.entries.push({
        meetKey,
        meetName: name,
        member: m,
        key: await swimmerKey(m),
        eventNo: h.eventNo ?? no,
        distance: h.distance,
        stroke: h.stroke,
        round: h.round,
        date: h.date ?? slot?.date ?? today,
        // Écrite : l'heure publiée ; `due`, jamais écrite : le moment attendu, qui déclenche le rappel
        startTime: officialStart(program, eventNo, h.round, h.startTime).startTime,
        due: heatStart ? (plan?.shift(eventNo, heatStart) ?? heatStart) : (slot?.time ?? h.startTime),
        heat: e.heat,
        lane: e.lane,
        entryCs: e.entryCs,
      });
    }
  }
  return out;
}

/** Meilleur temps connu avant cette course (historique du club, puis résultats de la compétition). */
function bestTimes(history: { athletes: { lastName: string; firstName: string; birthYear?: number; text: string }[] }) {
  const best = new Map<string, { cs: number; date: string }[]>();
  for (const a of history.athletes) {
    const k = `${normName(a.lastName)}|${normName(a.firstName)}|${a.birthYear ?? ''}`;
    // Record personnel : aussi les temps nagés pour un autre club avant l'ESN (membres nés après 2000)
    for (const s of clubHistorySwims(a.text, CLUB.match, keepsOtherClubs({ birthYear: a.birthYear })).swims) {
      if (s.timeCs == null || s.status) continue; // disqualification, forfait, abandon
      const e = `${k}|${s.course}|${s.distance}|${s.stroke}`;
      best.set(e, [...(best.get(e) ?? []), { cs: s.timeCs, date: s.date }]);
    }
  }
  return (r: Result, earlier: Result[]): number | undefined => {
    const k = `${normName(r.member.lastName)}|${normName(r.member.firstName)}|${r.member.birthYear ?? ''}`;
    const times = [
      ...(best.get(`${k}|${r.course}|${r.distance}|${r.stroke}`) ?? []).filter((t) => t.date < r.date).map((t) => t.cs),
      ...earlier.filter((x) => x.key === r.key && x.course === r.course && x.distance === r.distance && x.stroke === r.stroke && x.status === 'OK' && x.timeCs != null).map((x) => x.timeCs!),
    ];
    return times.length ? Math.min(...times) : undefined;
  };
}

type Kind = 'results' | 'pb' | 'entries';
interface Sub {
  endpoint: string;
  p256dh: string;
  auth: string;
  swimmers: string[];
  kinds: Kind[] | null;
}
interface Message {
  swimmer: string;
  kind: Kind;
  /** Contient un record personnel (pour les téléphones qui ne veulent que ceux-là). */
  pb: boolean;
  title: string;
  body: string;
  tag: string;
  url: string;
  /** Rappel juste avant une course : regroupé avec les autres du même envoi pour un même téléphone. */
  call?: { name: string; entry: Entry };
}

async function main() {
  const calendar = json('public/data/club-calendar.json');
  let links: Record<string, string> = {};
  try {
    const state = JSON.parse(readFileSync('.live-links/links.json', 'utf8'));
    links = Object.fromEntries(Object.entries(state).map(([k, v]) => [k, (v as { live?: string }).live]).filter(([, v]) => v)) as Record<string, string>;
  } catch {
    /* pas de lien trouvé */
  }
  const prev = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const mirrored = (activeEvents(withLinks(calendar, links), today) as { live: string; start: string; end?: string; name: string }[]).filter(
    (e) => prev(e.start) <= today && (e.end ?? e.start) >= today,
  );
  // Essai : autres pages de livetiming (« https://…/CB-test/ »)
  for (const url of (process.env.NOTIFY_PDF_BASES ?? '').split(',').filter(Boolean)) mirrored.push({ live: url, start: today, name: 'Essai' });
  const liveIds = new Set<string>((process.env.NOTIFY_LIVE_IDS ?? '').split(',').filter(Boolean));
  if (TOKEN) for (const id of await rpc<string[]>('esn_robot_live_meets', { p_token: TOKEN })) liveIds.add(id);
  if (!mirrored.length && !liveIds.size) {
    console.log('Notifications : aucune compétition à lire.');
    return;
  }

  // Clé du club : base Supabase (jeton du robot) ou ESN_CODE, jamais dans le dépôt
  const clubKey = await robotClubKey(TOKEN);
  const roster = await decryptRoster(json('public/data/club-roster.json'), clubKey);
  const members = roster.members.filter((m) => !m.former);
  const read: MeetRead[] = [];
  for (const id of liveIds) read.push(await liveMeet(id, members).catch((e) => (console.warn(`Compétition ${id} : ${e.message}`), { results: [], entries: [], url: './#/' })));
  for (const e of mirrored)
    read.push(await pdfMeet(e.live.replace(/index\.html?$/i, ''), `ext:${e.live}`, members, e.name).catch((err) => (console.warn(`${e.live} : ${err.message}`), { results: [], entries: [], url: './#/' })));
  const results = read.flatMap((x) => x.results).sort((a, b) => (a.date === b.date ? (a.eventNo ?? 0) - (b.eventNo ?? 0) : a.date < b.date ? -1 : 1));
  const entries = read.flatMap((x) => x.entries).filter((e) => e.date >= today);
  const meetOf = new Map<string, MeetRead>();
  for (const m of read) for (const x of [...m.results, ...m.entries]) meetOf.set(x.meetKey, m);
  for (const m of read) if (m.progress) console.log(`Avancement : épreuve ${m.progress.lastDone} terminée, ${m.progress.next != null ? `épreuve ${m.progress.next} ensuite` : 'session finie'}, écart ${m.progress.delayMin} min.`);
  console.log(`Notifications : ${results.length} résultats et ${entries.length} épreuves au programme pour le club (${liveIds.size} compétition(s) signalée(s), ${mirrored.length} livetiming de la fédération).`);
  if (!results.length && !entries.length) return;

  const allSubs = TOKEN ? await rpc<Sub[]>('esn_robot_subscriptions', { p_token: TOKEN }) : [];
  // Renvoi ponctuel : un seul abonnement, éventuellement limité à certains nageurs
  const subs = RESEND_TO ? allSubs.filter((s) => endpointPrint(s.endpoint) === RESEND_TO) : allSubs;
  if (RESEND_TO && !subs.length) {
    console.log('Renvoi : aucun abonnement avec cette empreinte.');
    return;
  }
  const wanted = new Set(subs.flatMap((s) => s.swimmers).filter((k) => !RESEND_SWIMMERS.size || RESEND_SWIMMERS.has(k)));
  /** Nouveau (une seule fois) ? En essai et en renvoi : tout ce qui est du jour, sans rien marquer. */
  const claim = async (id: string) =>
    DRY || !!RESEND_TO || (await rpc<boolean>('esn_robot_claim', { p_token: TOKEN, p_key: createHash('sha1').update(id).digest('hex') }));

  // Résultats : une seule fois chacun ; ceux des jours précédents sont marqués sans notification. Chaque
  // résultat est comparé au meilleur temps d'avant la course (historique du club, puis la compétition).
  const prevBest = results.length ? bestTimes(await decryptHistory(json('public/data/club-history.json'), clubKey)) : () => undefined;
  const scored = results.map((r, i) => ({ r, best: prevBest(r, results.slice(0, i)) }));
  const fresh: typeof scored = [];
  for (const x of scored) {
    const { r } = x;
    if (!DRY && !wanted.has(r.key)) continue; // personne ne suit ce nageur : rien à envoyer (ni à marquer)
    if ((await claim(`${r.meetKey}|${r.key}|${r.eventNo ?? `${r.distance}-${r.stroke}`}|${r.round}`)) && r.date === today) fresh.push(x);
  }
  // Programme : chaque épreuve une seule fois (finale comprise, quand le nageur s'y qualifie)
  const newEntries: Entry[] = [];
  for (const e of entries) {
    if (RESEND_TO || (!DRY && !wanted.has(e.key))) continue; // renvoi : les résultats seulement
    if (await claim(`entry|${e.meetKey}|${e.key}|${e.eventNo ?? `${e.distance}-${e.stroke}`}|${e.round}`)) newEntries.push(e);
  }
  // Rappel avant la course : dès 25 minutes avant le moment attendu de sa série (horaire recalé sur l'avancement)
  const soon: Entry[] = [];
  for (const e of entries) {
    if (RESEND_TO || (!DRY && !wanted.has(e.key)) || e.date !== today) continue;
    const due = e.due ?? e.startTime;
    if (!due) continue;
    const wait = toMinutes(due) - nowMinutes;
    if (wait < -5 || wait > SOON_MIN) continue;
    if (await claim(`soon|${e.meetKey}|${e.key}|${e.eventNo ?? `${e.distance}-${e.stroke}`}|${e.round}`)) soon.push(e);
  }
  if (!fresh.length && !newEntries.length && !soon.length) {
    console.log('Notifications : rien de nouveau.');
    return;
  }

  const name = (m: Result['member']) => `${m.firstName} ${m.lastName.toUpperCase()}`;
  const urlOf = (meetKey: string) => meetOf.get(meetKey)?.url ?? './#/';
  // Course suivante du nageur dans la même compétition (dans l'ordre attendu)
  const order = (e: Entry) => `${e.date} ${e.due ?? e.startTime ?? '99:99'} ${String(e.eventNo ?? 999).padStart(3, '0')}`;
  // (après cette course : un jour suivant, ou une épreuve de numéro supérieur le même jour)
  const after = (e: Entry, r: Result) => e.date > r.date || (e.date === r.date && (r.eventNo == null || e.eventNo == null || e.eventNo > r.eventNo));
  const nextOf = (r: Result): NotifyEntry | undefined =>
    entries.filter((e) => e.key === r.key && e.meetKey === r.meetKey && after(e, r)).sort((a, b) => order(a).localeCompare(order(b)))[0];
  // Bilan du jour : toutes ses courses du jour dans cette compétition (déjà notifiées comprises)
  const dayOf = (r: Result) =>
    scored.filter((x) => x.r.key === r.key && x.r.meetKey === r.meetKey && x.r.date === r.date).map((x) => ({ pb: isPb(x.r, x.best), medal: medalOf(x.r) }));
  // Même étiquette que le rappel de la même course : le résultat le remplace sur le téléphone
  const raceTag = (x: { key: string; eventNo?: number; distance: number; round: Round }) => `${x.key}-${x.eventNo ?? x.distance}-${x.round}`;
  const messages: Message[] = [];
  // Résultats, par nageur : un message par résultat, ou un résumé au-delà de 2. Deux versions : tous les
  // résultats, ou seulement les records perso (pour les téléphones qui n'en veulent pas d'autres).
  for (const kind of ['results', 'pb'] as const) {
    const bySwimmer = new Map<string, typeof fresh>();
    for (const f of fresh) if (kind === 'results' || isPb(f.r, f.best)) bySwimmer.set(f.r.key, [...(bySwimmer.get(f.r.key) ?? []), f]);
    for (const [key, list] of bySwimmer) {
      const who = name(list[0].r.member);
      const pb = list.some((x) => isPb(x.r, x.best));
      const url = urlOf(list[0].r.meetKey);
      if (list.length <= 2)
        for (const { r, best } of list)
          messages.push({ swimmer: key, kind, pb: isPb(r, best), ...resultMessage(who, r, best, { today, next: nextOf(r), day: dayOf(r) }), tag: raceTag(r), url });
      else messages.push({ swimmer: key, kind, pb, ...resultsMessage(who, list, { today, next: nextOf(list[list.length - 1].r) }), tag: `${key}-lot-${kind}`, url });
    }
  }
  // Rappels juste avant une course (type « programme »)
  for (const e of soon)
    messages.push({
      swimmer: e.key,
      kind: 'entries',
      pb: false,
      ...soonMessage(name(e.member), e, meetOf.get(e.meetKey)?.progress),
      tag: raceTag(e),
      url: urlOf(e.meetKey),
      call: { name: `${e.member.firstName} ${e.member.lastName.charAt(0).toUpperCase()}.`, entry: e },
    });
  // Programme, par nageur et par compétition
  const byMeet = new Map<string, Entry[]>();
  for (const e of newEntries) byMeet.set(`${e.key}|${e.meetKey}`, [...(byMeet.get(`${e.key}|${e.meetKey}`) ?? []), e]);
  for (const list of byMeet.values()) {
    list.sort((a, b) => order(a).localeCompare(order(b)));
    const finals = list.every((e) => e.round === 'FINAL' || e.round === 'SEMI');
    const lines = list.slice(0, 6).map(entryLine);
    if (list.length > 6) lines.push(`+ ${list.length - 6} autres épreuves`);
    messages.push({
      swimmer: list[0].key,
      kind: 'entries',
      pb: false,
      // Sans emoji : le nom en titre, la nature du message en première ligne
      title: name(list[0].member),
      body: `${finals ? 'En finale' : 'Au programme'} · ${list[0].meetName}\n${lines.join('\n')}`,
      tag: `${list[0].key}-prog-${list[0].eventNo ?? ''}-${list.length}`,
      url: urlOf(list[0].meetKey),
    });
  }
  /**
   * Messages d'un téléphone : ses nageurs, ses types de notification. Plusieurs rappels « bientôt dans l'eau »
   * d'une même compétition dans le même envoi (entraîneur qui suit son groupe, fratrie) : un seul message
   * « À l'appel », qui ouvre le bord de bassin.
   */
  const messagesFor = (swimmers: string[], kinds: Set<Kind>): Message[] => {
    const resultKind: Kind | null = kinds.has('results') ? 'results' : kinds.has('pb') ? 'pb' : null;
    const mine = messages.filter((m) => swimmers.includes(m.swimmer) && (m.kind === 'entries' ? kinds.has('entries') : m.kind === resultKind));
    const calls = new Map<string, Message[]>();
    for (const m of mine) if (m.call) calls.set(m.call.entry.meetKey, [...(calls.get(m.call.entry.meetKey) ?? []), m]);
    const grouped = [...calls.values()].filter((list) => list.length > 1);
    if (!grouped.length) return mine;
    const merged = new Set(grouped.flat());
    return [
      ...mine.filter((m) => !merged.has(m)),
      ...grouped.map((list) => {
        const first = list[0].call!.entry;
        return {
          swimmer: list[0].swimmer,
          kind: 'entries' as Kind,
          pb: false,
          ...callMessage(
            list.map((m) => ({ name: m.call!.name, e: m.call!.entry })),
          ),
          tag: `appel-${first.meetKey}-${list.map((m) => m.tag).join('+')}`.slice(0, 120),
          url: `${urlOf(first.meetKey)}${urlOf(first.meetKey).includes('/live/') ? '/bassin' : ''}`,
        };
      }),
    ];
  };

  if (DRY) {
    // Essai : comme un téléphone qui suit tous les nageurs concernés
    const all = messagesFor([...new Set(messages.map((m) => m.swimmer))], new Set<Kind>(['results', 'entries']));
    for (const m of all) console.log(`[essai · ${m.kind}] ${m.title}\n        ${m.body.replace(/\n/g, '\n        ')}\n        → ${m.url}`);
    return;
  }

  webpush.setVapidDetails('https://cronobots.github.io/ESN/', VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY ?? '');
  let sent = 0;
  for (const s of subs) {
    // « Records perso seulement » : la version filtrée des résultats ; sinon tous les résultats
    for (const msg of messagesFor(s.swimmers, new Set<Kind>(s.kinds ?? ['results', 'entries']))) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: msg.title, body: msg.body, tag: msg.tag, url: msg.url }),
          { TTL: 6 * 3600, urgency: 'high' },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // Abonnement expiré ou supprimé sur le téléphone : retiré de la base
        if (code === 404 || code === 410) {
          await rpc('esn_robot_drop', { p_token: TOKEN, p_endpoint: s.endpoint }).catch(() => undefined);
          break;
        }
        console.warn(`Envoi refusé (${code ?? (e as Error).message})`);
      }
    }
  }
  console.log(`Notifications : ${messages.length} message(s), ${sent} envoi(s).`);
}

main().catch((e) => {
  console.error(`Notifications : ${(e as Error).message}`);
  process.exitCode = 1;
});
