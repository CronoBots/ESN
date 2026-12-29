import type { Swim } from '../store/types';
import { formatShortWeekday } from './dates';

/**
 * Courses sans heure de passage : début des sessions, une seule fois (« Sessions : sam. dès 08:00, dim. dès 08:00.
 * Heure de chaque course avec les listes de départ. »).
 */
export function sessionsNote(swims: Swim[], multiDay: boolean): string | null {
  const waiting = swims.filter((s) => s.timeCs == null && s.status === 'OK' && !s.startTime && s.sessionStart);
  if (!waiting.length) return null;
  const list = [...new Set(waiting.map((s) => `${s.date} ${s.sessionStart}`))].sort();
  const text = list.map((x) => `${multiDay ? `${formatShortWeekday(x.slice(0, 10))} ` : ''}dès\u00a0${x.slice(11)}`).join(', ');
  return `${list.length > 1 ? 'Sessions' : 'Session'}\u00a0: ${text}. Heure de chaque course avec les listes de départ.`;
}
