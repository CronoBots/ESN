import { useEffect, useMemo, useState } from 'react';
import { actions, useData } from '../store/store';
import { hasClubMembers, mySwimmers, swimsOf, usePbFlags } from '../store/hooks';
import { Avatar, BrandLogo, Empty, NavBar, Section } from '../components/ui';
import { Icon } from '../components/Icon';
import { navigate } from '../router';
import { InstallBanner } from './Install';
import { openFollow, openFollowPicker } from './Club';
import { RefreshButton } from '../components/Refresh';
import { DateBlock } from '../components/MeetTimeline';
import { LevelChip, LevelGoals } from '../components/Levels';
import { QualifyingGoals, AllroundCard } from '../components/Qualifying';
import { ClubEventCard, useClubCalendar } from '../components/ClubCalendar';
import { useSyncStatus, awaitingMeets, findResultsNow } from './autoResults';
import { LiveBanner } from '../components/LiveBanner';
import { courseLabel, eventLabel } from '../lib/events';
import { formatRange, meetBadge, seasonLabel, seasonOf, todayISO } from '../lib/dates';
import { LEVELS, levelStatus, officialLevelBests } from '../lib/levels';
import { meetTimeline, swimmerSummary, type TimelineEntry } from '../lib/stats';
import { upcomingClubEvents } from '../lib/clubCalendar';
import { formatTime } from '../lib/time';
import type { Meet, Swim, Swimmer } from '../store/types';

interface OverviewMember {
  swimmer: Swimmer;
  swims: Swim[];
  races: number;
  personalBests: number;
  bestPoints: { swim: Swim; points: number } | null;
  nextMeet?: Meet;
  nextEntries: Swim[];
  latest?: TimelineEntry;
  awaiting: ReturnType<typeof awaitingMeets>;
}

interface AgendaMeet {
  meet: Meet;
  members: { swimmer: Swimmer; entries: Swim[] }[];
}

export function Home() {
  const data = useData();
  const swimmers = mySwimmers(data.swimmers);
  const clubMode = hasClubMembers(data.swimmers);
  const noChild = clubMode && !data.swimmers.some((s) => s.relation === 'child' || s.favorite);

  if (noChild || swimmers.length === 0) {
    return (
      <>
        <NavBar title="Tableau de bord" brand={<BrandLogo height={88} />} action={<RefreshButton />} />
        <main className="page dashboard-page">
          <Empty
            icon="person"
            title="Aucun nageur à afficher"
            text="Choisissez les nageurs à suivre pour réunir ici leurs compétitions, résultats et progression."
            action={
              <div className="stack" style={{ width: '100%', maxWidth: 340 }}>
                <button className="btn block" onClick={() => (clubMode ? openFollowPicker() : openFollow())}>
                  <Icon name="heart" /> Choisir les nageurs suivis
                </button>
                {clubMode && <button className="btn ghost block" onClick={() => navigate('/esn')}><Icon name="users" /> Découvrir les nageurs du club</button>}
              </div>
            }
          />
          <LiveBanner />
        </main>
      </>
    );
  }

  return <FamilyDashboard swimmers={swimmers} clubMode={clubMode} />;
}

function FamilyDashboard({ swimmers, clubMode }: { swimmers: Swimmer[]; clubMode: boolean }) {
  const data = useData();
  const pbFlags = usePbFlags();
  const sync = useSyncStatus();
  const online = useOnline();
  const today = todayISO();
  const season = seasonOf(today);
  const calendar = useClubCalendar();
  const members = useMemo<OverviewMember[]>(() => swimmers.map((swimmer) => {
    const swims = swimsOf(data.swims, swimmer.id);
    const summary = swimmerSummary(swims, swimmer, data.settings.includeTraining, pbFlags);
    const timeline = meetTimeline(swims, data.meets, swimmer, pbFlags);
    const meetIds = new Set(swims.filter((s) => s.context === 'competition' && s.meetId).map((s) => s.meetId!));
    const nextMeet = data.meets
      .filter((meet) => (meet.endDate ?? meet.startDate) >= today && meetIds.has(meet.id))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    const nextEntries = nextMeet
      ? swims.filter((swim) => swim.context === 'competition' && swim.meetId === nextMeet.id)
        .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''))
      : [];
    return {
      swimmer,
      swims,
      races: summary.races,
      personalBests: summary.pbsThisSeason,
      bestPoints: summary.bestPoints,
      nextMeet,
      nextEntries,
      latest: [...timeline].reverse().find((entry) => entry.startDate <= today),
      awaiting: awaitingMeets(data, swimmer.id),
    };
  }), [swimmers, data.swims, data.meets, data.settings.includeTraining, pbFlags, today]);

  const agenda = useMemo<AgendaMeet[]>(() => {
    const byId = new Map<string, AgendaMeet>();
    for (const member of members) {
      const entriesByMeet = new Map<string, Swim[]>();
      for (const swim of member.swims) {
        if (swim.context !== 'competition' || !swim.meetId) continue;
        const entries = entriesByMeet.get(swim.meetId) ?? [];
        entries.push(swim);
        entriesByMeet.set(swim.meetId, entries);
      }
      for (const [meetId, entries] of entriesByMeet) {
        const meet = data.meets.find((candidate) => candidate.id === meetId);
        if (!meet || (meet.endDate ?? meet.startDate) < today) continue;
        const current = byId.get(meet.id) ?? { meet, members: [] };
        current.members.push({ swimmer: member.swimmer, entries });
        byId.set(meet.id, current);
      }
    }
    return [...byId.values()].sort((a, b) => a.meet.startDate.localeCompare(b.meet.startDate));
  }, [members, data.meets, today]);

  const recent = members
    .filter((member): member is OverviewMember & { latest: TimelineEntry } => !!member.latest)
    .sort((a, b) => b.latest.startDate.localeCompare(a.latest.startDate));
  const totalPBs = members.reduce((sum, member) => sum + member.personalBests, 0);
  const totalUpcomingMeets = agenda.length;
  const clubNext = useMemo(() => upcomingClubEvents(calendar, data.meets, today)[0], [calendar, data.meets, today]);
  const lastCheck = data.settings.liveSync.lastCheck;
  const checkedAt = lastCheck
    ? new Date(lastCheck).toLocaleString('fr-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <>
      <NavBar title="Tableau de bord" subtitle="Compétitions et progression des nageurs suivis" wide crest action={<RefreshButton />} />
      <main className="page wide dashboard-page">
        <header className="dashboard-welcome">
          <div>
            <p className="dashboard-eyebrow">{seasonLabel(season)}</p>
            <h1>Vue d’ensemble</h1>
            <p>{members.length} nageur{members.length === 1 ? '' : 's'} suivi{members.length === 1 ? '' : 's'} · agenda, résultats et repères sportifs</p>
          </div>
          <button className="dashboard-add-swimmer" onClick={() => (clubMode ? openFollowPicker() : openFollow())}>
            <Icon name="plus" /> Ajouter un nageur
          </button>
        </header>

        <div className={`dashboard-sync${online ? '' : ' offline'}`} role="status" aria-live="polite">
          <span className="dashboard-sync-dot" aria-hidden="true" />
          <span>
            {sync
              ? 'Mise à jour des résultats en cours…'
              : online
                ? checkedAt ? `Résultats vérifiés le ${checkedAt}` : 'Données enregistrées sur cet appareil'
                : checkedAt ? `Hors connexion · dernière vérification le ${checkedAt}` : 'Hors connexion · les données enregistrées restent disponibles'}
          </span>
          {online && !sync && <button onClick={() => navigate('/settings')}>État des données</button>}
        </div>
        <LiveBanner />

        <section className="dashboard-overview-stats" aria-label="Synthèse de la saison">
          <OverviewStat icon="users" label="Nageurs suivis" value={members.length} note="dans cet espace" />
          <OverviewStat icon="calendar" label="À venir" value={totalUpcomingMeets} note="compétition(s) au programme" onClick={() => openFor(members[0].swimmer.id, '/meets?vue=mine')} />
          <OverviewStat icon="sparkles" label="Records personnels" value={totalPBs} note="améliorations cette saison" onClick={() => openFor(members[0].swimmer.id, '/progress')} />
        </section>

        <InstallBanner />

        <div className="dashboard-family-grid">
          <div className="dashboard-family-main">
            <Section title="Nageurs suivis" caption="Un aperçu individuel, avec accès aux détails de chaque nageur.">
              <div className="dashboard-members">
                {members.map((member) => <MemberCard key={member.swimmer.id} member={member} today={today} />)}
              </div>
            </Section>

            <Section title="Prochaines compétitions" action={<button className="section-link" onClick={() => navigate('/meets?vue=mine')}>Tout le calendrier</button>}>
              {agenda.length > 0 ? (
                <div className="dashboard-agenda">
                  {agenda.map((item) => <AgendaCard key={item.meet.id} item={item} today={today} />)}
                </div>
              ) : clubNext && calendar ? (
                <ClubEventCard ev={clubNext} cal={calendar} />
              ) : (
                <div className="dashboard-empty-card"><div className="dashboard-empty-icon"><Icon name="calendar" /></div><div><b>Aucune compétition annoncée</b><p>Le calendrier du club et les prochains programmes apparaîtront ici.</p></div></div>
              )}
            </Section>

            <Section title="Derniers résultats" action={<button className="section-link" onClick={() => navigate('/meets?vue=mine')}>Toutes les compétitions</button>}>
              {recent.length > 0 ? (
                <div className="dashboard-recent-list">
                  {recent.slice(0, 5).map((member) => <RecentResult key={`${member.swimmer.id}-${member.latest.key}`} member={member} />)}
                </div>
              ) : (
                <div className="dashboard-empty-card"><div className="dashboard-empty-icon"><Icon name="chart" /></div><div><b>Les résultats apparaîtront ici</b><p>La synchronisation les ajoute dès leur publication.</p></div></div>
              )}
            </Section>

            {members.filter((member) => !member.swimmer.former).map((member) => (
              <div key={`goals-${member.swimmer.id}`} className="dashboard-athlete-goals">
                <h2 className="dashboard-goals-heading">Objectifs · {member.swimmer.firstName} {member.swimmer.lastName}</h2>
                <LevelGoals swimmer={member.swimmer} swims={member.swims} />
                <QualifyingGoals swimmer={member.swimmer} swims={member.swims} />
                <AllroundCard swimmer={member.swimmer} swims={member.swims} />
              </div>
            ))}
          </div>

          <aside className="dashboard-family-side" aria-label="Outils de suivi">
            <Section title="Outils de suivi">
              <div className="dashboard-shortcuts">
                <DashboardLink icon="chart" title="Progression" subtitle="Courbes et records personnels" onClick={() => openFor(members[0].swimmer.id, '/progress')} />
                <DashboardLink icon="trophy" title="Temps et classements" subtitle="Meilleurs temps, bassin et rang" onClick={() => openFor(members[0].swimmer.id, '/records?vue=mine')} />
                <DashboardLink icon="calendar" title="Compétitions" subtitle="Programmes et résultats en direct" onClick={() => navigate('/meets?vue=mine')} />
                <DashboardLink icon="users" title="Espace du club" subtitle="Effectifs et actualités ESN" onClick={() => navigate('/esn')} />
              </div>
              {members.length > 1 && <p className="section-foot">Les vues de progression et de classement s’ouvrent sur le nageur sélectionné dans la fiche.</p>}
            </Section>
            {members.some((member) => member.awaiting.length > 0) && (
              <Section title="Résultats en attente">
                <div className="dashboard-waiting-list">
                  {members.flatMap((member) => member.awaiting.map(({ meet, entries }) => (
                    <button key={`${member.swimmer.id}-${meet.id}`} onClick={() => navigate(`/meet/${meet.id}`)}>
                      <span className="dashboard-waiting-icon"><Icon name="stopwatch" /></span>
                      <span><b>{member.swimmer.firstName} · {meet.name}</b><small>{entries} épreuve{entries === 1 ? '' : 's'} · résultats à venir</small></span>
                      <Icon name="chevronRight" />
                    </button>
                  )))}
                </div>
              </Section>
            )}
          </aside>
        </div>
      </main>
    </>
  );
}

function MemberCard({ member, today }: { member: OverviewMember; today: string }) {
  const { swimmer, swims, nextMeet, nextEntries, latest } = member;
  const open = (path: string) => {
    actions.selectSwimmer(swimmer.id);
    navigate(path);
  };
  const officialBests = officialLevelBests(swims, swimmer.id, Number(today.slice(0, 4)));
  const reached = useMemo(() => {
    const counts = Object.fromEntries(LEVELS.map((level) => [level, 0])) as Record<(typeof LEVELS)[number], number>;
    for (const best of officialBests.values()) {
      const status = levelStatus(swimmer, best.course, best.distance, best.stroke, Number(today.slice(0, 4)), best.timeCs);
      if (status?.reached) counts[status.reached]++;
    }
    return counts;
  }, [swimmer, officialBests, today]);
  const totalLevels = LEVELS.reduce((n, level) => n + reached[level], 0);
  const best = member.bestPoints;

  return (
    <article className="dashboard-member-card">
      <header className="dashboard-member-head">
        <Avatar swimmer={swimmer} size={48} />
        <div className="dashboard-member-name"><h3>{swimmer.firstName} {swimmer.lastName}</h3><span>{swimmer.former ? 'Ancien membre' : swimmer.group ? `Groupe ${swimmer.group}` : 'Nageur suivi'}</span></div>
        <button className="dashboard-member-profile" aria-label={`Ouvrir la fiche de ${swimmer.firstName}`} onClick={() => open(`/swimmer/${swimmer.id}`)}><Icon name="chevronRight" /></button>
      </header>

      <div className="dashboard-member-metrics">
        <button onClick={() => open('/progress')}><b>{member.personalBests}</b><span>records cette saison</span></button>
        <button onClick={() => open('/meets?vue=mine')}><b>{member.races}</b><span>courses enregistrées</span></button>
        <button onClick={() => open('/levels')}><b>{totalLevels}</b><span>niveaux FFBN atteints</span></button>
      </div>

      {nextMeet ? (
        <button className="dashboard-member-next" onClick={() => open(`/meet/${nextMeet.id}`)}>
          <span className="dashboard-member-next-icon"><Icon name="calendar" /></span>
          <span><small>{nextMeet.startDate <= today ? 'En compétition' : 'Prochaine compétition'}</small><b>{nextMeet.name}</b><span>{formatRange(nextMeet.startDate, nextMeet.endDate)} · {nextEntries.length} épreuve{nextEntries.length === 1 ? '' : 's'}</span></span>
          <Icon name="chevronRight" />
        </button>
      ) : latest ? (
        <button className="dashboard-member-next" onClick={() => open(latest.meet ? `/meet/${latest.meet.id}` : '/meets?vue=mine')}>
          <span className="dashboard-member-next-icon"><Icon name="chart" /></span>
          <span><small>Dernière compétition</small><b>{latest.name}</b><span>{formatRange(latest.startDate, latest.endDate)} · {latest.pbs} record{latest.pbs === 1 ? '' : 's'} perso</span></span>
          <Icon name="chevronRight" />
        </button>
      ) : (
        <div className="dashboard-member-next empty"><span className="dashboard-member-next-icon"><Icon name="chart" /></span><span><small>Aucun résultat disponible</small><b>Les résultats s’ajouteront automatiquement.</b></span><button className="section-link" onClick={() => findResultsNow(swimmer.firstName, swimmer.id)}>Rechercher</button></div>
      )}

      {best && <button className="dashboard-member-best" onClick={() => open(`/event/${swimmer.id}/${best.swim.course}/${best.swim.distance}/${best.swim.stroke}`)}><span>Meilleur score</span><b>{best.points} pts</b><span>{eventLabel(best.swim.distance, best.swim.stroke)} · {courseLabel(best.swim.course)} · {formatTime(best.swim.timeCs!)}</span></button>}
      {totalLevels > 0 && <div className="dashboard-member-badges">{[...LEVELS].reverse().filter((level) => reached[level] > 0).map((level) => <span key={level}><LevelChip level={level} /> {reached[level]}</span>)}</div>}
    </article>
  );
}

function AgendaCard({ item, today }: { item: AgendaMeet; today: string }) {
  const open = () => navigate(`/meet/${item.meet.id}`);
  const entries = item.members.reduce((n, member) => n + member.entries.length, 0);
  const ongoing = item.meet.startDate <= today && (item.meet.endDate ?? item.meet.startDate) >= today;
  return (
    <button className="dashboard-agenda-card" onClick={open}>
      <DateBlock iso={item.meet.startDate} accent={ongoing} />
      <span className="dashboard-agenda-body"><b>{item.meet.name}</b><small>{[item.meet.city, item.meet.course ? courseLabel(item.meet.course) : null].filter(Boolean).join(' · ')}</small><span>{item.members.map((member) => member.swimmer.firstName).join(', ')} · {entries} épreuve{entries === 1 ? '' : 's'}</span></span>
      <span className="badge first">{ongoing ? 'En cours' : meetBadge(item.meet.startDate, today)}</span>
      <Icon name="chevronRight" className="chev" />
    </button>
  );
}

function RecentResult({ member }: { member: OverviewMember & { latest: TimelineEntry } }) {
  const open = () => {
    actions.selectSwimmer(member.swimmer.id);
    navigate(member.latest.meet ? `/meet/${member.latest.meet.id}` : '/meets?vue=mine');
  };
  return (
    <button className="dashboard-recent-row" onClick={open}>
      <Avatar swimmer={member.swimmer} size={38} />
      <span><b>{member.swimmer.firstName} · {member.latest.name}</b><small>{formatRange(member.latest.startDate, member.latest.endDate)} · {member.latest.swims.length} courses</small></span>
      <span className="dashboard-recent-pbs">{member.latest.pbs > 0 ? `${member.latest.pbs} PB` : 'Résultats'}</span>
      <Icon name="chevronRight" />
    </button>
  );
}

function OverviewStat({ icon, label, value, note, onClick }: { icon: 'users' | 'calendar' | 'sparkles'; label: string; value: number; note: string; onClick?: () => void }) {
  const content = <><span className="dashboard-stat-icon"><Icon name={icon} /></span><span className="dashboard-stat-label">{label}</span><b>{value}</b><span className="dashboard-stat-note">{note}</span></>;
  return onClick ? <button className="dashboard-stat" onClick={onClick}>{content}</button> : <div className="dashboard-stat">{content}</div>;
}

function DashboardLink({ icon, title, subtitle, onClick }: { icon: 'chart' | 'trophy' | 'calendar' | 'users'; title: string; subtitle: string; onClick: () => void }) {
  return <button className="dashboard-shortcut" onClick={onClick}><span className="dashboard-shortcut-icon"><Icon name={icon} /></span><span><b>{title}</b><small>{subtitle}</small></span><Icon name="chevronRight" /></button>;
}

function openFor(swimmerId: string, path: string) {
  actions.selectSwimmer(swimmerId);
  navigate(path);
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}
