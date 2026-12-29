import type { Round, Stroke } from '../store/types';
import { makeISO } from './dates';
import type { MeetEvent } from './lenex';
import { parseSheetHeader, type SheetHeader } from './resultSheet';
import { formatTime } from './time';

/**
 * Lecture complète d'une feuille de compétition (Splash Meet Manager) :
 * toutes les séries d'une épreuve (« Liste des séries ») ou tout son
 * classement (« Liste résultats »), pour afficher la série d'un nageur avec
 * les autres nageurs, et le classement de sa catégorie.
 *
 * Les lignes viennent du PDF (pdf.js) : les colonnes sont séparées par au
 * moins trois espaces, par exemple
 *   3 DUPONT, Hugo   14   Esn   1:25.78
 *   1.   MARTIN Léa   15   Club Exemple   1:07.22   417   32.78   34.44
 */

export interface SheetRow {
  lane?: number;
  place?: number;
  status: 'OK' | 'DSQ' | 'DNS' | 'DNF';
  name: string;
  /** Année de naissance sur deux chiffres, telle qu'imprimée. */
  yy?: string;
  club?: string;
  entryCs?: number;
  /** Temps réalisé, classé (status OK). */
  timeCs?: number;
  /** Temps nagé d'un disqualifié (non classé), comme l'imprime la feuille officielle. */
  swumCs?: number;
  /** Motif de la disqualification (« Départ anticipé »). */
  reason?: string;
  /** Temps de passage cumulés tous les `splitStep` mètres, arrivée non comprise (trou : passage non relevé). */
  splits?: (number | undefined)[];
  splitStep?: number;
  points?: number;
}

export interface SheetHeat {
  heat: number;
  total?: number;
  rows: SheetRow[];
  /** Heure de départ publiée par l'organisateur (HH:MM), si le fichier en donne une par série. */
  start?: string;
}

export interface EventSheet {
  header: SheetHeader;
  /** Titre lisible : « Dames, 100m Libre ». */
  title?: string;
  heats: SheetHeat[];
  /** Classement par catégorie (« Benjamines », « 11 - 12 ans »…) ; `born` : année de naissance (classement par âge calculé). */
  results: { category?: string; born?: number; rows: SheetRow[] }[];
  /** Adresse de la feuille officielle (PDF) ou de la page de la compétition. */
  source?: string;
  /**
   * Classement publié, mais la feuille n'a pas pu être lue entièrement (mise en page inconnue) : pas de
   * classement partiel, qui laisserait croire à une épreuve à un ou deux nageurs.
   */
  unreadable?: boolean;
  /** Résultats provisoires (« Liste résultats provisoire ») : l'organisateur peut encore les corriger. */
  provisional?: boolean;
}

const TIME = /^(?:(\d{1,2}):)?(\d{1,2})[.,](\d{2})$/;

/** « DUPONT, Hugo », « VAN DEN BERG Léa » → nom (majuscules) et prénom. */
export function splitName(name: string): { lastName: string; firstName: string } | null {
  const comma = /^([^,]+),\s*(.+)$/.exec(name.trim());
  if (comma) return { lastName: comma[1].trim().toUpperCase(), firstName: comma[2].trim() };
  const words = name.trim().split(/\s+/);
  const upper = (w: string) => /^[A-ZÀ-ÖØ-Þ'’-]{2,}$/.test(w);
  let i = 0;
  while (i < words.length - 1 && upper(words[i])) i++;
  if (!i) return null;
  return { lastName: words.slice(0, i).join(' '), firstName: words.slice(i).join(' ') };
}

export function timeCs(t: string): number | undefined {
  const m = TIME.exec(t.trim());
  return m ? (Number(m[1] ?? 0) * 60 + Number(m[2])) * 100 + Number(m[3]) : undefined;
}

const cols = (line: string) =>
  line
    .split(/\s{3,}/)
    .map((c) => c.trim())
    .filter(Boolean);

/**
 * Sigle de club écrit comme un mot par l'organisateur (« Esn », « Enw », « Cnspa ») : en majuscules. Jusqu'à
 * 4 lettres, ou 5-6 lettres imprononçables (3 consonnes de suite) ; « Mosan », « Helios » restent tels quels.
 */
export const clubCase = (club: string | undefined) =>
  club && (/^\p{Lu}\p{Ll}{1,3}$/u.test(club) || (/^\p{Lu}\p{Ll}{4,5}$/u.test(club) && /[^aeiouyàâéèêëîïôûü]{3}/i.test(club))) ? club.toUpperCase() : club;

/**
 * Lignes de nageur classé dans le texte d'une feuille de résultats (« NOM, Prénom » et un temps) : pour
 * vérifier que la lecture n'en a pas laissé de côté.
 */
export function resultLines(text: string): number {
  let n = 0;
  for (const line of text.split('\n')) if (/\p{Lu}[\p{Lu}'’ -]+,\s*\p{L}/u.test(line) && /\d[.,]\d{2}\b/.test(line)) n++;
  return n;
}

/** « Club Exemple 99 1:15.61 », « Club Exemple 3:09.00 239 » (colonnes collées) → club, temps, points. */
function splitTail(part: string): { text: string; time?: number; points?: number } {
  const m = /^(.*?)\s+(\d{1,2}:\d{2}[.,]\d{2}|\d{1,2}[.,]\d{2})(?:\s+(\d{1,4}))?$/.exec(part);
  if (!m) return { text: part };
  return { text: m[1].replace(/\s+\d{1,3}$/, ''), time: timeCs(m[2]), ...(m[3] ? { points: Number(m[3]) } : {}) };
}

/** Feuilles en anglais : sexe et nage en français (« Women, 400m Medley » → « Dames, 400m 4 nages »). */
const WHO_FR: Record<string, string> = { women: 'Dames', men: 'Messieurs', girls: 'Filles', boys: 'Garçons', mixed: 'Mixte' };
const STROKE_FR: [RegExp, string][] = [
  [/\bfreestyle\b/i, 'Libre'],
  [/\bbackstroke\b/i, 'Dos'],
  [/\bbreaststroke\b/i, 'Brasse'],
  [/\bbutterfly\b/i, 'Papillon'],
  [/\b(?:individual )?medley\b/i, '4 nages'],
];

function titleOf(text: string): string | undefined {
  for (const l of text.split('\n')) {
    const m = /(Dames|Messieurs|Filles|Garçons|Mixte|Tous|Women|Men|Girls|Boys|Mixed)\s*,\s*([^\s].*?)(?:\s{3,}|$)/i.exec(l);
    if (!m || !/\d+\s*m/i.test(m[2])) continue;
    const who = WHO_FR[m[1].toLowerCase()] ?? m[1];
    const what = STROKE_FR.reduce((t, [re, fr]) => t.replace(re, fr), m[2].trim());
    return `${who}, ${what}`;
  }
  return undefined;
}

/**
 * Catégorie d'âge des feuilles en anglais, en français : « YOB 2014 - 2015 » → « Nés en 2014 – 2015 »,
 * « 2009 and older » → « Nés en 2009 et avant », « 2016 and younger » → « Nés en 2016 et après ».
 */
function englishCategory(cat: string, gender?: string): string {
  const who = gender === 'F' ? 'Nées' : 'Nés';
  const yob = /^YOB\s+((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?$/i.exec(cat);
  if (yob) return yob[2] && yob[2] !== yob[1] ? `${who} en ${yob[1]} – ${yob[2]}` : `${who} en ${yob[1]}`;
  const span = /^(?:YOB\s+)?((?:19|20)\d{2})\s+and\s+(older|younger)$/i.exec(cat);
  if (span) return `${who} en ${span[1]} et ${/older/i.test(span[2]) ? 'avant' : 'après'}`;
  return cat;
}

/** Tranche d'âge (« 11 - 12 ans », « 2014 - 2015 », « Benjamines », « Open »), pas une date ni un temps. */
const AGE_GROUP =
  /\bans\b|\byob\s+(?:19|20)\d{2}|\b(?:19|20)\d{2}\s+and\s+(?:older|younger)\b|\b(?:19|20)\d{2}\s*(?:[-–/]|à|et)\s*(?:(?:19|20)\d{2}|avant|apr[èe]s|plus|moins)\b|\bopen\b|toutes\s+cat|tous\s+[âa]ges|absolu|benjamin|minime|pupille|poussin|cadet|junior|senior|master|jeunes/i;

/**
 * Tranche d'âge de l'épreuve écrite dans son titre : « Epreuve 21   Garçons, 400m Libre   13 - 14 ans » ou
 * « Epreuve 27, Filles, 400m Libre, 13 ans ». C'est la catégorie officielle (son classement fait le podium)
 * quand la feuille n'en imprime pas d'autre.
 */
export function eventAgeGroup(text: string): string | undefined {
  for (const line of text.split('\n').slice(0, 25)) {
    const c = cols(line);
    const i = c.findIndex((x) => /(?:Dames|Messieurs|Filles|Garçons|Femmes|Hommes|Mixte|Women|Men|Girls|Boys|Mixed)\s*,\s*\d/i.test(x));
    if (i < 0) continue;
    const inline = /(?:Dames|Messieurs|Filles|Garçons|Femmes|Hommes|Mixte|Women|Men|Girls|Boys|Mixed)\s*,\s*[^,]+,\s*(.+)$/i.exec(c[i])?.[1];
    const g = (inline ?? c[i + 1] ?? '').trim();
    const gender = /dames|filles|femmes|women|girls/i.test(c[i]) ? 'F' : undefined;
    return g && AGE_GROUP.test(g) && !/\d[.:]\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(g) ? englishCategory(g, gender) : undefined;
  }
  return undefined;
}

/** Liste des séries : toutes les séries de l'épreuve, ligne par ligne. */
export function parseStartSheet(text: string): EventSheet {
  const header = parseSheetHeader([text]);
  const heats: SheetHeat[] = [];
  let cur: SheetHeat | null = null;
  for (const line of text.split('\n')) {
    const h = /^\s*(?:S[ée]rie|Heat|Reeks|Lauf)\s+(\d+)(?:\s+(?:de|sur|of|van|von|\/)\s+(\d+))?/i.exec(line);
    if (h) {
      cur = { heat: Number(h[1]), total: h[2] ? Number(h[2]) : undefined, rows: [] };
      heats.push(cur);
      continue;
    }
    if (!cur) continue;
    const c = cols(line);
    if (c.length < 2) continue;
    const first = /^(\d{1,2})\s+(.+)$/.exec(c[0]);
    let lane: number | undefined;
    let rest: string[];
    if (first) {
      lane = Number(first[1]);
      rest = [first[2], ...c.slice(1)];
    } else if (/^\d{1,2}$/.test(c[0])) {
      lane = Number(c[0]);
      rest = c.slice(1);
    } else continue;
    const yi = rest.findIndex((x, i) => i > 0 && /^\d{2}$/.test(x));
    if (yi < 1) continue;
    const name = rest.slice(0, yi).join(' ');
    const after = rest.slice(yi + 1);
    const last = after[after.length - 1] ?? '';
    let entryCs = timeCs(last);
    let club = after.slice(0, entryCs != null || /^NT$/i.test(last) ? -1 : undefined).join(' ');
    if (entryCs == null && !/^NT$/i.test(last)) {
      const t = splitTail(club);
      club = t.text;
      entryCs = t.time;
    }
    cur.rows.push({ lane, status: 'OK', name, yy: rest[yi], club: clubCase(club) || undefined, entryCs });
  }
  return { header, title: titleOf(text), heats: heats.filter((x) => x.rows.length), results: [] };
}

/**
 * Temps de passage imprimés après le temps final : temps au tour (leur somme fait le temps final) ou temps
 * cumulés (croissants, le dernier est le temps final). Rendus cumulés, arrivée non comprise, avec l'écart
 * entre deux passages (25, 50 ou 100 m) ; rien si les temps ne collent pas au temps final et à la distance.
 */
export function splitsOf(tokens: number[], total: number | undefined, distance: number | undefined): Pick<SheetRow, 'splits' | 'splitStep'> {
  const n = tokens.length;
  if (!total || n < 2 || !distance || distance % n || ![25, 50, 100].includes(distance / n)) return {};
  const step = distance / n;
  const sum = tokens.reduce((a, b) => a + b, 0);
  if (Math.abs(sum - total) <= n) {
    const cum: number[] = [];
    tokens.slice(0, -1).reduce((acc, t) => (cum.push(acc + t), acc + t), 0);
    return { splits: cum, splitStep: step };
  }
  if (tokens[n - 1] === total && tokens.every((t, i) => i === 0 || t > tokens[i - 1])) return { splits: tokens.slice(0, -1), splitStep: step };
  return {};
}

/**
 * Passages, comme sur la feuille officielle : temps de chaque tour (« par 50 m : 36.53 · 41.51 ») ; s'il en
 * manque (d'après la `distance`), temps cumulés avec leur distance (« 100 m 1:12.30 · 200 m 2:30.44 »).
 */
export function splitLine(row: SheetRow, distance?: number): string | null {
  const step = row.splitStep;
  if (!row.splits?.length || !step) return null;
  const all = [...row.splits, row.timeCs ?? row.swumCs];
  // Derniers passages absents : le temps final couvre plus d'un tronçon, il ne se lit pas « par 50 m »
  const whole = !distance || all.length * step >= distance;
  if (whole && Array.from(all).every((x) => x != null)) return `par ${step} m : ${all.map((x, i) => formatTime(x! - (i ? all[i - 1]! : 0))).join(' · ')}`;
  return row.splits
    .map((x, i) => (x != null ? `${(i + 1) * step} m ${formatTime(x)}` : null))
    .filter(Boolean)
    .join(' · ');
}

/**
 * Motif d'une disqualification sous la ligne du nageur : « SW 4.4 - Départ anticipé » (code du règlement), ou
 * code de Splash en anglais « S1 - Initiating a start before the signal (SW 4.4) (Time: 10:31) ».
 */
const REASON = /^(?:(?:[A-Z]{1,3}\s*)?\d+(?:\.\d+)*(?:\.?[a-z])?)(?:\s*[-–—:]\s*\/?\s*|\s+\/?\s+)(\S.*)$/i;

/** Motifs de disqualification courants des feuilles en anglais (Splash), en français ; les autres restent tels quels. */
const REASON_FR: [RegExp, string][] = [
  [/start(?:ing)? before the (?:starting )?signal/i, 'Départ avant le signal'],
  [/more than one (?:downward )?butterfly kick.*breaststroke kick/i, 'Plus d’un battement de jambes de papillon avant le premier mouvement de jambes de brasse, après le départ ou un virage'],
  [/stroke cycle not (?:one|1) arm stroke (?:to|and) (?:one|1) leg kick/i, 'Cycle de nage autre qu’un mouvement de bras puis un mouvement de jambes'],
  [/downward butterfly kick during (?:the )?stroke/i, 'Battement de jambes de papillon pendant la nage, avant un virage ou juste avant l’arrivée'],
  [/(?:leg|kick)s? (?:movements? )?not simultaneous/i, 'Mouvements de jambes non simultanés'],
  [/arms not (?:brought|recovered) forward simultaneously/i, 'Bras non ramenés simultanément vers l’avant au-dessus de l’eau'],
  [/arms? (?:movements? )?not simultaneous/i, 'Mouvements de bras non simultanés'],
  [/obstruct(?:ing|ed)? another swimmer/i, 'A gêné un autre nageur'],
  [/not (?:touching|touch(?:ed)?) .*both hands.*simultaneous|both hands not simultaneous/i, 'Touche à deux mains non simultanée'],
  [/(?:walk(?:ing|ed)?|stand(?:ing)?|stood) on the bottom/i, 'A marché ou pris appui au fond du bassin'],
  [/more than 15 ?m(?:etres|eters)? (?:completely )?submerged|completely submerged.*15 ?m/i, 'Plus de 15 m sous l’eau après le départ ou un virage'],
  [/(?:early|premature) (?:relay )?take-?off|relay (?:exchange|changeover)/i, 'Relais : départ avant la touche du relayeur précédent'],
  [/did not (?:touch|reach) the wall/i, 'N’a pas touché le mur'],
];

/** Motif lisible : sans l'heure de la décision (« (Time: 10:31) »), en français s'il est connu, la règle gardée. */
function reasonText(raw: string): string {
  const text = raw.replace(/\s*\(Time:\s*\d{1,2}:\d{2}\)\s*$/i, '').trim();
  const fr = REASON_FR.find(([re]) => re.test(text))?.[1];
  if (!fr) return text;
  const rule = /\((SW|GR|MAS)\s*\d+(?:\.\d+)*\)\s*$/i.exec(text)?.[0];
  return rule ? `${fr} ${rule}` : fr;
}

const STATUS: [RegExp, SheetRow['status']][] = [
  [/^(disq\.?|dsq|dq)$/i, 'DSQ'],
  // Retiré (« WDR ») : il n'a pas nagé, comme un forfait
  [/^(forf\.?|forfait|dns|abs\.?|wdr)$/i, 'DNS'],
  [/^(aband\.?|abandon|dnf)$/i, 'DNF'],
];

/**
 * Liste résultats : classement de l'épreuve, par catégorie. En-têtes en français (« Rang … AN … Temps ») ou
 * en anglais (« QU PL NAME YB CLUB COUNTRY I-TIM S-TIME WA ») : dans ce cas, le temps d'engagement (I-TIM)
 * précède le temps réalisé (S-TIME) et la nationalité suit le club.
 */
/**
 * Catégorie d'âge du classement où un nageur a sa place (« benjamine », « 11 - 12 ans ») : la ligne de même place
 * et même temps (et même année de naissance, si connue). Deux catégories possibles : aucune.
 */
export function placeCategory(results: EventSheet['results'], r: { place?: number; timeCs?: number }, birthYear?: number): string | undefined {
  if (r.place == null || r.timeCs == null) return undefined;
  const yy = birthYear != null ? String(birthYear % 100).padStart(2, '0') : undefined;
  const hits = results.filter((g) => g.category && g.rows.some((x) => x.place === r.place && x.timeCs === r.timeCs && (!yy || !x.yy || x.yy === yy)));
  return hits.length === 1 ? hits[0].category : undefined;
}

export function parseResultSheet(text: string): EventSheet {
  const header = parseSheetHeader([text]);
  const groups: { category?: string; rows: SheetRow[] }[] = [];
  let cur: { category?: string; rows: SheetRow[] } = { rows: [] };
  groups.push(cur);
  let started = false;
  /** Colonne du temps d'engagement avant celle du temps réalisé ; colonne de la nationalité. */
  let entryFirst = false;
  let country = false;
  /** Colonnes de passages (« 50m   100m ») annoncées ; temps d'engagement imprimé sans titre de colonne. */
  let lapColumns = false;
  let bareEntry = false;
  /** Relais : une ligne par équipe (nom de l'équipe, sans année de naissance), les relayeurs en dessous. */
  const relay = /\d\s*x\s*\d{2,4}\s?m/i.test(titleOf(text) ?? text.slice(0, 400));
  /** Dernière ligne lue, et si son motif de disqualification peut continuer sur la ligne suivante. */
  let last: SheetRow | undefined;
  let reasonOpen = false;
  /** Texte du motif tel qu'imprimé (avant traduction), pour sa suite sur la ligne d'après. */
  let reasonRaw = '';
  /** En-tête des colonnes déjà lu (première page) : certaines pages suivantes n'en impriment pas. */
  let columns = false;
  // Catégorie déjà vue (suite d'une page à l'autre) : mêmes lignes
  /** Nom de catégorie sans l'état de la feuille imprimé sur la même ligne (« Minime   Liste résultats provisoire »). */
  const catName = (name: string) =>
    englishCategory(
      name
        .replace(/(?:liste\s+(?:des\s+)?)?r[ée]sultats?(?:\s+(?:provisoires?|officiel(?:le)?s?|d[ée]finitifs?))?/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
      header.gender,
    );
  const same = (a?: string, b?: string) => !!a && !!b && a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;
  const toCategory = (raw: string) => {
    const category = catName(raw);
    if (!category) return;
    cur = groups.find((g) => same(g.category, category)) ?? { category, rows: [] };
    if (!groups.includes(cur)) groups.push(cur);
  };
  /**
   * Catégorie annoncée en haut de page (« Epreuve 7, Filles, 400m Libre, Minime ») : celle qui continue, ou
   * celle qui commence sur cette page. Décidé à la ligne suivante (les places repartent-elles de 1 ?).
   */
  let pending: string | undefined;
  for (const line of text.split('\n')) {
    const c = cols(line);
    if (!c.length) continue;
    // Bas de page : on attend l'en-tête des colonnes de la page suivante
    if (/Splash Meet Manager|Registered to|Page \d/i.test(line)) {
      started = false;
      continue;
    }
    // Haut de page suivante : « Epreuve 27, Filles, 400m Libre, 13 ans » (suite de la catégorie)
    const cont = c.length === 1 ? /^(?:[ÉE]preuve|Event)\s+\d+\s*,(.*)$/i.exec(c[0]) : null;
    if (cont) {
      const parts = cont[1].split(',').map((x) => x.trim());
      if (parts.length > 2 && parts[2]) pending = catName(parts.slice(2).join(', ')) || undefined;
      // Page suivante sans en-tête des colonnes (« Event 4, Men, 100m Breaststroke » puis les nageurs) : les mêmes
      if (columns) started = true;
      continue;
    }
    if (/^(Rang|Place|Pl\.|Rank)\b/i.test(c[0]) || /^\s*(?:QU?\s+)?PL(?:\s*(?:NAME|NOM))?(?![A-Za-z])/i.test(line)) {
      started = true;
      columns = true;
      const entryAt = line.search(/\bI-TIM|Temps d.engagement|\bEngag/i);
      const swimAt = line.search(/\bS-TIME|\bTemps\b(?! d.engagement)/i);
      entryFirst = entryAt >= 0 && swimAt > entryAt;
      lapColumns = /\b\d{2,4}\s?m\b/.test(line);
      country = /\bCOUN|\bNAT\b|\bNation|\bPays\b/i.test(line);
      continue;
    }
    if (!started) continue;
    // Motif de disqualification, éventuellement renvoyé à la ligne (« … ou mains » / « superposées. »)
    // Les PDF découpent parfois le motif en plusieurs colonnes de texte, même s'il s'agit d'une seule ligne.
    // Accepter aussi les codes sans préfixe SW (« 6.4 - ... ») utilisés par certains organisateurs.
    const why = last?.status === 'DSQ' ? REASON.exec(c.join(' ').trim()) : null;
    if (why) {
      reasonRaw = why[1].trim();
      last!.reason = reasonText(reasonRaw);
      reasonOpen = true;
      continue;
    }
    // Suite du motif : en minuscule, ou fin d'une parenthèse ouverte (« (SW » / « 7.1) (Time: 10:31) »)
    if (reasonOpen && c.length === 1 && (/^[a-zà-ÿ]/.test(c[0]) || /\([^)]*$/.test(reasonRaw))) {
      reasonRaw = `${reasonRaw} ${c[0].trim()}`;
      last!.reason = reasonText(reasonRaw);
      continue;
    }
    reasonOpen = false;
    // Passages des longues distances, sous la ligne du nageur : « 50m:   34.63   34.63   150m: … » puis
    // « 100m:   1:12.96   38.33   200m:   2:32.71 … » (temps cumulé, puis temps du tour ; certains absents)
    if (/^\d{2,4}m:/.test(c[0])) {
      const total = header.distance;
      if (last && total && !relay) {
        const step = last.splitStep ?? 50;
        const splits = last.splits ? [...last.splits] : [];
        let at: number | undefined;
        for (const tok of c.join(' ').split(/\s+/)) {
          const m = /^(\d{2,4})m:$/.exec(tok);
          if (m) {
            at = +m[1];
            continue;
          }
          const t = timeCs(tok);
          if (t == null || at == null) continue;
          if (at < total && at % step === 0) splits[at / step - 1] ??= t;
          at = undefined;
        }
        if (splits.some((x) => x != null)) {
          // Relevés tous les 100 m seulement (1500 m) : passages aux 100 m, sans trous
          const every100 = step === 50 && total % 100 === 0 && splits.every((x, i) => x == null || (i + 1) % 2 === 0);
          last.splits = every100
            ? Array.from({ length: total / 100 - 1 }, (_, i) => splits[2 * i + 1])
            : Array.from({ length: splits.length }, (_, i) => splits[i]);
          last.splitStep = every100 ? 100 : step;
        }
      }
      continue;
    }
    // Catégorie écrite en chiffres (« 11 - 12 ans », « 13 ans et plus ») : avant le rang, qui la prendrait pour « 11. »
    if (c.length === 1 && /\bans\b|cat[ée]gorie/i.test(c[0]) && !/\d[.:]\d{2}/.test(c[0])) {
      toCategory(c[0]);
      continue;
    }
    // Certaines feuilles séparent une catégorie numérique en colonnes (« 14 » / « ans »).
    // La reconnaître avant le parseur de rang, qui interpréterait « 14 » comme la place 14.
    const categoryLine = c.join(' ').trim();
    if (
      c.length <= 3 &&
      categoryLine.length <= 60 &&
      /\bans\b|cat[ée]gorie/i.test(categoryLine) &&
      !/\d[.:]\d{2}/.test(line) &&
      !/^\d{1,3}\.\s*\p{Lu}/u.test(categoryLine)
    ) {
      toCategory(categoryLine);
      continue;
    }
    // Rang : « 1. », « 1. NOM… », « 1.NOM… » (collé), « disq. NOM… »
    const ranked =
      /^(\d{1,3})\.?(?:\s+(.+))?$/.exec(c[0]) ??
      /^(\d{1,3})\.(\S.*)$/.exec(c[0]) ??
      /^(disq\.?|dsq|dq|forf\.?|forfait|aband\.?|abandon|dns|dnf|wdr)(?:\s+(.+))?$/i.exec(c[0]) ??
      /^(disq\.|forf\.|aband\.)(\S.*)$/i.exec(c[0]);
    // Ex æquo (feuilles en anglais) : la place n'est imprimée qu'une fois, la ligne suivante commence par le nom
    // (« 3.   NOM, Prénom   11   Club   26.69 » puis « NOM, Prénom   11   Club   26.69 », puis « 5. »)
    const tied =
      !ranked &&
      !relay &&
      last?.status === 'OK' &&
      last.place != null &&
      /^\p{Lu}[\p{Lu}'’ -]+,\s*\p{L}/u.test(c[0]) &&
      (c.some((x, i) => i > 0 && /^\d{2}$/.test(x)) || /\s\d{2}$/.test(c[0])) &&
      c.some((x) => timeCs(x) != null);
    const head: [mark: string, first?: string] | null = ranked ? [ranked[1], ranked[2]] : tied ? [String(last!.place), c[0]] : null;
    if (!head) {
      // Ligne de catégorie (« Benjamines », « 11 - 12 ans ») : courte, sans temps ; pas le motif d'une
      // disqualification (« SW 4.4 - Départ anticipé ») ni sa fin renvoyée à la ligne (« superposées. »)
      if (c.length === 1 && c[0].length <= 40 && !/\d[.:]\d{2}/.test(c[0]) && !/^[A-Z]{2}\s?\d|^[a-zà-ÿ]|\.$/.test(c[0])) toCategory(c[0]);
      // Sur plusieurs colonnes (« Benjamines   2014 - 2015 ») : reconnue à son nom de catégorie ou à ses années
      else if (c.length <= 3 && c.join(' ').length <= 60 && !/\d[.:]\d{2}/.test(line) && !/^(?:[ÉE]preuve|Event)\b/i.test(c[0]) && AGE_GROUP.test(line))
        toCategory(c.join(' '));
      continue;
    }
    let rest = [...(head[1] ? [head[1]] : []), ...c.slice(1)];
    // Relais : « 1. PERRON 1   PERRON BEL   4:47.19   4:53.19   424 » (équipe, club, temps)
    if (relay && !rest.some((x, i) => i > 0 && /^\d{2}$/.test(x))) rest = [rest[0], '', ...rest.slice(1)];
    // Année collée au nom (« DUPONT, Hugo 12 », « DUPONT, Hugo12 ») : séparée
    const glued = rest.some((x, i) => i > 0 && /^\d{2}$/.test(x)) ? null : /^(.*[^\d\s])\s*(\d{2})$/.exec(rest[0] ?? '');
    if (glued) rest = [glued[1], glued[2], ...rest.slice(1)];
    const yi = rest.findIndex((x, i) => i > 0 && (/^\d{2}$/.test(x) || (relay && i === 1 && x === '')));
    if (yi < 1) continue;
    const status = STATUS.find(([re]) => re.test(head[0]))?.[1] ?? 'OK';
    const place = status === 'OK' ? Number(head[0]) : undefined;
    const after = rest.slice(yi + 1);
    let club: string | undefined;
    let time: number | undefined;
    let points: number | undefined;
    let entryCs: number | undefined;
    let skipEntry = entryFirst;
    /** Temps imprimés après le temps final (et les points) : les passages. */
    const laps: number[] = [];
    for (const part of after) {
      const t = timeCs(part);
      // Temps d'engagement (ou « NT ») d'abord : le temps réalisé est le suivant
      if (skipEntry && club != null && (t != null || /^NT$/i.test(part))) {
        skipEntry = false;
        entryCs = t;
        continue;
      }
      if (time == null && t != null) {
        time = t;
        continue;
      }
      // Temps et points dans la même colonne (« 3:04.14 258 », texte lu par pdf.js) : sinon le premier
      // passage serait pris pour le temps final
      const glued = time == null && club != null ? /^(\S+)\s+(\d{1,4})$/.exec(part) : null;
      if (glued && timeCs(glued[1]) != null) {
        time = timeCs(glued[1]);
        points = Number(glued[2]);
        continue;
      }
      if (time == null && club == null) {
        const s = splitTail(part);
        club = s.text;
        if (s.time != null) time = s.time;
        if (s.points != null) points = s.points;
        continue;
      }
      if (time != null && points == null && !laps.length && /^\d{1,4}$/.test(part)) {
        points = Number(part);
        continue;
      }
      // Passages : une colonne chacun, ou plusieurs dans la même (« 1:00.28 1:00.82 »)
      const ts = time != null ? part.split(/\s+/).map(timeCs) : [];
      if (ts.length && ts.every((x) => x != null)) {
        laps.push(...(ts as number[]));
        continue;
      }
      if (time != null) break;
    }
    // Deux temps puis les points, sans titre de colonne (« 58.82   58.76   508 », Grand Prix de Seraing) : le temps
    // d'engagement, puis le temps nagé. Un seul temps après le premier n'est jamais un passage (voir splitsOf)
    if (!entryFirst && time != null && points == null && laps.length === 1 && !lapColumns) {
      const pts = after.map((x) => /^(\d{1,4})[Q*]?$/.exec(x)?.[1]).filter(Boolean).pop();
      if (pts) bareEntry = true;
      if (bareEntry) {
        entryCs = time;
        time = laps.pop();
        if (pts) points = Number(pts);
      }
    }
    // Nationalité collée au club (« PERRON BEL ») ; seule dans sa colonne, elle n'a pas été prise
    if (country && club) club = club.replace(/\s+[A-Z]{3}$/, '') || club;
    const row: SheetRow = {
      place,
      status,
      name: rest.slice(0, yi).join(' '),
      yy: rest[yi] || undefined,
      club: clubCase(club),
      timeCs: status === 'OK' ? time : undefined,
      points,
      ...(entryCs != null ? { entryCs } : {}),
      // Temps d'un disqualifié, sauf invraisemblable (course non terminée : c'est un passage)
      ...(status !== 'OK' && time != null && (!header.distance || time >= header.distance * 42) ? { swumCs: time } : {}),
      ...(relay ? {} : splitsOf(laps, time, header.distance)),
    };
    // Places qui repartent de 1 (ou reculent) sans ligne de catégorie lue : une autre catégorie commence
    let prev: SheetRow | undefined;
    for (let i = cur.rows.length - 1; i >= 0 && !prev; i--) if (cur.rows[i].place != null) prev = cur.rows[i];
    const reset = place != null && prev != null && (place < prev.place! || (place === prev.place && time !== prev.timeCs));
    if (pending && !same(pending, cur.category)) {
      if (reset || cur.category) toCategory(pending);
      else cur.category = pending; // la catégorie en cours, sans nom jusqu'ici
    } else if (reset && !pending) {
      cur = { rows: [] };
      groups.push(cur);
    }
    pending = undefined;
    cur.rows.push(row);
    last = row;
    reasonOpen = false;
  }
  let results = groups.filter((g) => g.rows.length);
  // Plusieurs catégories dont certaines sans nom lu : nommées par les années de naissance de leurs nageurs
  if (results.length > 1 && results.some((g) => !g.category)) {
    const born = (r: SheetRow) => (r.yy ? (Number(r.yy) < 40 ? 2000 : 1900) + Number(r.yy) : undefined);
    const who = header.gender === 'F' ? 'Nées' : 'Nés';
    results = results.map((g) => {
      if (g.category) return g;
      const ys = g.rows.map(born).filter((y): y is number => y != null);
      if (!ys.length) return g;
      const [a, b] = [Math.min(...ys), Math.max(...ys)];
      return { ...g, category: a === b ? `${who} en ${a}` : `${who} en ${a} – ${b}` };
    });
  }
  // Un seul classement, sans catégorie imprimée : celle du titre de l'épreuve (« 11 - 12 ans »), s'il y en a une
  if (results.length === 1 && !results[0].category) {
    const age = eventAgeGroup(text);
    if (age) results[0] = { ...results[0], category: age };
  }
  // Moins de 6 lignes lues sur 10 (mise en page inconnue) : classement illisible plutôt que partiel
  const expected = relay ? 0 : resultLines(text);
  const read = results.reduce((n, g) => n + g.rows.filter((r) => r.timeCs != null || r.swumCs != null).length, 0);
  if (expected >= 3 && read < expected * 0.6) return { header, title: titleOf(text), heats: [], results: [], unreadable: true };
  return { header, title: titleOf(text), heats: [], results, ...(/r[ée]sultats?\s+provisoires?/i.test(text) ? { provisional: true } : {}) };
}

/**
 * Feuilles PDF (liste des séries et classement à part) : le temps réalisé de chaque nageur reporté sur sa
 * ligne de série, d'après le classement ou, pour les nageurs de l'ESN, leur course connue (`known`).
 */
export function heatsWithTimes(heats: SheetHeat[], results: EventSheet['results'], known: (r: SheetRow) => SheetRow | undefined): SheetHeat[] {
  const key = (r: SheetRow) => `${r.name.normalize('NFD').replace(/[^\p{L}]/gu, '').toLowerCase()}|${r.yy ?? ''}`;
  const done = new Map<string, SheetRow>();
  for (const g of results) for (const r of g.rows) if (r.timeCs != null || r.status !== 'OK') done.set(key(r), r);
  let changed = false;
  const out = heats.map((h) => {
    const rows = h.rows.map((r) => {
      if (r.timeCs != null || r.status !== 'OK') return r;
      const d = done.get(key(r)) ?? known(r);
      if (!d) return r;
      changed = true;
      const { place: _p, lane: _l, ...rest } = d;
      return { ...r, ...rest, lane: r.lane, entryCs: r.entryCs ?? d.entryCs, club: r.club ?? d.club, name: r.name, yy: r.yy ?? d.yy };
    });
    return { ...h, rows };
  });
  return changed ? out : heats;
}

/** Durée typique d'une série quand aucun temps d'engagement n'est connu (centièmes). */
function fallbackCs(distance: number): number {
  return Math.round(distance * 1.4 * 100);
}

/** Durée d'une série (secondes) : le temps d'engagement le plus lent, sinon un temps type, + 45 s de mise en place. */
function heatSeconds(slowestCs: number, distance: number): number {
  return Math.round((slowestCs || fallbackCs(distance)) / 100) + 45;
}

const toSeconds = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h * 60 + m) * 60;
};
const clock = (t: number) => `${String(Math.floor(t / 3600) % 24).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`;

/**
 * Heure publiée d'une épreuve : imprimée sur sa feuille (`printed`), sinon celle du programme. Une épreuve sans
 * heure propre porte celle de sa session : c'est son heure pour la première seulement, le début de la session
 * pour les autres. Jamais d'heure calculée.
 */
export function officialStart(program: ProgramEvent[] | undefined, no: number, round: Round, printed?: string): { startTime?: string; sessionStart?: string } {
  if (printed) return { startTime: printed };
  const lines = program?.filter((e) => e.no === no) ?? [];
  // Séries et finale d'une épreuve gardent le même numéro : la ligne du même tour, jamais l'heure de l'autre
  const e = lines.find((x) => x.round === round) ?? (round === 'TIM' || lines.length === 1 ? lines[0] : undefined);
  if (!e) return {};
  if (e.time && e.time !== e.sessionTime) return { startTime: e.time };
  const first = program!.find((x) => x.session === e.session);
  if (first === e) return { startTime: e.time ?? e.sessionTime };
  return e.sessionTime ? { sessionStart: e.sessionTime } : {};
}

/**
 * Moment où chaque série devrait partir : départ de l'épreuve, puis pour chaque série le temps d'engagement le
 * plus lent + 45 s de mise en place. Sert seulement à choisir le moment d'un rappel : jamais affiché.
 */
export function estimateHeatStarts(sheet: EventSheet, distance: number): EventSheet {
  const start = sheet.header.startTime;
  if (!start) return sheet;
  let t = toSeconds(start);
  const heats = sheet.heats.map((heat) => {
    const out = { ...heat, start: clock(t) };
    t += heatSeconds(Math.max(0, ...heat.rows.map((r) => r.entryCs ?? 0)), distance);
    return out;
  });
  return { ...sheet, heats };
}

/**
 * Durée estimée d'une épreuve (secondes) d'après sa liste des séries, relais compris : la somme de ses séries
 * (le temps d'engagement le plus lent de chacune, en fin de ligne). Sans série lisible : 0.
 */
export function eventSeconds(text: string, distance: number): number {
  let total = 0;
  let slowest: number | null = null;
  for (const line of text.split('\n')) {
    if (/^\s*(?:S[ée]rie|Heat|Reeks|Lauf)\s+\d+/i.test(line)) {
      if (slowest != null) total += heatSeconds(slowest, distance);
      slowest = 0;
      continue;
    }
    if (slowest == null) continue;
    const c = cols(line);
    const t = c.length ? timeCs(c[c.length - 1]) : undefined;
    if (t != null && t > slowest) slowest = t;
  }
  if (slowest != null) total += heatSeconds(slowest, distance);
  return total;
}

/** Session publiée sur la page de la compétition : jour, heure de début, épreuves dans l'ordre de nage. */
export interface MeetSession {
  /** AAAA-MM-JJ */
  date: string;
  /** HH:MM */
  start: string;
  /** `distance` : distance totale (relais : 4 × 100 → 400) ; `time` : heure de l'épreuve, si l'organisateur la donne. */
  events: { no: number; distance?: number; time?: string }[];
}

/** Texte d'un morceau de page HTML (balises retirées, entités courantes décodées). */
function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Jour et heure de début du titre d'une session : « 3 - dimanche 6 décembre 2026 - 06/12/2026 - 8:30 », ou
 * « 1 - session1 samedi AM - 12-12-26 - 9:00 » (tirets, année sur deux chiffres : selon l'organisateur).
 */
export function sessionStart(title: string): { date: string; start: string } | null {
  const s = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)\s*-\s*(\d{1,2})[:h.](\d{2})/.exec(title);
  if (!s || +s[4] > 23 || +s[5] > 59) return null;
  const date = makeISO(+s[3], +s[2], +s[1]);
  return date ? { date, start: `${s[4].padStart(2, '0')}:${s[5]}` } : null;
}

/**
 * Sessions de la page d'une compétition (Splash Meet Manager) : « 3 - dimanche 6 décembre 2026 - 06/12/2026 -
 * 8:30 » (voir `sessionStart`), puis une rangée par épreuve (« 32. | Garçons | 100m Libre | … »), avec son heure si l'organisateur
 * la donne. Les feuilles des épreuves ne portent souvent que le jour : c'est d'ici que vient l'heure.
 */
export function parseMeetSchedule(html: string): MeetSession[] {
  const out: MeetSession[] = [];
  const seen = new Set<number>();
  let cur: MeetSession | null = null;
  for (const m of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = m[1];
    if (/class="title1"/.test(row)) {
      const s = sessionStart(stripTags(row));
      cur = s ? { ...s, events: [] } : null;
      if (cur) out.push(cur);
      continue;
    }
    if (!cur) continue;
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => stripTags(c[1]));
    const no = /^(\d{1,3})\.$/.exec(cells[0] ?? '');
    if (!no || seen.has(+no[1])) continue;
    seen.add(+no[1]);
    const d = /(?:\b(\d)\s*x\s*)?(\d{2,4})\s?m\b/i.exec(cells.slice(1).join(' '));
    const time = cells.map((c) => /^(\d{1,2})[:h.](\d{2})$/.exec(c)).find((x) => x && +x[1] < 24 && +x[2] < 60);
    cur.events.push({ no: +no[1], ...(d ? { distance: Number(d[1] ?? 1) * Number(d[2]) } : {}), ...(time ? { time: `${time[1].padStart(2, '0')}:${time[2]}` } : {}) });
  }
  return out.filter((s) => s.events.length);
}

/** Épreuve du programme publié sur la page de la compétition. */
export interface ProgramEvent extends MeetEvent {
  no: number;
}

/** Nages du programme, en français, en anglais (« 400m Medley ») ou en néerlandais (« 100m Rugslag »). */
const PROGRAM_STROKES: [RegExp, Stroke][] = [
  [/4\s*nages|quatre\s*nages|medley|wisselslag/i, 'IM'],
  [/libre|freestyle|vrije\s*slag/i, 'FREE'],
  [/\bdos\b|backstroke|rugslag/i, 'BACK'],
  [/brasse|breaststroke|schoolslag/i, 'BREAST'],
  [/papillon|butterfly|vlinderslag/i, 'FLY'],
];

function programRound(text: string): Round {
  if (/finale\s+directe|timed\s+final|rechtstreekse\s+finale/i.test(text)) return 'TIM';
  if (/demi|semi/i.test(text)) return 'SEMI';
  if (/[ée]liminatoire|s[ée]ries|\bheats?\b|prelim|reeksen/i.test(text)) return 'HEAT';
  if (/\bfinale?\b/i.test(text)) return 'FINAL';
  return 'TIM';
}

/** Catégorie d'âge en français : « 2016 and older » → « Nés en 2016 et avant ». */
function programCategory(cat: string): string {
  const y = /^(\d{4})\s+and\s+(older|younger)$/i.exec(cat);
  return y ? `Nés en ${y[1]} et ${/older/i.test(y[2]) ? 'avant' : 'après'}` : cat;
}

/**
 * Programme complet de la page d'une compétition (Splash Meet Manager), pour l'afficher quand le fichier LENEX
 * n'est pas publié : chaque rangée « 3. | Filles | 400m Libre | Finale directe | 11 - 12 ans | Séries | … | 9:41 »
 * sous le titre de sa session. Contrairement aux sessions (`parseMeetSchedule`), la finale d'une épreuve à
 * éliminatoires, qui garde son numéro, est une ligne à part.
 */
export function parseMeetProgram(html: string): ProgramEvent[] {
  const out: ProgramEvent[] = [];
  const seen = new Set<string>();
  let day: { date: string; start: string; session: number } | null = null;
  let session = 0;
  for (const m of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = m[1];
    if (/class="title1"/.test(row)) {
      const s = sessionStart(stripTags(row));
      day = s ? { ...s, session: ++session } : null;
      continue;
    }
    if (!day) continue;
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => stripTags(c[1]));
    const no = /^(\d{1,3})\.$/.exec(cells[0] ?? '');
    if (!no) continue;
    const di = cells.findIndex((c, i) => i > 0 && /\d{2,4}\s?m\b/i.test(c));
    if (di < 1) continue;
    const d = /(?:\b(\d)\s*x\s*)?(\d{2,4})\s?m\b/i.exec(cells[di])!;
    const stroke = PROGRAM_STROKES.find(([re]) => re.test(cells[di]))?.[1];
    const round = programRound(cells[di + 1] ?? '');
    const key = `${no[1]}|${round}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const who = cells[di - 1] ?? '';
    const gender = /dames|filles|women|girls|meisjes/i.test(who) ? 'F' : /messieurs|gar[çc]ons|\bmen\b|boys|heren|jongens/i.test(who) ? 'M' : 'X';
    // Intitulé gardé en français (Filles, Garçons…) ; en anglais ou en néerlandais : Dames, Messieurs (voir meetEventLabel)
    const french = !/women|girls|meisjes|\bmen\b|boys|heren|jongens/i.test(who);
    const cat = cells[di + 2];
    const time = cells.map((c) => /^(\d{1,2})[:h.](\d{2})$/.exec(c)).find((x) => x && +x[1] < 24 && +x[2] < 60);
    out.push({
      no: +no[1],
      gender,
      ...(gender !== 'X' && french ? { who } : {}),
      distance: +d[2],
      ...(stroke ? { stroke } : {}),
      relay: d[1] ? +d[1] : 1,
      round,
      ...(cat && !/^(s[ée]ries|r[ée]sultats|startlist|results|\.+)$/i.test(cat) ? { category: programCategory(cat) } : {}),
      date: day.date,
      ...(time ? { time: `${time[1].padStart(2, '0')}:${time[2]}` } : {}),
      session: day.session,
      sessionTime: day.start,
    });
  }
  return out;
}

/**
 * Jour et heure estimée de chaque épreuve : début de sa session, plus la durée estimée des épreuves qui la
 * précèdent (`sheets` : listes des séries par numéro d'épreuve). L'heure d'une épreuve donnée par
 * l'organisateur fait foi et recale la suite. Les pauses, de durée inconnue, ne sont pas comptées : l'heure
 * estimée est plutôt en avance. `unknown` : épreuve dont la durée n'est pas connue (résultats publiés, liste
 * des séries illisible) ; les épreuves qui la suivent dans sa session n'ont que leur jour, sauf heure donnée.
 */
export function scheduleEvents(sessions: MeetSession[], sheets: Map<number, string>, unknown?: (no: number) => boolean): Map<number, { date: string; time?: string }> {
  const out = new Map<number, { date: string; time?: string }>();
  for (const s of sessions) {
    let t: number | null = toSeconds(s.start);
    for (const e of s.events) {
      if (e.time) t = toSeconds(e.time);
      out.set(e.no, t != null ? { date: s.date, time: clock(t) } : { date: s.date });
      const text = sheets.get(e.no);
      if (t == null) continue;
      if (unknown?.(e.no)) t = null;
      else if (text && e.distance) t += eventSeconds(text, e.distance);
    }
  }
  return out;
}

/**
 * PB sur une feuille de résultats : sous le record connu du nageur avant la course (nageurs de l'ESN, dont
 * l'historique est dans l'application), sinon sous son temps d'engagement, comme l'imprime l'organisateur.
 */
export function sheetPbRef(r: SheetRow, recordCs?: number): number | undefined {
  return recordCs ?? r.entryCs;
}

export function isSheetPb(r: SheetRow, recordCs?: number): boolean {
  const ref = sheetPbRef(r, recordCs);
  return r.status === 'OK' && r.timeCs != null && ref != null && r.timeCs < ref;
}

/** Chiffres d'un classement : classés, PB (record connu, sinon temps d'engagement, battu), disqualifiés, forfaits et abandons. */
export function sheetFigures(groups: { rows: SheetRow[] }[], recordOf?: (r: SheetRow) => number | undefined) {
  const rows = groups.flatMap((g) => g.rows);
  const ranked = rows.filter((r) => r.status === 'OK' && r.timeCs != null);
  return {
    ranked: ranked.length,
    pb: ranked.filter((r) => isSheetPb(r, recordOf?.(r))).length,
    dsq: rows.filter((r) => r.status === 'DSQ').length,
    out: rows.filter((r) => r.status === 'DNS' || r.status === 'DNF').length,
  };
}

/**
 * Écart d'un nageur classé avec les places qui comptent dans sa catégorie : son avance sur le suivant (1re
 * place), son retard sur la 1re place (2e, 3e) ou sur le podium (au-delà).
 */
export function podiumGap(rows: SheetRow[], row: SheetRow): string | null {
  if (row.status !== 'OK' || row.timeCs == null || row.place == null) return null;
  const timed = rows.filter((r) => r.status === 'OK' && r.timeCs != null && r.place != null);
  if (row.place === 1) {
    const next = Math.min(...timed.filter((r) => r.timeCs! > row.timeCs!).map((r) => r.timeCs!));
    return Number.isFinite(next) ? `${formatTime(next - row.timeCs)} d’avance` : null;
  }
  if (row.place <= 3) {
    const first = timed.find((r) => r.place === 1)?.timeCs;
    return first != null ? `à ${formatTime(row.timeCs - first)} de la 1re place` : null;
  }
  const podium = timed.filter((r) => r.place! <= 3).map((r) => r.timeCs!);
  return podium.length ? `à ${formatTime(row.timeCs - Math.max(...podium))} du podium` : null;
}

/**
 * Épreuve en cours d'une compétition publiée en PDF : celle qui suit la dernière épreuve classée du jour,
 * dans la même session (pas pendant la pause entre deux sessions). `done` : épreuves au classement publié.
 */
export function eventInProgress<E extends { no: number; date?: string; session?: number }>(events: E[], done: Set<number>, today: string): E | undefined {
  const day = events.filter((e) => e.date === today);
  let last = -1;
  day.forEach((e, i) => {
    if (done.has(e.no)) last = i;
  });
  if (last < 0) return undefined;
  const next = day.slice(last + 1).find((e) => !done.has(e.no));
  return next && next.session === day[last].session ? next : undefined;
}

/** Ligne du classement général : la catégorie d'origine et la place toutes catégories confondues. */
/** Classement sans tranche d'âge : fichier officiel sans catégories (« Tous âges »), « Open », « Toutes catégories ». */
const OPEN = /tous\s+[âa]ges|toutes\s+cat|\bopen\b|absolu/i;

/**
 * Classement par année de naissance, calculé quand l'organisateur ne publie qu'un classement tous âges :
 * nageurs nés la même année, places au temps (ex æquo à la même place), puis disqualifiés, forfaits et
 * abandons ; les plus jeunes d'abord. Âge : année de la course − année de naissance. Places non officielles :
 * le podium reste celui du classement officiel.
 * Vide quand le classement est celui d'une catégorie officielle (`category` : « 11 - 12 ans », « Benjamines » :
 * nés en 2014 et en 2015 se disputent le même podium), quand la tranche d'âge n'est pas connue et qu'il ne mêle
 * que deux années (sans doute une catégorie de deux ans), s'il n'y a qu'une année ou des équipes de relais.
 */
export function ageRanking(rows: SheetRow[], year: number, category?: string): EventSheet['results'] {
  if (category && !OPEN.test(category)) return [];
  const born = (r: SheetRow) => (r.yy ? (Number(r.yy) < 40 ? 2000 : 1900) + Number(r.yy) : undefined);
  const years = [...new Set(rows.map(born))].sort((a, b) => (b ?? -1) - (a ?? -1));
  if (years.filter(Boolean).length < (category ? 2 : 3)) return [];
  return years.map((y) => {
    const inYear = rows.filter((r) => born(r) === y);
    const timed = inYear.filter((r) => r.status === 'OK' && r.timeCs != null).sort((a, b) => a.timeCs! - b.timeCs!);
    let place = 0;
    const ranked = timed.map((r, i) => {
      if (i === 0 || r.timeCs !== timed[i - 1].timeCs) place = i + 1;
      return { ...r, place };
    });
    const rest = inYear.filter((r) => !(r.status === 'OK' && r.timeCs != null)).map((r) => ({ ...r, place: undefined }));
    return { category: y ? `${year - y} ans` : 'Année inconnue', born: y, rows: [...ranked, ...rest] };
  });
}

export interface OverallRow extends SheetRow {
  category?: string;
  overall?: number;
}

/**
 * Classement final de l'épreuve, toutes catégories confondues : au temps
 * (ex æquo à la même place), puis disqualifiés, forfaits et abandons. Un
 * nageur présent dans plusieurs classements (catégorie et « toutes
 * catégories ») n'apparaît qu'une fois.
 */
export function overallRanking(results: EventSheet['results']): OverallRow[] {
  const seen = new Set<string>();
  const rows: OverallRow[] = [];
  for (const g of results) {
    for (const r of g.rows) {
      const key = `${r.name.toUpperCase()}|${r.yy ?? ''}|${(r.club ?? '').toUpperCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ ...r, category: g.category });
    }
  }
  const timed = rows.filter((r) => r.status === 'OK' && r.timeCs != null).sort((a, b) => a.timeCs! - b.timeCs!);
  let place = 0;
  const ranked = timed.map((r, i) => {
    if (i === 0 || r.timeCs !== timed[i - 1].timeCs) place = i + 1;
    return { ...r, overall: place };
  });
  return [...ranked, ...rows.filter((r) => !(r.status === 'OK' && r.timeCs != null))];
}
