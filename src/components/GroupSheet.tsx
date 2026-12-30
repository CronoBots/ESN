import type { Swimmer } from '../store/types';
import { useData } from '../store/store';
import { fullName, isActiveMember } from '../store/hooks';
import { ageCategory } from '../lib/ageCategory';
import { shownWeekly, weekdaysLabel, weeklyByGroup } from '../lib/clubCalendar';
import { sportAge, todayISO } from '../lib/dates';
import { compareFrBase } from '../lib/text';
import { navigate } from '../router';
import { FollowButton, groupName, isFollowed } from '../screens/Club';
import { useClubCalendar } from './ClubCalendar';
import { openGroupSchedule } from './ClubNews';
import { subscribeGroupCalendar } from './CalendarActions';
import { Icon } from './Icon';
import { Avatar, overlay, SheetLayout } from './ui';

/*
 * Groupe d'entraînement d'un nageur (fiche › « Groupe B · Emilie ») : entraîneur, horaires habituels du groupe et
 * nageurs du groupe (liste du club, ouverte avec la clé du club), chacun vers sa fiche.
 */

/** Par année de naissance, puis par nom. */
const byYearName = (a: Swimmer, b: Swimmer) =>
  (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || compareFrBase(`${a.lastName} ${a.firstName}`, `${b.lastName} ${b.firstName}`);

function GroupSheet({ group, from, close }: { group: string; from?: string; close: () => void }) {
  const data = useData();
  const cal = useClubCalendar();
  const name = groupName(data.settings.club?.groups ?? [], group) ?? `Groupe ${group}`;
  const coach = cal?.groupNames?.[group];
  const weekly = shownWeekly(cal, todayISO());
  const lines = weekly ? weeklyByGroup(weekly).find((b) => b.group === group)?.lines ?? [] : [];
  const members = data.swimmers.filter((s) => isActiveMember(s) && s.group === group).sort(byYearName);
  const open = (id: string) => {
    close();
    if (id !== from) navigate(`/swimmer/${id}`);
  };
  return (
    <SheetLayout title={name} onCancel={close} cancelLabel="Fermer">
      {coach && (
        <p className="muted group-sheet-coach">
          <Icon name="users" /> Entraîneur : <b>{coach}</b>
        </p>
      )}
      {lines.length > 0 && (
        <section className="group-sheet-block" aria-label="Entraînements habituels">
          <h3 className="group-sheet-h">Entraînements</h3>
          <ul className="club-weekly-lines group-sheet-lines">
            {lines.map((l) => (
              <li key={`${l.time ?? ''}-${l.place ?? ''}-${l.label ?? ''}`}>
                <span className="club-weekly-days">{weekdaysLabel(l.days)}</span>
                <span className="club-weekly-time tnum">
                  {[l.label, l.time?.replace(/ – /g, '\u00a0–\u00a0') ?? (l.label ? 'horaire à préciser' : null)].filter(Boolean).join(' · ')}
                </span>
                {l.place && <span className="club-weekly-place">{l.place}</span>}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="section-more group-sheet-more"
            onClick={() => {
              close();
              openGroupSchedule(group);
            }}
          >
            Pauses, rappels et autres groupes <Icon name="chevronRight" />
          </button>
          {cal && (
            <button type="button" className="section-more group-sheet-more" onClick={() => subscribeGroupCalendar(cal, group)}>
              <Icon name="calendar" /> Ajouter à mon calendrier <Icon name="chevronRight" />
            </button>
          )}
        </section>
      )}
      <section className="group-sheet-block" aria-label="Nageurs du groupe">
        <h3 className="group-sheet-h">
          Nageurs du groupe <span className="muted">· {members.length}</span>
        </h3>
        {members.length ? (
          <div className="card group-sheet-list">
            {members.map((sw) => {
              const sub = [sw.birthYear, ageCategory(sportAge(sw.birthYear), sw.gender)].filter(Boolean).join('\u00a0· ');
              return (
                <div key={sw.id} className={`row club-row${sw.id === from ? ' current' : ''}`}>
                  <button className="club-row-main" onClick={() => open(sw.id)}>
                    <Avatar swimmer={sw} size={38} />
                    <div className="row-body">
                      <div className="row-title" style={isFollowed(sw) ? { fontWeight: 600 } : undefined}>
                        {fullName(sw)}
                      </div>
                      <div className="row-sub">{sw.id === from ? `${sub}\u00a0· fiche ouverte` : sub}</div>
                    </div>
                  </button>
                  <FollowButton swimmer={sw} />
                </div>
              );
            })}
          </div>
        ) : (
          <p className="muted">Pas encore de nageur dans ce groupe sur la liste du club.</p>
        )}
      </section>
    </SheetLayout>
  );
}

/** Ouvre le groupe `group` ; `from` : nageur dont la fiche est ouverte (marqué dans la liste). */
export function openGroupSheet(group: string, from?: string) {
  overlay.sheet((close) => <GroupSheet group={group} from={from} close={close} />);
}
