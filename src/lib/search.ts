import type { Meet, Swim, Swimmer } from '../store/types';
import type { ClubCalendar, ClubEvent } from './clubCalendar';
import { clubEventOf } from './clubCalendar';
import { formatMonthYear } from './dates';
import { eventLabel, parseFullEventKey, STROKES } from './events';

/**
 * Recherche dans toute l'application (loupe des onglets, Ctrl+K) : pages, nageurs, épreuves de mes nageurs,
 * compétitions. Chaque mot tapé doit commencer un mot du résultat, sans tenir compte des accents ni des majuscules.
 */
export interface SearchPage {
  title: string;
  sub: string;
  to: string;
  icon: 'home' | 'calendar' | 'trophy' | 'person' | 'users' | 'gear' | 'ranking' | 'target' | 'medal' | 'chart' | 'info' | 'pool';
  words?: string;
}

export const PAGES: SearchPage[] = [
  { title: 'Accueil', sub: 'Aujourd’hui et cette semaine', to: '/', icon: 'home' },
  { title: 'Agenda', sub: 'Entraînements, compétitions et stages', to: '/agenda', icon: 'calendar', words: 'calendrier horaires dates planning' },
  { title: 'Résultats', sub: 'Compétitions nagées', to: '/resultats', icon: 'trophy', words: 'temps chronos competitions' },
  { title: 'Nageur', sub: 'Fiche, meilleurs temps et objectifs', to: '/nageur', icon: 'person', words: 'fiche profil enfant' },
  { title: 'Club', sub: 'Infos, horaires, équipement, contact', to: '/esn', icon: 'users', words: 'esn infos horaires groupes equipement contact entraineurs' },
  { title: 'Nageurs de l’ESN', sub: 'Toute la liste du club', to: '/club', icon: 'users', words: 'membres liste actifs anciens' },
  { title: 'Records du club', sub: 'Par épreuve et par âge', to: '/club-records', icon: 'medal', words: 'record officiel esn' },
  { title: 'Classements du club', sub: 'Les meilleurs de l’ESN par épreuve', to: '/rankings', icon: 'ranking', words: 'rang top' },
  { title: 'Championnats', sub: 'Temps limites et qualifications', to: '/championships', icon: 'target', words: 'belgique ffbn limites minima qualification' },
  { title: 'Niveaux FFBN', sub: 'Mistral, Trident, Requin', to: '/levels', icon: 'target', words: 'mistral trident requin objectifs' },
  { title: 'Course simulée', sub: 'Plusieurs nageurs dans le même bassin', to: '/course', icon: 'pool', words: 'simulation simuler comparer vitesse longueur duel bassin piscine record' },
  { title: 'Progression', sub: 'Saison par saison', to: '/progress', icon: 'chart', words: 'courbes evolution saison' },
  { title: 'Réglages', sub: 'Nageurs suivis, notifications, thème', to: '/settings', icon: 'gear', words: 'notifications theme fonce sombre partager invitation qr exporter' },
  { title: 'À propos', sub: 'Version, données et confidentialité', to: '/about', icon: 'info', words: 'version aide confidentialite' },
];

/** Mots comparables : sans accents, en minuscules, « 4N » = « 4 nages ». */
export const words = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/(\d)\s*m\b/g, '$1')
    .replace(/\b4\s*n\b/g, '4 nages')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const hit = (query: string[], hay: string[]) => query.every((q) => hay.some((h) => h.startsWith(q)));

const STROKE_WORDS: Record<string, string> = { FREE: 'nl crawl nage', BACK: 'dorsal', BREAST: 'brasse', FLY: 'pap', IM: 'medley qn' };
const STROKE_NAMES = new Map(STROKES.map((s) => [s.id as string, words(`${eventLabel(0, s.id)} ${STROKE_WORDS[s.id] ?? ''}`).filter((w) => w !== '0')]));

export interface EventHit {
  swimmer: Swimmer;
  best: Swim;
  to: string;
}
export interface SearchResults {
  pages: SearchPage[];
  swimmers: Swimmer[];
  events: EventHit[];
  upcoming: ClubEvent[];
  meets: Meet[];
  /** Compétitions trouvées en plus de celles affichées. */
  moreMeets: number;
}

export const MAX_MEETS = 8;
const MAX_SWIMMERS = 10;
const MAX_EVENTS = 8;

const isMine = (s: Swimmer) => s.relation === 'child' || s.favorite;

export function searchAll(
  q: string,
  src: { swimmers: Swimmer[]; meets: Meet[]; mine: Swimmer[]; bests: (swimmerId: string) => Map<string, Swim>; cal: ClubCalendar | null; today: string },
): SearchResults {
  const query = words(q);
  const out: SearchResults = { pages: [], swimmers: [], events: [], upcoming: [], meets: [], moreMeets: 0 };
  if (!query.length) return out;

  out.pages = PAGES.filter((p) => hit(query, words(`${p.title} ${p.words ?? ''}`))).slice(0, 4);

  // Mes nageurs d'abord, puis les actifs, puis les anciens
  const rank = (s: Swimmer) => (isMine(s) ? 0 : s.former ? 2 : 1);
  out.swimmers = src.swimmers
    .filter((s) => hit(query, words(`${s.firstName} ${s.lastName} ${s.birthYear ?? ''}`)))
    .sort((a, b) => rank(a) - rank(b) || a.firstName.localeCompare(b.firstName, 'fr'))
    .slice(0, MAX_SWIMMERS);

  // « 100 dos », « 200 4n lina », « brasse 50 » : seulement si un mot désigne une distance ou une nage
  for (const swimmer of src.mine) {
    const who = words(`${swimmer.firstName} ${swimmer.lastName}`);
    if (query.every((t) => who.some((w) => w.startsWith(t)))) continue;
    for (const [key, best] of src.bests(swimmer.id)) {
      const ev = parseFullEventKey(key);
      if (!ev) continue;
      const names = STROKE_NAMES.get(ev.stroke) ?? [];
      // Une distance se tape en entier : « 50 » ne ramène pas le 500, « 100 » pas le 1000
      const ok = query.every((t) => t === String(ev.distance) || names.some((w) => w.startsWith(t)) || who.some((w) => w.startsWith(t)));
      if (!ok) continue;
      out.events.push({ swimmer, best, to: `/event/${swimmer.id}/${ev.course}/${ev.distance}/${ev.stroke}` });
    }
  }
  // Par nageur, du plus court au plus long, petit bassin d'abord
  const order = new Map(src.mine.map((x, i) => [x.id, i]));
  out.events.sort((a, b) => order.get(a.swimmer.id)! - order.get(b.swimmer.id)! || a.best.distance - b.best.distance || a.best.stroke.localeCompare(b.best.stroke) || b.best.course.localeCompare(a.best.course));
  out.events = out.events.slice(0, MAX_EVENTS);

  const meetHit = (name: string, city: string | undefined, start: string) => hit(query, words(`${name} ${city ?? ''} ${formatMonthYear(start)}`));
  const known = new Set(src.meets.map((m) => clubEventOf(src.cal, m)).filter(Boolean));
  out.upcoming = (src.cal?.events ?? []).filter((e) => (e.end ?? e.start) >= src.today && !known.has(e) && meetHit(e.name, e.city, e.start)).slice(0, 5);
  const meets = src.meets.filter((m) => meetHit(m.name, m.city, m.startDate)).sort((a, b) => b.startDate.localeCompare(a.startDate));
  out.meets = meets.slice(0, MAX_MEETS);
  out.moreMeets = meets.length - out.meets.length;
  return out;
}
