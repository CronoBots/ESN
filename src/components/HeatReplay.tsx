import { useEffect, useMemo, useRef, useState } from 'react';
import type { Swim, Swimmer } from '../store/types';
import { useData } from '../store/store';
import { formatDelta, formatTime } from '../lib/time';
import { gridCovers } from '../lib/levels';
import { raceGhosts } from '../lib/raceGhosts';
import { smooth } from '../lib/motion';
import { heatRaces } from '../lib/heatReplay';
import type { SheetHeat } from '../lib/heatSheet';
import { buildRace, hasMarks } from '../lib/raceSim';
import { rowIsSwimmer } from '../lib/sheetRecords';
import { Avatar } from './ui';
import { RacePool, type RaceLane } from './RacePool';
import { displayName, statusLabel } from './HeatPanel';

/** « Emma DUPONT » → « ED ». */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase())
    .filter((_, i, l) => i === 0 || i === l.length - 1)
    .join('');

/** Revoir une série : tous ses nageurs dans le bassin, chacun à sa ligne, d'après les temps officiels. */
export function HeatReplay({ heat, swim, swimmer }: { heat: SheetHeat; swim: Swim; swimmer: Swimmer }) {
  const box = useRef<HTMLDivElement>(null);
  /** Temps d'engagement de chacun, en transparent dans sa ligne. */
  const [compare, setCompare] = useState(true);
  /** Temps à battre choisis (records du club, niveaux FFBN) : chacun nage en transparent dans son couloir. */
  const [ghostIds, setGhostIds] = useState<string[]>([]);
  const data = useData();
  const year = Number(swim.date.slice(0, 4));
  const { ghosts, levelInfo } = useMemo(() => raceGhosts(data, swimmer, swim, year), [data, swimmer, swim, year]);
  const shown = ghosts.filter((g) => ghostIds.includes(g.id));
  const hasEntries = heat.rows.some((r) => r.entryCs);
  // Passages de la fiche du nageur, si la feuille de la série ne les donne pas (même course, même temps)
  const full = useMemo(
    () => ({
      ...heat,
      rows: heat.rows.map((r) =>
        !r.splits?.some((x) => x != null) && swim.splits?.length && r.timeCs === swim.timeCs && rowIsSwimmer(r, swimmer)
          ? { ...r, splits: swim.splits, splitStep: swim.splitEvery ?? (swim.distance === 50 ? 25 : 50) }
          : r,
      ),
    }),
    [heat, swim, swimmer],
  );
  const { races, out } = useMemo(() => heatRaces(full, swim), [full, swim]);
  const swimmers = useMemo<RaceLane[]>(
    () =>
      races.map(({ row, race }, i) => {
        const me = rowIsSwimmer(row, swimmer);
        const name = displayName(row.name);
        return {
          id: `${row.lane ?? 'x'}-${i}`,
          name: `${row.lane != null ? `${row.lane} · ` : ''}${me ? swimmer.firstName : name}${row.status === 'DSQ' ? ' (disq.)' : ''}`,
          race,
          me,
          before: compare && row.entryCs ? buildRace({ distance: swim.distance, timeCs: row.entryCs }, swim.course) ?? undefined : undefined,
          unranked: row.status !== 'OK',
          color: me ? '#ffd23f' : /seraing|^esn\b/i.test(row.club ?? '') ? '#4ff0a8' : undefined,
          mark: me ? <Avatar swimmer={swimmer} size={20} /> : initials(name),
        };
      }),
    [races, swim, swimmer, compare],
  );
  const lanes = useMemo<RaceLane[]>(
    () => [
      ...swimmers,
      ...ghosts.flatMap((g): RaceLane[] => {
        const race = ghostIds.includes(g.id) ? buildRace({ distance: swim.distance, timeCs: g.cs, splits: g.swim?.splits, splitEvery: g.swim?.splitEvery }, swim.course) : null;
        return race ? [{ id: g.id, name: g.label, race, ghost: true, mark: g.mark }] : [];
      }),
    ],
    [swimmers, ghosts, ghostIds, swim],
  );
  // Accolades nécessaires : les navigateurs récents renvoient une promesse, que React prendrait pour un nettoyage
  useEffect(() => {
    box.current?.scrollIntoView({ behavior: smooth(), block: 'center' });
  }, []);
  const measured = races.some((r) => hasMarks(r.race));
  return (
    <div ref={box} className="heat-replay">
      <RacePool lanes={lanes} distance={swim.distance} course={swim.course} ranks beforeLabel="engagé">
        {(hasEntries || ghosts.length > 0) && (
          <div className="chips wrap race-quick" role="group" aria-label="Dans le bassin">
            {hasEntries && (
              <button className={`chip${compare ? ' active' : ''}`} aria-pressed={compare} onClick={() => setCompare((c) => !c)}>
                Temps d’engagement
              </button>
            )}
            {ghosts.map((g) => {
              const on = ghostIds.includes(g.id);
              return (
                <button key={g.id} className={`chip${on ? ' active' : ''}`} aria-pressed={on} onClick={() => setGhostIds((l) => (on ? l.filter((x) => x !== g.id) : [...l, g.id]))}>
                  {g.label}
                </button>
              );
            })}
          </div>
        )}
        {shown.length > 0 && (
          <ul className="race-targets">
            {shown.map((g) => (
              <li key={g.id}>
                <span>
                  <b>{g.title}</b>
                  <small>{g.detail}</small>
                </span>
                <span className="tnum">
                  <b>{formatTime(g.cs)}</b>
                  {swim.timeCs != null && swim.status === 'OK' && (
                    <small>
                      {swimmer.firstName} : {formatDelta(swim.timeCs - g.cs)}
                    </small>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </RacePool>
      <div className="section-foot">
        {out.length > 0 && `${out.map((r) => `${displayName(r.name)}\u00a0: ${statusLabel(r).toLowerCase().replace('.', '')}`).join(', ')}. `}
        {hasEntries && compare && 'Point transparent\u00a0: le temps d’engagement de chacun, enregistré avant la course. À l’arrivée, l’écart avec ce temps s’affiche à côté du nom (en vert\u00a0: plus rapide). '}
        {shown.length > 0 && 'Couloirs en transparent : les temps à battre choisis, hors classement de la série. '}
        {!levelInfo && !gridCovers(year) && 'Mistral, Trident et Requin : la grille FFBN de l’application commence en 2026, elle ne s’applique pas à cette course. '}
        {measured
          ? 'Course rejouée avec les temps officiels\u00a0: arrivées et passages publiés. Entre deux, chacun avance à sa vitesse moyenne\u00a0; la place en cours de course est celle du dernier passage officiel, si tous l’ont.'
          : 'Course rejouée avec les temps officiels d’arrivée. Aucun passage publié pour cette série\u00a0: chacun avance à sa vitesse moyenne et les places ne s’affichent qu’à l’arrivée.'}
      </div>
    </div>
  );
}
