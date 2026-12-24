import type { AppData, Course, Gender, Meet, NationalRank, Stroke, Swim, Swimmer } from '../store/types';
import { CLUB } from '../club';
import { addDays, fromISO, seasonOf, todayISO } from './dates';
import { baseTime, computePoints } from './points';

/*
 * Démonstration : l'application avec des nageurs FICTIFS, pour la montrer (autres clubs, nouveaux parents)
 * sans aucune donnée réelle. Elle vit le temps de la session (sessionStorage) : rien n'est enregistré, rien
 * n'est cherché en ligne, et les vraies données du téléphone ne sont jamais lues ni modifiées. Ouverte par le
 * bouton « Essayer la démo » ou le lien …/ESN/?demo ; fermée par « Quitter la démo ».
 */

const FLAG = 'esn-demo';
let cached: boolean | null = null;

/** Démonstration en cours sur cet onglet ? (Lien ?demo : la démo s'ouvre et le reste jusqu'à « Quitter ».) */
export function isDemo(): boolean {
  if (cached != null) return cached;
  try {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo')) sessionStorage.setItem(FLAG, '1');
    cached = typeof sessionStorage !== 'undefined' && sessionStorage.getItem(FLAG) === '1';
  } catch {
    cached = false;
  }
  return cached;
}

function restart() {
  location.hash = '#/';
  location.reload();
}

export function startDemo(): void {
  try {
    sessionStorage.setItem(FLAG, '1');
  } catch {
    return;
  }
  restart();
}

export function stopDemo(): void {
  try {
    sessionStorage.removeItem(FLAG);
  } catch {
    /* rien à retirer */
  }
  restart();
}

/** Tirage pseudo-aléatoire reproductible : la même démo à chaque ouverture. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Nageurs fictifs (aucun lien avec des personnes réelles) : sexe, prénom, nom, année, groupe. */
const PEOPLE: [Gender, string, string, number, string][] = [
  ['F', 'Lina', 'Halleux', 2015, 'B'],
  ['M', 'Hugo', 'Collard', 2015, 'B'],
  ['M', 'Noah', 'Pirotte', 2014, 'B'],
  ['F', 'Zoé', 'Lambotte', 2012, 'A'],
  ['M', 'Arthur', 'Detilleux', 2011, 'A'],
  ['F', 'Chloé', 'Fraipont', 2013, 'A'],
  ['M', 'Louis', 'Wauters', 2016, 'C'],
  ['F', 'Mila', 'Colson', 2016, 'C'],
  ['M', 'Victor', 'Massart', 2010, 'A'],
  ['F', 'Juliette', 'Gilson', 2014, 'B'],
  ['M', 'Jules', 'Mathy', 2013, 'B'],
  ['F', 'Alice', 'Renard', 2017, 'C'],
  ['F', 'Rose', 'Lejeune', 2011, 'A'],
  ['M', 'Léon', 'Delcourt', 2017, 'C'],
  ['F', 'Nina', 'Vandersmissen', 2012, 'A'],
  ['M', 'Sacha', 'Hubert', 2014, 'B'],
];

/** Compétitions fictives : jours avant aujourd'hui, durée, bassin, nom, ville. */
const MEETS: [number, number, Course, string, string][] = [
  [40, 3, 'SCM', 'Meeting de la Meuse', 'Liège'],
  [68, 2, 'SCM', 'Championnats du district', 'Namur'],
  [82, 1, 'SCM', 'Coupe des jeunes', 'Seraing'],
  [150, 3, 'LCM', 'Championnats francophones 50\u00a0m', 'Mons'],
  [178, 2, 'LCM', 'Grand Prix de Charleroi', 'Charleroi'],
  [215, 2, 'LCM', 'Meeting international', 'Seraing'],
  [290, 2, 'SCM', 'Championnats francophones 25\u00a0m', 'Charleroi'],
  [322, 1, 'SCM', 'Coupe des espoirs', 'Verviers'],
  [395, 2, 'SCM', 'Meeting de la Meuse', 'Liège'],
  [445, 2, 'LCM', 'Grand Prix de Charleroi', 'Charleroi'],
  [530, 1, 'SCM', 'Coupe des jeunes', 'Seraing'],
];

/** Compétition à venir avec le programme de quelques nageurs (épreuves, séries, couloirs, heures). */
const NEXT: [number, number, Course, string, string] = [12, 2, 'SCM', 'Meeting des jeunes', 'Huy'];

type Ev = [number, Stroke];
const YOUNG: Ev[] = [[50, 'FREE'], [50, 'BACK'], [50, 'BREAST'], [50, 'FLY'], [100, 'FREE'], [100, 'IM']];
const MIDDLE: Ev[] = [...YOUNG, [100, 'BACK'], [100, 'BREAST'], [200, 'FREE'], [200, 'IM']];
const OLDER: Ev[] = [...MIDDLE, [100, 'FLY'], [200, 'BACK'], [200, 'BREAST'], [400, 'FREE'], [400, 'IM']];

/** Premier jour d'une compétition le week-end : vendredi (3 jours) ou samedi, avant (ou après) la date donnée. */
function weekend(iso: string, days: number, after = false): string {
  const first = days >= 3 ? 5 : 6;
  const shift = (first - fromISO(iso).getDay() + 7) % 7;
  return addDays(iso, after ? shift : shift - (shift ? 7 : 0));
}

const yearFrac = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return y + (m - 1) / 12 + d / 365;
};

/** Données de la démonstration, datées par rapport à aujourd'hui (toujours « fraîches »). */
export function buildDemoData(today = todayISO()): AppData {
  const rnd = random(20261224);
  const now = fromISO(today).getTime();
  const swimmers: Swimmer[] = PEOPLE.map(([gender, firstName, lastName, birthYear, group], i) => ({
    id: `demo-${i + 1}`,
    firstName,
    lastName: lastName.toUpperCase(),
    gender,
    birthYear,
    club: CLUB.name,
    color: i % 8,
    relation: i === 0 ? 'child' : 'followed',
    favorite: i === 1,
    group,
    member: true,
    createdAt: now,
  }));
  // Talent de chaque nageur et nage préférée : des profils différents, crédibles
  const talent = swimmers.map(() => 0.88 + rnd() * 0.24);
  const strokeBias = swimmers.map(() => ({ FREE: 0.95 + rnd() * 0.1, BACK: 0.92 + rnd() * 0.14, BREAST: 0.9 + rnd() * 0.18, FLY: 0.9 + rnd() * 0.14, IM: 0.95 + rnd() * 0.08 }));
  const pointsAt = (i: number, iso: string, stroke: Stroke) => {
    const age = yearFrac(iso) - swimmers[i].birthYear!;
    return Math.max(90, (105 + 52 * (age - 8)) * talent[i] * strokeBias[i][stroke]);
  };
  const timeOf = (i: number, iso: string, course: Course, distance: number, stroke: Stroke, noise = 0.015) => {
    const base = baseTime(course, swimmers[i].gender, distance, stroke);
    if (!base) return null;
    return Math.round(base * Math.cbrt(1000 / pointsAt(i, iso, stroke)) * (1 + (rnd() * 2 - 1) * noise));
  };
  const eventsFor = (i: number, iso: string, course: Course) => {
    const age = Number(iso.slice(0, 4)) - swimmers[i].birthYear!;
    const list = age <= 9 ? YOUNG : age <= 11 ? MIDDLE : OLDER;
    return list.filter(([d, s]) => baseTime(course, swimmers[i].gender, d, s) != null);
  };

  const meets: Meet[] = [];
  const swims: Swim[] = [];
  let n = 0;
  for (const [ago, days, course, name, city] of MEETS) {
    const start = weekend(addDays(today, -ago), days);
    const id = `demo-meet-${meets.length + 1}`;
    meets.push({ id, name, city, nation: 'BEL', startDate: start, ...(days > 1 ? { endDate: addDays(start, days - 1) } : {}), course, createdAt: now });
    swimmers.forEach((sw, i) => {
      // Chacun nage la plupart des compétitions, 3 à 5 épreuves
      if (rnd() < 0.18 && i !== 0) return;
      const pool = eventsFor(i, start, course);
      const count = Math.min(pool.length, 3 + Math.floor(rnd() * 3));
      const picked = [...pool].sort(() => rnd() - 0.5).slice(0, count);
      picked.forEach(([distance, stroke], k) => {
        const date = addDays(start, k % days);
        const timeCs = timeOf(i, date, course, distance, stroke);
        if (!timeCs) return;
        const pts = computePoints(timeCs, course, sw.gender, distance, stroke) ?? 0;
        const place = Math.max(1, Math.min(24, Math.round(1 + (460 - pts) / 22 + rnd() * 3)));
        const splits =
          distance >= 100
            ? Array.from({ length: distance / 50 }, (_, j) => Math.round(((j + 1) / (distance / 50)) * timeCs * (j === distance / 50 - 1 ? 1 : 0.985)))
            : undefined;
        swims.push({
          id: `demo-swim-${++n}`,
          swimmerId: sw.id,
          meetId: id,
          context: 'competition',
          date,
          distance,
          stroke,
          course,
          timeCs,
          status: 'OK',
          round: 'TIM',
          place,
          points: pts,
          ...(splits ? { splits, splitEvery: 50 as const } : {}),
          timing: 'electronic',
          source: 'live',
          createdAt: now,
          updatedAt: now,
        });
      });
    });
  }

  // Compétition à venir : programme publié (heure, série, couloir, temps d'engagement)
  {
    const [inDays, days, course, name, city] = NEXT;
    const start = weekend(addDays(today, inDays), days, true);
    const id = `demo-meet-${meets.length + 1}`;
    meets.push({ id, name, city, nation: 'BEL', startDate: start, endDate: addDays(start, days - 1), course, createdAt: now });
    let eventNo = 1;
    let minutes = 9 * 60 + 30;
    [0, 1, 2, 9, 15].forEach((i, rank) => {
      eventsFor(i, start, course)
        .slice(rank % 2, (rank % 2) + 3)
        .forEach(([distance, stroke], k) => {
          const best = swims
            .filter((x) => x.swimmerId === swimmers[i].id && x.course === course && x.distance === distance && x.stroke === stroke && x.timeCs)
            .reduce<number | null>((m, x) => (m == null || x.timeCs! < m ? x.timeCs! : m), null);
          minutes += 7;
          swims.push({
            id: `demo-swim-${++n}`,
            swimmerId: swimmers[i].id,
            meetId: id,
            context: 'competition',
            date: addDays(start, k % days),
            startTime: `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`,
            distance,
            stroke,
            course,
            timeCs: null,
            entryCs: best ?? timeOf(i, start, course, distance, stroke),
            status: 'OK',
            round: 'TIM',
            eventNo: eventNo++,
            heat: 2 + Math.floor(rnd() * 4),
            lane: 1 + Math.floor(rnd() * 6),
            source: 'live',
            createdAt: now,
            updatedAt: now,
          });
        });
    });
  }

  // Classements belges fictifs de l'enfant de la démo, sur ses meilleures épreuves de la saison
  const season = seasonOf(today);
  const childBest = new Map<string, Swim>();
  for (const x of swims)
    if (x.swimmerId === 'demo-1' && x.timeCs && seasonOf(x.date) === season) {
      const k = `${x.course}|${x.distance}|${x.stroke}`;
      if (!childBest.has(k) || x.timeCs < childBest.get(k)!.timeCs!) childBest.set(k, x);
    }
  const rankings: NationalRank[] = [...childBest.values()]
    .sort((a, b) => (b.points ?? 0) - (a.points ?? 0))
    .slice(0, 3)
    .map((x, k) => ({
      swimmerId: 'demo-1',
      season,
      course: x.course,
      distance: x.distance,
      stroke: x.stroke,
      label: `Belgique · filles nées en ${swimmers[0].birthYear}`,
      rank: 38 + k * 21,
      of: 210 + k * 12,
      timeCs: x.timeCs!,
    }));

  return {
    version: 1,
    swimmers,
    meets,
    swims,
    goals: [],
    rankings,
    settings: {
      theme: 'auto',
      includeTraining: false,
      defaultCourse: 'SCM',
      onboarded: true,
      celebrate: true,
      selectedSwimmerId: 'demo-1',
      liveSync: { enabled: false, processed: {} },
      club: {
        code: 'DEMO',
        version: 'demo',
        updated: today,
        groups: [
          { id: 'A', name: 'Groupe A' },
          { id: 'B', name: 'Groupe B' },
          { id: 'C', name: 'Groupe C' },
        ],
        count: swimmers.length,
      },
    },
  };
}
