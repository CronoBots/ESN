import { fetchSoon } from '../lib/net';
import { useEffect, useState } from 'react';
import { absenceOpen, groupsLabel, groupsShort, hasPractical, parseClubCalendar, placeFor, type ClubCalendar, type ClubEvent } from '../lib/clubCalendar';
import { courseLabel } from '../lib/events';
import { formatDate, formatLongDay, formatRange, ongoingBadge, relativeDay, todayISO } from '../lib/dates';
import { capitalize, frSpaces } from '../lib/text';
import { DateBlock } from './MeetTimeline';
import { overlay, Row, SheetLayout } from './ui';
import { Icon } from './Icon';
import { onAppRefresh } from '../lib/refreshEvent';
import { addCompetitionToCalendar, PlaceRow } from './CalendarActions';

const CALENDAR_URL = './data/club-calendar.json';
const COPY_KEY = 'esn-calendrier-club';
let loading: Promise<ClubCalendar | null> | null = null;

/** Dernière copie gardée sur le téléphone : l'Accueil s'affiche complet tout de suite, même sur un réseau lent. */
function storedCopy(): ClubCalendar | null {
  try {
    const raw = localStorage.getItem(COPY_KEY);
    return raw ? parseClubCalendar(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

let latest: ClubCalendar | null = storedCopy();

/** Une copie du calendrier est déjà là (pas besoin d'attendre le réseau avant le premier affichage). */
export const hasClubCalendar = () => latest != null;

/** Calendrier relu au bout de 10 minutes (application laissée ouverte), et dès la demande suivante après un échec. */
const RELOAD_MS = 10 * 60000;
let loadedAt = 0;

/** Calendrier du club : réseau d'abord (dernière copie hors connexion, service worker) ; copie gardée ensuite. */
export function loadClubCalendar(): Promise<ClubCalendar | null> {
  if (loadedAt && Date.now() - loadedAt > RELOAD_MS) {
    loading = null;
    loadedAt = 0;
  }
  loading ??= fetchSoon(CALENDAR_URL, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((raw: unknown) => {
      const cal = parseClubCalendar(raw);
      if (!cal) {
        loading = null;
        return latest;
      }
      loadedAt = Date.now();
      latest = cal;
      try {
        localStorage.setItem(COPY_KEY, JSON.stringify(raw));
      } catch {
        /* stockage plein ou refusé : la copie reste en mémoire */
      }
      return cal;
    })
    .catch(() => {
      loading = null;
      return latest;
    });
  return loading;
}

/** Actualisation demandée : calendrier relu sur le réseau. */
export function reloadClubCalendar(): Promise<ClubCalendar | null> {
  loading = null;
  return loadClubCalendar();
}

export function useClubCalendar(): ClubCalendar | null {
  // Copie déjà connue (gardée, ou lue avant le premier affichage) : pas de cadre qui apparaît après coup
  const [cal, setCal] = useState<ClubCalendar | null>(() => latest);
  useEffect(() => {
    let alive = true;
    const load = () => loadClubCalendar().then((c) => alive && c && setCal(c));
    load();
    const off = onAppRefresh(load);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return cal;
}

/** « mercredi 9 décembre à 8 h » (heure facultative ; « 08:30 » → « 8 h 30 »). */
export function deadlineLabel(by: string): string {
  const [d, t] = by.split('T');
  if (!t) return formatLongDay(d);
  const [hh, mm] = t.split(':');
  return `${formatLongDay(d)} à ${Number(hh)}\u00a0h${mm !== '00' ? `\u00a0${mm}` : ''}`;
}

/** Jour et heure locale « HH:MM » (délai d'absence). */
export const nowClock = (d = new Date()) => ({ date: todayISO(), time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` });

/**
 * Infos pratiques d'une compétition (invitation de l'organisateur, convocation du club) : piscine et
 * itinéraire, absence à signaler, horaires et catégories, lien vers l'invitation officielle.
 */
export function ClubEventPractical({ ev }: { ev: ClubEvent }) {
  const cal = useClubCalendar();
  if (!hasPractical(ev)) return null;
  const open = absenceOpen(ev, nowClock());
  const place = placeFor(cal, ev.venue);
  return (
    <div className="club-practical">
      {(place || open) && (
        <div className="list">
          {place && <PlaceRow place={place} />}
          {open && (
            <Row
              icon="bell"
              iconBg="#ff9f0a"
              title={`Absence à signaler avant ${deadlineLabel(ev.absenceBy!)}`}
              sub="Par courriel au secrétariat du club. Après ce délai, frais d’inscription et amende pour forfait à charge du nageur."
            />
          )}
        </div>
      )}
      {!!ev.practical?.length && (
        <ul className="club-practical-lines">
          {ev.practical.map((line) => (
            <li key={line}>{frSpaces(line)}</li>
          ))}
        </ul>
      )}
      {ev.infoUrl && (
        <a className="club-news-link" href={ev.infoUrl} target="_blank" rel="noopener noreferrer">
          Invitation officielle (programme, règlement) <Icon name="external" />
        </a>
      )}
    </div>
  );
}

const where = (ev: ClubEvent) => [ev.dates ? `${formatRange(ev.start, ev.end)} (${ev.dates})` : formatRange(ev.start, ev.end), ev.city, ev.course && courseLabel(ev.course)].filter(Boolean).join(' · ');

function DetailSheet({ ev, cal, close }: { ev: ClubEvent; cal: ClubCalendar; close: () => void }) {
  const today = todayISO();
  return (
    <SheetLayout title="Calendrier du club" onCancel={close} cancelLabel="Fermer">
      <div className="club-event">
        <div className="club-event-head">
          <DateBlock iso={ev.start} accent={ev.start <= today} />
          <div className="grow">
            <div className="club-event-name">{ev.name}</div>
            <div className="muted small">{where(ev)}</div>
          </div>
        </div>
        <div className="tl-badges">
          <span className="badge first">{ev.start <= today ? 'En cours' : capitalize(relativeDay(ev.start))}</span>
          {ev.groups.length > 0 && <GroupsBadge groups={ev.groups} names={cal.groupNames} />}
        </div>
        {ev.groups.length > 0 && (
          <div className="club-event-groups">
            <span className="muted small">Groupes concernés</span>
            {ev.groups.map((g) => (
              <span key={g} className="club-event-group">
                <b>{g}</b>
                {cal.groupNames[g] ? ` · ${cal.groupNames[g]}` : ''}
              </span>
            ))}
          </div>
        )}
        {ev.note && (
          <p className="club-event-note">
            <Icon name="info" /> {frSpaces(ev.note)}
          </p>
        )}
        <ClubEventPractical ev={ev} />
        <p className="club-event-text">
          Le programme de chaque nageur (épreuves, séries, lignes et heures de passage) s’affichera ici dès que l’organisateur publie
          les listes de départ, en général quelques jours avant la compétition.
        </p>
        <button className="btn ghost block" onClick={() => addCompetitionToCalendar(ev, cal)}>
          <Icon name="calendar" /> Ajouter à mon calendrier
        </button>
        <div className="section-foot">
          {cal.title}, version du {formatDate(cal.version)}. {frSpaces(cal.note ?? '')}
        </div>
      </div>
    </SheetLayout>
  );
}

/** Groupes concernés, avec le prénom de leur entraîneur (« Guillaume, Emilie »). */
export function GroupsBadge({ groups, names }: { groups: string[]; names: Record<string, string> }) {
  return (
    <span className="badge">
      <Icon name="users" />
      <span aria-hidden="true"> {groupsShort(groups, names)}</span>
      <span className="sr-only">{groupsLabel(groups, names)}</span>
    </span>
  );
}

export function openClubEvent(ev: ClubEvent, cal: ClubCalendar) {
  overlay.sheet((close) => <DetailSheet ev={ev} cal={cal} close={close} />);
}

/** Ligne de la liste « À venir » : compétition du calendrier dont le programme n'est pas encore publié. */
export function ClubEventRow({ ev, cal }: { ev: ClubEvent; cal: ClubCalendar }) {
  const today = todayISO();
  const ongoing = ev.start <= today;
  return (
    <button className="row" onClick={() => openClubEvent(ev, cal)}>
      <DateBlock iso={ev.start} accent={ongoing} />
      <div className="row-body">
        <div className="row-title">{ev.name}</div>
        <div className="row-sub">{where(ev)}</div>
        <div className="tl-badges">
          <span className="badge first">{ongoing ? ongoingBadge(ev.start, ev.end, today) : capitalize(relativeDay(ev.start))}</span>
          {ev.groups.length > 0 && <GroupsBadge groups={ev.groups} names={cal.groupNames} />}
          <span className="badge muted-badge">Programme à venir</span>
        </div>
      </div>
      <Icon name="chevronRight" className="chev" />
    </button>
  );
}

/** Accueil : prochaine compétition du club (la même pour tous les nageurs), avant la publication du programme. */
export function ClubEventCard({ ev, cal }: { ev: ClubEvent; cal: ClubCalendar }) {
  const today = todayISO();
  return (
    <button className="card club-event-card" onClick={() => openClubEvent(ev, cal)}>
      <div className="hstack between">
        <div className="grow">
          <div style={{ fontWeight: 700, fontSize: 18 }}>{ev.name}</div>
          <div className="muted small" style={{ marginTop: 2 }}>
            {where(ev)}
          </div>
        </div>
        <span className="badge first" style={{ height: 24, fontSize: 12 }}>
          {ev.start <= today ? 'En cours' : capitalize(relativeDay(ev.start))}
        </span>
      </div>
      <div className="club-event-meta">
        {ev.groups.length > 0 && <span>{groupsLabel(ev.groups, cal.groupNames)}</span>}
        {ev.note && <span>{frSpaces(ev.note)}</span>}
      </div>
      <div className="club-event-wait">
        <Icon name="bell" /> Programme du nageur publié quelques jours avant
      </div>
    </button>
  );
}
