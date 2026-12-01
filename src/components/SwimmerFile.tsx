import { useMemo, type ReactNode } from 'react';
import { actions, useData } from '../store/store';
import { isActiveMember, swimsOf, usePbFlags } from '../store/hooks';
import { Avatar, Empty, Row, Section, StrokeDot, StrokeTag, Toggle } from './ui';
import { Icon, type IconName } from './Icon';
import { TimelineMeetCard, useTimeline } from './MeetTimeline';
import { navigate } from '../router';
import { achievements, chronoCompare, pointsFor, swimmerSummary } from '../lib/stats';
import { todayISO, formatShortWeekday, formatRange, swimDate, meetBadge, seasonOf, seasonShort, seasonLabel, sportAge } from '../lib/dates';
import { courseLabel, eventLabel, STROKE_BY_ID } from '../lib/events';
import { formatDelta, formatTime } from '../lib/time';
import { LEVELS } from '../lib/levels';
import { rankCategory, rankLabel } from '../lib/rankings';
import { bestTimesTable, clubRecordsHeld, pointsTrend, seasonsSummary, strokeProfile, topRanks, type PointsTrend } from '../lib/profile';
import { qualificationHighlights, qualifyingSummary } from '../lib/qualifying';
import { groupsLabel, publishedMeet, upcomingClubEvents } from '../lib/clubCalendar';
import { swimrankingsUrl } from '../lib/swimrankings';
import { deName } from '../lib/text';
import { gapLabel, LevelGoals, useLevelGoals } from './Levels';
import { recordComplete } from '../lib/clubRecords';
import { AllroundCard, championshipShort, QualifyingGoals, useQualifying } from './Qualifying';
import { SwimmerMedals } from './Medals';
import { SHOW_MEDAL_COUNTS } from '../lib/medals';
import { ClubEventCard, useClubCalendar } from './ClubCalendar';
import { awaitingMeets, findResultsNow, useSyncStatus } from '../screens/autoResults';
import { FollowButton, isFollowed } from '../screens/Club';
import type { Swimmer } from '../store/types';

/**
 * Fiche complète d'un nageur : la même sur l'accueil (nageur choisi) et sur la page d'un nageur du
 * club. Tout y est, sans rien à deviner : ce qui arrive, ce qui vient de se passer, ses meilleurs
 * temps, ses records, ses objectifs, son parcours saison par saison. Tout est recalculé à partir des
 * données : la fiche se met à jour d'elle-même (résultats, historique, classements).
 *
 * `home` : sur l'accueil (pas de bouton « Afficher sur l'accueil ») ; `afterHero` : bandeau sous l'en-tête
 * (installation) ; `children` : à la fin de la 2e colonne (la vie du club, sur l'accueil).
 */

/** Espace insécable (« 6 épr. », « 2 Mistral » ne se coupent pas). */
const NB = '\u00a0';
export function SwimmerFile({ swimmer, home, afterHero, children }: { swimmer: Swimmer; home?: boolean; afterHero?: ReactNode; children?: ReactNode }) {
  const data = useData();
  const pbFlags = usePbFlags();
  const id = swimmer.id;
  const include = false;
  const mine = swimsOf(data.swims, id);
  const summary = useMemo(() => swimmerSummary(mine, swimmer, include, pbFlags), [mine, swimmer, include, pbFlags]);
  const today = todayISO();
  const age = sportAge(swimmer.birthYear);
  const meetsById = useMemo(() => new Map(data.meets.map((m) => [m.id, m])), [data.meets]);

  // Prochaine compétition : inscriptions à venir ou compétition en cours
  const upcoming = useMemo(() => {
    const meetIds = new Set(mine.filter((s) => s.meetId).map((s) => s.meetId!));
    return data.meets
      .filter((m) => (m.endDate ?? m.startDate) >= today && meetIds.has(m.id))
      .sort((a, b) => (a.startDate < b.startDate ? -1 : 1))[0];
  }, [data.meets, mine, today]);
  const upcomingEntries = upcoming ? mine.filter((s) => s.meetId === upcoming.id).sort(chronoCompare) : [];
  const multiDay = !!upcoming?.endDate && upcoming.endDate !== upcoming.startDate;
  const awaiting = useMemo(() => awaitingMeets(data, id), [data, id]);
  // Pas encore de programme publié : la prochaine compétition annoncée par le calendrier du club (la même pour tous)
  const cal = useClubCalendar();
  const clubNext = useMemo(
    () => (upcoming || swimmer.former ? undefined : upcomingClubEvents(cal, data.meets, today)[0]),
    [upcoming, swimmer.former, cal, data.meets, today],
  );
  // Compétition du club déjà publiée (programme en ligne) où ce nageur n'est pas engagé : montrée à tous
  // comme l'annonce du calendrier qu'elle remplace, avec les nageurs de l'ESN engagés
  const clubMeet = useMemo(() => {
    if (upcoming || swimmer.former) return undefined;
    const meet = data.meets
      .filter((m) => (m.endDate ?? m.startDate) >= today && (!clubNext || m.startDate <= clubNext.start))
      .sort((a, b) => (a.startDate < b.startDate ? -1 : 1))
      .find((m) => data.swims.some((s) => s.meetId === m.id));
    if (!meet) return undefined;
    const ids = new Set(data.swims.filter((s) => s.meetId === meet.id).map((s) => s.swimmerId));
    const names = data.swimmers
      .filter((x) => ids.has(x.id))
      .map((x) => x.firstName)
      .sort((a, b) => a.localeCompare(b, 'fr'));
    const ev = cal?.events.find((e) => publishedMeet(e, [meet]));
    return { meet, names, groups: ev && cal ? groupsLabel(ev.groups, cal.groupNames) : '' };
  }, [upcoming, swimmer.former, data.meets, data.swims, data.swimmers, clubNext, cal, today]);
  const recentPBs = useMemo(
    () =>
      mine
        .filter((s) => pbFlags.get(s.id)?.isPB)
        .sort(chronoCompare)
        .reverse()
        .slice(0, 4),
    [mine, pbFlags],
  );
  const timeline = useTimeline(swimmer);
  const lastMeet = [...timeline].reverse().find((e) => e.startDate <= today);
  const syncing = useSyncStatus() != null;

  const trophies = useMemo(() => achievements(mine, swimmer, data.meets, pbFlags), [mine, swimmer, data.meets, pbFlags]);
  const bests = useMemo(() => bestTimesTable(mine), [mine]);
  const held = useMemo(() => (swimmer.member ? clubRecordsHeld(data.swims, data.swimmers, swimmer, data.officialRecords) : []), [data.swims, data.swimmers, swimmer, data.officialRecords]);
  const seasons = useMemo(() => seasonsSummary(mine, swimmer, pbFlags), [mine, swimmer, pbFlags]);
  const ranks = useMemo(() => topRanks(data.rankings, id), [data.rankings, id]);
  const { reached } = useLevelGoals(swimmer, mine, false);
  const levelTotal = LEVELS.reduce((a, l) => a + reached[l], 0);

  // Comme la liste ouverte par « Toutes les courses » : temps, forfaits et abandons (sans le programme à venir)
  const count = mine.filter((s) => s.timeCs != null || s.status !== 'OK').length;
  // En compétition, disqualifications et forfaits compris : le même compte que la liste « Toutes les courses »
  const races = mine.filter((s) => s.context === 'competition' && (s.timeCs != null || s.status !== 'OK')).length;
  const isSelected = data.settings.selectedSwimmerId === id;
  const noneFollowed = !data.swimmers.some(isFollowed);
  const unlocked = trophies.filter((t) => t.unlocked).length;
  const lastCheck = data.settings.liveSync.lastCheck;
  // Les pages Records, Progression… montrent le nageur choisi sur l'accueil
  const openFor = (path: string) => () => {
    actions.selectSwimmer(id);
    navigate(path);
  };
  // Nageur de l'ESN : le club va de soi dans l'application ; sinon son club (ou « ancien membre »)
  const club = swimmer.former ? 'Ancien membre de l’ESN' : swimmer.member || isActiveMember(swimmer) ? undefined : swimmer.club;
  // Saisons de compétition nagées (septembre → août) : « 1re saison », « 3e saison »
  const seasonCount = seasons.length;
  // Chaque élément reste d'un bloc (« 13 ans » ne se coupe jamais) ; les éléments passent à la ligne entiers
  const meta = [
    age != null ? `${age} ans` : null,
    swimmer.birthYear ? `né${swimmer.gender === 'F' ? 'e' : ''} en ${swimmer.birthYear}` : null,
    seasonCount ? `${seasonCount === 1 ? '1re' : `${seasonCount}e`} saison` : null,
  ].filter((x): x is string => !!x);
  // Meilleure performance (le plus de points) et son rang national sur la même épreuve, s'il est connu
  const signature = summary.bestPoints;
  const sigRank = signature
    ? ranks.find((r) => r.course === signature.swim.course && r.distance === signature.swim.distance && r.stroke === signature.swim.stroke)
    : undefined;
  const strengths = strokeProfile(summary.strokePoints);
  // Progression saison par saison et qualifications aux championnats (temps limites publiés)
  const trend = useMemo(() => pointsTrend(seasons, seasonOf(today)), [seasons, today]);
  const qualifying = useQualifying();
  const quals = useMemo(
    () => (qualifying ? qualificationHighlights(qualifyingSummary(qualifying, swimmer, mine, today)) : null),
    [qualifying, swimmer, mine, today],
  );
  const closest = quals?.closest;
  // Distinctions de la fiche : temps limites, classement belge, médailles, records du club, niveaux FFBN
  const medals = SHOW_MEDAL_COUNTS && !swimmer.former ? summary.medals : null;
  const distinctions: { key: string; kind: string; icon: IconName; value: string; label: string; sub?: ReactNode; open: () => void; aria: string }[] = [];
  for (const { championship: c, events } of quals?.qualified.slice(0, 2) ?? []) {
    const label = c.provisional ? `limite${events.length > 1 ? 's' : ''} atteinte${events.length > 1 ? 's' : ''}` : swimmer.gender === 'F' ? 'qualifiée' : 'qualifié';
    distinctions.push({
      key: `q${c.id}`,
      kind: 'qual',
      icon: 'check',
      value: String(events.length),
      label: c.provisional ? label : `${label} · ${events.length}${NB}épr.`,
      sub: championshipShort(c),
      open: () => navigate('/championships'),
      aria: `${championshipShort(c)} : ${events.length} épreuve${events.length > 1 ? 's' : ''}, ${label}`,
    });
  }
  if (closest && !quals?.qualified.length)
    distinctions.push({
      key: 'near',
      kind: 'near',
      icon: 'stopwatch',
      value: gapLabel(closest.next!.gapCs!),
      label: 'de la limite',
      sub: `${eventLabel(closest.distance, closest.stroke)} · ${championshipShort(closest.championship)}`,
      open: () => navigate(`/event/${id}/${closest.championship.course}/${closest.distance}/${closest.stroke}`),
      aria: `À ${gapLabel(closest.next!.gapCs!)} de la limite au ${eventLabel(closest.distance, closest.stroke)}, ${championshipShort(closest.championship)}`,
    });
  const bestRank = ranks.find((r) => r !== sigRank);
  if (bestRank)
    distinctions.push({
      key: 'rank',
      kind: 'rank',
      icon: 'ranking',
      value: rankLabel(bestRank.rank),
      label: 'en Belgique',
      sub: `${eventLabel(bestRank.distance, bestRank.stroke)} · ${courseLabel(bestRank.course)}`,
      open: () => navigate(`/event/${id}/${bestRank.course}/${bestRank.distance}/${bestRank.stroke}`),
      aria: `${rankLabel(bestRank.rank)} en Belgique au ${eventLabel(bestRank.distance, bestRank.stroke)} en ${courseLabel(bestRank.course)}`,
    });
  if (medals && medals.total > 0)
    distinctions.push({
      key: 'medals',
      kind: 'medal',
      icon: 'medal',
      value: String(medals.total),
      label: `médaille${medals.total > 1 ? 's' : ''}`,
      sub: (
        <span className="hero-award-medals">
          {(['gold', 'silver', 'bronze'] as const).map((k) =>
            medals[k] ? (
              <span key={k} className={`medal-${k}`}>
                <span className="medal-dot" /> {medals[k]}
              </span>
            ) : null,
          )}
        </span>
      ),
      open: openFor('/progress'),
      aria: `${medals.total} médailles : ${medals.gold} en or, ${medals.silver} en argent, ${medals.bronze} en bronze`,
    });
  if (held.length > 0)
    distinctions.push({
      key: 'club',
      kind: 'record',
      icon: 'trophy',
      value: String(held.length),
      label: `record${held.length > 1 ? 's' : ''} du club`,
      sub: held.length === 1 ? `${eventLabel(held[0].swim.distance, held[0].swim.stroke)} · ${held[0].band.short}` : undefined,
      open: () => navigate('/club-records'),
      aria: `${held.length} record${held.length > 1 ? 's' : ''} du club`,
    });
  if (levelTotal > 0)
    distinctions.push({
      key: 'levels',
      kind: 'level',
      icon: 'target',
      value: String(levelTotal),
      label: `niveau${levelTotal > 1 ? 'x' : ''} FFBN`,
      sub: [...LEVELS]
        .reverse()
        .filter((l) => reached[l])
        .map((l) => `${reached[l]}${NB}${l}`)
        .join(' · '),
      open: openFor('/levels'),
      aria: `Niveaux FFBN : ${[...LEVELS].reverse().filter((l) => reached[l]).map((l) => `${reached[l]} ${l}`).join(', ')}`,
    });

  return (
    <>
      <div className="hero pro">
        {/* En-tête de fiche : photo, prénom et NOM, identité sportive, club */}
        <div className="hero-top">
          <Avatar swimmer={swimmer} size={78} onBrand />
          <div className="grow hero-id">
            <div className="hero-name">
              <span className="hero-first">{swimmer.firstName}</span>
              <span className="hero-last">{swimmer.lastName.toUpperCase()}</span>
            </div>
            {meta.length > 0 && (
              <div className="hero-meta hero-parts">
                {meta.map((m) => (
                  <span key={m}>{m}</span>
                ))}
              </div>
            )}
            <div className="hero-club">
              {!club && <img className="hero-club-logo" src="./brand/esn-mark.png" alt="" />}
              {club ?? 'Ecole Seraing Natation'}
            </div>
          </div>
          {!home && <FollowButton swimmer={swimmer} />}
        </div>

        {/* Distinctions : même format pour toutes, de la plus prestigieuse à la plus courante ; chacune ouvre son détail */}
        {distinctions.length > 0 && (
          // Disposition selon le nombre : 1 à 3 sur une ligne, 4 en carré 2 × 2, 5 en 3 puis 2, 6 en deux lignes de 3
          <div className={`hero-awards n-${distinctions.length}`} role="list" aria-label="Distinctions">
            {distinctions.map((d) => (
              <button key={d.key} className={`hero-award ${d.kind}`} role="listitem" onClick={d.open} aria-label={d.aria}>
                <span className="hero-award-ico" aria-hidden="true">
                  <Icon name={d.icon} />
                </span>
                <b className="hero-award-value tnum">{d.value}</b>
                <span className="hero-award-label">{d.label}</span>
                {d.sub && <span className="hero-award-sub">{d.sub}</span>}
              </button>
            ))}
          </div>
        )}

        {signature && (
          <button
            className="hero-sig"
            onClick={() => navigate(`/event/${id}/${signature.swim.course}/${signature.swim.distance}/${signature.swim.stroke}`)}
            aria-label={`Meilleure performance : ${eventLabel(signature.swim.distance, signature.swim.stroke)} en ${courseLabel(signature.swim.course)}, ${formatTime(signature.swim.timeCs!)}, ${signature.points} points${sigRank ? `, ${rankLabel(sigRank.rank)} en Belgique` : ''}`}
          >
            <span className="hero-sig-head">
              <span className="hero-kicker">Meilleure performance</span>
              <span className="hero-sig-pts">
                <b className="tnum">{signature.points}</b>&nbsp;pts
              </span>
            </span>
            <span className="hero-sig-main">
              <b className="hero-sig-time tnum">{formatTime(signature.swim.timeCs!)}</b>
              <span className="hero-sig-event">
                <span className="hero-sig-ev">
                  <StrokeDot stroke={signature.swim.stroke} /> {eventLabel(signature.swim.distance, signature.swim.stroke)}
                </span>
                <span className="hero-sig-when">
                  {courseLabel(signature.swim.course)} · {swimDate(signature.swim)}
                </span>
              </span>
              <Icon name="chevronRight" className="hero-sig-chev" />
            </span>
            {sigRank && (
              <span className="hero-sig-rank">
                <Icon name="ranking" />
                <span className="hero-parts">
                  <span>{rankLabel(sigRank.rank)} en Belgique</span>
                  <span>{rankCategory(sigRank.label)}</span>
                  <span>{seasonShort(sigRank.season)}</span>
                </span>
              </span>
            )}
          </button>
        )}

        <div className="hero-stats" role="list">
          <div className="hero-stat" role="listitem">
            <b>{summary.meets}</b>
            <span>{summary.meets > 1 ? 'Compétitions' : 'Compétition'}</span>
          </div>
          <div className="hero-stat" role="listitem">
            <b>{races}</b>
            <span>{races > 1 ? 'Courses' : 'Course'}</span>
          </div>
          <div className="hero-stat" role="listitem">
            <b>{summary.pbsThisSeason}</b>
            <span>PB cette saison</span>
          </div>
        </div>

        {trend && <HeroTrend trend={trend} />}
      </div>

      {!home && (
        <div className="file-actions">
          {(!isSelected || noneFollowed) && (
            <button
              className="btn block"
              onClick={() => {
                // Aucun nageur suivi : l'accueil afficherait « Quels nageurs suivre ? » ; ce nageur devient suivi
                if (noneFollowed) actions.follow(id, true);
                actions.selectSwimmer(id);
                navigate('/');
              }}
            >
              <Icon name="home" /> Afficher sur l’accueil
            </button>
          )}
        </div>
      )}

      {afterHero}

      {awaiting.length > 0 && (
        <Section title="Résultats en attente">
          <div className="list">
            {awaiting.map(({ meet, entries }) => (
              <button key={meet.id} className="row" onClick={() => navigate(`/meet/${meet.id}`)}>
                <span className="row-icon" style={{ background: '#ff9f0a' }}>
                  <Icon name="stopwatch" />
                </span>
                <div className="row-body">
                  <div className="row-title">{meet.name}</div>
                  <div className="row-sub">
                    {[formatRange(meet.startDate, meet.endDate), meet.city, `${entries}\u00a0épreuve${entries > 1 ? 's' : ''} au programme`].filter(Boolean).join('\u00a0· ')}
                  </div>
                </div>
                <Icon name="chevronRight" className="chev" />
              </button>
            ))}
          </div>
          <div className="section-foot">
            L’organisateur n’a pas encore publié les résultats : ils s’ajouteront tout seuls dès leur publication.
          </div>
        </Section>
      )}

      {summary.races === 0 && !upcoming && !syncing && awaiting.length === 0 && (
        <Section>
          <div className="card">
            <Empty
              icon="stopwatch"
              title="Pas encore de résultat"
              text={
                swimmer.member
                  ? `Aucune compétition ${deName(swimmer.firstName)} avec l’ESN pour l’instant. Ses prochains résultats arriveront tout seuls.`
                  : `Les résultats de compétition ${deName(swimmer.firstName)} sont ajoutés automatiquement dès leur publication par les organisateurs.`
              }
              action={
                <div className="stack" style={{ width: '100%', maxWidth: 320 }}>
                  <button className="btn block" onClick={() => findResultsNow(swimmer.firstName, id)}>
                    <Icon name="sparkles" /> Rechercher ses résultats
                  </button>
                </div>
              }
            />
          </div>
        </Section>
      )}

      {/* Colonne 1 : ce qui arrive, ce qui vient de se passer, les meilleurs temps.
          Colonne 2 : objectifs, records, parcours, puis le club (sur l'accueil). */}
      <div className="home-cols">
        <div className="col">
          {upcoming && (
            <Section
              title={upcoming.startDate <= today ? 'Compétition en cours' : 'Prochaine compétition'}
              action={
                <button className="section-link" onClick={() => navigate(`/meet/${upcoming.id}`)}>
                  Programme
                </button>
              }
            >
              <button
                className="card"
                style={{
                  display: 'block',
                  width: '100%',
                  border: 0,
                  textAlign: 'left',
                  padding: 0,
                }}
                onClick={() => navigate(`/meet/${upcoming.id}`)}
              >
                <div style={{ padding: '14px 16px 10px' }}>
                  <div className="hstack between">
                    <div className="grow">
                      <div style={{ fontWeight: 700, fontSize: 18 }}>{upcoming.name}</div>
                      <div className="muted small" style={{ marginTop: 2 }}>
                        {[formatRange(upcoming.startDate, upcoming.endDate), upcoming.city, courseLabel(upcoming.course)]
                          .filter(Boolean)
                          .join('\u00a0· ')}
                      </div>
                    </div>
                    <span className="badge first" style={{ height: 24, fontSize: 12 }}>
                      {meetBadge(upcoming.startDate, today)}
                    </span>
                  </div>
                </div>
                {upcomingEntries.length > 0 && (
                  <span className={`agenda${multiDay ? ' multi' : ''}`}>
                    {upcomingEntries.slice(0, 8).map((s) => (
                      <span key={s.id} className="agenda-row">
                        <span className="agenda-time">
                          {multiDay && s.date ? `${formatShortWeekday(s.date)} ` : ''}
                          {s.startTime ?? ''}
                        </span>
                        <span className="stroke-dot" style={{ background: `var(${STROKE_BY_ID[s.stroke].colorVar})` }} />
                        <span className="agenda-name">{eventLabel(s.distance, s.stroke)}</span>
                        {s.timeCs != null && <b className="tnum">{formatTime(s.timeCs)}</b>}
                      </span>
                    ))}
                    {upcomingEntries.length > 8 && (
                      <span className="agenda-row agenda-more">
                        + {upcomingEntries.length - 8} autre{upcomingEntries.length - 8 > 1 ? 's' : ''} épreuve
                        {upcomingEntries.length - 8 > 1 ? 's' : ''}
                      </span>
                    )}
                  </span>
                )}
              </button>
            </Section>
          )}

          {clubMeet && (
            <Section
              title={clubMeet.meet.startDate <= today ? 'Compétition en cours' : 'Prochaine compétition'}
              action={
                <button className="section-link" onClick={() => navigate(`/meet/${clubMeet.meet.id}`)}>
                  Programme
                </button>
              }
            >
              <button className="card club-event-card" onClick={() => navigate(`/meet/${clubMeet.meet.id}`)}>
                <div className="hstack between">
                  <div className="grow">
                    <div style={{ fontWeight: 700, fontSize: 18 }}>{clubMeet.meet.name}</div>
                    <div className="muted small" style={{ marginTop: 2 }}>
                      {[formatRange(clubMeet.meet.startDate, clubMeet.meet.endDate), clubMeet.meet.city, courseLabel(clubMeet.meet.course)]
                        .filter(Boolean)
                        .join('\u00a0· ')}
                    </div>
                  </div>
                  <span className="badge first" style={{ height: 24, fontSize: 12 }}>
                    {meetBadge(clubMeet.meet.startDate, today)}
                  </span>
                </div>
                <div className="club-event-meta">
                  {clubMeet.groups && <span>{clubMeet.groups}</span>}
                  <span>
                    {clubMeet.names.length} nageur{clubMeet.names.length > 1 ? 's' : ''} de l’ESN engagé{clubMeet.names.length > 1 ? 's' : ''} :{' '}
                    {clubMeet.names.length > 1 ? `${clubMeet.names.slice(0, -1).join(', ')} et ${clubMeet.names[clubMeet.names.length - 1]}` : clubMeet.names[0]}
                  </span>
                </div>
              </button>
            </Section>
          )}

          {!upcoming && !clubMeet && clubNext && cal && (
            <Section
              title={clubNext.start <= today ? 'Compétition en cours' : 'Prochaine compétition'}
              action={
                <button className="section-link" onClick={() => navigate('/meets')}>
                  Calendrier
                </button>
              }
            >
              <ClubEventCard ev={clubNext} cal={cal} />
            </Section>
          )}

          {lastMeet && (
            <Section
              title="Dernière compétition"
              action={
                <button className="section-link" onClick={() => navigate('/meets')}>
                  Toutes
                </button>
              }
            >
              <TimelineMeetCard entry={lastMeet} swimmer={swimmer} pbFlags={pbFlags} />
            </Section>
          )}

          {recentPBs.length > 0 && (
            <Section
              title="Derniers records"
              action={
                <button className="section-link" onClick={() => navigate('/records')}>
                  Tous
                </button>
              }
            >
              <div className="tiles">
                {recentPBs.map((s) => {
                  const info = pbFlags.get(s.id)!;
                  return (
                    <button
                      key={s.id}
                      className="tile"
                      style={{ border: 0, textAlign: 'left' }}
                      onClick={() => navigate(`/event/${swimmer.id}/${s.course}/${s.distance}/${s.stroke}`)}
                    >
                      <div className="hstack" style={{ gap: 8 }}>
                        <StrokeTag stroke={s.stroke} distance={s.distance} size={28} />
                        <div
                          className="tile-label grow"

                        >
                          {STROKE_BY_ID[s.stroke].label} · {courseLabel(s.course)}
                        </div>
                      </div>
                      <div className="tile-value tnum" style={{ marginTop: 10 }}>
                        {formatTime(s.timeCs)}
                      </div>
                      <div className="tile-sub good">
                        {formatDelta(info.deltaCs ?? 0)} · {swimDate(s)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </Section>
          )}
          {strengths.length > 0 && (
            <Section title="Profil par nage">
              <div className="list stroke-profile">
                {strengths.map((st) => {
                  const best = summary.strokePoints.find((x) => x.stroke === st.stroke)?.best;
                  const label = STROKE_BY_ID[st.stroke].label;
                  const body = (
                    <>
                      <span className="sp-name">
                        <StrokeDot stroke={st.stroke} />
                        <b>{label}</b>
                        {st.best && <span className="badge first">Nage forte</span>}
                      </span>
                      <span className="sp-pts tnum">{st.points != null ? <><b>{st.points}</b> pts</> : <span className="muted">pas encore nagée</span>}</span>
                      <span className="sp-bar" aria-hidden="true">
                        <i style={{ width: `${Math.round(st.ratio * 100)}%`, background: `var(${STROKE_BY_ID[st.stroke].colorVar})` }} />
                      </span>
                      {best && (
                        <span className="sp-sub">
                          {eventLabel(best.distance, best.stroke)} en <span className="tnum">{formatTime(best.timeCs!)}</span> · {courseLabel(best.course)} · {swimDate(best)}
                        </span>
                      )}
                    </>
                  );
                  return best ? (
                    <button key={st.stroke} className="sp-row" onClick={() => navigate(`/event/${id}/${best.course}/${best.distance}/${best.stroke}`)} aria-label={`${label} : ${st.points} points${st.best ? ', nage la plus forte' : ''}, meilleure épreuve ${eventLabel(best.distance, best.stroke)} en ${formatTime(best.timeCs!)}`}>
                      {body}
                    </button>
                  ) : (
                    <div key={st.stroke} className="sp-row none">{body}</div>
                  );
                })}
              </div>
              <div className="section-foot">Points World Aquatics de la meilleure course de chaque nage, et l’épreuve qui les a rapportés : plus il y a de points, plus le temps est rapide.</div>
            </Section>
          )}
          {bests.length > 0 && (
            <Section title="Meilleurs temps" action={<button className="section-link" onClick={openFor('/records')}>Détail</button>}>
              <div className="card bt-table">
                <div className="bt-head" aria-hidden="true">
                  <span>Épreuve</span>
                  <span>25 m</span>
                  <span>50 m</span>
                </div>
                {bests.map((r) => (
                  <button
                    key={`${r.distance}-${r.stroke}`}
                    className="bt-row"
                    onClick={() => navigate(`/event/${id}/${r.scm ? 'SCM' : 'LCM'}/${r.distance}/${r.stroke}`)}
                  >
                    <span className="bt-event">
                      <StrokeDot stroke={r.stroke} />
                      {eventLabel(r.distance, r.stroke)}
                    </span>
                    {[r.scm, r.lcm].map((b, i) => (
                      <span key={i} className="bt-cell">
                        {b ? (
                          <>
                            <b className="tnum">{formatTime(b.timeCs)}</b>
                            <small>{[pointsFor(b, swimmer) != null ? `${pointsFor(b, swimmer)} pts` : null, b.date.slice(0, 4)].filter(Boolean).join(' · ')}</small>
                          </>
                        ) : (
                          <span className="muted">–</span>
                        )}
                      </span>
                    ))}
                  </button>
                ))}
              </div>
              <div className="section-foot">Meilleur temps en compétition de chaque épreuve, avec ses points World Aquatics et son année. Touchez une épreuve pour sa courbe.</div>
            </Section>
          )}

          {held.length > 0 && (
            <Section title="Records du club" action={<button className="section-link" onClick={() => navigate('/club-records')}>Tous</button>}>
              <div className="list">
                {held.slice(0, 12).map((h) => (
                  <div key={`${h.band.id}-${h.course}-${h.swim.distance}-${h.swim.stroke}`} className="row">
                    <StrokeTag stroke={h.swim.stroke} distance={h.swim.distance} />
                    <div className="row-body">
                      <div className="row-title">
                        {eventLabel(h.swim.distance, h.swim.stroke)} · {courseLabel(h.course)}
                      </div>
                      <div className="row-sub">
                        {h.band.id === 'all' ? (recordComplete(h.course, h.swim.distance, h.swim.stroke) ? 'Record absolu du club' : 'Meilleur temps connu du club') : h.band.label} · {swimDate(h.swim)}
                      </div>
                    </div>
                    <span className="time-big tnum">{formatTime(h.swim.timeCs)}</span>
                  </div>
                ))}
              </div>
              {held.length > 12 && <div className="section-foot">Et {held.length - 12} autres records du club.</div>}
            </Section>
          )}
        </div>

        <div className="col">
          {!swimmer.former && <LevelGoals swimmer={swimmer} swims={mine} includeTraining={include} />}

          {!swimmer.former && <QualifyingGoals swimmer={swimmer} swims={mine} />}

          {!swimmer.former && <AllroundCard swimmer={swimmer} swims={mine} />}

          <SwimmerMedals swimmer={swimmer} swims={mine} meetsById={meetsById} pbFlags={pbFlags} />

          {ranks.length > 0 && (
            <Section
              title="Classements nationaux"
              footer="Meilleurs rangs de la dernière saison de chaque bassin (25 m et 50 m), dans la catégorie d’âge ou au classement général, publiés sur swimrankings.net."
            >
              <div className="list">
                {ranks.map((r) => (
                  <button key={`${r.course}-${r.distance}-${r.stroke}`} className="row" onClick={() => navigate(`/event/${id}/${r.course}/${r.distance}/${r.stroke}`)}>
                    <StrokeTag stroke={r.stroke} distance={r.distance} />
                    <div className="row-body">
                      <div className="row-title">
                        {eventLabel(r.distance, r.stroke)} · {courseLabel(r.course)}
                      </div>
                      <div className="row-sub">
                      {r.label} · {seasonShort(r.season)}
                    </div>
                    </div>
                    <div className="row-end">
                      <div style={{ textAlign: 'right' }}>
                        <div className="time-big tnum">{rankLabel(r.rank)}</div>
                        {r.of != null && <div className="small muted tnum">sur {r.of}</div>}
                      </div>
                      <Icon name="chevronRight" className="chev" />
                    </div>
                  </button>
                ))}
              </div>
            </Section>
          )}

          {seasons.length > 0 && (
            <Section title="Saison par saison">
              <div className="card season-table">
                <div className="st-head" aria-hidden="true">
                  <span>Saison</span>
                  <span>Compét.</span>
                  <span>Courses</span>
                  <span>Records</span>
                  <span>Points</span>
                </div>
                {seasons.map((s) => (
                  <div key={s.season} className="st-row">
                    <span>{seasonLabel(s.season).replace('Saison ', '')}</span>
                    <span className="tnum">{s.meets}</span>
                    <span className="tnum">{s.races}</span>
                    <span className="tnum">{s.pbs}</span>
                    <span className="tnum">{s.bestPoints ?? '–'}</span>
                  </div>
                ))}
              </div>
              <div className="section-foot">Records : records personnels battus dans la saison. Points : meilleur total World Aquatics d’une course.</div>
            </Section>
          )}

          <Section>
            <div className="list">
              <Row icon="list" title="Toutes les courses" value={count} chevron onClick={() => navigate(`/swimmer/${id}/history`)} />
              <Row icon="chart" iconBg="#30d158" title="Progression" chevron onClick={openFor('/progress')} />
              <Row icon="target" iconBg="var(--lvl-trident)" title="Niveaux FFBN" chevron onClick={openFor('/levels')} />
              <Row icon="medal" iconBg="#f5a400" title="Trophées" value={`${unlocked}/${trophies.length}`} chevron onClick={openFor('/progress')} />
              {swimmer.swimrankingsId && <Row title="Profil sur swimrankings.net" href={swimrankingsUrl(swimmer.swimrankingsId)} external />}
              <div className="field">
                <span className="label grow">{swimmer.gender === 'F' ? 'Suivre cette nageuse' : 'Suivre ce nageur'}</span>
                <Toggle
                  on={swimmer.favorite || swimmer.relation === 'child'}
                  onChange={(v) => actions.follow(id, v)}
                  label={swimmer.gender === 'F' ? 'Suivre cette nageuse' : 'Suivre ce nageur'}
                />
              </div>
            </div>
          </Section>

          <div className="section-foot profile-updated">
            <Icon name="sparkles" /> Fiche mise à jour automatiquement : résultats des compétitions
            {lastCheck ? ` vérifiés ${sinceLabel(lastCheck)}` : ' vérifiés à chaque ouverture'} (toutes les 3 h, toutes les 5 min pendant un week-end de
            compétition) ; historique et classements nationaux dès leur publication par le club.
          </div>

          {children}
        </div>
      </div>
    </>
  );
}

/** « à l'instant », « il y a 25 min », « il y a 3 h », « il y a 2 jours ». */
function sinceLabel(at: number): string {
  const min = Math.round((Date.now() - at) / 60000);
  if (min < 2) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.round(h / 24);
  return `il y a ${d} jour${d > 1 ? 's' : ''}`;
}

/** +38, −12 (vrai signe moins), = */
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : '=');

/** Progression de l'en-tête : gain de points d'une saison sur l'autre, saison en cours à part, courbe des saisons. */
function HeroTrend({ trend }: { trend: PointsTrend }) {
  const w = 180;
  const h = 44;
  const pad = 5;
  const vals = trend.seasons.map((s) => s.points);
  const min = Math.min(...vals);
  const span = Math.max(...vals) - min || 1;
  const x = (i: number) => pad + (i * (w - 2 * pad)) / (vals.length - 1);
  const y = (v: number) => pad + (h - 2 * pad) * (1 - (v - min) / span);
  const pt = (i: number) => `${x(i).toFixed(1)},${y(vals[i]).toFixed(1)}`;
  const line = vals.map((_, i) => pt(i)).join(' ');
  // Saison en cours : dernier tronçon en pointillé et point creux (pas encore une saison complète)
  const solid = trend.ongoing ? vals.slice(0, -1).map((_, i) => pt(i)).join(' ') : line;
  const area = `M${x(0).toFixed(1)},${h} L${line.split(' ').join(' L')} L${x(vals.length - 1).toFixed(1)},${h} Z`;
  const last = trend.seasons[trend.seasons.length - 1];
  // Sans progression calculable (une saison terminée seulement) : la meilleure saison terminée
  const done = trend.ongoing ? trend.seasons[trend.seasons.length - 2] : last;
  return (
    <div className="hero-trend">
      <div className="hero-trend-text">
        <div className="hero-kicker">Progression</div>
        {trend.delta != null ? (
          <>
            <div className="hero-trend-delta">
              <b className="tnum">{signed(trend.delta)}</b>&nbsp;pts
            </div>
            <div className="hero-trend-sub">
              par rapport à {seasonShort(trend.previous!)}
            </div>
          </>
        ) : (
          <>
            <div className="hero-trend-delta">
              <b className="tnum">{done.points}</b>&nbsp;pts
            </div>
            <div className="hero-trend-sub">saison {seasonShort(done.season)}</div>
          </>
        )}
        {trend.ongoing && <div className="hero-trend-sub">en cours&nbsp;: {trend.ongoing.points}&nbsp;pts</div>}
      </div>
      <div className="hero-trend-chart">
        <svg
          className="hero-spark"
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Meilleurs points par saison : ${trend.seasons.map((s) => `${seasonShort(s.season)} ${s.points}`).join(', ')}`}
        >
          <path d={area} fill="rgba(255, 255, 255, 0.14)" />
          <polyline points={solid} fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {trend.ongoing && (
            <polyline
              points={`${pt(vals.length - 2)} ${pt(vals.length - 1)}`}
              fill="none"
              stroke="#fff"
              strokeWidth="2"
              strokeDasharray="3 3"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <circle
            cx={x(vals.length - 1)}
            cy={y(last.points)}
            r="3.5"
            fill={trend.ongoing ? '#1f4dbf' : '#fff'}
            stroke="#fff"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="hero-trend-axis" aria-hidden="true">
          <span>{seasonShort(trend.seasons[0].season)}</span>
          <span>{seasonShort(last.season)}</span>
        </div>
      </div>
    </div>
  );
}
