import { useEffect, useMemo, useRef, useState } from 'react';
import type { Swim, Swimmer } from '../store/types';
import { useData } from '../store/store';
import { smooth } from '../lib/motion';
import { heatRaces } from '../lib/heatReplay';
import type { SheetHeat } from '../lib/heatSheet';
import { clubPacing, hasMarks, scaleRace } from '../lib/raceSim';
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
  const data = useData();
  const box = useRef<HTMLDivElement>(null);
  const pacing = useMemo(() => clubPacing(data.swims, swim.distance, swim.stroke), [data.swims, swim.distance, swim.stroke]);
  /** Temps d'engagement de chacun, en transparent dans sa ligne. */
  const [compare, setCompare] = useState(true);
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
  const { races, out } = useMemo(() => heatRaces(full, swim, pacing), [full, swim, pacing]);
  const lanes = useMemo<RaceLane[]>(
    () =>
      races.map(({ row, race }, i) => {
        const me = rowIsSwimmer(row, swimmer);
        const name = displayName(row.name);
        return {
          id: `${row.lane ?? 'x'}-${i}`,
          name: `${row.lane != null ? `${row.lane} · ` : ''}${me ? swimmer.firstName : name}${row.status === 'DSQ' ? ' (disq.)' : ''}`,
          race,
          me,
          before: compare && row.entryCs ? scaleRace(race, row.entryCs) : undefined,
          color: me ? '#ffd23f' : /seraing|^esn\b/i.test(row.club ?? '') ? '#4ff0a8' : undefined,
          mark: me ? <Avatar swimmer={swimmer} size={20} /> : initials(name),
        };
      }),
    [races, swimmer, compare],
  );
  // Accolades nécessaires : les navigateurs récents renvoient une promesse, que React prendrait pour un nettoyage
  useEffect(() => {
    box.current?.scrollIntoView({ behavior: smooth(), block: 'center' });
  }, []);
  const estimated = races.some((r) => r.race.laps.some((l) => !l.measured));
  const measured = races.some((r) => hasMarks(r.race));
  return (
    <div ref={box} className="heat-replay">
      <RacePool lanes={lanes} distance={swim.distance} course={swim.course} ranks beforeLabel="engagé">
        {hasEntries && (
          <div className="chips wrap race-quick">
            <button className={`chip${compare ? ' active' : ''}`} aria-pressed={compare} onClick={() => setCompare((c) => !c)}>
              Temps d’engagement
            </button>
          </div>
        )}
      </RacePool>
      <div className="section-foot">
        {out.length > 0 && `${out.map((r) => `${displayName(r.name)}\u00a0: ${statusLabel(r).toLowerCase().replace('.', '')}`).join(', ')}. `}
        {hasEntries && compare && 'Point transparent\u00a0: le temps d’engagement de chacun, enregistré avant la course. À côté du nom, l’écart avec ce temps (en vert\u00a0: plus rapide). '}
        Course rejouée d’après les temps officiels d’arrivée
        {measured ? ' et les temps de passage publiés' : ''}.
        {estimated && ' Entre deux temps connus, l’avancement est estimé\u00a0: les places en cours de course peuvent différer de la réalité.'}
      </div>
    </div>
  );
}
