import { Fragment, type ReactNode } from 'react';
import type { Meet, Swim, Swimmer } from '../store/types';
import { usePbFlags } from '../store/hooks';
import { pointsFor } from '../lib/stats';
import { formatRange, formatShortWeekday, meetBadge, todayISO } from '../lib/dates';
import { courseLabel, eventLabel, ROUND_LABEL, STATUS_SHORT, STROKE_BY_ID } from '../lib/events';
import { formatDelta, formatTime } from '../lib/time';
import { sessionsNote } from '../lib/sessions';
import { navigate } from '../router';
import { Avatar, PbDelta, PlaceLabel } from './ui';

/**
 * Programme d'un nageur à une compétition, course par course : heure (et jour sur plusieurs jours), épreuve ;
 * une fois nagée, temps, record perso et gain, place et points (comme dans « Toutes les courses »).
 */
export function EntryRows({ swims, swimmer, multiDay }: { swims: Swim[]; swimmer: Swimmer; multiDay: boolean }) {
  const pbFlags = usePbFlags();
  return (
    <span className={`agenda${multiDay && swims.some((s) => s.startTime) ? ' multi' : ''}`}>
      {swims.map((s) => {
        const swum = s.timeCs != null || s.status !== 'OK';
        const pb = pbFlags.get(s.id);
        const pts = swum ? pointsFor(s, swimmer) : null;
        const sub = swum
          ? [
              s.status !== 'OK' ? (
                <span key="st" className="badge bad">
                  {STATUS_SHORT[s.status]}
                </span>
              ) : pb?.isPB ? (
                <span key="pb" className="agenda-pb">
                  <span className="badge pb">PB</span>
                  <PbDelta deltaCs={pb.deltaCs!} timeCs={s.timeCs} />
                </span>
              ) : pb?.isFirst ? (
                <span key="first" className="badge first">
                  1er temps
                </span>
              ) : pb?.deltaCs != null ? (
                <span key="d" className="tnum" title="Écart avec son record personnel">
                  {formatDelta(pb.deltaCs)}
                </span>
              ) : null,
              s.round !== 'TIM' ? ROUND_LABEL[s.round] : null,
              s.place ? <PlaceLabel key="p" place={s.place} round={s.round} /> : null,
              pts != null ? `${pts} pts` : null,
            ].filter(Boolean)
          : [];
        return (
          <span key={s.id} className="agenda-row">
            <span className="agenda-time">
              {multiDay && s.date ? `${formatShortWeekday(s.date)} ` : ''}
              {s.startTime ?? ''}
            </span>
            <span className="stroke-dot" style={{ background: `var(${STROKE_BY_ID[s.stroke].colorVar})` }} />
            <span className="agenda-name">{eventLabel(s.distance, s.stroke)}</span>
            {s.timeCs != null && (s.status === 'OK' || s.timeCs > 0) && <b className="tnum">{formatTime(s.timeCs)}</b>}
            {sub.length > 0 && (
              <span className="agenda-sub">
                {sub.map((x, i) => (
                  <Fragment key={i}>
                    {i > 0 && ' · '}
                    {x}
                  </Fragment>
                ))}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/**
 * Carte de la prochaine compétition (ou de celle en cours) : nom, dates, lieu, bassin, puis le programme de
 * chaque nageur suivi qui y est engagé (avec sa photo quand ils sont plusieurs). Toute la carte ouvre la page
 * de la compétition.
 */
export function NextMeetCard({ meet, entries, badges }: { meet: Meet; entries: { swimmer: Swimmer; swims: Swim[] }[]; badges?: ReactNode }) {
  const today = todayISO();
  const multiDay = !!meet.endDate && meet.endDate !== meet.startDate;
  const many = entries.length > 1;
  const sessions = sessionsNote(entries.flatMap((e) => e.swims), multiDay);
  return (
    <button className="card next-meet" onClick={() => navigate(`/meet/${meet.id}`)}>
      <span className="next-meet-head">
        <span className="grow">
          <span className="next-meet-name">{meet.name}</span>
          <span className="muted small next-meet-meta">
            {[formatRange(meet.startDate, meet.endDate), meet.city, courseLabel(meet.course)].filter(Boolean).join('\u00a0· ')}
          </span>
        </span>
        <span className="badge first next-meet-badge">{meetBadge(meet.startDate, today)}</span>
      </span>
      {badges}
      {entries.map(({ swimmer, swims }) => (
        <Fragment key={swimmer.id}>
          {many && (
            <span className="next-meet-who">
              <Avatar swimmer={swimmer} size={22} />
              {swimmer.firstName}
            </span>
          )}
          {swims.length > 0 && <EntryRows swims={swims} swimmer={swimmer} multiDay={multiDay} />}
        </Fragment>
      ))}
      {sessions && <span className="muted small next-meet-sessions">{sessions}</span>}
    </button>
  );
}
