import { formatDate } from '../lib/dates';
import type { ClubChange } from '../lib/profile';
import { Icon } from './Icon';

/** Changement de club : arrivée à l'ESN (ou passage d'un autre club à un autre), entre deux courses ou compétitions. */
export function ClubChangeLine({ change, className }: { change: ClubChange; className?: string }) {
  const from = change.from ?? 'l’ESN';
  const to = change.to ?? 'l’ESN';
  return (
    <div className={`club-change${className ? ` ${className}` : ''}`} role="note">
      <span className="club-change-icon" aria-hidden="true">
        <Icon name="swap" />
      </span>
      <div className="row-body">
        <div className="row-title">{change.to == null ? 'Arrivée à l’ESN' : `Passage à ${to}`}</div>
        <div className="row-sub">
          Avant : {from} (dernière course le {formatDate(change.lastFrom)}). Première course pour {to} le {formatDate(change.firstTo)}.
        </div>
      </div>
    </div>
  );
}

/** Changement de club placé juste avant (dans le temps) la première course nagée pour le nouveau club. */
export function changeStartingAt<T>(changes: ClubChange[], items: T[], dateOf: (x: T) => string): Map<T, ClubChange> {
  // `items` du plus ancien au plus récent : le changement va au premier élément daté de sa première course ou après
  const out = new Map<T, ClubChange>();
  for (const c of changes) {
    const i = items.findIndex((x) => dateOf(x) >= c.firstTo);
    if (i > 0) out.set(items[i], c);
  }
  return out;
}
