import { useEffect, useMemo, useRef } from 'react';
import type { Swim, Swimmer } from '../store/types';
import { useData } from '../store/store';
import { smooth } from '../lib/motion';
import { heatRaces } from '../lib/heatReplay';
import type { SheetHeat } from '../lib/heatSheet';
import { clubPacing } from '../lib/raceSim';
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
  const { races, out } = useMemo(() => heatRaces(heat, swim, pacing), [heat, swim, pacing]);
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
          color: me ? '#ffd23f' : /seraing|^esn\b/i.test(row.club ?? '') ? '#4ff0a8' : undefined,
          mark: me ? <Avatar swimmer={swimmer} size={20} /> : initials(name),
        };
      }),
    [races, swimmer],
  );
  // Accolades nécessaires : les navigateurs récents renvoient une promesse, que React prendrait pour un nettoyage
  useEffect(() => {
    box.current?.scrollIntoView({ behavior: smooth(), block: 'center' });
  }, []);
  const estimated = races.some((r) => r.race.laps.some((l) => !l.measured));
  const measured = races.some((r) => r.race.laps.length > 1 && r.race.laps.every((l) => l.measured));
  return (
    <div ref={box} className="heat-replay">
      <RacePool lanes={lanes} distance={swim.distance} course={swim.course} ranks />
      <div className="section-foot">
        {out.length > 0 && `${out.map((r) => `${displayName(r.name)}\u00a0: ${statusLabel(r).toLowerCase()}`).join(', ')}. `}
        Course rejouée d’après les temps officiels d’arrivée
        {measured ? ' et les temps de passage publiés' : ''}.
        {estimated && ' Entre deux temps connus, l’avancement est estimé\u00a0: les places en cours de course peuvent différer de la réalité.'}
      </div>
    </div>
  );
}
