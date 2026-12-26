import { useMemo } from 'react';
import { smooth } from '../lib/motion';
import {
  clubReminders,
  currentNotices,
  isNewInfo,
  isoWeekday,
  nextWeeklyBreak,
  shownWeekly,
  upcomingStages,
  weeklyBreakOn,
  weeklyByGroup,
  weekdaysLabel,
  groupsLabel,
  type ClubCalendar,
  type ClubEquipment,
  type ClubNotice,
  type ClubReminder,
  type ClubSession,
  type ClubStage,
  type NoticeKind,
  type WeeklySchedule,
} from '../lib/clubCalendar';
import { formatDate, formatDayMonth, formatLongDay, formatRange, relativeDay, todayISO } from '../lib/dates';
import { capitalize, frSpaces } from '../lib/text';
import { pushPrefs, pushState } from '../lib/push';
import { navigate } from '../router';
import { useData } from '../store/store';
import type { Swimmer } from '../store/types';
import { GroupsBadge, deadlineLabel, nowClock, openClubEvent, useClubCalendar } from './ClubCalendar';
import { DateBlock } from './MeetTimeline';
import { overlay, Row, Section } from './ui';
import { Icon, type IconName } from './Icon';

/** Icône de chaque type d'info du club. */
const KIND_ICON: Record<NoticeKind, IconName> = {
  horaires: 'pool',
  competition: 'calendar',
  stage: 'flag',
  equipement: 'shield',
  encadrement: 'users',
  regle: 'info',
  info: 'info',
};
const iconOf = (n: ClubNotice): IconName => KIND_ICON[n.kind ?? 'info'];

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

function NewBadge() {
  return <span className="badge new-badge">Nouveau</span>;
}

function SessionRow({ s, cal, mine, today }: { s: ClubSession; cal: ClubCalendar; mine: Map<string, string[]>; today: string }) {
  const names = [...new Set(s.groups.flatMap((g) => mine.get(g) ?? []))];
  return (
    <li className={`club-session${names.length ? ' mine' : ''}${s.date === today ? ' today' : ''}`}>
      <div className="club-session-when">
        <b>{dayLabel(s.date, today)}</b>
        {s.time && <span className="tnum">{s.time}</span>}
        {s.place && <span className="club-session-place">{s.place}</span>}
      </div>
      <div className="club-session-who">
        {s.groups.length > 0 && <GroupsBadge groups={s.groups} names={cal.groupNames} />}
        {names.length > 0 && <span className="badge first">{names.join(', ')}</span>}
      </div>
    </li>
  );
}

/** Rappel des séances par notification : son état, et le lien vers le réglage (Réglages › Notifications). */
function TrainingReminderLink() {
  const mode = pushState() === 'on' ? pushPrefs().trainings : 'none';
  const open = () => {
    navigate('/settings');
    setTimeout(() => document.getElementById('rappel-entrainements')?.scrollIntoView({ behavior: smooth(), block: 'center' }), 350);
  };
  return (
    <button className="club-news-link" onClick={open}>
      <Icon name="bell" />
      {mode === 'none' ? 'Recevoir un rappel avant chaque séance' : `Rappel ${mode === 'eve' ? 'la veille' : 'le jour même'} activé · modifier`}
      <Icon name="chevronRight" />
    </button>
  );
}

/** Liens d'une info : page du club à l'extérieur, ou page de l'application. */
function NoticeLinks({ n }: { n: ClubNotice }) {
  return (
    <>
      {n.to && (
        <button className="club-news-link" onClick={() => navigate(n.to!)}>
          {n.toLabel ?? 'Ouvrir'} <Icon name="chevronRight" />
        </button>
      )}
      {n.url && (
        <a className="club-news-link" href={n.url} target="_blank" rel="noopener noreferrer">
          {n.urlLabel ?? n.url.replace(/^https:\/\//, '')} <Icon name="external" />
        </a>
      )}
    </>
  );
}

function NoticeCard({ n, cal, mine, today }: { n: ClubNotice; cal: ClubCalendar; mine: Map<string, string[]>; today: string }) {
  return (
    <article className="card club-news-card">
      <div className="club-news-head">
        <span className={`club-news-icon kind-${n.kind ?? 'info'}`} aria-hidden="true">
          <Icon name={iconOf(n)} />
        </span>
        <div className="grow">
          <h3 className="club-news-title">{frSpaces(n.title)}</h3>
          {(isNewInfo(n.date, today) || !!n.groups?.length) && (
            <div className="tl-badges">
              {isNewInfo(n.date, today) && <NewBadge />}
              {!!n.groups?.length && <GroupsBadge groups={n.groups} names={cal.groupNames} />}
            </div>
          )}
        </div>
      </div>
      <NoticeBody n={n} />
      {!!n.sessions?.length && (
        <ul className="club-sessions" aria-label="Séances">
          {n.sessions.map((s) => (
            <SessionRow key={s.date} s={s} cal={cal} mine={mine} today={today} />
          ))}
        </ul>
      )}
      {!!n.sessions?.length && <TrainingReminderLink />}
      <NoticeLinks n={n} />
    </article>
  );
}

/** Horaires habituels, un bloc par groupe (A, B, C), celui des nageurs suivis en évidence, prochaine pause annoncée. */
function WeeklyCard({ w, cal, mine, today }: { w: WeeklySchedule; cal: ClubCalendar; mine: Map<string, string[]>; today: string }) {
  const pause = nextWeeklyBreak(cal, today);
  const paused = !!weeklyBreakOn(cal, today);
  const intro = [w.from > today ? `À partir du ${formatLongDay(w.from)}` : null, w.place].filter(Boolean).join(' · ');
  const weekday = !paused && today >= w.from ? isoWeekday(today) : 0;
  const blocks = weeklyByGroup(w).map((b) => ({ ...b, names: mine.get(b.group) ?? [] }));
  return (
    <article className="card club-news-card">
      <div className="club-news-head">
        <span className="club-news-icon kind-horaires" aria-hidden="true">
          <Icon name="calendar" />
        </span>
        <div className="grow">
          <h3 className="club-news-title">{frSpaces(w.title)}</h3>
        </div>
      </div>
      {intro && <p className="club-news-text">{frSpaces(intro)}</p>}
      {pause && (
        <p className="club-news-text club-weekly-pause">
          <Icon name="info" /> Pas d’entraînement habituel {pause.from === pause.until ? `le ${formatLongDay(pause.from)}` : `du ${formatDayMonth(pause.from)} au ${formatDayMonth(pause.until)}`}
          {pause.note ? ` (${frSpaces(pause.note)})` : ''}
        </p>
      )}
      {blocks.map((b) => (
        <section key={b.group} className={`club-weekly-group${b.names.length ? ' mine' : ''}`} aria-label={groupsLabel([b.group], cal.groupNames)}>
          <div className="club-weekly-group-head">
            <Icon name="users" />
            <b>Groupe {b.group}</b>
            {cal.groupNames[b.group] && <span className="club-weekly-coach">{cal.groupNames[b.group]}</span>}
            {b.names.length > 0 && <span className="badge first">{b.names.join(', ')}</span>}
          </div>
          <ul className="club-weekly-lines">
            {b.lines.map((l) => (
              <li key={`${l.time ?? ''}-${l.place ?? ''}-${l.label ?? ''}`} className={l.days.includes(weekday) ? 'today' : undefined}>
                <span className="club-weekly-days">{weekdaysLabel(l.days)}</span>
                <span className="club-weekly-time tnum">
                  {[l.label, l.time?.replace(/ – /g, '\u00a0–\u00a0') ?? (l.label ? 'horaire à préciser' : null)].filter(Boolean).join(' · ')}
                </span>
                {l.place && <span className="club-weekly-place">{l.place}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <TrainingReminderLink />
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
            {isNewInfo(st.date, today) && <NewBadge />}
            {st.groups.length > 0 && <GroupsBadge groups={st.groups} names={cal.groupNames} />}
          </div>
        </div>
      </div>
      {st.note && <p className="club-news-text">{frSpaces(st.note)}</p>}
    </article>
  );
}

async function copyCode(code: string) {
  try {
    await navigator.clipboard.writeText(code);
    overlay.toast(`Code ${code} copié`, '📋');
  } catch {
    overlay.toast('Copie impossible sur cet appareil', '⚠️');
  }
}

/** Équipement du club : tenue de compétition, vêtements du club, boutique et code de réduction du sponsor. */
function EquipmentCard({ eq, today }: { eq: ClubEquipment; today: string }) {
  return (
    <article className="card club-news-card club-equip">
      <div className="club-news-head">
        <span className="club-news-icon kind-equipement" aria-hidden="true">
          <Icon name="shield" />
        </span>
        <div className="grow">
          <h3 className="club-news-title">{frSpaces(eq.title)}</h3>
          {eq.summary && <div className="muted small">{frSpaces(eq.summary)}</div>}
          {isNewInfo(eq.date, today) && (
            <div className="tl-badges">
              <NewBadge />
            </div>
          )}
        </div>
      </div>
      {eq.sections.map((sec) => (
        <section key={sec.title} className="club-equip-section">
          <h4 className="club-equip-head">{frSpaces(sec.title)}</h4>
          <ul className="club-equip-items">
            {sec.items.map((it) => (
              <li key={it.name}>
                <div className="club-equip-name">
                  <b>{frSpaces(it.name)}</b>
                  {it.tag && <span className="badge first">{it.tag}</span>}
                </div>
                {it.detail && <p>{frSpaces(it.detail)}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {eq.shop && (
        <div className="club-equip-shop">
          <a className="club-news-link" href={eq.shop.url} target="_blank" rel="noopener noreferrer">
            {eq.shop.label ?? eq.shop.url.replace(/^https:\/\//, '')} <Icon name="external" />
          </a>
          {eq.shop.note && <span className="muted small">{frSpaces(eq.shop.note)}</span>}
        </div>
      )}
      {eq.discount && (
        <div className="club-equip-discount">
          <button type="button" className="club-equip-code" onClick={() => void copyCode(eq.discount!.code)} aria-label={`Copier le code ${eq.discount.code}`}>
            <span>Code</span>
            <b>{eq.discount.code}</b>
            <Icon name="clipboard" />
          </button>
          <div className="grow">
            <b>{frSpaces(eq.discount.text)}</b>
            {eq.discount.except && <div className="muted small">{frSpaces(eq.discount.except)}</div>}
          </div>
        </div>
      )}
      {eq.notes && (
        <ul className="club-news-points club-equip-notes">
          {eq.notes.map((x) => (
            <li key={x}>{frSpaces(x)}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

/** Infos de toute la saison (règles, encadrement) : repliées, une ligne chacune. */
/** Texte d'une info : ses points courts s'il y en a, sinon le texte du club. */
function NoticeBody({ n }: { n: ClubNotice }) {
  if (n.points?.length)
    return (
      <ul className="club-news-points">
        {n.points.map((x) => (
          <li key={x}>{frSpaces(x)}</li>
        ))}
      </ul>
    );
  return n.text ? <p className="club-news-text">{frSpaces(n.text)}</p> : null;
}

function KnowHow({ list, today }: { list: ClubNotice[]; today: string }) {
  return (
    <div className="card club-faq">
      <div className="club-faq-title">Bon à savoir</div>
      {list.map((n) => (
        <details key={n.title} className="club-faq-item">
          <summary>
            <span className={`club-news-icon small kind-${n.kind ?? 'info'}`} aria-hidden="true">
              <Icon name={iconOf(n)} />
            </span>
            <span className="grow club-faq-head">
              <span>{frSpaces(n.title)}</span>
              {n.summary && <span className="club-faq-sum">{frSpaces(n.summary)}</span>}
            </span>
            {isNewInfo(n.date, today) && <NewBadge />}
            <Icon name="chevronDown" className="club-faq-chev" />
          </summary>
          <div className="club-faq-body">
            <NoticeBody n={n} />
            <NoticeLinks n={n} />
          </div>
        </details>
      ))}
    </div>
  );
}

/**
 * Onglet Club : infos pratiques transmises par le club aux parents (courriels) : horaires exceptionnels
 * (vacances, piscine fermée), annonces, stages, puis ce qu'il est bon de savoir toute la saison.
 */
export function ClubNews() {
  const cal = useClubCalendar();
  const mine = useMineByGroup();
  const today = todayISO();
  const notices = currentNotices(cal, today);
  const stages = upcomingStages(cal, today);
  const weekly = shownWeekly(cal, today);
  if (!cal || (!notices.length && !stages.length && !weekly && !cal.equipment)) return null;
  const dated = notices.filter((n) => n.until);
  const lasting = notices.filter((n) => !n.until);
  return (
    <Section
      title="Infos du club"
      id="club-news"
      footer={cal.infosUpdated ? `Transmises par le club aux parents ; mises à jour le ${formatDate(cal.infosUpdated)}.` : undefined}
    >
      <div className="club-news">
        {dated.map((n) => (
          <NoticeCard key={n.title} n={n} cal={cal} mine={mine} today={today} />
        ))}
        {weekly && <WeeklyCard w={weekly} cal={cal} mine={mine} today={today} />}
        {stages.map((st) => (
          <StageCard key={`${st.start}-${st.name}`} st={st} cal={cal} today={today} />
        ))}
        {cal.equipment && <EquipmentCard eq={cal.equipment} today={today} />}
        {lasting.length > 0 && <KnowHow list={lasting} today={today} />}
      </div>
    </Section>
  );
}

/** Aller aux infos du club (onglet Club). */
function openClubNews() {
  navigate('/esn');
  // L'onglet s'affiche puis la section est amenée à l'écran
  setTimeout(() => document.getElementById('club-news')?.scrollIntoView({ behavior: smooth(), block: 'start' }), 350);
}

function ReminderRow({ r, cal, today }: { r: ClubReminder; cal: ClubCalendar; today: string }) {
  switch (r.kind) {
    case 'session':
      return (
        <Row
          icon="pool"
          iconBg="var(--brand-green)"
          title={`Entraînement ${relativeDay(r.session.date, today) === 'demain' ? 'demain' : relativeDay(r.session.date, today) === "aujourd'hui" ? 'aujourd’hui' : formatLongDay(r.session.date)}${r.session.time ? ` · ${r.session.time.replace(/ – /g, '\u00a0–\u00a0')}` : ''}`}
          sub={`${r.title}${r.more > 0 ? ` · ${r.more} autre${r.more > 1 ? 's' : ''} séance${r.more > 1 ? 's' : ''} cette semaine` : ''}`}
          chevron
          onClick={openClubNews}
        />
      );
    case 'absence':
      return (
        <Row
          icon="bell"
          iconBg="#ff9f0a"
          title={`Absence à signaler avant ${deadlineLabel(r.event.absenceBy!)}`}
          sub={`${r.event.name} · par courriel au secrétariat du club`}
          chevron
          onClick={() => openClubEvent(r.event, cal)}
        />
      );
    case 'practical':
      return (
        <Row
          icon="info"
          iconBg="var(--accent)"
          title={`Infos pratiques · ${r.event.name}`}
          sub={r.event.practical?.[0] ?? r.event.venue}
          chevron
          onClick={() => openClubEvent(r.event, cal)}
        />
      );
    case 'new': {
      const title = r.notice?.title ?? r.stage!.name;
      return (
        <Row
          icon={r.notice ? iconOf(r.notice) : 'flag'}
          iconBg="#5e5ce6"
          title={`Nouveau : ${title}`}
          sub={r.stage ? [formatRange(r.stage.start, r.stage.end), r.stage.city].join(' · ') : 'Info du club'}
          chevron
          onClick={openClubNews}
        />
      );
    }
  }
}

/**
 * Mon espace : ce que le club rappelle pour ce nageur (séance exceptionnelle de son groupe, absence à
 * signaler, infos pratiques de sa prochaine compétition, nouveautés). Rien quand il n'y a rien à rappeler.
 */
export function ClubReminders({ swimmer }: { swimmer: Swimmer }) {
  const cal = useClubCalendar();
  const now = nowClock();
  const list = clubReminders(cal, swimmer, now);
  if (!cal || !list.length) return null;
  return (
    <Section title="À ne pas manquer" id="club-reminders">
      <div className="list">
        {list.map((r, i) => (
          <ReminderRow key={i} r={r} cal={cal} today={now.date} />
        ))}
      </div>
    </Section>
  );
}
