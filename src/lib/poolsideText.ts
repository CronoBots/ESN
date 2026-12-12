import type { Meet, Swimmer } from '../store/types';
import { formatShortWeekday } from './dates';
import { eventLabel, ROUND_LABEL } from './events';
import { byEvent, isSwum, type PoolItem } from './poolside';
import { formatTime } from './time';

const APP_URL = 'https://cronobots.github.io/ESN/';
const OUT = { DSQ: 'disqualification', DNS: 'forfait', DNF: 'abandon', OK: '' } as const;

/**
 * Feuille de route du jour, à partager dans le groupe des parents (la veille ou le matin) : l'ordre de
 * passage de l'ESN, épreuve par épreuve, avec l'heure estimée, la série et la ligne de chaque nageur ;
 * le temps réalisé pour une course déjà nagée.
 */
export function poolsideText(meet: Pick<Meet, 'name'>, day: string, items: PoolItem[], swimmers: Map<string, Swimmer>): string {
  const lines = [`${meet.name} · ${formatShortWeekday(day)} ${Number(day.slice(8))}/${Number(day.slice(5, 7))}`, 'Ordre de passage de l’ESN (heures estimées)', ''];
  for (const group of byEvent(items)) {
    const head = group[0];
    const s = head.swim;
    const time = head.at ?? head.planned;
    lines.push(
      [time ? `≈ ${time}` : null, s.eventNo != null ? `Ép. ${s.eventNo}` : null, `${eventLabel(s.distance, s.stroke).replace(/ /g, ' ')}${s.round !== 'TIM' ? ` (${ROUND_LABEL[s.round].toLowerCase()})` : ''}`]
        .filter(Boolean)
        .join(' · '),
    );
    for (const it of group) {
      const x = it.swim;
      const w = swimmers.get(x.swimmerId);
      const who = w ? `${w.firstName}${w.lastName ? ` ${w.lastName.charAt(0)}.` : ''}` : 'Nageur ESN';
      const what = isSwum(x)
        ? x.status !== 'OK'
          ? OUT[x.status]
          : formatTime(x.timeCs!)
        : [x.heat ? `série ${x.heat}` : null, x.lane != null ? `ligne ${x.lane}` : null].filter(Boolean).join(', ');
      lines.push(`  ${who}${what ? ` : ${what}` : ''}`);
    }
  }
  lines.push('', `Résultats en direct : ${APP_URL}`);
  return lines.join('\n');
}
