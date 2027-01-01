import { placeFor, type ClubCalendar, type ClubStage } from '../lib/clubCalendar';
import { formatLongDay, formatRange, relativeDay, todayISO } from '../lib/dates';
import type { AgendaItem } from '../lib/agenda';
import { capitalize, frSpaces } from '../lib/text';
import { addStageToCalendar, GroupCalendarRow, PlaceRow } from './CalendarActions';
import { GroupsBadge } from './ClubCalendar';
import { Icon } from './Icon';
import { DateBlock } from './MeetTimeline';
import { overlay, SheetLayout } from './ui';

/*
 * Fiches ouvertes depuis l'Agenda : un entraînement (piscine et itinéraire, calendrier du groupe à ajouter à son
 * agenda) et un stage du club (dates, lieu, ajout à l'agenda).
 */

function TrainingSheet({ it, cal, close }: { it: AgendaItem; cal: ClubCalendar; close: () => void }) {
  const today = todayISO();
  const place = placeFor(cal, it.place ?? cal.weekly?.place);
  const when = it.start === today ? 'Aujourd’hui' : capitalize(relativeDay(it.start, today));
  return (
    <SheetLayout title={it.title} onCancel={close} cancelLabel="Fermer">
      <div className="club-event">
        <div className="club-event-head">
          <DateBlock iso={it.start} accent={it.start === today} />
          <div className="grow">
            <div className="club-event-name">{capitalize(formatLongDay(it.start))}</div>
            {it.time && <div className="muted small tnum">{it.time.replace(/ – /g, '\u00a0–\u00a0')}</div>}
          </div>
        </div>
        <div className="tl-badges">
          <span className="badge first">{when}</span>
          {it.groups.length > 0 && <GroupsBadge groups={it.groups} names={cal.groupNames} />}
        </div>
        <div className="list">
          {place && <PlaceRow place={place} />}
          {it.groups.map((g) => (
            <GroupCalendarRow key={g} cal={cal} group={g} title={it.groups.length > 1 ? `Calendrier du groupe ${g}` : undefined} />
          ))}
        </div>
        <p className="section-foot">Horaires communiqués par le club. Un changement (congé, piscine fermée) s’affiche ici et dans le calendrier ajouté.</p>
      </div>
    </SheetLayout>
  );
}

export function openTraining(it: AgendaItem, cal: ClubCalendar) {
  overlay.sheet((close) => <TrainingSheet it={it} cal={cal} close={close} />);
}

function StageSheet({ st, cal, close }: { st: ClubStage; cal: ClubCalendar; close: () => void }) {
  const today = todayISO();
  const over = (st.end ?? st.start) < today;
  const ongoing = st.start <= today && !over;
  return (
    <SheetLayout title="Stage du club" onCancel={close} cancelLabel="Fermer">
      <div className="club-event">
        <div className="club-event-head">
          <DateBlock iso={st.start} accent={ongoing} />
          <div className="grow">
            <div className="club-event-name">{st.name}</div>
            <div className="muted small">{[formatRange(st.start, st.end), st.city].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <div className="tl-badges">
          <span className="badge first">{over ? 'Terminé' : ongoing ? 'En cours' : capitalize(relativeDay(st.start, today))}</span>
          {st.groups.length > 0 && <GroupsBadge groups={st.groups} names={cal.groupNames} />}
        </div>
        {st.note && (
          <p className="club-event-note">
            <Icon name="info" /> {frSpaces(st.note)}
          </p>
        )}
        <button className="btn ghost block" onClick={() => addStageToCalendar(st, cal)}>
          <Icon name="calendar" /> Ajouter à mon calendrier
        </button>
      </div>
    </SheetLayout>
  );
}

export function openStage(st: ClubStage, cal: ClubCalendar) {
  overlay.sheet((close) => <StageSheet st={st} cal={cal} close={close} />);
}
