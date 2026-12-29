import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { formatDelta, formatTime } from '../lib/time';
import type { Ghost } from '../lib/raceGhosts';

/** Un repère à mettre dans le bassin ou à en retirer. */
export interface RaceOption {
  id: string;
  label: string;
  /** Pastille : lettre du niveau, « ESN », icône. */
  mark: ReactNode;
  /** Temps du repère, et temps du nageur pour l'écart. */
  cs?: number | null;
  ownCs?: number | null;
  /** Texte à la place du temps. */
  hint?: string;
  /** Description complète (lecteurs d'écran, survol). */
  title?: string;
  on: boolean;
  onToggle: () => void;
}

export const ghostOption = (g: Ghost, ownCs: number | null | undefined, on: boolean, onToggle: () => void): RaceOption => ({
  id: g.id,
  label: g.short,
  mark: g.mark,
  cs: g.cs,
  ownCs,
  title: `${g.title} (${g.detail})`,
  on,
  onToggle,
});

/** Boutons sous le bassin : une grille régulière, chaque repère avec sa pastille, son temps et l'écart du nageur. */
export function RaceOptions({ options, action }: { options: RaceOption[]; action?: ReactNode }) {
  if (!options.length && !action) return null;
  return (
    <div className="race-opts" role="group" aria-label="Comparer avec">
      <div className="race-opts-head">
        <span>Comparer avec</span>
        {action}
      </div>
      {options.length > 0 && (
        <div className="race-opts-grid">
          {options.map((o) => {
            const gap = o.cs != null && o.ownCs != null ? o.ownCs - o.cs : null;
            return (
              <button key={o.id} type="button" className={`race-opt${o.on ? ' on' : ''}`} aria-pressed={o.on} title={o.title} onClick={o.onToggle}>
                <span className={`race-badge lvl-${o.id.toLowerCase()}`} aria-hidden="true">
                  {o.mark}
                </span>
                <span className="race-opt-body">
                  <span className="race-opt-label">{o.label}</span>
                  <span className="race-opt-time tnum">
                    {o.cs != null ? formatTime(o.cs) : o.hint}
                    {gap != null && <span className={gap <= 0 ? 'good' : undefined}>{formatDelta(gap)}</span>}
                  </span>
                </span>
                {o.on && (
                  <span className="race-opt-check" aria-hidden="true">
                    <Icon name="check" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
