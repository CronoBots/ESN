import { CLUB } from '../club';
import { isDemo } from './demo';
import { reportLiveMeet } from './push';
import { actions, batch, getState } from '../store/store';
import type { Round, Swim, Swimmer } from '../store/types';
import { makeISO, monthFromToken, toISO, todayISO } from './dates';
import { parseLenex, unzipFirst, type LenexAthlete, type LenexMeet } from './lenex';
import { computePbFlags } from './stats';
import { closeSwimmer, nameKeys, normName, sameSwimmer, swimmerNames, type ReportMeet } from './results';
import { memberLine, memberRow, otherClubName, rowClub, swimsForClub } from './clubLine';
import { findSwimmerEntry, findSwimmerResult, lapsToSplits, parseSheetHeader, splitByEvent, wholeStartList, type SheetResult } from './resultSheet';
import {
  estimateHeatStarts,
  parseMeetProgram,
  parseMeetSchedule,
  parseResultSheet,
  parseStartSheet,
  placeCategory,
  splitName,
  type EventSheet,
  type MeetSession,
  type ProgramEvent,
  type SheetRow,
} from './heatSheet';

export { parseMeetSchedule };

/** Nageur du club repéré dans une compétition. */
export interface ClubCandidate {
  firstName: string;
  lastName: string;
  birthYear?: number;
  gender: Swimmer['gender'];
  swimrankingsId?: string;
}

const yearOf = (yy?: string) => (yy ? (Number(yy) < 40 ? 2000 : 1900) + Number(yy) : undefined);

/** Nageurs du club dans une feuille (liste des séries ou résultats). */
function clubRows(text: string, isResult: boolean, gender: Swimmer['gender'] | undefined, club: RegExp): ClubCandidate[] {
  if (!gender) return [];
  const rows = isResult ? parseResultSheet(text).results.flatMap((g) => g.rows) : parseStartSheet(text).heats.flatMap((h) => h.rows);
  const out: ClubCandidate[] = [];
  for (const r of rows) {
    if (!club.test((r.club ?? '').trim())) continue;
    const n = splitName(r.name);
    // Prénom réduit à l'initiale (nom long coupé sur la feuille : « DUPONT-LAMBERT, E. ») : pas une nouvelle fiche
    if (n && n.firstName.replace(/[.\s]/g, '').length > 1) out.push({ ...n, birthYear: yearOf(r.yy), gender });
  }
  return out;
}
import { isValidEvent } from './events';
import { lastDoneEvent, livePlan, pageUpdatedAt, type DayTime, type MeetProgress } from './liveProgress';
import type { ImportReport } from '../store/store';

export { sameSwimmer };

export interface Progress {
  done: number;
  total: number;
}

/**
 * Résultats publiés en direct par les organisateurs (Splash Meet Manager →
 * live.swimrankings.net). Le site autorise explicitement la lecture par
 * d'autres applications (CORS) et ses règles (robots.txt) permettent l'accès
 * aux pages des compétitions et aux fichiers de résultats LENEX (.lxf).
 */
export const LIVE_BASE = 'https://live.swimrankings.net';

/**
 * Livetiming publié ailleurs (p. ex. celui de la fédération, resultats.glprod.be) : ces sites ne
 * permettent pas la lecture depuis l'application. Le déploiement en publie une copie avec le site,
 * sous live/<id>/ (scripts/mirror-live.mjs), toutes les 5 minutes les jours de compétition du club.
 */
export const isMirrored = (id: string) => id.startsWith('ext-');

/** Adresse d'un fichier d'une compétition (page de la compétition si `file` est vide). */
export function liveUrl(id: string, file = ''): string {
  return isMirrored(id) ? `./live/${id}/${file || 'index.html'}` : `${LIVE_BASE}/${id}/${file}`;
}

/** 2 : lecture des feuilles PDF (résultats et listes de départ). */
export const SYNC_ENGINE = 10; // 3 : fiche swimrankings reliée ; 4 : séries en direct ; 5 : nouveaux nageurs du club ; 6 : noms à une lettre près ; 7 : places ajoutées aux courses déjà connues (historique) ; 8 : membres engagés avec l’équipe du district, listes sur deux colonnes ; 9 : membres sous toute autre équipe (sélection, autre club) ; 10 : catégorie d’âge de chaque place

export interface LiveMeet {
  id: string;
  status: 'live' | 'finished' | 'upcoming';
  name: string;
  city?: string;
  course?: 'SCM' | 'LCM';
  startDate?: string;
  endDate?: string;
}

function strip(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** « 13 - 15 Nov 2026 », « 31 Oct - 1 Nov 2026 », « 8 Nov 2026 » → dates ISO */
export function parseLiveDates(text: string): { start?: string; end?: string } {
  const t = text.trim();
  const iso = (d: string, m: string, y: string) => {
    const mo = monthFromToken(m);
    return mo ? makeISO(+y, mo, +d) ?? undefined : undefined;
  };
  let m = /^(\d{1,2})\s*-\s*(\d{1,2})\s+([A-Za-zéû.]+)\s+(\d{4})$/.exec(t);
  if (m) return { start: iso(m[1], m[3], m[4]), end: iso(m[2], m[3], m[4]) };
  m = /^(\d{1,2})\s+([A-Za-zéû.]+)\s*-\s*(\d{1,2})\s+([A-Za-zéû.]+)\s+(\d{4})$/.exec(t);
  if (m) return { start: iso(m[1], m[2], m[5]), end: iso(m[3], m[4], m[5]) };
  m = /^(\d{1,2})\s+([A-Za-zéû.]+)\s+(\d{4})\s*-\s*(\d{1,2})\s+([A-Za-zéû.]+)\s+(\d{4})$/.exec(t);
  if (m) return { start: iso(m[1], m[2], m[3]), end: iso(m[4], m[5], m[6]) };
  m = /^(\d{1,2})\s+([A-Za-zéû.]+)\s+(\d{4})$/.exec(t);
  if (m) return { start: iso(m[1], m[2], m[3]) };
  return {};
}

/** Liste des compétitions d'un pays, telle qu'affichée sur la page d'accueil du site. */
export function parseMeetList(html: string): LiveMeet[] {
  const out: LiveMeet[] = [];
  const rowRe = /<tr class="([^"]*)">([\s\S]*?)<\/tr>/g;
  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(html))) {
    const row = m[2];
    const id = /href="\/(\d+)\/"/.exec(row)?.[1];
    if (!id) continue;
    const cell = (cls: string) => new RegExp(`<td class="${cls}"[^>]*>([\\s\\S]*?)</td>`).exec(row)?.[1] ?? '';
    const badge = strip(/<span class="badge[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(cell('tdStatus'))?.[1] ?? '').toLowerCase();
    const dateLong = strip(/<span class="dateLong">([\s\S]*?)<\/span>/.exec(cell('tdDate'))?.[1] ?? '');
    const name = strip(/<span class="name">([\s\S]*?)<\/span>/.exec(cell('tdName'))?.[1] ?? '');
    // « 🇧🇪 4367 Crisnée BEL », « 4053 - Embourg » → « Crisnée », « Embourg »
    const city = strip(cell('tdCity'))
      .replace(/\s*\b[A-Z]{3}$/, '')
      .replace(/^[^\p{L}\d]+/u, '')
      .replace(/^\d{4,5}\s*-?\s*/, '')
      .trim();
    const course = /50m/.test(strip(cell('tdCourse'))) ? 'LCM' : /25m/.test(strip(cell('tdCourse'))) ? 'SCM' : undefined;
    const d = parseLiveDates(dateLong);
    const status: LiveMeet['status'] = /live/.test(badge + m[1]) ? 'live' : /finish|termin|fini/.test(badge + m[1]) ? 'finished' : 'upcoming';
    if (name) out.push({ id, status, name, city: city || undefined, course, startDate: d.start, endDate: d.end });
  }
  return out;
}

/** Pays lus par la recherche, sous la forme gardée dans les réglages (« BEL,LUX »). */
export const liveNationsKey = (nations: readonly string[] = CLUB.liveNations) => nations.join(',');

async function listNationMeets(nation: string): Promise<LiveMeet[]> {
  const res = await fetch(`${LIVE_BASE}/?nation=${encodeURIComponent(nation)}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Liste des compétitions indisponible (${res.status})`);
  return parseMeetList(await res.text());
}

/**
 * Compétitions de chaque pays suivi (CLUB.liveNations), sans doublon. Un pays dont la liste ne répond
 * pas est sauté (les autres sont lus) ; erreur seulement si aucune liste n'a pu être lue.
 */
export async function listLiveMeets(nations: readonly string[] = CLUB.liveNations): Promise<LiveMeet[]> {
  const lists = await Promise.allSettled(nations.map(listNationMeets));
  const ok = lists.filter((l): l is PromiseFulfilledResult<LiveMeet[]> => l.status === 'fulfilled');
  if (!ok.length) {
    const failed = lists.find((l): l is PromiseRejectedResult => l.status === 'rejected');
    throw failed?.reason instanceof Error ? failed.reason : new Error('Liste des compétitions indisponible');
  }
  const seen = new Set<string>();
  return ok.flatMap((l) => l.value).filter((m) => !seen.has(m.id) && !!seen.add(m.id));
}

/** État d'une compétition d'après ses dates. */
function statusOn(m: Pick<LiveMeet, 'startDate' | 'endDate'>, today: string): LiveMeet['status'] {
  if (!m.startDate || today < m.startDate) return 'upcoming';
  return today <= (m.endDate ?? m.startDate) ? 'live' : 'finished';
}

/** Compétitions dont le livetiming est copié avec le site (live/meets.json). */
export async function listMirroredMeets(today = todayISO()): Promise<LiveMeet[]> {
  try {
    const res = await fetch('./live/meets.json', { cache: 'no-cache' });
    if (!res.ok) return [];
    const data = (await res.json()) as { meets?: Omit<LiveMeet, 'status'>[] };
    return (data.meets ?? []).filter((m) => isMirrored(m.id) && m.name).map((m) => ({ ...m, status: statusOn(m, today) }));
  } catch {
    return [];
  }
}

/**
 * Compétition pas encore commencée d'après ses dates : à venir, même si la liste l'annonce déjà « Live »
 * (direct ouvert avant le premier jour, listes de départ publiées). Sans cela, elle n'était lue ni comme
 * compétition en cours (pas encore commencée) ni comme compétition à venir (étiquette « Live »).
 */
export function withDateStatus(m: LiveMeet, today: string): LiveMeet {
  return m.startDate && today < m.startDate && m.status !== 'upcoming' ? { ...m, status: 'upcoming' } : m;
}

/** Les deux listes ; une compétition copiée qui paraît aussi sur live.swimrankings.net n'est lue qu'une fois. */
export function mergeMeetLists(live: LiveMeet[], mirrored: LiveMeet[]): LiveMeet[] {
  const same = (a: LiveMeet, b: LiveMeet) => a.startDate === b.startDate && normName(a.name) === normName(b.name);
  return [...live, ...mirrored.filter((m) => !live.some((l) => same(l, m)))];
}

/* ------------------------------------------------------------------------ */
/* Compétitions terminées : documents gardés sur l'appareil                  */
/* ------------------------------------------------------------------------ */

/*
 * Les résultats d'une compétition terminée depuis plus de 2 jours sont validés et ne changent plus :
 * le fichier de résultats, les feuilles PDF et le classement de chaque épreuve sont gardés sur
 * l'appareil (Cache Storage) et ne sont plus jamais retéléchargés. Les compétitions en cours, à venir
 * ou terminées depuis moins de 2 jours (corrections possibles) sont toujours relues sur internet.
 */
const FINAL_CACHE = 'esn-resultats-v1';
/** Au-delà, les documents gardés depuis le plus longtemps sont effacés. */
const FINAL_MAX = 400;

/** Compétition finie depuis plus de 2 jours (date de fin) : résultats définitifs. */
export function isSettled(endDate: string | undefined, today = todayISO()): boolean {
  if (!endDate) return false;
  return endDate < new Date(Date.parse(today) - 2 * 86400000).toISOString().slice(0, 10);
}

const settledMeet = (m: LiveMeet) => m.status === 'finished' && isSettled(m.endDate ?? m.startDate);

async function finalCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(FINAL_CACHE);
  } catch {
    return null;
  }
}

/** Document définitif déjà sur l'appareil. */
export async function readFinal(key: string): Promise<Response | null> {
  try {
    return (await (await finalCache())?.match(key)) ?? null;
  } catch {
    return null;
  }
}

/** Garde un document définitif sur l'appareil (en arrière-plan, sans jamais bloquer ni échouer). */
export function keepFinal(key: string, body: BodyInit): Promise<void> {
  return (async () => {
    const cache = await finalCache();
    if (!cache) return;
    await cache.put(key, new Response(body));
    const keys = await cache.keys();
    for (const k of keys.slice(0, Math.max(0, keys.length - FINAL_MAX))) await cache.delete(k);
  })().catch(() => {});
}

const lenexCache = new Map<string, Promise<LenexMeet | null>>();

/** Empreintes des feuilles d'une copie de livetiming (files.json), gardées 50 secondes (`maxAge`) : relues à chaque rafraîchissement d'une minute. */
const versionsCache = new Map<string, { at: number; p: Promise<Record<string, string> | null> }>();
function mirroredVersions(id: string, maxAge = 50000): Promise<Record<string, string> | null> {
  const c = versionsCache.get(id);
  if (c && Date.now() - c.at < maxAge) return c.p;
  const p = fetch(liveUrl(id, 'files.json'), { cache: 'no-cache' })
    .then((r) => (r.ok ? (r.json() as Promise<{ files?: Record<string, string> }>) : null))
    .then((d) => d?.files ?? null)
    .catch(() => null);
  versionsCache.set(id, { at: Date.now(), p });
  return p;
}

/** Empreinte des feuilles des compétitions copiées en cours (null : une liste illisible). */
async function mirroredSignature(meets: LiveMeet[], maxAge?: number): Promise<string | null> {
  const parts: string[] = [];
  for (const m of meets) {
    if (!isMirrored(m.id) || m.status !== 'live') continue;
    const v = await mirroredVersions(m.id, maxAge);
    if (!v) return null;
    parts.push(`${m.id}:${Object.keys(v).sort().map((f) => `${f}=${v[f]}`).join(',')}`);
  }
  return parts.join('|');
}

/** Empreinte des feuilles lues par la dernière recherche. */
let syncedSignature: string | null = null;

/**
 * Compétition copiée avec le site en cours : une feuille a-t-elle été publiée (ou corrigée) depuis la dernière
 * recherche ? Vérification légère (liste des empreintes, quelques Ko, souvent inchangée), faite toutes les
 * minutes tant que l'application est à l'écran : un résultat est lu dès sa copie, sans attendre 5 minutes.
 */
export async function mirroredChanged(today = todayISO()): Promise<boolean> {
  const sig = await mirroredSignature(await listMirroredMeets(today), 0);
  return !!sig && sig !== syncedSignature;
}

/**
 * Feuilles publiées pour une compétition. Copie de livetiming : d'après la liste des empreintes (pas la
 * page, lourde), avec la version de chaque feuille pour ne lire que celles qui ont changé.
 */
async function loadMeetDocs(id: string, fresh: boolean): Promise<(MeetDocs & { versions?: Record<string, string> }) | null> {
  if (isMirrored(id)) {
    const versions = await mirroredVersions(id);
    if (!versions) return null;
    return { ...parseMeetDocs(Object.keys(versions).map((f) => `href="${f}"`).join(' ')), versions };
  }
  const res = await fetch(liveUrl(id), { cache: fresh ? 'no-cache' : 'default' });
  if (!res.ok) return null;
  return parseMeetDocs(await res.text());
}

/** Page de la compétition gardée une minute : ouvrir plusieurs épreuves du programme ne la relit pas à chaque fois. */
const docsMemo = new Map<string, { at: number; p: ReturnType<typeof loadMeetDocs> }>();
function meetDocs(id: string, fresh: boolean): ReturnType<typeof loadMeetDocs> {
  const m = docsMemo.get(id);
  if (m && Date.now() - m.at < 60000) return m.p;
  const p = loadMeetDocs(id, fresh);
  docsMemo.set(id, { at: Date.now(), p });
  p.catch(() => docsMemo.delete(id));
  return p;
}

/** Actualisation demandée : la page de chaque compétition sera relue, pas reprise de la dernière minute. */
export function forgetMeetDocs(): void {
  docsMemo.clear();
}

/**
 * Programme d'une compétition sans fichier LENEX, d'après sa page : les épreuves, et celles dont le classement
 * (`results`) ou les séries (`starts`) sont publiés en PDF. null : page illisible ou sans programme.
 */
export async function loadMeetProgram(
  id: string,
  fresh: boolean,
): Promise<{ events: ProgramEvent[]; results: Set<number>; starts: Set<number>; times?: Map<number, string>; progress?: MeetProgress } | null> {
  const docs = await meetDocs(id, fresh);
  if (!docs?.program?.length) return null;
  const plan = docs.schedule ? meetPlan(id) : undefined;
  return { events: docs.program, results: new Set(docs.results.keys()), starts: new Set(docs.starts.keys()), ...plan };
}

/*
 * Horaire recalé de chaque compétition en direct, calculé à chaque lecture des feuilles (heure estimée de chaque
 * épreuve, avancement de la session) et gardé pour la journée : le bord de bassin compare l'heure à celle des
 * courses, recalées par la même lecture.
 */
const PLAN_KEY = 'esn-horaire-';
const planMemo = new Map<string, { date: string; times: Map<number, string>; progress?: MeetProgress }>();

function keepPlan(id: string, date: string, times: Map<number, string>, progress?: MeetProgress) {
  planMemo.set(id, { date, times, ...(progress ? { progress } : {}) });
  try {
    localStorage.setItem(PLAN_KEY + id, JSON.stringify({ date, times: [...times], progress }));
  } catch {
    /* horaire non gardé : recalculé à la prochaine lecture */
  }
}

/** Horaire recalé du jour d'une compétition (heure estimée de chaque épreuve, avancement), s'il est connu. */
function meetPlan(id: string): { times: Map<number, string>; progress?: MeetProgress } | undefined {
  const today = todayISO();
  let p = planMemo.get(id);
  if (!p) {
    try {
      const raw = JSON.parse(localStorage.getItem(PLAN_KEY + id) ?? 'null') as { date: string; times: [number, string][]; progress?: MeetProgress } | null;
      if (raw?.date && Array.isArray(raw.times)) p = { date: raw.date, times: new Map(raw.times), ...(raw.progress ? { progress: raw.progress } : {}) };
    } catch {
      /* rien de gardé */
    }
  }
  if (!p || p.date !== today) return undefined;
  return { times: p.times, ...(p.progress?.date === today ? { progress: p.progress } : {}) };
}

/**
 * Première lecture par l'application de chaque classement publié (heure locale) : celui de la dernière épreuve
 * terminée situe la fin de l'épreuve, à quelques minutes près. Ceux déjà publiés à la première lecture n'ont pas
 * d'heure (publiés plus tôt, on ne sait quand).
 */
const seenMemo = new Map<string, Map<number, number | null>>();
function resultSeen(id: string, results: Iterable<number>): Map<number, number | null> {
  let seen = seenMemo.get(id);
  const first = !seen;
  if (!seen) seenMemo.set(id, (seen = new Map()));
  for (const no of results) if (!seen.has(no)) seen.set(no, first ? null : Date.now());
  return seen;
}

const dayTime = (ms: number): DayTime => {
  const d = new Date(ms);
  return { date: toISO(d), minutes: d.getHours() * 60 + d.getMinutes() };
};

/** Fichier LENEX d'une copie de livetiming : seulement s'il est publié, relu à chaque nouvelle version. */
function fetchMirroredLenex(id: string): Promise<LenexMeet | null> {
  return mirroredVersions(id).then((versions) => {
    const version = versions?.['results.lxf'];
    if (!version) return null;
    const key = `${id}#${version}`;
    let p = lenexCache.get(key);
    if (!p) {
      p = (async () => {
        const res = await fetch(`${liveUrl(id, 'results.lxf')}?v=${version}`);
        if (!res.ok) return null;
        const buf = await res.arrayBuffer();
        const b = new Uint8Array(buf);
        if (b.length < 4 || b[0] !== 0x50 || b[1] !== 0x4b) return null;
        return parseLenex(await unzipFirst(buf));
      })();
      p.catch(() => lenexCache.delete(key));
      for (const k of lenexCache.keys()) if (k !== key && k.startsWith(`${id}#`)) lenexCache.delete(k);
      lenexCache.set(key, p);
    }
    return p;
  });
}

/**
 * Résultats LENEX d'une compétition (null s'ils ne sont pas encore publiés).
 * `settled` : compétition aux résultats définitifs, lus une seule fois puis gardés sur l'appareil.
 */
export function fetchLiveResults(id: string, live = false, settled = false): Promise<LenexMeet | null> {
  if (isMirrored(id)) return fetchMirroredLenex(id);
  const key = `${id}${live ? `@${Math.floor(Date.now() / 300000)}` : ''}`;
  let p = lenexCache.get(key);
  if (!p) {
    p = (async () => {
      const url = liveUrl(id, 'results.lxf');
      const kept = settled ? await readFinal(url) : null;
      let buf: ArrayBuffer;
      if (kept) buf = await kept.arrayBuffer();
      else {
        const res = await fetch(url, { cache: live ? 'no-cache' : 'default' });
        if (!res.ok) return null;
        buf = await res.arrayBuffer();
      }
      const b = new Uint8Array(buf);
      if (b.length < 4 || b[0] !== 0x50 || b[1] !== 0x4b) return null; // pas une archive : pas encore publié
      if (settled && !kept) void keepFinal(url, buf.slice(0));
      return parseLenex(await unzipFirst(buf));
    })();
    p.catch(() => lenexCache.delete(key));
    // Une seule lecture en direct gardée par compétition : les précédentes (toutes les 5 minutes) sont oubliées
    for (const k of lenexCache.keys()) if (k !== key && k.startsWith(`${id}@`)) lenexCache.delete(k);
    lenexCache.set(key, p);
  }
  return p;
}

/* ------------------------------------------------------------------------ */
/* Feuilles PDF (quand l'organisateur ne publie pas le fichier LENEX)        */
/* ------------------------------------------------------------------------ */

export interface MeetDocs {
  /** Résultats par épreuve : numéro d'épreuve → fichier. */
  results: Map<number, string>;
  /** Listes de départ par épreuve. */
  starts: Map<number, string>;
  stats?: string;
  /** Sessions (jour, heure de début, épreuves dans l'ordre), si la page les donne. */
  schedule?: MeetSession[];
  /** Programme complet (épreuve, catégorie d'âge, tour, heure), si la page le donne. */
  program?: ProgramEvent[];
  /** Liste de départ de toute la compétition (« StartList_1col.pdf »), lue s'il n'y a pas de feuille par épreuve. */
  startList?: string;
  /** « Dernière actualisation » de la page (heure belge) : publication des derniers résultats, au plus tard. */
  updated?: DayTime;
}

/** Feuilles publiées sur la page d'une compétition (ResultList_N.pdf, StartList_N.pdf…). */
export function parseMeetDocs(html: string): MeetDocs {
  const docs: MeetDocs = { results: new Map(), starts: new Map() };
  for (const m of html.matchAll(/href="((ResultList|StartList)_(\d+)\.pdf)"/g)) {
    (m[2] === 'ResultList' ? docs.results : docs.starts).set(Number(m[3]), m[1]);
  }
  if (/href="EntryStatistics\.pdf"/.test(html)) docs.stats = 'EntryStatistics.pdf';
  const whole = wholeStartList(html);
  if (whole) docs.startList = whole;
  const schedule = parseMeetSchedule(html);
  if (schedule.length) docs.schedule = schedule;
  const program = parseMeetProgram(html);
  if (program.length) docs.program = program;
  const updated = pageUpdatedAt(html);
  if (updated) docs.updated = updated;
  return docs;
}


/** Texte des feuilles déjà lues : une feuille inchangée (même version publiée) n'est pas relue. */
const pdfMemo = new Map<string, { tag: string; text: string }>();

/**
 * Texte d'une feuille PDF. `keep` : feuille définitive, lue une seule fois puis gardée sur l'appareil (le texte,
 * pas le PDF). `version` (copie de livetiming) : empreinte de la feuille, chaque version n'est lue qu'une fois.
 */
export async function pdfText(url: string, fresh: boolean, keep = false, version?: string): Promise<string> {
  const key = version ? `${url}?v=${version}&texte` : `${url}?texte`;
  const kept = keep || version ? await readFinal(key) : null;
  if (kept) return kept.text();
  const res = await fetch(version ? `${url}?v=${version}` : url, { cache: fresh && !version ? 'no-cache' : 'default' });
  if (!res.ok) return '';
  // Version de la feuille : pendant une compétition, seules les feuilles modifiées sont relues
  const tag = [res.headers.get('etag'), res.headers.get('last-modified'), res.headers.get('content-length')].filter(Boolean).join(' ');
  const memo = pdfMemo.get(url);
  if (tag && memo?.tag === tag) {
    void res.body?.cancel().catch(() => {});
    return memo.text;
  }
  const { pdfLines } = await import('./pdfText');
  const text = (await pdfLines(await res.arrayBuffer())).join('\n');
  if ((keep || version) && text) void keepFinal(key, text);
  if (tag && text) {
    pdfMemo.delete(url);
    pdfMemo.set(url, { tag, text });
    if (pdfMemo.size > 300) pdfMemo.delete(pdfMemo.keys().next().value!);
  }
  return text;
}

type PdfSwim = ImportReport['swims'][number];

/**
 * Résultats (feuilles « Liste résultats ») et, à défaut, programme (« Liste
 * des séries » : série, ligne, temps d'engagement) des nageurs, lus dans les
 * PDF de la compétition. `complete` : tous les résultats sont publiés.
 */
export async function readMeetPdfs(
  m: LiveMeet,
  swimmers: Swimmer[],
  club?: RegExp,
  members?: RegExp,
  onlyEvents?: ReadonlySet<number>,
): Promise<{ found: Map<string, PdfSwim[]>; complete: boolean; candidates: ClubCandidate[] } | null> {
  const fresh = m.status !== 'finished';
  const keep = settledMeet(m);
  const docs = await loadMeetDocs(m.id, fresh);
  if (!docs) return null;
  if (!docs.results.size && !docs.starts.size && !docs.startList) return null;
  // Terminé : tous les résultats sont là (ou la compétition date de plus de 3 jours : épreuves annulées, relais…)
  const old = (m.endDate ?? m.startDate ?? '') < new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  const complete = m.status === 'finished' && docs.results.size > 0 && (docs.results.size >= docs.starts.size || old);
  const found = new Map<string, PdfSwim[]>();
  const candidates: ClubCandidate[] = [];
  // Aucun nageur du club inscrit : rien à lire (feuille illisible, vide : on lit les épreuves)
  const stats = club && docs.stats ? await pdfText(liveUrl(m.id, docs.stats), fresh, keep, docs.versions?.[docs.stats]) : '';
  // (ni l'ESN ni une sélection, où des nageurs du club peuvent être engagés)
  if (club && stats && !club.test(stats) && !CLUB.team.test(stats)) return { found, complete: m.status === 'finished', candidates };
  // Une feuille n'a pas pu être lue (réseau, serveur, lecteur PDF) : la compétition n'est pas complète, on réessaiera
  let failed = false;
  // Pas encore de feuille par épreuve : liste de départ de toute la compétition, coupée par épreuve
  let whole = new Map<number, string>();
  if (!docs.starts.size && docs.startList) {
    const text = await pdfText(liveUrl(m.id, docs.startList), fresh, keep, docs.versions?.[docs.startList]).catch(() => '');
    if (text) whole = splitByEvent(text);
    else failed = true;
  }
  const events = [...new Set([...docs.results.keys(), ...docs.starts.keys(), ...whole.keys()])]
    .filter((no) => !onlyEvents || onlyEvents.has(no))
    .sort((a, b) => a - b);
  const course = m.course ?? 'SCM';
  const texts = new Map<number, string>();
  await mapLimit(events, 4, async (no) => {
    const isResult = docs.results.has(no);
    const file = (isResult ? docs.results : docs.starts).get(no);
    if (!file) {
      texts.set(no, whole.get(no)!);
      return;
    }
    const text = await pdfText(liveUrl(m.id, file), fresh && !isResult, keep, docs.versions?.[file]).catch(() => '');
    if (text) texts.set(no, text);
    else failed = true;
  });
  // Jour et heure de chaque épreuve d'après les sessions de la page (feuilles sans heure) : début de la session
  // plus la durée des épreuves qui précèdent, lue sur leur liste des séries. Celle d'une épreuve déjà classée
  // reste en ligne à côté des résultats : elle est lue aussi (une fois, elle ne change plus), sinon l'heure des
  // épreuves suivantes de la session disparaîtrait dès les premiers résultats. Liste des séries illisible ou
  // retirée : le jour seulement pour la suite de la session (l'heure estimée auparavant est gardée)
  const starts = new Map([...texts].filter(([no]) => !docs.results.has(no)));
  if (docs.schedule && fresh) {
    const open = docs.schedule.filter((s) => s.events.some((e) => !docs.results.has(e.no)));
    const settledStarts = open.flatMap((s) => s.events.map((e) => e.no)).filter((no) => docs.results.has(no) && docs.starts.has(no));
    await mapLimit(settledStarts, 4, async (no) => {
      const file = docs.starts.get(no)!;
      const text = await pdfText(liveUrl(m.id, file), false, keep, docs.versions?.[file]).catch(() => '');
      if (text) starts.set(no, text);
    });
  }
  const unknown = (no: number) => !starts.has(no) && (docs.starts.has(no) || docs.results.has(no));
  // Recalé sur la fin de la dernière épreuve terminée aujourd'hui : première lecture de son classement par
  // l'application, ou mise à jour de la page si elle est antérieure (comme le robot des notifications)
  const today = todayISO();
  const done = (no: number) => docs.results.has(no);
  const seen = resultSeen(m.id, docs.results.keys());
  const lastDone = fresh && docs.schedule ? lastDoneEvent(docs.schedule, done, today) : undefined;
  const seenAt = lastDone != null ? seen.get(lastDone) : null;
  const doneAt = [seenAt != null ? dayTime(seenAt) : null, docs.updated].filter((x): x is DayTime => x?.date === today).sort((a, b) => a.minutes - b.minutes)[0] ?? null;
  const plan = docs.schedule ? livePlan(docs.schedule, starts, done, unknown, doneAt) : null;
  if (plan && fresh) keepPlan(m.id, today, new Map([...plan.events].flatMap(([no, e]) => (e.time && e.date === today ? [[no, e.time] as const] : []))), plan.progress);
  for (const no of events) {
    const text = texts.get(no);
    if (!text) continue;
    const isResult = docs.results.has(no);
    const flat = normName(text);
    const header = parseSheetHeader([text]);
    if (!header.distance || !header.stroke || !isValidEvent(header.distance, header.stroke, course)) continue;
    const eventNo = header.eventNo ?? no;
    const slot = plan?.events.get(eventNo);
    // Heure prévue de l'épreuve (imprimée sur sa feuille, sinon estimée), puis recalée sur l'avancement
    const plannedStart = header.startTime ?? plan?.planned.get(eventNo)?.time;
    const eventStart = plannedStart && plan ? plan.shift(eventNo, plannedStart) : plannedStart;
    // Catégorie d'âge du classement où la place est donnée (« benjamine », « minime ») : deux nageurs du club
    // peuvent avoir la même place dans deux catégories. Feuille relue une fois par épreuve, à la demande.
    let groups: EventSheet['results'] | undefined;
    const groupOf = (r: SheetResult, birthYear?: number) => (r.place == null ? undefined : placeCategory((groups ??= parseResultSheet(text).results), r, birthYear));
    if (members) candidates.push(...clubRows(text, isResult, header.gender, members));
    for (const sw of swimmers) {
      // Son nom, puis ses autres noms de la liste du club
      const names = swimmerNames(sw);
      // Tri rapide (nom ou prénom sur la feuille) ; la lecture de la ligne tolère une lettre d'écart dans le nom
      if (!names.some((n) => flat.includes(normName(n.lastName)) || flat.includes(normName(n.firstName))) || (header.gender && header.gender !== sw.gender)) continue;
      const base = {
        eventNo,
        distance: header.distance,
        stroke: header.stroke,
        course,
        round: header.round,
        date: header.date ?? slot?.date,
        startTime: eventStart,
      };
      let swim: PdfSwim | null = null;
      // Sa ligne sous le nom de l'ESN (ou de l'équipe du district) ; sinon sous une autre équipe, son année de
      // naissance imprimée : sélection (compte pour le club) ou autre club (temps personnel). Jamais un ancien membre.
      const team = (line: string) => memberRow(line, { birthYear: sw.birthYear, former: sw.former || !sw.member });
      const other = (line: string) => (team(line) === 'other' ? { otherClub: rowClub(line, sw.birthYear!) } : {});
      if (isResult) {
        const ok = (x: SheetResult | null): x is SheetResult => !!x && (x.timeCs != null || x.status !== 'OK');
        const own = names.map((n) => findSwimmerResult([text], n, header, CLUB.lines)).find(ok);
        const r = own ?? names.map((n) => findSwimmerResult([text], n, header)).find((x) => ok(x) && !!team(x.line));
        const ageGroup = r ? groupOf(r, sw.birthYear) : undefined;
        const dsqReason = r?.status === 'DSQ'
          ? (groups ??= parseResultSheet(text).results)
              .flatMap((g) => g.rows)
              .find((row) => {
                const candidate = row.status === 'DSQ' ? splitName(row.name) : null;
                const person = candidate ? { ...candidate, birthYear: yearOf(row.yy) } : null;
                return !!person && names.some((name) => sameSwimmer(person, name) || closeSwimmer(person, name));
              })?.reason
          : undefined;
        if (r) swim = {
          ...base,
          timeCs: r.timeCs,
          status: r.status,
          place: r.place,
          ...(ageGroup ? { ageGroup } : {}),
          points: r.points,
          splits: lapsToSplits(r.laps),
          ...(dsqReason ? { notes: `Disqualification : ${dsqReason}` } : {}),
          ...(own ? {} : other(r.line)),
        };
      } else {
        const own = names.map((n) => findSwimmerEntry(text, n, CLUB.lines)).find(Boolean);
        const e = own ?? names.map((n) => findSwimmerEntry(text, n)).find((x) => !!x && !!team(x.line));
        // Heure de passage : départ estimé de sa série
        const sheet = parseStartSheet(text);
        const heatPlanned = e?.heat ? estimateHeatStarts({ ...sheet, header: { ...sheet.header, startTime: plannedStart } }, header.distance).heats.find((h) => h.heat === e.heat)?.start : undefined;
        const heatStart = heatPlanned && plan ? plan.shift(eventNo, heatPlanned) : heatPlanned;
        if (e) swim = { ...base, startTime: heatStart ?? base.startTime, status: 'OK', entryCs: e.entryCs, heat: e.heat, lane: e.lane, ...(own ? {} : other(e.line)) };
      }
      if (swim) found.set(sw.id, [...(found.get(sw.id) ?? []), swim]);
    }
  }
  return { found, complete: complete && !failed, candidates };
}

/* ------------------------------------------------------------------------ */
/* Feuille complète d'une épreuve (séries et classement), à la demande       */
/* ------------------------------------------------------------------------ */

const sheetCache = new Map<string, { at: number; p: Promise<EventSheet | null> }>();

/** Séries et classement d'une épreuve d'après le fichier LENEX. */
export function sheetFromLenex(l: LenexMeet, eventNo: number, round?: Round): EventSheet | null {
  // Séries et finales portent le même numéro d'épreuve dans le fichier : une seule manche à la fois
  // (celle demandée, sinon les séries), pour ne pas mêler la finale A à la série 1
  const rounds = new Set(l.athletes.flatMap((a) => a.swims.filter((s) => s.eventNo === eventNo).map((s) => s.round)));
  const want: Round | undefined =
    round && rounds.has(round) ? round : (['HEAT', 'TIM', 'SEMI', 'FINAL'] as Round[]).find((r) => rounds.has(r));
  const rows: (SheetRow & { heat?: number; group?: string; groupMin?: number; official?: number })[] = [];
  let ref: LenexMeet['athletes'][number]['swims'][number] | undefined;
  for (const a of l.athletes) {
    for (const s of a.swims) {
      if (s.eventNo !== eventNo || s.round !== want) continue;
      ref ??= s;
      rows.push({
        heat: s.heat,
        lane: s.lane,
        status: s.status,
        name: `${a.lastName.toUpperCase()}, ${a.firstName}`,
        yy: a.birthYear ? String(a.birthYear % 100).padStart(2, '0') : undefined,
        club: a.club,
        entryCs: s.entryCs,
        timeCs: s.status === 'OK' ? s.timeCs : undefined,
        ...(s.status !== 'OK' && s.timeCs != null ? { swumCs: s.timeCs } : {}),
        ...(s.status === 'DSQ' && s.comment ? { reason: s.comment } : {}),
        ...(s.splits?.length ? { splits: s.splits, splitStep: s.splitEvery ?? (s.distance === 50 ? 25 : 50) } : {}),
        points: s.points,
        group: s.ageGroup,
        groupMin: s.ageMin,
        official: s.place,
      });
    }
  }
  if (!ref) return null;
  const heats = [...new Set(rows.map((r) => r.heat ?? 1))]
    .sort((a, b) => a - b)
    .map((heat, _i, all) => ({ heat, total: all.length, rows: rows.filter((r) => (r.heat ?? 1) === heat).sort((a, b) => (a.lane ?? 0) - (b.lane ?? 0)) }));
  const done = rows.filter((r) => r.timeCs != null || r.status !== 'OK');
  const byTime = (a: SheetRow, b: SheetRow) => (a.timeCs ?? Infinity) - (b.timeCs ?? Infinity);
  let results: EventSheet['results'];
  if (done.some((r) => r.group)) {
    // Classement officiel de chaque catégorie d'âge (places du fichier), catégories dans l'ordre des âges
    const groups = [...new Set(done.map((r) => r.group ?? 'Autres'))];
    const minOf = (g: string) => done.find((r) => (r.group ?? 'Autres') === g)?.groupMin ?? 999;
    groups.sort((a, b) => minOf(a) - minOf(b));
    results = groups.map((g) => {
      const inG = done.filter((r) => (r.group ?? 'Autres') === g);
      const placed = inG.filter((r) => r.official != null).sort((a, b) => a.official! - b.official! || byTime(a, b));
      const rest = inG.filter((r) => r.official == null).sort(byTime);
      return { category: g, rows: [...placed, ...rest].map(({ group: _g, groupMin: _m, official, heat: _h, ...r }) => ({ ...r, place: official })) };
    });
  } else {
    const ranked = done
      .slice()
      .sort(byTime)
      .map((r, _i, arr) => ({ ...r, place: r.timeCs != null ? arr.findIndex((x) => x.timeCs === r.timeCs) + 1 : undefined }));
    results = ranked.length ? [{ category: 'Tous âges', rows: ranked }] : [];
  }
  const sheet: EventSheet = {
    header: { round: ref.round, eventNo, distance: ref.distance, stroke: ref.stroke, date: ref.date, startTime: ref.startTime },
    heats,
    results,
  };
  return estimateHeatStarts(sheet, ref.distance);
}

/**
 * Séries (tous les nageurs, ligne, club, engagement, heure estimée) et
 * classement d'une épreuve : fichier LENEX s'il est publié, sinon feuilles PDF.
 * `live` : compétition en cours, relue toutes les 2 minutes au plus.
 * `settled` : résultats définitifs ; le classement est gardé sur l'appareil après la première lecture.
 */
export function loadEventSheet(liveId: string, eventNo: number, live: boolean, settled = false, round?: Round): Promise<EventSheet | null> {
  const key = `${liveId}/${eventNo}/${round ?? ''}`;
  const cached = sheetCache.get(key);
  // En direct : relue au bout de 50 secondes (rafraîchissement de l'écran toutes les minutes)
  if (cached && (!live || Date.now() - cached.at < 50000)) return cached.p;
  // Copie gardée par manche (les anciennes, qui mêlaient séries et finales, ne sont plus relues)
  const kept = liveUrl(liveId, `epreuve-${eventNo}-${(round ?? 'tout').toLowerCase()}.json`);
  const p = (async () => {
    const saved = settled ? await readFinal(kept) : null;
    if (saved) return (await saved.json()) as EventSheet;
    const sheet = await readEventSheet(liveId, eventNo, live, settled, round);
    // Classement publié d'une compétition terminée : plus besoin de relire le fichier ni les feuilles
    if (settled && sheet?.results.length) void keepFinal(kept, JSON.stringify(sheet));
    return sheet;
  })();
  sheetCache.set(key, { at: Date.now(), p });
  p.catch(() => sheetCache.delete(key));
  return p;
}

async function readEventSheet(liveId: string, eventNo: number, live: boolean, settled: boolean, round?: Round): Promise<EventSheet | null> {
  const l = await fetchLiveResults(liveId, live, settled).catch(() => null);
  const fromLenex = l ? sheetFromLenex(l, eventNo, round) : null;
  if (fromLenex) return { ...fromLenex, source: liveUrl(liveId) };
  const docs = await meetDocs(liveId, live);
  if (!docs) return null;
  const startFile = docs.starts.get(eventNo);
  const resultFile = docs.results.get(eventNo);
  const [st, rs] = await Promise.all([
    startFile ? pdfText(liveUrl(liveId, startFile), live, settled, docs.versions?.[startFile]) : Promise.resolve(''),
    resultFile ? pdfText(liveUrl(liveId, resultFile), live, settled, docs.versions?.[resultFile]) : Promise.resolve(''),
  ]);
  if (!st && !rs) return null;
  const start = st ? parseStartSheet(st) : null;
  const result = rs ? parseResultSheet(rs) : null;
  const header = start?.header ?? result!.header;
  const file = resultFile ?? startFile;
  const sheet: EventSheet = {
    header,
    title: start?.title ?? result?.title,
    heats: start?.heats ?? [],
    results: result?.results ?? [],
    ...(result?.unreadable ? { unreadable: true } : {}),
    ...(result?.provisional ? { provisional: true } : {}),
    ...(file ? { source: liveUrl(liveId, file) } : {}),
  };
  return header.distance ? estimateHeatStarts(sheet, header.distance) : sheet;
}

function liveMeetReport(m: LiveMeet): ReportMeet | null {
  return m.startDate ? { name: m.name, city: m.city, course: m.course ?? 'SCM', startDate: m.startDate, endDate: m.endDate, liveId: m.id } : null;
}

function toImport(l: LenexMeet, a: LenexAthlete) {
  return {
    meet: l.meet,
    swims: a.swims.map((s) => ({
      ...s,
      notes: s.comment ? `${s.status === 'DSQ' ? 'Disqualification' : 'Remarque'} : ${s.comment}` : undefined,
    })),
  };
}

/** Le nageur nage-t-il pour l'ESN dans cette compétition (club indiqué dans le fichier de résultats) ? */
export { swimsForClub } from './clubLine';

async function mapLimit<T>(items: T[], limit: number, fn: (t: T) => Promise<void>, onDone?: () => void) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const it = items[next++];
        try {
          await fn(it);
        } catch {
          /* compétition ignorée */
        }
        onDone?.();
      }
    }),
  );
}

/* ------------------------------------------------------------------------ */
/* Synchronisation automatique                                               */
/* ------------------------------------------------------------------------ */

export interface LiveSyncResult {
  /** Résultats ajoutés (temps, disqualifications…). */
  added: number;
  /** Épreuves au programme ajoutées (listes de départ). */
  entries: number;
  /** Nageurs du club trouvés dans les compétitions et ajoutés à la liste. */
  newMembers: Swimmer[];
  entrySwimmers: { swimmer: Swimmer; added: number }[];
  pbs: number;
  swimmers: { swimmer: Swimmer; added: number }[];
}

let running: Promise<LiveSyncResult> | null = null;

/** État observable de la recherche en cours (bandeau « Recherche des résultats… »). */
export const syncStatus = {
  value: null as Progress | null,
  listeners: new Set<() => void>(),
  set(v: Progress | null) {
    this.value = v;
    this.listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    syncStatus.listeners.add(l);
    return () => {
      syncStatus.listeners.delete(l);
    };
  },
};

export const isSyncing = () => running != null;

/** Nageurs dont on cherche les résultats. Anciens membres : leur historique au club suffit (pas de recherche de leurs résultats actuels, souvent ailleurs). */
const searchedSwimmers = (s: { swimmers: Swimmer[] }) => s.swimmers.filter((sw) => !sw.former);

export function syncLive(opts: { force?: boolean; onProgress?: (p: Progress) => void } = {}): Promise<LiveSyncResult> {
  // Démonstration : nageurs fictifs, rien à chercher en ligne
  if (isDemo()) return Promise.resolve({ added: 0, entries: 0, newMembers: [], entrySwimmers: [], pbs: 0, swimmers: [] });
  if (!running) {
    syncStatus.set({ done: 0, total: 0 });
    running = doSync({
      ...opts,
      onProgress: (p) => {
        syncStatus.set(p);
        opts.onProgress?.(p);
      },
    }).finally(() => {
      running = null;
      syncStatus.set(null);
    });
  }
  return running;
}

async function doSync({ force, onProgress }: { force?: boolean; onProgress?: (p: Progress) => void }): Promise<LiveSyncResult> {
  const result: LiveSyncResult = { added: 0, entries: 0, entrySwimmers: [], newMembers: [], pbs: 0, swimmers: [] };
  const state = getState();
  const cfg = state.settings.liveSync;
  if ((!cfg.enabled && !force) || !state.swimmers.length) return result;

  const today = todayISO();
  // live.swimrankings.net indisponible : les compétitions copiées avec le site sont quand même lues
  const [live, mirrored] = await Promise.all([listLiveMeets().catch((e: unknown) => e as Error), listMirroredMeets(today)]);
  if (live instanceof Error && !mirrored.length) throw live;
  // Feuilles copiées lues par cette recherche (les mêmes empreintes, gardées 50 secondes)
  const signature = await mirroredSignature(mirrored);
  const all = mergeMeetLists(live instanceof Error ? [] : live, mirrored).map((m) => withDateStatus(m, today));
  const meets = all.filter((m) => m.status !== 'upcoming' && (!m.startDate || m.startDate <= today));
  // Nouvelle version de la recherche : toutes les compétitions sont relues (sans doublon)
  const start: Record<string, string[]> = (cfg.engine ?? 1) < SYNC_ENGINE ? {} : cfg.processed;
  const processed = { ...start };
  const swimmers = searchedSwimmers(state);
  // Nageurs du club : on lit aussi les feuilles PDF (compétitions récentes sans fichier LENEX, programmes à venir)
  const club = swimmers.some((s) => s.member) ? CLUB.lines : undefined;
  const soon = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
  const recent = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const upcoming = club ? all.filter((m) => m.status === 'upcoming' && m.startDate && m.startDate <= soon) : [];
  const todo = [
    ...meets.filter((m) => m.status === 'live' || swimmers.some((s) => !processed[m.id]?.includes(s.id))),
    ...upcoming,
  ];
  const found = new Map<string, ImportReport[]>();
  const candidates: ClubCandidate[] = [];
  const profile = new Map<string, Partial<Swimmer>>();
  let done = 0;
  onProgress?.({ done, total: todo.length });

  await mapLimit(
    todo,
    3,
    async (m) => {
      const pending = m.status === 'finished' ? swimmers.filter((s) => !processed[m.id]?.includes(s.id)) : swimmers;
      const l = m.status === 'upcoming' ? null : await fetchLiveResults(m.id, m.status === 'live', settledMeet(m));
      if (!l) {
        // Pas de fichier LENEX : feuilles PDF (nageurs du club, compétitions récentes ou à venir)
        const report = liveMeetReport(m);
        if (!club || !report || report.startDate < recent) return;
        const pdf = await readMeetPdfs(m, pending, club, CLUB.member);
        if (!pdf) return; // rien de publié : on réessaiera
        // Programme ou résultats de nageurs du club : signalés au robot des notifications (dès la publication)
        if (!isMirrored(m.id) && (pdf.found.size > 0 || pdf.candidates.length > 0)) reportLiveMeet(m.id);
        candidates.push(...pdf.candidates);
        for (const [id, swims] of pdf.found) found.set(id, [...(found.get(id) ?? []), { meet: report, swims }]);
        if (pdf.complete) processed[m.id] = [...new Set([...(processed[m.id] ?? []), ...pending.map((s) => s.id)])];
        return;
      }

      // Nageurs du club pas encore dans la liste
      if (club)
        for (const a of l.athletes)
          if (a.gender && CLUB.member.test((a.club ?? '').trim()))
            candidates.push({ firstName: a.firstName, lastName: a.lastName.toUpperCase(), birthYear: a.birthYear, gender: a.gender, swimrankingsId: a.swrid });
      // Index des nageurs de la compétition (des centaines) : recherche directe par nom
      const index = new Map<string, LenexAthlete[]>();
      for (const x of l.athletes) for (const k of nameKeys(x)) index.set(k, [...(index.get(k) ?? []), x]);
      let ours = l.athletes.some((a) => CLUB.member.test((a.club ?? '').trim()));
      for (const sw of pending) {
        // Nom identique (le sien, puis ses autres noms de la liste du club), sinon à une lettre près
        // (« VERBRUGGEN » / « VERBRUGEN ») avec même prénom et même année, sous le nom de l'ESN. Sous une autre
        // équipe (sélection, autre club) : nom identique et même année, membre actuel de la liste du club
        // seulement (jamais un ancien membre, ni un nageur suivi hors du club)
        const names = swimmerNames(sw);
        const who = (n: { birthYear?: number }) => ({ birthYear: n.birthYear ?? sw.birthYear, former: sw.former || !sw.member });
        const a =
          names.map((n) => (index.get(nameKeys(n)[0]) ?? []).find((x) => sameSwimmer(x, n) && memberLine(x, who(n)))).find(Boolean) ??
          l.athletes.find((x) => swimsForClub(x) && names.some((n) => closeSwimmer(x, n)));
        if (!a) continue;
        ours = true;
        const line = memberLine(a, who(sw));
        const report = toImport(l, a);
        // Autre club : temps personnels, hors records et statistiques du club (comme dans l'historique)
        const swims = line === 'other' ? report.swims.map((x) => ({ ...x, otherClub: otherClubName(a) })) : report.swims;
        found.set(sw.id, [...(found.get(sw.id) ?? []), { ...report, swims, meet: { ...report.meet, liveId: m.id } }]);
        const patch: Partial<Swimmer> = { ...profile.get(sw.id) };
        if (!sw.birthYear && a.birthYear) patch.birthYear = a.birthYear;
        if (!sw.club && a.club && line === 'club') patch.club = a.club;
        // Fiche swimrankings reliée automatiquement (identifiant présent dans les résultats officiels)
        if (!sw.swimrankingsId && a.swrid) patch.swimrankingsId = a.swrid;
        if (Object.keys(patch).length) profile.set(sw.id, patch);
      }
      // LENEX identifie bien les DSQ mais certains exports omettent leur commentaire. Compléter uniquement ces
      // épreuves depuis la feuille PDF officielle, qui imprime le motif sous la ligne du nageur.
      const needsReason = pending.filter((sw) =>
        (found.get(sw.id) ?? []).some(
          (entry) => entry.meet.liveId === m.id && entry.swims.some((s) => s.status === 'DSQ' && !s.notes && s.eventNo != null),
        ),
      );
      const reasonEvents = new Set(
        needsReason.flatMap((sw) =>
          (found.get(sw.id) ?? [])
            .filter((entry) => entry.meet.liveId === m.id)
            .flatMap((entry) => entry.swims.filter((s) => s.status === 'DSQ' && !s.notes && s.eventNo != null).map((s) => s.eventNo!)),
        ),
      );
      if (needsReason.length && reasonEvents.size) {
        const pdf = await readMeetPdfs(m, needsReason, club, CLUB.member, reasonEvents);
        for (const sw of needsReason) {
          const pdfSwims = pdf?.found.get(sw.id) ?? [];
          const reports = found.get(sw.id) ?? [];
          const index = reports.findIndex((entry) => entry.meet.liveId === m.id);
          if (index < 0) continue;
          const entry = reports[index];
          const swims = entry.swims.map((s) => {
            if (s.status !== 'DSQ' || s.notes || s.eventNo == null) return s;
            const official = pdfSwims.find(
              (p) =>
                p.status === 'DSQ' &&
                !!p.notes &&
                p.eventNo === s.eventNo &&
                p.distance === s.distance &&
                p.stroke === s.stroke &&
                (!s.date || !p.date || p.date === s.date),
            );
            return official?.notes ? { ...s, notes: official.notes } : s;
          });
          if (swims.some((s, i) => s !== entry.swims[i])) {
            const next = [...reports];
            next[index] = { ...entry, swims };
            found.set(sw.id, next);
          }
        }
      }
      // Compétition en direct avec des nageurs du club (sous le nom de l'ESN ou d'une autre équipe) : signalée au robot des notifications
      if (m.status === 'live' && !isMirrored(m.id) && ours) reportLiveMeet(m.id);
      if (m.status === 'finished') processed[m.id] = [...new Set([...(processed[m.id] ?? []), ...pending.map((s) => s.id)])];
    },
    () => onProgress?.({ done: ++done, total: todo.length }),
  );

  const added: Swim[] = [];
  // Nouveaux nageurs du club : ajoutés à la liste ; leurs résultats sont cherchés à la recherche suivante
  if (club && candidates.length) result.newMembers = actions.addClubSwimmers(candidates);
  // Nageur renommé (nom ou année) pendant la recherche : cherché sous l'ancien nom, il reste à rechercher
  const before = new Map(swimmers.map((s) => [s.id, s]));
  const unchanged = new Set(
    getState()
      .swimmers.filter((x) => {
        const sw = before.get(x.id);
        return sw && x.firstName === sw.firstName && x.lastName === sw.lastName && x.birthYear === sw.birthYear;
      })
      .map((x) => x.id),
  );
  // Un seul enregistrement pour tous les nageurs du club
  batch(() => {
    for (const sw of swimmers) {
      if (profile.has(sw.id)) actions.updateSwimmer(sw.id, profile.get(sw.id)!);
      const reports = found.get(sw.id);
      if (!reports?.length) continue;
      const r = actions.importClubResults(sw.id, reports);
      const done = r.swims.filter((x) => x.timeCs != null || x.status !== 'OK');
      const planned = r.swims.length - done.length;
      if (planned) {
        result.entries += planned;
        result.entrySwimmers.push({ swimmer: sw, added: planned });
      }
      if (done.length) {
        result.added += done.length;
        result.swimmers.push({ swimmer: sw, added: done.length });
        added.push(...done);
      }
    }
    // Liste relue à la fin, et non la copie du départ : ce qui a changé pendant la recherche est gardé ; on n'y ajoute que ce que cette recherche a traité
    const next: Record<string, string[]> = { ...((cfg.engine ?? 1) < SYNC_ENGINE ? {} : getState().settings.liveSync.processed) };
    for (const [id, ids] of Object.entries(processed)) {
      const newly = ids.filter((x) => unchanged.has(x) && !start[id]?.includes(x));
      if (newly.length) next[id] = [...new Set([...(next[id] ?? []), ...newly])];
    }
    actions.updateLiveSync({ processed: next, lastCheck: Date.now(), engine: SYNC_ENGINE, nations: liveNationsKey() });
  });
  syncedSignature = signature;
  if (added.length) {
    const flags = computePbFlags(getState().swims, getState().settings.includeTraining);
    result.pbs = added.filter((s) => flags.get(s.id)?.isPB).length;
  }
  return result;
}

/** `clubDay` : jour de compétition au calendrier du club (vérification toutes les 5 minutes, même avant la publication). */
export function shouldAutoSyncLive(clubDay = false): boolean {
  const s = getState();
  const cfg = s.settings.liveSync;
  if (!cfg.enabled || !s.swimmers.length) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  // Application mise à jour avec une nouvelle façon de chercher, ou un pays de plus à lire : tout de suite
  if ((cfg.engine ?? 1) < SYNC_ENGINE) return true;
  if ((cfg.nations ?? 'BEL') !== liveNationsKey()) return true;
  // Nageur ajouté (ou renommé) depuis la dernière recherche : tout de suite (seulement ceux que la recherche traite : pas les anciens membres)
  const known = new Set(Object.values(cfg.processed).flat());
  if (searchedSwimmers(s).some((sw) => !known.has(sw.id))) return true;
  // Pendant un week-end de compétition, on vérifie à chaque passage (toutes les 5 minutes, application ouverte)
  const ongoing = clubDay || s.meets.some((m) => m.startDate <= todayISO() && (m.endDate ?? m.startDate) >= todayISO());
  return Date.now() - (cfg.lastCheck ?? 0) > (ongoing ? 4 * 60 * 1000 : 3 * 3600 * 1000);
}
