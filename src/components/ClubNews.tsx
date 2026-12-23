import { useMemo } from 'react';
import { currentNotices, upcomingStages, type ClubCalendar, type ClubNotice, type ClubSession, type ClubStage } from '../lib/clubCalendar';
import { formatLongDay, formatRange, relativeDay, todayISO } from '../lib/dates';
import { capitalize } from '../lib/text';
import { useData } from '../store/store';
import { GroupsBadge, useClubCalendar } from './ClubCalendar';
import { DateBlock } from './MeetTimeline';
import { Section } from './ui';
import { Icon } from './Icon';

/** Prénoms des nageurs suivis (enfants, favoris) de chaque groupe d'entraînement : leurs séances ressortent. */
function useMineByGroup(): Map<string, string[]> {
  const { swimmers } = useData();
  return useMemo(() => {
    const out = new Map<string, string[]>();
    for (const w of swimmers) {
      if (!w.member || w.former || !w.group || !(w.favorite || w.relation === 'child')) continue;
      out.set(w.group, [...(out.get(w.group) ?? []), w.firstName]);
    }
    return out;
  }, [swimmers]);
}

const dayLabel = (iso: string, today: string) => {
  const rel = relativeDay(iso, today);
  return capitalize(rel === "aujourd'hui" || rel === 'demain' ? rel : formatLongDay(iso));
};

function SessionRow({ s, cal, mine, today }: { s: ClubSession; cal: ClubCalendar; mine: Map<string, string[]>; today: string }) {
  const names = [...new Set(s.groups.flatMap((g) => mine.get(g) ?? []))];
  return (
    <li className={`club-session${names.length ? ' mine' : ''}${s.date === today ? ' today' : ''}`}>
      <div className="club-session-when">
        <b>{dayLabel(s.date, today)}</b>
        {s.time && <span className="tnum">{s.time}</span>}
      </div>
      <div className="club-session-who">
        {s.groups.length > 0 && <GroupsBadge groups={s.groups} names={cal.groupNames} />}
        {names.length > 0 && <span className="badge first">{names.join(', ')}</span>}
      </div>
    </li>
  );
}

function NoticeCard({ n, cal, mine, today }: { n: ClubNotice; cal: ClubCalendar; mine: Map<string, string[]>; today: string }) {
  return (
    <article className="card club-news-card">
      <h3 className="club-news-title">{n.title}</h3>
      {n.text && <p className="club-news-text">{n.text}</p>}
      {!!n.sessions?.length && (
        <ul className="club-sessions" aria-label="Séances">
          {n.sessions.map((s) => (
            <SessionRow key={s.date} s={s} cal={cal} mine={mine} today={today} />
          ))}
        </ul>
      )}
      {n.url && (
        <a className="club-news-link" href={n.url} target="_blank" rel="noopener noreferrer">
          {n.urlLabel ?? n.url.replace(/^https:\/\//, '')} <Icon name="external" />
        </a>
      )}
    </article>
  );
}

function StageCard({ st, cal, today }: { st: ClubStage; cal: ClubCalendar; today: string }) {
  const ongoing = st.start <= today;
  return (
    <article className="card club-news-card">
      <div className="club-news-stage">
        <DateBlock iso={st.start} accent={ongoing} />
        <div className="grow">
          <h3 className="club-news-title">{st.name}</h3>
          <div className="muted small">{[formatRange(st.start, st.end), st.city].filter(Boolean).join(' · ')}</div>
          <div className="tl-badges">
            <span className="badge first">{ongoing ? 'En cours' : capitalize(relativeDay(st.start, today))}</span>
            <span className="badge muted-badge">Stage</span>
            {st.groups.length > 0 && <GroupsBadge groups={st.groups} names={cal.groupNames} />}
          </div>
        </div>
      </div>
      {st.note && <p className="club-news-text">{st.note}</p>}
    </article>
  );
}

/**
 * Onglet Club : infos pratiques transmises par le club aux parents (courriels) : horaires exceptionnels
 * (vacances, piscine fermée), stages, équipement… Rien quand il n'y a pas d'info en cours.
 */
export function ClubNews() {
  const cal = useClubCalendar();
  const mine = useMineByGroup();
  const today = todayISO();
  const notices = currentNotices(cal, today);
  const stages = upcomingStages(cal, today);
  if (!cal || (!notices.length && !stages.length)) return null;
  return (
    <Section title="Infos du club" id="club-news">
      <div className="club-news">
        {notices
          .filter((n) => n.until)
          .map((n) => (
            <NoticeCard key={n.title} n={n} cal={cal} mine={mine} today={today} />
          ))}
        {stages.map((st) => (
          <StageCard key={`${st.start}-${st.name}`} st={st} cal={cal} today={today} />
        ))}
        {notices
          .filter((n) => !n.until)
          .map((n) => (
            <NoticeCard key={n.title} n={n} cal={cal} mine={mine} today={today} />
          ))}
      </div>
    </Section>
  );
}
