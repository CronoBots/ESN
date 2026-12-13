import { useEffect, useMemo, useState } from 'react';
import { useData } from '../store/store';
import { hasClubMembers, swimsOf, useSelectedSwimmer, usePbFlags } from '../store/hooks';
import { Avatar, BrandLogo, Empty, NavBar, Section } from '../components/ui';
import { Icon } from '../components/Icon';
import { navigate } from '../router';
import { InstallBanner } from './Install';
import { SwimmerChips } from '../components/SwimmerChips';
import { openFollow, openFollowPicker } from './Club';
import { RefreshButton } from '../components/Refresh';
import { TimelineMeetCard, useTimeline } from '../components/MeetTimeline';
import { LevelGoals } from '../components/Levels';
import { QualifyingGoals, AllroundCard } from '../components/Qualifying';
import { ClubEventCard, useClubCalendar } from '../components/ClubCalendar';
import { useSyncStatus } from './autoResults';
import { awaitingMeets, findResultsNow } from './autoResults';
import { LiveBanner } from '../components/LiveBanner';
import { courseLabel, eventLabel } from '../lib/events';
import { formatDate, formatRange, meetBadge, seasonLabel, seasonOf, todayISO } from '../lib/dates';
import { swimmerSummary } from '../lib/stats';
import { upcomingClubEvents } from '../lib/clubCalendar';
import { formatTime } from '../lib/time';
import type { Swim, Swimmer } from '../store/types';

export function Home() {
  const data = useData();
  const swimmer = useSelectedSwimmer();
  const clubMode = hasClubMembers(data.swimmers);
  const noChild = clubMode && !data.swimmers.some((s) => s.relation === 'child' || s.favorite);

  if (noChild) {
    return (
      <>
        <NavBar title="Mon espace" brand={<BrandLogo height={88} />} action={<RefreshButton />} />
        <main className="page dashboard-page">
          <Empty
            icon="person"
            title="Commencez par choisir un nageur"
            text="Suivez vos enfants ou d’autres nageurs du club pour retrouver ici leurs compétitions, résultats et progrès."
            action={
              <div className="stack" style={{ width: '100%', maxWidth: 340 }}>
                <button className="btn block" onClick={() => openFollowPicker()}>
                  <Icon name="heart" /> Choisir les nageurs suivis
                </button>
                <button className="btn ghost block" onClick={() => navigate('/esn')}>
                  <Icon name="users" /> Découvrir les nageurs du club
                </button>
              </div>
            }
          />
          <LiveBanner />
        </main>
      </>
    );
  }

  if (!swimmer) {
    return (
      <>
        <NavBar title="Mon espace" brand={<BrandLogo height={88} />} action={<RefreshButton />} />
        <main className="page dashboard-page">
          <Empty
            icon="person"
            title="Aucun nageur suivi"
            text="Ajoutez un nageur pour afficher ses compétitions, ses résultats et sa progression."
            action={
              <button className="btn" onClick={() => openFollow()}>
                <Icon name="heart" /> Choisir dans la liste du club
              </button>
            }
          />
        </main>
      </>
    );
  }

  return <SwimmerDashboard swimmer={swimmer} />;
}

function SwimmerDashboard({ swimmer }: { swimmer: Swimmer }) {
  const data = useData();
  const pbFlags = usePbFlags();
  const mine = swimsOf(data.swims, swimmer.id);
  const timeline = useTimeline(swimmer);
  const sync = useSyncStatus();
  const today = todayISO();
  const season = seasonOf(today);
  const online = useOnline();
  const cal = useClubCalendar();

  const summary = useMemo(
    () => swimmerSummary(mine, swimmer, data.settings.includeTraining, pbFlags),
    [mine, swimmer, data.settings.includeTraining, pbFlags],
  );
  const nextMeet = useMemo(() => {
    const meetIds = new Set(mine.filter((s) => s.meetId).map((s) => s.meetId!));
    return data.meets
      .filter((m) => (m.endDate ?? m.startDate) >= today && meetIds.has(m.id))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  }, [data.meets, mine, today]);
  const entries = useMemo(
    () => (nextMeet ? mine.filter((s) => s.meetId === nextMeet.id).sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? '')) : []),
    [mine, nextMeet],
  );
  const clubNext = useMemo(
    () => (nextMeet || swimmer.former ? undefined : upcomingClubEvents(cal, data.meets, today)[0]),
    [cal, data.meets, nextMeet, swimmer.former, today],
  );
  const latestMeet = [...timeline].reverse().find((entry) => entry.startDate <= today);
  const best = summary.bestPoints;
  const lastCheck = data.settings.liveSync.lastCheck;
  const awaiting = useMemo(() => awaitingMeets(data, swimmer.id), [data.meets, data.swims, swimmer.id]);
  const checkedAt = lastCheck
    ? new Date(lastCheck).toLocaleString('fr-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <>
      <NavBar title="Mon espace" subtitle="Le suivi de vos nageurs, en un coup d’œil" wide crest action={<RefreshButton />} />
      <main className="page wide dashboard-page">
        <SwimmerChips swimmer={swimmer} onAdd={() => openFollow()} min={1} />

        <header className="dashboard-welcome">
          <div>
            <p className="dashboard-eyebrow">{seasonLabel(season)}</p>
            <h1>Bonjour, {swimmer.firstName}</h1>
            <p>Voici les repères utiles pour votre saison de natation.</p>
          </div>
          <button className="dashboard-profile-link" onClick={() => navigate(`/swimmer/${swimmer.id}`)}>
            <Avatar swimmer={swimmer} size={44} />
            <span>Profil complet</span>
            <Icon name="chevronRight" />
          </button>
        </header>

        <div className={`dashboard-sync${online ? '' : ' offline'}`} role="status" aria-live="polite">
          <span className="dashboard-sync-dot" aria-hidden="true" />
          <span>
            {sync
              ? 'Mise à jour des résultats en cours…'
              : online
                ? checkedAt ? `Résultats vérifiés le ${checkedAt}` : 'Vos données sont enregistrées sur cet appareil'
                : checkedAt ? `Hors connexion · dernière vérification le ${checkedAt}` : 'Hors connexion · vos données enregistrées restent disponibles'}
          </span>
          {online && !sync && <button onClick={() => navigate('/settings')}>État des données</button>}
        </div>
        <LiveBanner />

        <section className="dashboard-top-grid" aria-label="À suivre">
          <NextMeetCard swimmer={swimmer} meet={nextMeet} entries={entries} clubNext={clubNext} calendar={cal} today={today} />
          <section className="dashboard-stats" aria-label="Repères de la saison">
            <button className="dashboard-stat" onClick={() => navigate('/progress')}>
              <span className="dashboard-stat-icon"><Icon name="sparkles" /></span>
              <span className="dashboard-stat-label">Records cette saison</span>
              <b>{summary.pbsThisSeason}</b>
              <span className="dashboard-stat-note">records personnels</span>
            </button>
            <button className="dashboard-stat" onClick={() => navigate('/meets?vue=mine')}>
              <span className="dashboard-stat-icon"><Icon name="calendar" /></span>
              <span className="dashboard-stat-label">Compétitions</span>
              <b>{summary.meets}</b>
              <span className="dashboard-stat-note">avec résultats connus</span>
            </button>
            {best ? (
              <button className="dashboard-stat featured" onClick={() => navigate(`/event/${swimmer.id}/${best.swim.course}/${best.swim.distance}/${best.swim.stroke}`)}>
                <span className="dashboard-stat-icon"><Icon name="trophy" /></span>
                <span className="dashboard-stat-label">Meilleure performance</span>
                <b>{best.points}<small> pts</small></b>
                <span className="dashboard-stat-note">{eventLabel(best.swim.distance, best.swim.stroke)} · {courseLabel(best.swim.course)}</span>
              </button>
            ) : (
              <button className="dashboard-stat" onClick={() => navigate('/records?vue=mine')}>
                <span className="dashboard-stat-icon"><Icon name="trophy" /></span>
                <span className="dashboard-stat-label">Performances</span>
                <b>{summary.races}</b>
                <span className="dashboard-stat-note">courses enregistrées</span>
              </button>
            )}
          </section>
        </section>

        <InstallBanner />

        <div className="dashboard-columns">
          <div className="dashboard-main">
            {awaiting.length > 0 && (
              <Section title="Résultats en attente">
                <div className="list">
                  {awaiting.map(({ meet, entries }) => (
                    <button key={meet.id} className="row" onClick={() => navigate(`/meet/${meet.id}`)}>
                      <span className="row-icon"><Icon name="stopwatch" /></span>
                      <span className="row-body"><span className="row-title">{meet.name}</span><span className="row-sub">{formatRange(meet.startDate, meet.endDate)} · {entries} épreuve{entries === 1 ? '' : 's'}</span></span>
                      <Icon name="chevronRight" className="chev" />
                    </button>
                  ))}
                </div>
                <div className="section-foot">Les résultats s’ajouteront automatiquement dès leur publication.</div>
              </Section>
            )}
            {latestMeet ? (
              <Section title="Derniers résultats" action={<button className="section-link" onClick={() => navigate('/meets?vue=mine')}>Toutes les compétitions</button>}>
                <TimelineMeetCard entry={latestMeet} swimmer={swimmer} pbFlags={pbFlags} />
              </Section>
            ) : (
              <Section title="Vos résultats">
                <div className="dashboard-empty-card">
                  <div className="dashboard-empty-icon"><Icon name="chart" /></div>
                  <div><b>Les résultats apparaîtront ici</b><p>Ils se synchronisent automatiquement dès leur publication.</p></div>
                  <button className="section-link" onClick={() => findResultsNow(swimmer.firstName, swimmer.id)}>Rechercher</button>
                </div>
              </Section>
            )}

            {!swimmer.former && <LevelGoals swimmer={swimmer} swims={mine} />}
            {!swimmer.former && <QualifyingGoals swimmer={swimmer} swims={mine} />}
            {!swimmer.former && <AllroundCard swimmer={swimmer} swims={mine} />}
          </div>

          <aside className="dashboard-side" aria-label="Raccourcis et progression">
            <Section title="Accès rapide">
              <div className="dashboard-shortcuts">
                <DashboardLink icon="chart" title="Progression par nage" subtitle="Courbes et records personnels" onClick={() => navigate('/progress')} />
                <DashboardLink icon="trophy" title="Temps et classements" subtitle="Meilleurs temps, bassin et rang" onClick={() => navigate('/records?vue=mine')} />
                <DashboardLink icon="calendar" title="Séries et résultats en direct" subtitle="Programme et courses à venir" onClick={() => navigate('/meets?vue=mine')} />
                <DashboardLink icon="person" title="Profil et historique" subtitle="Palmarès, saisons et spécialités" onClick={() => navigate(`/swimmer/${swimmer.id}`)} />
              </div>
            </Section>

            {best && (
              <Section title="Course repère" action={<button className="section-link" onClick={() => navigate('/progress')}>Progression</button>}>
                <button className="dashboard-best" onClick={() => navigate(`/event/${swimmer.id}/${best.swim.course}/${best.swim.distance}/${best.swim.stroke}`)}>
                  <span className="dashboard-best-label">Meilleur score World Aquatics</span>
                  <b>{best.points}<small> pts</small></b>
                  <span>{eventLabel(best.swim.distance, best.swim.stroke)} · {courseLabel(best.swim.course)}</span>
                  <span className="dashboard-best-time">{formatTime(best.swim.timeCs!)} <span>· {formatDate(best.swim.date)}</span></span>
                </button>
              </Section>
            )}
          </aside>
        </div>
      </main>
    </>
  );
}

function NextMeetCard({
  swimmer,
  meet,
  entries,
  clubNext,
  calendar,
  today,
}: {
  swimmer: Swimmer;
  meet?: { id: string; name: string; startDate: string; endDate?: string; city?: string; course?: Swim['course'] };
  entries: Swim[];
  clubNext?: ReturnType<typeof upcomingClubEvents>[number];
  calendar: ReturnType<typeof useClubCalendar>;
  today: string;
}) {
  if (!meet && clubNext && calendar) {
    return (
      <div className="dashboard-meet-section"><Section title="Prochaine compétition du club"><ClubEventCard ev={clubNext} cal={calendar} /></Section></div>
    );
  }
  if (!meet) {
    return (
      <div className="dashboard-meet-section"><Section title="Prochaine compétition">
        <div className="dashboard-no-meet"><span className="dashboard-meet-icon"><Icon name="calendar" /></span><div><b>Aucune compétition au programme</b><p>Le calendrier du club et le programme des nageurs apparaîtront ici.</p></div><button className="btn small" onClick={() => navigate('/meets')}>Ouvrir le calendrier</button></div>
      </Section></div>
    );
  }

  const ongoing = meet.startDate <= today && (meet.endDate ?? meet.startDate) >= today;
  return (
    <div className="dashboard-meet-section"><Section title={ongoing ? 'Compétition en cours' : 'Prochaine compétition'}>
      <button className="dashboard-meet-card" onClick={() => navigate(`/meet/${meet.id}`)}>
        <div className="dashboard-meet-topline"><span>{ongoing ? 'EN DIRECT' : 'À VENIR'}</span><b>{meetBadge(meet.startDate, today)}</b></div>
        <h2>{meet.name}</h2>
        <p>{[formatRange(meet.startDate, meet.endDate), meet.city, meet.course ? courseLabel(meet.course) : null].filter(Boolean).join(' · ')}</p>
        <div className="dashboard-meet-foot">
          <span>{entries.length} épreuve{entries.length === 1 ? '' : 's'} au programme</span>
          <span className="dashboard-meet-cta">{ongoing ? 'Voir les résultats' : 'Voir le programme'} <Icon name="chevronRight" /></span>
        </div>
      </button>
      {entries.length > 0 && (
        <div className="dashboard-entry-list" aria-label={`Épreuves de ${swimmer.firstName}`}>
          {entries.slice(0, 4).map((entry) => (
            <button key={entry.id} onClick={() => navigate(`/event/${swimmer.id}/${entry.course}/${entry.distance}/${entry.stroke}`)}>
              <span className="dashboard-entry-time">{entry.startTime || '—'}</span>
              <span>{eventLabel(entry.distance, entry.stroke)}</span>
              {entry.timeCs != null && <b>{formatTime(entry.timeCs)}</b>}
              <Icon name="chevronRight" />
            </button>
          ))}
          {entries.length > 4 && <button className="dashboard-entry-more" onClick={() => navigate(`/meet/${meet.id}`)}>Afficher les {entries.length - 4} autres épreuves</button>}
        </div>
      )}
    </Section></div>
  );
}

function DashboardLink({ icon, title, subtitle, onClick }: { icon: 'chart' | 'trophy' | 'calendar' | 'person'; title: string; subtitle: string; onClick: () => void }) {
  return (
    <button className="dashboard-shortcut" onClick={onClick}>
      <span className="dashboard-shortcut-icon"><Icon name={icon} /></span>
      <span><b>{title}</b><small>{subtitle}</small></span>
      <Icon name="chevronRight" />
    </button>
  );
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
