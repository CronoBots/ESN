import { useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { smooth } from '../lib/motion';
import { actions, useData } from '../store/store';
import { fullName, isActiveMember, swimsOf, usePbFlags } from '../store/hooks';
import { Avatar, Empty, Row, Section, StrokeDot, Toggle, BrandLogo } from './ui';
import { Icon, type IconName } from './Icon';
import { CLUB } from '../club';
import { TimelineMeetCard, trendLabel, useTimeline } from './MeetTimeline';
import { navigate } from '../router';
import { achievements, chronoCompare, swimmerSummary } from '../lib/stats';
import { todayISO, formatDate, formatRange, meetBadge, seasonOf, seasonShort, seasonLabel, sportAge } from '../lib/dates';
import { courseLabel, eventLabel, STROKE_BY_ID } from '../lib/events';
import { formatTime } from '../lib/time';
import { LEVELS } from '../lib/levels';
import { ageCategory } from '../lib/ageCategory';
import { rankLabel } from '../lib/rankings';
import { bestPerformances, bestTimesTable, clubRecordsHeld, esnArrival, pointsTrend, recordsByBand, seasonsSummary, strokeProfile, topRanks, type PointsTrend } from '../lib/profile';
import { qualificationHighlights, qualifyingSummary } from '../lib/qualifying';
import { groupsLabel, publishedMeet, upcomingClubEvents } from '../lib/clubCalendar';
import { swimrankingsUrl } from '../lib/swimrankings';
import { deName } from '../lib/text';
import { gapLabel, LevelGoals, useLevelGoals } from './Levels';
import { AllroundCard, championshipShort, QualifyingGoals, useQualifying } from './Qualifying';
import { otherClubMedals, SHOW_MEDAL_COUNTS } from '../lib/medals';
import { ClubEventCard, useClubCalendar } from './ClubCalendar';
import { ClubReminders } from './ClubNews';
import { openGroupSheet } from './GroupSheet';
import { SeasonRecapCard } from './SeasonRecap';
import { recapSeason } from '../lib/seasonRecap';
import { NextMeetCard } from './NextMeet';
import { useMedia, useWide } from './Desk';
import { Roll } from './Roll';
import { openPhotoHelp, usePhotoMissing } from './PhotoHelp';
import { awaitingMeets, findResultsNow, useSyncStatus } from '../screens/autoResults';
import { FollowButton, groupName, isFollowed } from '../screens/Club';
import type { Swimmer } from '../store/types';

/** Espace insécable (« 6 limites », « 2 Mistral » ne se coupent pas). */
const NB = '\u00a0';

/**
 * Fiche complète d'un nageur : la même sur l'accueil (nageur choisi) et sur la page d'un nageur du
 * club. Tout y est, sans rien à deviner : ce qui arrive, ce qui vient de se passer, ses meilleurs
 * temps, ses records, ses objectifs, son parcours saison par saison. Tout est recalculé à partir des
 * données : la fiche se met à jour d'elle-même (résultats, historique, classements).
 *
 * `home` : sur l'accueil (pas de bouton « Afficher sur l'accueil ») ; `afterHero` : bandeau sous l'en-tête
 * (installation) ; `children` : à la fin de la 2e colonne (la vie du club, sur l'accueil).
 */

export function SwimmerFile({ swimmer, home, afterHero, children }: { swimmer: Swimmer; home?: boolean; afterHero?: ReactNode; children?: ReactNode }) {
  const wide = useWide();
  const twoCols = useMedia('(min-width: 1100px)');
  const data = useData();
  const pbFlags = usePbFlags();
  const id = swimmer.id;
  const include = false;
  const mine = swimsOf(data.swims, id);
  const summary = useMemo(() => swimmerSummary(mine, swimmer, include, pbFlags), [mine, swimmer, include, pbFlags]);
  const today = todayISO();
  const age = sportAge(swimmer.birthYear);

  // Prochaine compétition : inscriptions à venir ou compétition en cours
  const upcoming = useMemo(() => {
    const meetIds = new Set(mine.filter((s) => s.meetId).map((s) => s.meetId!));
    return data.meets
      .filter((m) => (m.endDate ?? m.startDate) >= today && meetIds.has(m.id))
      .sort((a, b) => (a.startDate < b.startDate ? -1 : 1))[0];
  }, [data.meets, mine, today]);
  const upcomingEntries = upcoming ? mine.filter((s) => s.meetId === upcoming.id).sort(chronoCompare) : [];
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
  const timeline = useTimeline(swimmer);
  // Compétition en cours : ses résultats (records perso, progression) s'affichent dans son cadre, au-dessus ;
  // « Dernière compétition » montre alors la précédente, au lieu de répéter la même
  const currentEntry = upcoming && upcoming.startDate <= today ? timeline.find((e) => e.meet?.id === upcoming.id) : undefined;
  const lastMeet = [...timeline].reverse().find((e) => e.startDate <= today && e !== currentEntry);
  const syncing = useSyncStatus() != null;

  const trophies = useMemo(() => achievements(mine, swimmer, data.meets, pbFlags), [mine, swimmer, data.meets, pbFlags]);
  const bests = useMemo(() => bestTimesTable(mine), [mine]);
  const held = useMemo(() => (swimmer.member ? clubRecordsHeld(data.swims, data.swimmers, swimmer, data.officialRecords) : []), [data.swims, data.swimmers, swimmer, data.officialRecords]);
  const seasons = useMemo(() => seasonsSummary(mine, swimmer, pbFlags), [mine, swimmer, pbFlags]);
  const ranks = useMemo(() => topRanks(data.rankings, id), [data.rankings, id]);
  const levelGoals = useLevelGoals(swimmer, mine);
  // Début d'année : les niveaux de l'année précédente, avec leur année, jusqu'au premier niveau de la nouvelle
  const levelsNow = LEVELS.some((l) => levelGoals.reached[l]);
  const reached = levelsNow ? levelGoals.reached : levelGoals.reachedBefore;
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
  const esn = isActiveMember(swimmer);
  // Nageur du club sans photo : la pastille et un bouton expliquent comment en ajouter une (SplashMe)
  const photoMissing = usePhotoMissing(swimmer);
  const club = esn ? CLUB.name : swimmer.former ? 'Ancien membre de l’ESN' : swimmer.club;
  // Groupe d'entraînement (liste du club) et prénom de son entraîneur (calendrier du club) : « Groupe B · Emilie » ;
  // d'un toucher, les horaires et les nageurs du groupe
  const group =
    esn && swimmer.group
      ? [groupName(data.settings.club?.groups ?? [], swimmer.group), cal?.groupNames?.[swimmer.group]].filter(Boolean).join(' · ')
      : undefined;
  // Catégorie d'âge FFBN (« Benjamine ») des nageurs du club
  const category = esn ? ageCategory(age, swimmer.gender) : undefined;
  // Arrivé d'un autre club : depuis quand à l'ESN (première course pour l'ESN) et le club d'avant ; le détail
  // (dernière course pour l'ancien club) est dans l'historique
  const arrival = esn ? esnArrival(mine) : undefined;
  // Saisons de compétition nagées (septembre → août) : « 1re saison », « 3e saison »
  const seasonCount = seasons.length;
  // Meilleure performance : la course qui rapporte le plus de points
  const signature = summary.bestPoints;
  const strengths = strokeProfile(summary.strokePoints);
  // Spécialités : les deux nages qui rapportent le plus de points
  const specialties = strengths.filter((x) => x.points).sort((a, b) => b.points! - a.points!).slice(0, 2);
  // Meilleures performances : les 5 épreuves les plus fortes, avec le rang belge de leur saison
  const topPerfs = useMemo(() => bestPerformances(bests, swimmer, data.rankings), [bests, swimmer, data.rankings]);
  // Catégories d'âge des rangs belges affichés (souvent une seule : « filles nées en 2012 »)
  const rankCats = useMemo(() => [...new Set(topPerfs.flatMap((p) => (p.rank ? [p.rank.category] : [])))], [topPerfs]);
  // Progression saison par saison et qualifications aux championnats (temps limites publiés)
  const trend = useMemo(() => pointsTrend(seasons, seasonOf(today)), [seasons, today]);
  const qualifying = useQualifying();
  const quals = useMemo(
    () => (qualifying ? qualificationHighlights(qualifyingSummary(qualifying, swimmer, mine, today)) : null),
    [qualifying, swimmer, mine, today],
  );
  const closest = quals?.closest;
  // Fiche de profil : identité (faits), chiffres clés, palmarès ; chaque élément ouvre son détail
  const medals = SHOW_MEDAL_COUNTS && !swimmer.former ? summary.medals : null;
  const bestRank = ranks[0];
  const facts: { label: string; value: string }[] = [
    ...(swimmer.birthYear ? [{ label: swimmer.gender === 'F' ? 'Née en' : 'Né en', value: String(swimmer.birthYear) }] : []),
    ...(age != null ? [{ label: 'Âge', value: `${age}${NB}ans` }] : []),
    ...(seasonCount ? [{ label: seasonCount > 1 ? 'Saisons' : 'Saison', value: seasonCount === 1 ? '1re' : String(seasonCount) }] : []),
    { label: summary.meets > 1 ? 'Compétitions' : 'Compétition', value: String(summary.meets) },
  ];
  // Arrivé d'un autre club : médailles gagnées pour lui (places relevées) et compétitions dont les places manquent
  const fromOther = useMemo(() => (medals ? otherClubMedals(mine, id) : null), [medals, mine, id]);
  const kpis: { key: string; label: string; value: string; unit?: string; sub?: ReactNode; note?: string; open?: () => void }[] = [];
  if (signature)
    kpis.push({
      key: 'best',
      label: 'Meilleure perf.',
      value: String(signature.points),
      unit: 'pts',
      sub: `${eventLabel(signature.swim.distance, signature.swim.stroke)}${NB}· ${formatTime(signature.swim.timeCs!)}`,
      open: () => navigate(`/event/${id}/${signature.swim.course}/${signature.swim.distance}/${signature.swim.stroke}`),
    });
  if (bestRank)
    kpis.push({
      key: 'rank',
      label: 'Classement belge',
      value: rankLabel(bestRank.rank),
      unit: bestRank.of ? `sur${NB}${bestRank.of}` : undefined,
      sub: `${eventLabel(bestRank.distance, bestRank.stroke)}${NB}· ${courseLabel(bestRank.course)}`,
      open: () => navigate(`/event/${id}/${bestRank.course}/${bestRank.distance}/${bestRank.stroke}`),
    });
  if (medals && medals.total > 0)
    kpis.push({
      key: 'medals',
      label: 'Médailles',
      value: String(medals.total),
      sub: (
        <span className="pcard-medals" aria-label={`${medals.gold} en or, ${medals.silver} en argent, ${medals.bronze} en bronze`}>
          {(['gold', 'silver', 'bronze'] as const)
            .filter((k) => medals[k] > 0)
            .map((k) => (
              <span key={k} className={`medal-${k}`}>
                <span className="medal-dot" aria-hidden="true" /> {medals[k]}
              </span>
            ))}
        </span>
      ),
      note: fromOther?.other
        ? `dont ${medals.total - fromOther.other}${NB}avec l’ESN`
        : fromOther?.pendingMeets
          ? 'autres clubs à venir'
          : undefined,
      open: () => navigate(`/swimmer/${id}/history?filtre=medailles`),
    });
  // Les records perso de la saison en cours sont déjà dans le bloc « Saison » plus bas (et le nombre de courses
  // dans « Toutes les courses ») : ils ne sont repris ici que s'ils manquent ailleurs ou pour avoir au moins deux chiffres
  const seasonShown = useMemo(() => recapSeason(mine, today) === seasonOf(today), [mine, today]);
  if (!seasonShown || kpis.length < 2)
    kpis.push({
      key: 'pb',
      label: 'PB cette saison',
      value: String(summary.pbsThisSeason),
      sub: summary.pbsThisSeason ? `record${summary.pbsThisSeason > 1 ? 's' : ''} perso battu${summary.pbsThisSeason > 1 ? 's' : ''}` : 'pas encore cette saison',
    });
  if (kpis.length < 2) kpis.push({ key: 'races', label: races > 1 ? 'Courses' : 'Course', value: String(races), sub: 'en compétition' });

  const palmares: { key: string; kind: string; icon: IconName; title: string; detail: string; open: () => void }[] = [];
  for (const { championship: c, events } of quals?.qualified ?? [])
    palmares.push({
      key: `q${c.id}`,
      kind: 'qual',
      icon: 'check',
      title: championshipShort(c),
      detail: c.provisional
        ? `${events.length}${NB}limite${events.length > 1 ? 's' : ''} atteinte${events.length > 1 ? 's' : ''} · limites ${c.limitsEdition}`
        : `${swimmer.gender === 'F' ? 'Qualifiée' : 'Qualifié'} · ${events.length}${NB}épreuve${events.length > 1 ? 's' : ''}`,
      open: () => document.getElementById('championnats')?.scrollIntoView({ behavior: smooth(), block: 'start' }),
    });
  if (closest && !quals?.qualified.length)
    palmares.push({
      key: 'near',
      kind: 'near',
      icon: 'stopwatch',
      title: `À ${gapLabel(closest.next!.gapCs!)} d’une limite`,
      detail: `${eventLabel(closest.distance, closest.stroke)} · ${championshipShort(closest.championship)}`,
      open: () => navigate(`/event/${id}/${closest.championship.course}/${closest.distance}/${closest.stroke}`),
    });
  if (held.length > 0)
    palmares.push({
      key: 'club',
      kind: 'record',
      icon: 'trophy',
      title: `${held.length}${NB}record${held.length > 1 ? 's' : ''} du club`,
      // Décompte par catégorie d'âge ; le détail des épreuves est sur la page des records du club
      detail: recordsByBand(held),
      open: () => navigate('/club-records'),
    });
  if (levelTotal > 0)
    palmares.push({
      key: 'levels',
      kind: 'level',
      icon: 'target',
      title: `${levelTotal}${NB}niveau${levelTotal > 1 ? 'x' : ''} FFBN${levelsNow ? '' : ` en${NB}${levelGoals.year - 1}`}`,
      detail: [...LEVELS]
        .reverse()
        .filter((l) => reached[l])
        .map((l) => `${reached[l]}${NB}${l}`)
        .join(' · '),
      open: openFor('/levels'),
    });

  const perfsSection = topPerfs.length > 0 && (
    <section className="pcard-section" aria-label="Meilleures performances">
      <h3 className="pcard-title">Meilleures performances</h3>
      <div className="pcard-table">
        <div className="pcard-tr pcard-th" aria-hidden="true">
          <span>Épreuve</span>
          <span>Temps</span>
          <span>Pts</span>
          <span>Rang BE</span>
        </div>
        {topPerfs.map(({ swim: sw, points, rank }) => (
          <button
            key={sw.id}
            className="pcard-tr"
            onClick={() => navigate(`/event/${id}/${sw.course}/${sw.distance}/${sw.stroke}`)}
          >
            {/* Lecteurs d'écran : la ligne en une phrase (les colonnes, faites pour l'œil, sont masquées) */}
            <span className="sr-only">
              {`${eventLabel(sw.distance, sw.stroke)} en ${courseLabel(sw.course)} : ${formatTime(sw.timeCs!)}, ${points} points${rank ? `, ${rankLabel(rank.rank)} en Belgique dans la catégorie ${rank.category}${rank.of != null ? ` sur ${rank.of} nageurs` : ''}` : ''}`}
            </span>
            <span className="pcard-ev" aria-hidden="true">
              <StrokeDot stroke={sw.stroke} />
              <span>
                {eventLabel(sw.distance, sw.stroke)}
                <small>
                  {courseLabel(sw.course)}&nbsp;·&nbsp;{sw.date.slice(0, 4)}
                </small>
              </span>
            </span>
            <b className="tnum" aria-hidden="true">
              {formatTime(sw.timeCs!)}
            </b>
            <span className="tnum" aria-hidden="true">
              {points}
            </span>
            <span className="tnum" aria-hidden="true">
              {rank ? (
                <>
                  {rankLabel(rank.rank)}
                  {rank.of ? <small>/{rank.of}</small> : null}
                </>
              ) : (
                <span className="muted">–</span>
              )}
            </span>
          </button>
        ))}
      </div>
      {rankCats.length > 0 && (
        <p className="pcard-note">
          Rang BE : rang belge dans la catégorie d’âge ({rankCats.join(', ')}), pour la saison de la course{topPerfs.some((p) => p.rank?.of) ? ' ; après la barre, le nombre de nageurs classés' : ''}.
        </p>
      )}
      {swimmer.swimrankingsId && rankCats.length > 0 && (
        <a className="pcard-more" href={swimrankingsUrl(swimmer.swimrankingsId)} target="_blank" rel="noreferrer">
          Vérifier les classements sur swimrankings.net
          <Icon name="external" className="chev" />
        </a>
      )}
      {bests.length > topPerfs.length && (
        <button className="pcard-more" onClick={openFor('/records')}>
          Tous les meilleurs temps · {bests.length}{NB}épreuves
          <Icon name="chevronRight" className="chev" />
        </button>
      )}
    </section>
  );
  const strokesSection = strengths.length > 0 && (
    <section className="pcard-section" aria-label="Profil par nage">
      <h3 className="pcard-title">Profil par nage</h3>
      <div className="pcard-strokes">
        {strengths.map((st) => (
          <div key={st.stroke} className={`pcard-stroke${st.points == null ? ' none' : ''}`}>
            <span className="pcard-stroke-name">
              <StrokeDot stroke={st.stroke} />
              {STROKE_BY_ID[st.stroke].label}
            </span>
            <span className="pcard-stroke-bar" aria-hidden="true">
              <i style={{ width: `${Math.round(st.ratio * 100)}%`, background: `var(${STROKE_BY_ID[st.stroke].colorVar})` }} />
            </span>
            <span className="pcard-stroke-pts tnum">{st.points != null ? st.points : '–'}</span>
          </div>
        ))}
      </div>
    </section>
  );
  const trendSection = trend && (
    <section className="pcard-section" aria-label="Progression">
      <h3 className="pcard-title">Progression</h3>
      <HeroTrend trend={trend} />
    </section>
  );

  // Deux colonnes (grand écran) : quand la colonne de gauche n'a ni compétition à venir ni dernière compétition
  // (onglet Nageur), les niveaux, la saison par saison et les liens y passent, pour équilibrer les colonnes
  const showUpcoming = !home && (!!upcoming || !!clubMeet || (!!clubNext && !!cal) || !!lastMeet);
  const light = twoCols && !showUpcoming;
  const levels = !swimmer.former && <LevelGoals swimmer={swimmer} swims={mine} />;
  const more = (
    <>
      {seasons.length > 1 && (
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
          <div className="section-foot">Records : records personnels battus dans la saison. Points : meilleur total World Aquatics d’une course.</div>
        </Section>
      )}

      <Section>
        <div className="list">
          <Row
            icon="list"
            title="Toutes les courses"
            sub={summary.distanceRaced ? `${(summary.distanceRaced / 1000).toLocaleString('fr-BE', { maximumFractionDigits: 1 })}${NB}km nagés en compétition` : undefined}
            value={count}
            chevron
            onClick={() => navigate(`/swimmer/${id}/history`)}
          />
          <Row
            icon="chart"
            iconBg="#30d158"
            title="Progression"
            sub={`Courbes par épreuve · ${unlocked}${NB}trophée${unlocked > 1 ? 's' : ''} sur ${trophies.length}`}
            chevron
            onClick={openFor('/progress')}
          />
          <Row
            icon="pool"
            iconBg="#2374d8"
            title="Course simulée"
            sub="Dans le même bassin que d’autres nageurs, un record ou un niveau"
            chevron
            onClick={() => navigate(`/course?nageurs=${id}`)}
          />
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
        <Icon name="sparkles" /> Fiche mise à jour automatiquement
        {lastCheck ? ` · résultats vérifiés ${sinceLabel(lastCheck)}` : ''}.
      </div>
    </>
  );

  return (
    <>
      <article className="pcard" aria-label={`Fiche ${deName(fullName(swimmer))}`}>
        {/* En-tête : photo, prénom et NOM, club */}
        <header className={`pcard-head${esn ? ' has-logo' : ''}`}>
          {/* Étage du haut : qui est le nageur (photo, nom, club) */}
          <div className="pcard-top">
            {/* Nageur du club sans photo : l'appareil photo sur la pastille explique comment en ajouter une */}
            {photoMissing ? (
              <button type="button" className="pcard-photo" onClick={() => openPhotoHelp(swimmer)} aria-label={`Ajouter une photo de ${swimmer.firstName}`}>
                <Avatar swimmer={swimmer} size={84} onBrand />
                <span className="pcard-photo-badge" aria-hidden="true">
                  <Icon name="camera" />
                </span>
              </button>
            ) : (
              <Avatar swimmer={swimmer} size={84} onBrand />
            )}
            <div className="pcard-id">
              <h2 className="pcard-name">
                <span className="pcard-first">{swimmer.firstName}</span> <FitLastName name={swimmer.lastName.toUpperCase()} />
              </h2>
              {club && <div className="pcard-club">{club}</div>}
              {arrival && (
                <div className="pcard-since">
                  Depuis {monthYearShort(arrival.firstTo)}
                  {arrival.from ? ` · avant\u00a0: ${arrival.from}` : ''}
                </div>
              )}
            </div>
          </div>
          {/* Étage du bas, sur toute la largeur : catégorie, groupe (d'un toucher : horaires et nageurs du groupe),
              nages fortes, bouton « Suivre » */}
          {(category || group || specialties.length > 0 || !home) && (
            <div className="pcard-meta">
              <div className="pcard-meta-main">
                {(category || group) && (
                  <div className="pcard-tags">
                    {category && (
                      <span className="pcard-tag cat" title="Catégorie d’âge (FFBN)">
                        <span className="sr-only">Catégorie d’âge : </span>
                        {category}
                      </span>
                    )}
                    {group && (
                      <button
                        type="button"
                        className="pcard-tag"
                        onClick={() => openGroupSheet(swimmer.group!, swimmer.id)}
                        aria-label={`${group} : horaires et nageurs du groupe`}
                      >
                        <Icon name="users" /> {group}
                        <Icon name="chevronRight" className="pcard-tag-chev" />
                      </button>
                    )}
                  </div>
                )}
                {/* Les deux nages qui rapportent le plus de points (voir « Profil par nage ») */}
                {specialties.length > 0 && (
                  <div className="pcard-strong">
                    <span>Nages fortes&nbsp;:</span> <b>{specialties.map((x) => STROKE_BY_ID[x.stroke].label).join(' · ')}</b>
                  </div>
                )}
              </div>
              {!home && <FollowButton swimmer={swimmer} />}
            </div>
          )}
          {/* Logo du club dans le coin, tout en blanc sur le bleu (comme l'écusson d'un maillot) */}
          {esn && <BrandLogo variant="mark" height={26} className="pcard-corner-logo" />}
        </header>

        {/* Identité sportive : intitulés en capitales, valeurs alignées */}
        <dl className="pcard-facts">
          {facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.label.startsWith('Né') ? f.value : <Roll text={f.value} id={`${id}-${f.label}`} />}</dd>
            </div>
          ))}
        </dl>

        {summary.races > 0 && (
          <section className="pcard-section" aria-label="Chiffres clés">
            <h3 className="pcard-title">Chiffres clés</h3>
            <div className="pcard-kpis" style={{ '--n': kpis.length } as CSSProperties}>
              {kpis.map((k) => {
                const body = (
                  <>
                    <span className="pcard-kpi-label">{k.label}</span>
                    <b className="pcard-kpi-value tnum">
                      <Roll text={k.value} id={`${id}-${k.key}`} />
                      {k.unit && <small>{NB}{k.unit}</small>}
                    </b>
                    {k.sub && <span className="pcard-kpi-sub">{k.sub}</span>}
                    {k.note && <span className="pcard-kpi-sub">{k.note}</span>}
                  </>
                );
                return k.open ? (
                  <button key={k.key} className="pcard-kpi" onClick={k.open}>
                    {body}
                  </button>
                ) : (
                  <div key={k.key} className="pcard-kpi">
                    {body}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {palmares.length > 0 && (
          <section className="pcard-section" aria-label="Palmarès">
            <h3 className="pcard-title">Palmarès</h3>
            <div className="pcard-list">
              {palmares.map((p) => (
                <button key={p.key} className={`pcard-row ${p.kind}`} onClick={p.open}>
                  <span className="pcard-row-ico" aria-hidden="true">
                    <Icon name={p.icon} />
                  </span>
                  <span className="pcard-row-body">
                    <b>{p.title}</b>
                    <span>{p.detail}</span>
                  </span>
                  <Icon name="chevronRight" className="chev" />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Ordinateur : meilleures performances à gauche, profil par nage et progression à droite */}
        {wide && perfsSection && (strokesSection || trendSection) ? (
          <div className="pcard-duo">
            {perfsSection}
            <div className="pcard-side">
              {strokesSection}
              {trendSection}
            </div>
          </div>
        ) : (
          <>
            {perfsSection}
            {strokesSection}
            {trendSection}
          </>
        )}

      </article>

      {!home && (
        <div className="file-actions">
          {(!isSelected || noneFollowed) && (
            <button
              className="btn block"
              onClick={() => {
                // Aucun nageur suivi : l'onglet Nageur afficherait « Quels nageurs suivre ? » ; ce nageur devient suivi
                if (noneFollowed) actions.follow(id, true);
                actions.selectSwimmer(id);
                navigate('/nageur');
              }}
            >
              <Icon name="person" /> Afficher dans l’onglet Nageur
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
            L’organisateur n’a pas encore publié les résultats : ils s’ajouteront tout seuls dès leur publication.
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

      {/* Rappels du club pour ce nageur : séance exceptionnelle, absence à signaler, infos pratiques, nouveautés */}
      {!swimmer.former && !home && <ClubReminders swimmers={[swimmer]} />}

      {/* Colonne 1 : ce qui arrive, ce qui vient de se passer, les meilleurs temps.
          Colonne 2 : objectifs, records, parcours, puis le club (sur l'accueil). */}
      <div className="home-cols">
        <div className="col">
          {upcoming && !home && (
            <Section
              title={upcoming.startDate <= today ? 'Compétition en cours' : 'Prochaine compétition'}
              action={
                <button className="section-link" onClick={() => navigate(`/meet/${upcoming.id}`)}>
                  Programme
                </button>
              }
            >
              <NextMeetCard
                meet={upcoming}
                entries={[{ swimmer, swims: upcomingEntries }]}
                badges={
                  currentEntry &&
                  (currentEntry.pbs > 0 || currentEntry.trend != null) && (
                    <span className="tl-badges agenda-badges">
                      {currentEntry.pbs > 0 && (
                        <span className="badge pb">
                          {currentEntry.pbs} record{currentEntry.pbs > 1 ? 's' : ''} perso
                        </span>
                      )}
                      {currentEntry.trend != null && (
                        <span className={`badge ${currentEntry.trend > 0 ? 'good' : ''}`} title="Meilleure performance comparée à la compétition précédente">
                          {trendLabel(currentEntry.trend)}
                        </span>
                      )}
                    </span>
                  )
                }
              />
            </Section>
          )}

          {clubMeet && !home && (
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

          {!home && !upcoming && !clubMeet && clubNext && cal && (
            <Section
              title={clubNext.start <= today ? 'Compétition en cours' : 'Prochaine compétition'}
              action={
                <button className="section-link" onClick={() => navigate('/agenda')}>
                  Calendrier
                </button>
              }
            >
              <ClubEventCard ev={clubNext} cal={cal} />
            </Section>
          )}

          {lastMeet && !home && (
            <Section
              title="Dernière compétition"
              action={
                <button className="section-link" onClick={openFor('/resultats?vue=mine')}>
                  Toutes
                </button>
              }
            >
              <TimelineMeetCard entry={lastMeet} swimmer={swimmer} pbFlags={pbFlags} />
            </Section>
          )}

          {/* Bilan de la saison, sans répéter la meilleure course ni le rang belge déjà en chiffres clés */}
          <SeasonRecapCard swimmer={swimmer} mine={mine} pbFlags={pbFlags} rankings={data.rankings} shown={{ best: signature?.swim, rank: bestRank }} />

          {light && levels}

          {light && more}


        </div>

        <div className="col">
          {!light && levels}

          {!swimmer.former && <QualifyingGoals swimmer={swimmer} swims={mine} />}

          {!swimmer.former && <AllroundCard swimmer={swimmer} swims={mine} />}

          {!light && more}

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
        {trend.delta != null ? (
          <>
            <div className={`hero-trend-delta${trend.delta > 0 ? ' up' : ''}`}>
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
        {/* La courbe s’étire en largeur ; le point final est posé en HTML pour rester rond. */}
        <div className="hero-spark-wrap">
          <svg
            className="hero-spark"
            viewBox={`0 0 ${w} ${h}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`Meilleurs points par saison : ${trend.seasons.map((s) => `${seasonShort(s.season)} ${s.points}`).join(', ')}`}
          >
            <path className="chart-area-in" d={area} style={{ fill: 'var(--trend-area)' }} />
            <polyline className="chart-draw" points={solid} fill="none" style={{ stroke: 'var(--trend-ink)' }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            {trend.ongoing && (
              <polyline
                points={`${pt(vals.length - 2)} ${pt(vals.length - 1)}`}
                fill="none"
                style={{ stroke: 'var(--trend-ink)' }}
                strokeWidth="2"
                strokeDasharray="3 3"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          <span
            className={`hero-spark-dot${trend.ongoing ? ' open' : ''}`}
            style={{ left: `${(x(vals.length - 1) / w) * 100}%`, top: y(last.points) }}
            aria-hidden="true"
          />
        </div>
        <div className="hero-trend-axis" aria-hidden="true">
          <span>{seasonShort(trend.seasons[0].season)}</span>
          <span>{seasonShort(last.season)}</span>
        </div>
      </div>
    </div>
  );
}

/** « oct. 2023 » */
const monthYearShort = (iso: string) => formatDate(iso).split('\u00a0').slice(1).join('\u00a0');

/**
 * Nom de famille de la carte sans coupure au milieu d'un mot : sur une ligne, en plus petit s'il le faut
 * (jusqu'à 22 px) ; sinon à la ligne entre deux mots (« VAN DAMME ») ; dans un mot seulement en dernier
 * recours. Recalculé quand la largeur change (rotation, fenêtre) et une fois la police chargée.
 */
function FitLastName({ name }: { name: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let width = -1;
    const fits = () => el.scrollWidth <= el.clientWidth + 1;
    const shrink = (min: number) => {
      el.style.fontSize = '';
      let size = parseFloat(getComputedStyle(el).fontSize) || 30;
      while (!fits() && size > min) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
      return fits();
    };
    const fit = () => {
      el.classList.remove('wrap', 'break');
      if (shrink(22)) return;
      el.classList.add('wrap');
      if (shrink(20)) return;
      el.classList.add('break');
    };
    fit();
    document.fonts?.ready.then(fit).catch(() => {});
    // Seulement quand la largeur change : la hauteur, elle, change avec la taille du nom
    const ro =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(([entry]) => {
            const w = Math.round(entry.contentRect.width);
            if (w === width) return;
            width = w;
            fit();
          });
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [name]);
  return (
    <span ref={ref} className="pcard-last">
      {name}
    </span>
  );
}
