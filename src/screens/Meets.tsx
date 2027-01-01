import { Fragment, useEffect, useMemo, useState } from 'react';
import { useData } from '../store/store';
import { fullName, mySwimmers, sortSwimmers, swimsOf, usePbFlags, useSelectedSwimmer } from '../store/hooks';
import { PbDelta, PlaceLabel, Avatar, Empty, NavBar, Row, Section, Segmented, StrokeTag } from '../components/ui';
import { Icon } from '../components/Icon';
import { sessionsNote } from '../lib/sessions';
import { CLUB } from '../club';
import { navigate } from '../router';
import { addDays, todayISO, ongoingBadge, formatDate, formatRange, swimDate, swimLongDay, swimDayKey, relativeDay, seasonOf, seasonLabel } from '../lib/dates';
import { eventLabel, courseLabel, ROUND_LABEL, STATUS_SHORT } from '../lib/events';
import { formatDelta, formatTime } from '../lib/time';
import { chronoCompare, clubMeets, countsForRecords, isValidResult, type TimelineEntry } from '../lib/stats';
import { clubChanges, type ClubChange } from '../lib/profile';
import { ClubChangeLine, changeStartingAt } from '../components/ClubChange';
import { buildMeetCalendar, downloadFile, slug } from '../lib/ics';
import type { Meet, Swim, Swimmer } from '../store/types';
import { overlay } from '../components/ui';
import { DateBlock, TimelineMeetCard, useTimeline } from '../components/MeetTimeline';
import { ScopeSwitch, SwimmerChips, useScope } from '../components/SwimmerChips';
import { firstGroups, useProgressive } from '../components/progressive';
import { findResultsNow, useSyncStatus } from './autoResults';
import { capitalize, deName } from '../lib/text';
import { ClubEventPractical, ClubEventRow, GroupsBadge, useClubCalendar } from '../components/ClubCalendar';
import { liveSections, MeetOverviewSections, MeetProgram, useMeetLive } from '../components/MeetOverview';
import { ClubMeetRecap, ClubMeetSwimmers, FollowedMeetResults } from '../components/MeetRecap';
import { meetSummaries } from '../lib/meetRecap';
import { clubEventFor, clubEventOf, hasPractical, placeFor, publishedMeet, upcomingClubEvents, type ClubEvent } from '../lib/clubCalendar';
import { PlaceRow } from '../components/CalendarActions';
import { entryTargets } from '../lib/entryTargets';
import { memoLast } from '../lib/memo';
import { disqualificationReason } from '../lib/swimNotes';
import { useQualifying } from '../components/Qualifying';
import { DeskColumns, useWide, byPointer } from '../components/Desk';
import type { Championship } from '../lib/qualifying';
import { HeadActions } from '../components/HeadActions';
import { RefreshButton } from '../components/Refresh';
import { Agenda } from '../components/Agenda';
import { ClubRecordsHub } from '../components/ClubRecordsHub';
import { ClubWeekendCard } from './ClubWeekend';
import { InfoNote } from '../components/InfoNote';
import { openClubSection } from '../components/HeadActions';


type Order = 'recent' | 'chrono';
const ORDER_KEY = 'nageo.meetsOrder';
function readOrder(): Order {
  try {
    return localStorage.getItem(ORDER_KEY) === 'chrono' ? 'chrono' : 'recent';
  } catch {
    return 'recent';
  }
}

// Nouvelle clé avec l'onglet Résultats : chacun repart du réglage par défaut (ses nageurs s'il en suit)
const MEETS_VIEW = 'esn-resultats-vue';

/** Bilan de chaque compétition du club, gardé d'une ouverture de l'onglet à l'autre (mêmes données). */
const summariesOf = memoLast(meetSummaries);

/** Championnat d'un temps à viser : « Belgique 11-14 ans · bassin 50 m » (le bassin, pas une distance). */
const targetShort = (c: Championship) => `${c.name.replace(/^Championnats de /, '')} · bassin\u00a0${courseLabel(c.course)}`;

/** État lisible du suivi automatique et accès à une actualisation manuelle sur une compétition active. */
function CompetitionSyncStatus() {
  const data = useData();
  const progress = useSyncStatus();
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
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
  const last = data.settings.liveSync.lastCheck;
  const checkedAt = last ? new Date(last).toLocaleString('fr-BE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null;
  const label = !online
    ? `Hors connexion${checkedAt ? ` · données vérifiées le ${checkedAt}` : ''}`
    : progress
      ? `Recherche des résultats en cours${progress.total ? ` · ${progress.done}/${progress.total} compétitions` : '…'}`
      : checkedAt
        ? `Dernière recherche de résultats · ${checkedAt}`
        : 'Suivi automatique des résultats activé';
  return (
    <div className={`meet-sync-status${online ? '' : ' offline'}`}>
      {/* Lecteurs d'écran : seule la perte de connexion est annoncée, pas chaque étape de la recherche */}
      <span className="sr-only" role="status">
        {online ? '' : 'Hors connexion'}
      </span>
      <span className="live-dot" aria-hidden="true" />
      <span>{label}</span>
      <span className="meet-sync-hint">Actualiser relance aussi la recherche des résultats.</span>
    </div>
  );
}

/**
 * Listes communes à l'Agenda et aux Résultats : compétitions du club ou du nageur choisi, en cours et à venir
 * (programme publié ou seulement annoncée par le calendrier du club).
 */
function useMeetLists(clubView: boolean) {
  const data = useData();
  const swimmer = useSelectedSwimmer();
  const today = todayISO();

  const entriesByMeet = useMemo(() => {
    const map = new Map<string, number>();
    if (swimmer)
      for (const s of swimsOf(data.swims, swimmer.id)) if (s.meetId) map.set(s.meetId, (map.get(s.meetId) ?? 0) + 1);
    return map;
  }, [data.swims, swimmer]);

  // Nageurs de l'ESN engagés à chaque compétition (vue du club)
  const engagedByMeet = useMemo(() => {
    const members = new Set(data.swimmers.filter((s) => s.member && !s.former).map((s) => s.id));
    const sets = new Map<string, Set<string>>();
    for (const s of data.swims)
      if (s.meetId && members.has(s.swimmerId) && !s.otherClub) sets.set(s.meetId, (sets.get(s.meetId) ?? new Set()).add(s.swimmerId));
    return new Map([...sets].map(([id, set]) => [id, set.size]));
  }, [data.swims, data.swimmers]);

  // Compétitions où au moins un membre actuel de l'ESN a nagé ou est inscrit. Celles des seuls anciens
  // membres (souvent déjà dans un autre club) restent sur leur fiche, pas dans ces listes.
  const clubMeetIds = useMemo(() => clubMeets(data.swims, data.swimmers), [data.swims, data.swimmers]);

  // Vue « Mes nageurs » : seulement ce qui concerne le nageur choisi. Une compétition publiée (inscriptions du
  // club, programme de l'organisateur) où il n'est pas engagé n'est pas la sienne, même si le club y va.
  const mine = !clubView && swimmer ? swimmer : null;
  const upcoming = data.meets
    .filter((m) => (m.endDate ?? m.startDate) >= today && (mine ? (entriesByMeet.get(m.id) ?? 0) > 0 : clubMeetIds.has(m.id)))
    .sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  // Calendrier du club : les compétitions annoncées, avant que l'organisateur publie le programme ; pour un
  // nageur, celles de son groupe (calendrier du club : membres actuels seulement)
  const cal = useClubCalendar();
  const calEvents = useMemo(
    () => upcomingClubEvents(cal, data.meets, today).filter((ev) => !mine || clubEventFor(ev, mine)),
    [cal, data.meets, today, mine],
  );
  const comingUp: ({ meet: Meet } | { ev: ClubEvent })[] = [...upcoming.map((meet) => ({ meet })), ...calEvents.map((ev) => ({ ev }))].sort((a, b) =>
    ('meet' in a ? a.meet.startDate : a.ev.start) < ('meet' in b ? b.meet.startDate : b.ev.start) ? -1 : 1,
  );
  // En cours (premier jour passé, dernier pas encore) : à part, au-dessus des compétitions à venir
  const startOf = (x: (typeof comingUp)[number]) => ('meet' in x ? x.meet.startDate : x.ev.start);
  const now = comingUp.filter((x) => startOf(x) <= today);
  const later = comingUp.filter((x) => startOf(x) > today);

  const meetRow = ({ meet: m }: { meet: Meet }) => {
    const ongoing = m.startDate <= today;
    const n = entriesByMeet.get(m.id) ?? 0;
    const planned = cal?.events.find((e) => publishedMeet(e, [m]));
    return (
      <button key={m.id} className="row" onClick={() => navigate(`/meet/${m.id}`)}>
        <DateBlock iso={m.startDate} accent={ongoing} />
        <div className="row-body">
          <div className="row-title">{m.name}</div>
          <div className="row-sub">{[formatRange(m.startDate, m.endDate), m.city, courseLabel(m.course)].filter(Boolean).join('\u00a0· ')}</div>
          <div className="tl-badges">
            <span className="badge first">{ongoing ? ongoingBadge(m.startDate, m.endDate, today) : capitalize(relativeDay(m.startDate))}</span>
            {!mine
              ? (engagedByMeet.get(m.id) ?? 0) > 0 && (
                  <span className="badge">
                    {engagedByMeet.get(m.id)} nageur{(engagedByMeet.get(m.id) ?? 0) > 1 ? 's' : ''} de l’ESN
                  </span>
                )
              : n > 0 && (
                  <span className="badge">
                    {n} épreuve{n > 1 ? 's' : ''} au programme
                  </span>
                )}
            {planned && planned.groups.length > 0 && <GroupsBadge groups={planned.groups} names={cal!.groupNames} />}
          </div>
        </div>
        <Icon name="chevronRight" className="chev" />
      </button>
    );
  };
  const itemRow = (x: (typeof comingUp)[number]) => ('ev' in x ? <ClubEventRow key={`cal-${x.ev.start}-${x.ev.city}`} ev={x.ev} cal={cal!} /> : meetRow(x));

  return { data, swimmer, today, mine, cal, calEvents, upcoming, now, later, itemRow, entriesByMeet, clubMeetIds };
}

/** Vue de l'Agenda : nouvelle préférence, « Mes nageurs » par défaut (le calendrier de son groupe). */
const AGENDA_VIEW = 'esn-agenda-scope';

/**
 * Onglet Agenda : tout ce qui est daté, au même endroit. Compétition en cours, calendrier (semaine, mois, saison)
 * avec les entraînements du groupe, les compétitions et les stages, puis les compétitions à venir.
 */
export function AgendaScreen() {
  const wide = useWide();
  const selected = useSelectedSwimmer();
  const [view, setView] = useScope(AGENDA_VIEW, 'mine');
  const clubView = view === 'club' || !selected;
  const { data, swimmer, mine, cal, calEvents, now, later, itemRow, entriesByMeet, clubMeetIds } = useMeetLists(clubView);
  // Les 5 prochaines ; la suite de la saison d'un toucher
  const [allLater, setAllLater] = useState(false);
  // Calendrier semaine / mois / saison : les mêmes compétitions que les listes, passées comprises
  const agendaMeets = useMemo(
    () => data.meets.filter((m) => (mine ? (entriesByMeet.get(m.id) ?? 0) > 0 : clubMeetIds.has(m.id))),
    [data.meets, mine, entriesByMeet, clubMeetIds],
  );
  return (
    <>
      <NavBar title="Agenda" subtitle="Entraînements, compétitions et stages" wide={wide} action={<HeadActions />} />
      <div className={`page${wide ? ' wide' : ''}`}>
        {selected && <ScopeSwitch value={clubView ? 'club' : 'mine'} onChange={setView} ariaLabel="Agenda affiché" />}
        {swimmer && !clubView && <SwimmerChips swimmer={swimmer} />}

        {now.length > 0 && (
          <Section title="En cours">
            <div className="list desk-rows">{now.map(itemRow)}</div>
          </Section>
        )}
        <Agenda cal={cal} meets={agendaMeets} events={calEvents} swimmer={mine} />
        <Section title="Compétitions à venir">
          {later.length > 0 ? (
            <>
              <div className="list desk-rows">{(allLater ? later : later.slice(0, 5)).map(itemRow)}</div>
              {later.length > 5 && (
                <button className="section-more" onClick={() => setAllLater(!allLater)} aria-expanded={allLater}>
                  {allLater ? 'Réduire la liste' : `Voir les ${later.length} compétitions à venir`}
                </button>
              )}
            </>
          ) : (
            <div className="section-foot" style={{ marginTop: 0 }}>
              {mine
                ? `Aucune ${now.length ? 'autre ' : ''}compétition au programme ${deName(mine.firstName)} pour le moment. Celles du club sont dans « Tout le club ».`
                : `Aucune ${now.length ? 'autre ' : ''}compétition annoncée pour le moment : elle s’affichera ici dès que le club l’annonce ou qu’un nageur y est inscrit.`}
            </div>
          )}
          {cal && later.some((x) => 'ev' in x) && (
            <InfoNote label="D’où viennent ces dates ?">
              Annoncées par le calendrier du club (version du {formatDate(cal.version)}, jusqu’au {formatDate(cal.until)}). Le programme de chaque
              nageur s’affiche dès que le club publie ses inscriptions, puis se précise (heure, série, couloir) avec les listes de départ de
              l’organisateur.
            </InfoNote>
          )}
        </Section>
        <Section>
          <div className="list">
            <Row icon="pool" iconBg="var(--brand-green)" title="Horaires habituels des groupes" sub="Jours, heures et entraîneurs : onglet Club" chevron onClick={() => openClubSection('horaires')} />
          </div>
          <BelgianCalendarLink />
        </Section>
      </div>
    </>
  );
}

/**
 * Onglet Résultats : ce qui s'est passé. Compétition en cours, compétitions passées (bilan du club par saison, ou
 * parcours du nageur choisi), puis les records et classements du club.
 */
export function ResultsScreen() {
  const wide = useWide();
  const selected = useSelectedSwimmer();
  // Deux espaces : celles de mes nageurs (par défaut quand on en suit), ou toutes celles du club (bilan de l'ESN)
  const follows = mySwimmers(useData().swimmers).length > 0;
  const [view, setView] = useScope(MEETS_VIEW, follows ? 'mine' : 'club');
  const clubView = view === 'club' || !selected;
  const { swimmer, now, itemRow, clubMeetIds } = useMeetLists(clubView);
  return (
    <>
      <NavBar title="Résultats" subtitle="Compétitions, records et classements" wide={wide} action={<HeadActions />} />
      <div className={`page${wide ? ' wide' : ''}`}>
        {selected && <ScopeSwitch value={clubView ? 'club' : 'mine'} onChange={setView} ariaLabel="Résultats affichés" />}
        {swimmer && !clubView && <SwimmerChips swimmer={swimmer} />}

        {now.length > 0 && (
          <Section title="En cours">
            <div className="list desk-rows">{now.map(itemRow)}</div>
          </Section>
        )}
        {clubView || !swimmer ? (
          <>
            <ClubWeekendCard />
            <ClubPastMeets clubMeetIds={clubMeetIds} />
          </>
        ) : (
          <SwimmerMeets swimmer={swimmer} />
        )}
        <ClubRecordsHub compact={!clubView} />
      </div>
    </>
  );
}

/** « Mes nageurs » : les compétitions passées du nageur choisi, par saison, dans l'ordre choisi. */
const plural = (n: number, w: string) => `${n}\u00a0${w}${n > 1 ? 's' : ''}`;

function SwimmerMeets({ swimmer }: { swimmer: Swimmer }) {
  const data = useData();
  const pbFlags = usePbFlags();
  const timeline = useTimeline(swimmer);
  const today = todayISO();
  const [order, setOrderState] = useState<Order>(readOrder);
  const setOrder = (o: Order) => {
    setOrderState(o);
    try {
      localStorage.setItem(ORDER_KEY, o);
    } catch {
      /* stockage indisponible : préférence non mémorisée */
    }
  };
  // Chronologie par saison, dans l'ordre choisi
  const seasons = useMemo(() => {
    const list = timeline.filter((e) => e.startDate <= today);
    const sorted = order === 'chrono' ? list : [...list].reverse();
    const g = new Map<string, typeof list>();
    for (const e of sorted) {
      const k = seasonOf(e.startDate);
      g.set(k, [...(g.get(k) ?? []), e]);
    }
    return [...g.entries()];
  }, [timeline, order, today]);
  // Changement de club (courses d'un autre club, avant l'ESN) : repère avant la première compétition du nouveau club
  const changeAt = useMemo(() => {
    const changes = clubChanges(swimsOf(data.swims, swimmer.id));
    if (!changes.length) return new Map<TimelineEntry, ClubChange>();
    return changeStartingAt(changes, timeline.filter((e) => e.startDate <= today), (e) => e.endDate ?? e.startDate);
  }, [data.swims, swimmer, timeline, today]);
  // Compétitions vraiment nagées : au moins un temps valide (pas seulement des forfaits)
  const pastCount = timeline.filter((e) => e.startDate <= today && e.swims.some(isValidResult)).length;
  // La saison la plus récente dépliée ; les précédentes en une ligne, dépliées d'un toucher
  const latest = seasons.reduce((max, [k]) => (k > max ? k : max), '');
  const [opened, setOpened] = useState<string[]>([]);

  if (seasons.length === 0)
    return (
      <Section title="Compétitions">
        <div className="card">
          <Empty
            icon="calendar"
            title="Aucun résultat de compétition"
            text={`Les compétitions ${deName(swimmer.firstName)} apparaissent ici, dans l’ordre, avec ses temps, ses places et ses records, dès que les résultats sont publiés.`}
            action={
              <button className="btn small" onClick={() => findResultsNow(swimmer.firstName)}>
                <Icon name="sparkles" /> Rechercher ses résultats
              </button>
            }
          />
        </div>
      </Section>
    );
  return (
    <Section title={`Compétitions ${deName(swimmer.firstName)}`} caption={pastCount ? `${pastCount} compétition${pastCount > 1 ? 's' : ''} nagée${pastCount > 1 ? 's' : ''}` : undefined}>
      <Segmented
        value={order}
        onChange={setOrder}
        ariaLabel="Ordre des compétitions"
        options={[
          { id: 'recent', label: 'Récentes d’abord' },
          { id: 'chrono', label: 'Ordre chronologique' },
        ]}
      />
      <div className="timeline" style={{ marginTop: 14 }}>
        {seasons.map(([season, entries]) => {
          const open = season === latest || opened.includes(season);
          const races = entries.reduce((n, e) => n + e.swims.length, 0);
          const pbs = entries.reduce((n, e) => n + e.pbs, 0);
          return (
          <Fragment key={season}>
            {season === latest ? (
              <div className="tl-season">{seasonLabel(season)}</div>
            ) : (
              <button
                type="button"
                className="tl-season tl-season-btn"
                aria-expanded={open}
                onClick={() => setOpened((o) => (open ? o.filter((x) => x !== season) : [...o, season]))}
              >
                <span className="grow">
                  {seasonLabel(season)}
                  <small>{[plural(entries.length, 'compétition'), plural(races, 'course'), pbs ? plural(pbs, 'record') + ' perso' : null].filter(Boolean).join('\u00a0· ')}</small>
                </span>
                <span className="program-fold-act">{open ? 'Replier' : 'Voir'}</span>
                <Icon name="chevronRight" className="program-fold-chev" />
              </button>
            )}
            {open && entries.map((e) => {
              const change = changeAt.get(e);
              const marker = change && (
                <div className="tl-item tl-change">
                  <ClubChangeLine change={change} className="in-timeline" />
                </div>
              );
              return (
                <Fragment key={e.key}>
                  {order === 'chrono' && marker}
                  <div className={`tl-item${e.pbs > 0 ? ' pb' : ''}`}>
                    <TimelineMeetCard entry={e} swimmer={swimmer} pbFlags={pbFlags} />
                  </div>
                  {order === 'recent' && marker}
                </Fragment>
              );
            })}
          </Fragment>
          );
        })}
      </div>
    </Section>
  );
}

/** Vue du club : toutes les compétitions passées de l'ESN par saison, avec leur bilan en une ligne. */
function ClubPastMeets({ clubMeetIds }: { clubMeetIds: Set<string> }) {
  const data = useData();
  const pbFlags = usePbFlags();
  const today = todayISO();
  const summaries = summariesOf(data.swims, data.swimmers, pbFlags);
  const past = useMemo(
    () =>
      data.meets
        .filter((m) => m.startDate <= today && clubMeetIds.has(m.id) && (summaries.get(m.id)?.swum ?? 0) > 0)
        .sort((a, b) => (a.startDate < b.startDate ? 1 : -1)),
    [data.meets, clubMeetIds, summaries, today],
  );
  const allSeasons = useMemo(() => {
    const g = new Map<string, Meet[]>();
    for (const m of past) {
      const k = seasonOf(m.startDate);
      const list = g.get(k);
      if (list) list.push(m);
      else g.set(k, [m]);
    }
    return [...g.entries()];
  }, [past]);
  // Des centaines de compétitions sur toutes les saisons : la saison en cours dépliée, les précédentes repliées
  // sous leur en-tête (bilan de la saison), dépliées d'un toucher
  const [opened, setOpened] = useState<string[]>([]);
  if (!past.length) return null;
  const rows = (meets: Meet[]) => (
    <div className="list desk-rows">
      {meets.map((m) => {
        const r = summaries.get(m.id)!;
        return (
          <button key={m.id} className="row" onClick={() => navigate(`/meet/${m.id}`)}>
            <DateBlock iso={m.startDate} accent={(m.endDate ?? m.startDate) >= today} />
            <div className="row-body">
              <div className="row-title">{m.name}</div>
              <div className="row-sub">{[formatRange(m.startDate, m.endDate), m.city, courseLabel(m.course)].filter(Boolean).join('\u00a0· ')}</div>
              <div className="row-sub">
                {[plural(r.swimmers, 'nageur'), plural(r.swum, 'course'), r.pbs ? `${plural(r.pbs, 'record')} perso` : null, r.podiums ? plural(r.podiums, 'podium') : null]
                  .filter(Boolean)
                  .join('\u00a0· ')}
              </div>
            </div>
            <Icon name="chevronRight" className="chev" />
          </button>
        );
      })}
    </div>
  );
  return (
    <Section title="Résultats du club">
      {allSeasons.slice(0, 1).map(([season, meets]) => (
        <Fragment key={season}>
          <div className="group-head">{seasonLabel(season)}</div>
          {rows(meets)}
        </Fragment>
      ))}
      {allSeasons.length > 1 && (
        <div className="season-folds">
          {allSeasons.slice(1).map(([season, meets]) => {
            const open = opened.includes(season);
            const swum = meets.reduce((n, m) => n + (summaries.get(m.id)?.swum ?? 0), 0);
            const podiums = meets.reduce((n, m) => n + (summaries.get(m.id)?.podiums ?? 0), 0);
            return (
              <Fragment key={season}>
                <button type="button" className="program-fold" aria-expanded={open} onClick={() => setOpened((o) => (open ? o.filter((x) => x !== season) : [...o, season]))}>
                  <Icon name="chevronRight" className="program-fold-chev" />
                  <span className="program-fold-text">
                    <b>{seasonLabel(season)}</b>
                    <small>{[plural(meets.length, 'compétition'), plural(swum, 'course'), podiums ? plural(podiums, 'podium') : null].filter(Boolean).join('\u00a0· ')}</small>
                  </span>
                  <span className="program-fold-act">{open ? 'Replier' : 'Voir'}</span>
                </button>
                {open && rows(meets)}
              </Fragment>
            );
          })}
        </div>
      )}
      <div className="section-foot">
        {past.length} compétitions des nageurs actuels de l’ESN, avec le bilan du club : {byPointer('cliquez sur l’une d’elles', 'touchez-en une')} pour le récap complet.
      </div>
    </Section>
  );
}

/* ======================================================================== */
/* Détail d'une compétition                                                   */
/* ======================================================================== */

export function MeetDetail({ id }: { id: string }) {
  const wide = useWide();
  const data = useData();
  const pbFlags = usePbFlags();
  const meet = data.meets.find((m) => m.id === id);
  const swims = useMemo(() => data.swims.filter((s) => s.meetId === id).sort(chronoCompare), [data.swims, id]);
  const swimmers = sortSwimmers(data.swimmers);
  const include = data.settings.includeTraining;
  // Navigation chronologique : compétition précédente / suivante du nageur.
  // Le nageur choisi s'il a nagé, sinon un nageur suivi (enfant ou favori) ; jamais un nageur quelconque.
  const selected = useSelectedSwimmer();
  const focus = swims.some((s) => s.swimmerId === selected?.id)
    ? selected
    : swimmers.find((w) => (w.favorite || w.relation === 'child') && swims.some((s) => s.swimmerId === w.id));
  const timeline = useTimeline(focus);
  // Lecture en direct (programme, chiffres, médailles), partagée par les parties de la page
  const liveInfo = useMeetLive(meet);
  // Temps à viser sur le programme : limites des championnats, records du club (inscriptions du club)
  const qualifying = useQualifying();
  // Grosse compétition (des dizaines de nageurs) : le haut de la page tout de suite, les autres nageurs juste après
  const full = useProgressive(id);
  // Infos pratiques transmises par le club (piscine, horaires, absence à signaler) pour cette compétition
  const cal = useClubCalendar();
  const clubEv = meet ? clubEventOf(cal, meet) : undefined;

  if (!meet) {
    return (
      <>
        <NavBar title="Compétition" back="/resultats" large={false} />
        <div className="page">
          <Empty icon="calendar" title="Compétition introuvable" />
        </div>
      </>
    );
  }

  const today = todayISO();
  const isPast = (meet.endDate ?? meet.startDate) < today;
  const monitoringLive = !!meet.liveId && today >= addDays(meet.startDate, -1) && today <= (meet.endDate ?? meet.startDate);
  const overview = liveSections(meet, liveInfo);
  const swimsBySwimmer = new Map<string, Swim[]>();
  for (const s of swims) swimsBySwimmer.set(s.swimmerId, [...(swimsBySwimmer.get(s.swimmerId) ?? []), s]);
  const bySwimmer = swimmers
    .map((sw) => ({
      swimmer: sw,
      swims: swimsBySwimmer.get(sw.id) ?? [],
    }))
    .filter((g) => g.swims.length)
    // Le nageur choisi en premier, puis les nageurs suivis, puis les autres (ordre de sortSwimmers)
    .sort((a, b) => Number(b.swimmer.id === focus?.id) - Number(a.swimmer.id === focus?.id));
  const followedIds = new Set(swimmers.filter((w) => w.favorite || w.relation === 'child').map((w) => w.id));
  const mineGroups = bySwimmer.filter((g) => g.swimmer.id === focus?.id || followedIds.has(g.swimmer.id));
  const otherGroups = bySwimmer.filter((g) => !mineGroups.includes(g));
  const followedMeetCount = bySwimmer.filter((g) => followedIds.has(g.swimmer.id)).length;
  // Courses des nageurs suivis (ou du nageur choisi) : agenda et tuiles. Sans nageur suivi, les tuiles
  // portent sur tout le club (titrées comme telles) et l'agenda ne reçoit que les dates, sans alarme.
  const mine = mineGroups.flatMap((g) => g.swims);

  const sessions = isPast ? null : sessionsNote(bySwimmer.flatMap((g) => g.swims), !!meet.endDate && meet.endDate !== meet.startDate);

  /** Aller à une partie de la page (défilement doux seulement sur une courte distance). */
  const jumpTo = (target: string, retry = true) => {
    const el = document.getElementById(target);
    // Nageur pas encore affiché (page qui se complète juste après l'ouverture) : un instant plus tard
    if (!el) {
      if (retry) setTimeout(() => jumpTo(target, false), 400);
      return;
    }
    const far = Math.abs(el.getBoundingClientRect().top) > 2 * window.innerHeight;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: far || reduce ? 'auto' : 'smooth', block: 'start' });
  };

  const renderGroup = ({ swimmer, swims: list }: { swimmer: Swimmer; swims: Swim[] }) => {
      const days = new Map<string, Swim[]>();
      for (const s of list) days.set(swimDayKey(s), [...(days.get(swimDayKey(s)) ?? []), s]);
      const swumOf = (s: Swim) => s.timeCs != null || s.status !== 'OK';
      // Sa prochaine course (compétition en cours ou à venir) : mise en évidence
      const nextId = isPast ? undefined : list.find((s) => !swumOf(s) && s.date >= today)?.id;
      return (
        <Section
          key={swimmer.id}
          id={`meet-sw-${swimmer.id}`}
          title={
            <span className="hstack" style={{ gap: 10 }}>
              <Avatar swimmer={swimmer} size={30} />
              {bySwimmer.length > 1
                ? fullName(swimmer)
                : isPast || list.some((x) => x.timeCs != null)
                  ? 'Résultats'
                  : 'Programme'}
            </span>
          }
          action={
            <button className="section-link" onClick={() => navigate(`/swimmer/${swimmer.id}`)} aria-label={`Fiche de ${fullName(swimmer)}`}>
              Fiche
            </button>
          }
        >
          <div className="list">
            {[...days.entries()].map(([day, ds]) => (
              <div key={day}>
                <div className="group-head">{swimLongDay(ds[0])}</div>
                {ds.map((s) => {
                  const pb = pbFlags.get(s.id);
                  const prev = bestOf(swimmer.id, s);
                  // Ligne 1 : quand et où nager ; ligne 2 : le classement
                  // Avant la course : tour, heure, série, couloir ; après : le tour seulement (le reste est dans le détail)
                  const swum = swumOf(s);
                  const isNext = s.id === nextId;
                  // Course à venir : l'heure de passage en évidence
                  const sub = [
                    s.round !== 'TIM' ? ROUND_LABEL[s.round] : null,
                    swum || !s.startTime ? null : (
                      <b key="t" className="row-when tnum">
                        {s.startTime}
                      </b>
                    ),
                    swum ? null : s.heat ? `Série\u00a0${s.heat}` : null,
                    swum ? null : s.lane != null ? `Ligne\u00a0${s.lane}` : null,
                  ].filter(Boolean);
                  const rank = s.place ? <PlaceLabel place={s.place} round={s.round} group={s.ageGroup} /> : null;
                  const dsqReason = s.status === 'DSQ' ? disqualificationReason(s.notes) : undefined;
                  const targets = entryTargets(s, swimmer, swimsOf(data.swims, swimmer.id), qualifying, today, targetShort).slice(0, 2);
                  return (
                    <button
                      key={s.id}
                      className={`row${swum ? '' : ' upcoming'}${isNext ? ' is-next' : ''}${targets.length ? ' has-targets' : ''}`}
                      onClick={() => navigate(`/swim/${s.id}`)}
                    >
                      <StrokeTag stroke={s.stroke} distance={s.distance} size={36} outline={!swum} />
                      <div className="row-body">
                        <div className="row-title">
                          {s.eventNo ? `${s.eventNo}. ` : ''}
                          {eventLabel(s.distance, s.stroke)}
                        </div>
                        <div className="row-sub">
                          {sub.length ? sub.map((x, i) => [i > 0 ? '\u00a0· ' : null, x]) : rank ? null : swimDate(s)}
                        </div>
                        {rank && <div className="row-sub">{rank}</div>}
                        {dsqReason && <div className="row-sub dsq-reason">Motif : {dsqReason}</div>}
                      </div>
                      <div className="row-end">
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-end',
                            gap: 3,
                          }}
                        >
                          {s.timeCs != null || s.status !== 'OK' ? (
                            <>
                              <span className="time-big">
                                {/* Disqualification : son temps seulement s'il existe (pas le « 0.00 » d'un fichier LENEX) */}
                                {s.status === 'OK' || (s.status === 'DSQ' && (s.timeCs ?? 0) > 0) ? formatTime(s.timeCs) : ''}
                              </span>
                              <span className="hstack" style={{ gap: 4 }}>
                                {s.status !== 'OK' ? (
                                  <span className="badge bad">{STATUS_SHORT[s.status]}</span>
                                ) : pb?.isPB ? (
                                  <>
                                    <span className="badge pb">PB</span>
                                    <PbDelta deltaCs={pb.deltaCs!} timeCs={s.timeCs} />
                                  </>
                                ) : pb?.isFirst ? (
                                  <span className="badge first">1er temps</span>
                                ) : pb?.deltaCs != null ? (
                                  // Plus lent que son record perso : l'écart, dit en clair
                                  <span className="small muted tnum">à {formatTime(Math.abs(pb.deltaCs))} du PB</span>
                                ) : null}
                              </span>
                            </>
                          ) : (
                            <>
                              {/* À venir : le temps d'engagement, discret et nommé (le temps réalisé, lui, est en gras) */}
                              <span className="entry-label">{isNext ? 'Prochaine' : 'À venir'}</span>
                              <span className="entry-time tnum">{s.entryCs ? `Engagé ${formatTime(s.entryCs)}` : 'Sans temps'}</span>
                              {/* Record perso : seulement s'il diffère du temps d'engagement */}
                              {prev != null && prev !== s.entryCs ? (
                                <span className="hstack small muted tnum" style={{ gap: 4 }}>
                                  <span className="badge">PB</span>
                                  {formatTime(prev)}
                                </span>
                              ) : null}
                            </>
                          )}
                        </div>
                        <Icon name="chevronRight" className="chev" />
                      </div>
                      {/* Temps à viser : sous la course, sur toute la largeur, un objectif par ligne (temps, objectif, écart) */}
                      {targets.length > 0 && (
                        <div className="row-targets">
                          <div className="targets-box">
                            <span className="targets-head">À viser</span>
                            {targets.map((t) => (
                              <span key={t.kind + t.label} className="target-line">
                                <b className="tnum">{formatTime(t.cs)}</b>
                                <span className="target-label">{capitalize(t.label)}</span>
                                <span className="target-gap tnum" title="À gagner sur son meilleur temps">
                                  {t.gapCs != null ? formatDelta(-t.gapCs) : ''}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </Section>
      );
  };

  // Record personnel avant chaque course : seulement les courses de ce nageur (déjà rangées par nageur)
  const bestOf = (swimmerId: string, s: Swim) => {
    let best: number | null = null;
    for (const x of swimsOf(data.swims, swimmerId))
      if (x.id !== s.id && x.course === s.course && x.distance === s.distance && x.stroke === s.stroke && x.date <= s.date && countsForRecords(x, include) && (best == null || x.timeCs! < best))
        best = x.timeCs!;
    return best;
  };

  return (
    <>
      <NavBar
        title={meet.name}
        subtitle={`${formatRange(meet.startDate, meet.endDate)}${meet.city ? ` · ${meet.city}` : ''}`}
        back="/resultats"
        wide={wide}
        action={monitoringLive ? <RefreshButton /> : undefined}
      />
      <div className={`page${wide ? ' wide' : ''}`}>
        {monitoringLive && <CompetitionSyncStatus />}
        <div className="list desk-rows">
          {/* Entraîneur au bord du bassin : l'ordre de passage de tout le club, minute par minute */}
          {swims.length > 0 && !isPast && (
            <Row
              icon="stopwatch"
              iconBg="var(--brand-green)"
              title="Bord de bassin"
              sub={meet.startDate <= today ? 'Ordre de passage de l’ESN : dans l’eau, à l’appel, ensuite' : 'Ordre de passage de l’ESN, à partager aux parents'}
              chevron
              onClick={() => navigate(`/meet/${meet.id}/bassin`)}
            />
          )}
          {swims.length > 0 && !isPast && (
            <Row
              icon="bell"
              iconBg="#ff9f0a"
              title="Ajouter au calendrier"
              sub={mine.some((s) => s.startTime) ? 'Rappel 30 min avant chaque course' : 'Dates de la compétition'}
              chevron
              onClick={() => {
                downloadFile(`${slug(meet.name)}.ics`, buildMeetCalendar(meet, mine, data.swimmers), 'text/calendar');
                overlay.toast('Calendrier exporté', '📅');
              }}
            />
          )}
        </div>

        {/* Heures de passage pas encore connues : début des sessions, une seule fois pour toute la page */}
        {sessions && <p className="muted small session-note">{sessions}</p>}

        {/* Avant la compétition : infos pratiques du club (piscine, horaires, absence à signaler) */}
        {hasPractical(clubEv) && meet.startDate > today && (
          <Section title="Infos pratiques" id="meet-practical">
            <ClubEventPractical ev={clubEv} />
          </Section>
        )}

        {/* L'ESN à cette compétition (dès les premiers résultats) : chiffres, records, limites, podiums et finales */}
        <FollowedMeetResults meet={meet} onJump={(swimmerId) => jumpTo(`meet-sw-${swimmerId}`)} />
        <ClubMeetRecap meet={meet} onJump={(id) => jumpTo(`meet-sw-${id}`)} />

        {/* Page longue (tous les nageurs de l'ESN, puis la compétition) : raccourcis vers chaque partie */}
        {(bySwimmer.length > 2 || overview.figures || overview.program) && (
          <nav className="chips jump-chips" aria-label="Aller à">
            {[
              followedMeetCount > 0 ? ['meet-followed', `Mes nageurs · ${followedMeetCount}`] : null,
              bySwimmer.length > 0 ? ['meet-swimmers', `Nageurs · ${bySwimmer.length}`] : null,
              overview.figures ? ['meet-figures', 'En chiffres'] : null,
              overview.medals ? ['meet-medals', 'Médailles'] : null,
              overview.program ? ['meet-program', 'Programme'] : null,
              ['meet-infos', 'Infos'],
            ]
              .filter((x): x is string[] => !!x)
              .map(([target, label]) => (
                <button key={target} className="chip" onClick={() => jumpTo(target)}>
                  {label}
                </button>
              ))}
          </nav>
        )}

        {bySwimmer.length === 0 && (
          <div className="card" style={{ marginTop: 16 }}>
            <Empty
              icon="flag"
              title={isPast ? 'Pas encore de résultat' : 'Programme vide'}
              text={
                isPast
                  ? 'Les résultats sont ajoutés automatiquement dès leur publication par l’organisateur.'
                  : 'Le programme (épreuves, séries, lignes, heures) apparaît tout seul dès que l’organisateur publie les listes de départ.'
              }
            />
          </div>
        )}

        {/* Programme, centré sur l'épreuve en cours (derniers résultats, suite) pendant la compétition */}
        <MeetProgram meet={meet} info={liveInfo} />

        {/* Nageurs de cette compétition (une ligne par nageur), puis les courses de chacun */}
        <div id="meet-swimmers" className="anchor" />
        <ClubMeetSwimmers meet={meet} onJump={(id) => jumpTo(`meet-sw-${id}`)} />
        <DeskColumns items={mineGroups} weight={(g) => g.swims.length + 2} render={renderGroup} />

        {(() => {
          const i = timeline.findIndex((e) => e.key === meet.id);
          if (i < 0 || timeline.length < 2) return null;
          const prev = timeline[i - 1];
          const next = timeline[i + 1];
          return (
            <Section title={focus ? `Parcours ${deName(focus.firstName)}` : undefined}>
              <div className="meet-nav">
                {prev ? (
                  <button
                    className="meet-nav-btn"
                    disabled={!prev.meet}
                    onClick={() => navigate(`/meet/${prev.key}`, { replace: true })}
                  >
                    <span className="small muted">← Précédente</span>
                    <span className="meet-nav-name">{prev.name}</span>
                    <span className="small muted">{formatDate(prev.startDate)}</span>
                  </button>
                ) : (
                  <span className="meet-nav-btn empty">Première compétition suivie</span>
                )}
                {next ? (
                  <button
                    className="meet-nav-btn r"
                    disabled={!next.meet}
                    onClick={() => navigate(`/meet/${next.key}`, { replace: true })}
                  >
                    <span className="small muted">Suivante →</span>
                    <span className="meet-nav-name">{next.name}</span>
                    <span className="small muted">{formatDate(next.startDate)}</span>
                  </button>
                ) : (
                  <span className="meet-nav-btn r empty">Dernière compétition</span>
                )}
              </div>
              {timeline[i].trend != null && (
                <div className="section-foot">
                  Meilleure performance : {timeline[i].best!.points} pts ({timeline[i].trend! >= 0 ? '+' : '−'}
                  {Math.abs(timeline[i].trend!)} pts par rapport à la compétition précédente).
                </div>
              )}
            </Section>
          );
        })()}

        {otherGroups.length > 0 && (
          <>
            {mineGroups.length > 0 && <div className="group-title">Les autres nageurs de l’ESN · {otherGroups.length}</div>}
            <DeskColumns items={firstGroups(otherGroups, (g) => g.swims.length, full)} weight={(g) => g.swims.length + 2} render={renderGroup} />
          </>
        )}


        {/* Vue d'ensemble publiée en direct : chiffres, médailles par club */}
        <MeetOverviewSections meet={meet} info={liveInfo} />

        <Section title="Infos" id="meet-infos">
          <div className="list">
            <Row title="Date" value={formatRange(meet.startDate, meet.endDate)} />
            <Row title="Bassin" value={courseLabel(meet.course)} />
            {meet.city && <Row title="Localité" value={[meet.city, meet.nation].filter(Boolean).join('\u00a0· ')} />}
            {meet.organizer && <Row title="Organisateur" value={meet.organizer} />}
            {(clubEv?.venue || meet.city) && (
              <PlaceRow
                title="Itinéraire"
                place={placeFor(cal, clubEv?.venue) ?? { name: `Piscine, ${meet.city}`, address: '' }}
                sub={clubEv?.venue ? undefined : `Piscine de la compétition, ${meet.city}`}
              />
            )}
          </div>
          {/* Pendant et après la compétition : les infos pratiques du club restent ici */}
          {hasPractical(clubEv) && meet.startDate <= today && (
            <div style={{ marginTop: 10 }}>
              <ClubEventPractical ev={clubEv} />
            </div>
          )}
          {meet.notes && (
            <div className="card pad" style={{ marginTop: 10, whiteSpace: 'pre-wrap', fontSize: 15 }}>
              {meet.notes}
            </div>
          )}
        </Section>
      </div>
    </>
  );
}

/** Calendrier complet des compétitions en Belgique (swimrankings), à consulter dans le navigateur. */
function BelgianCalendarLink() {
  return (
    <a className="ev-source meets-calendar" href={CLUB.belgianCalendar} target="_blank" rel="noopener noreferrer">
      Toutes les compétitions en Belgique (swimrankings)
      <Icon name="chevronRight" />
    </a>
  );
}
