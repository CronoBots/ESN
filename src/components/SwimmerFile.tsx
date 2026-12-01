import { useMemo, useState, type ReactNode } from 'react';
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
import { rankCategory, rankLabel, ranksFor } from '../lib/rankings';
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
import type { Swim, Swimmer } from '../store/types';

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
  // Accueil : la fiche s'ouvre sur l'essentiel (le profil complet à la demande) ; page du nageur : tout
  const [fullProfile, setFullProfile] = useState(!home);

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
  // Meilleure performance : la course qui rapporte le plus de points
  const signature = summary.bestPoints;
  const strengths = strokeProfile(summary.strokePoints);
  // Spécialités : les deux nages qui rapportent le plus de points
  const specialties = [...strengths].filter((x) => x.points).sort((a, b) => b.points! - a.points!).slice(0, 2);
  // Meilleures performances : une ligne par épreuve (le bassin qui rapporte le plus), les 5 plus fortes, avec le rang belge
  const topPerfs = useMemo(() => {
    const out: { swim: Swim; points: number; rank?: { rank: number; of?: number } }[] = [];
    for (const r of bests) {
      const opts = [r.scm, r.lcm].filter((x): x is NonNullable<typeof x> => !!x).map((sw) => ({ swim: sw, points: pointsFor(sw, swimmer) ?? 0 }));
      const best = opts.sort((a, b) => b.points - a.points)[0];
      if (!best?.points) continue;
      // Rang dans la catégorie d'âge (le classement toutes catégories ne se compare pas d'une ligne à l'autre)
      const rank = ranksFor(data.rankings, id, best.swim.course, best.swim.distance, best.swim.stroke).find((x) => rankCategory(x.label) !== 'tous âges');
      out.push({ ...best, rank: rank ? { rank: rank.rank, of: rank.of } : undefined });
    }
    return out.sort((a, b) => b.points - a.points).slice(0, 5);
  }, [bests, swimmer, data.rankings, id]);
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
  const kpis: { key: string; label: string; value: string; unit?: string; sub?: ReactNode; open?: () => void }[] = [];
  if (signature)
    kpis.push({
      key: 'best',
      label: 'Meilleure perf.',
      value: String(signature.points),
      unit: 'pts',
      sub: `${eventLabel(signature.swim.distance, signature.swim.stroke)} · ${formatTime(signature.swim.timeCs!)}`,
      open: () => navigate(`/event/${id}/${signature.swim.course}/${signature.swim.distance}/${signature.swim.stroke}`),
    });
  if (bestRank)
    kpis.push({
      key: 'rank',
      label: 'Classement belge',
      value: rankLabel(bestRank.rank),
      unit: bestRank.of ? `sur${NB}${bestRank.of}` : undefined,
      sub: `${eventLabel(bestRank.distance, bestRank.stroke)} · ${courseLabel(bestRank.course)}`,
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
      open: openFor('/progress'),
    });
  kpis.push({
    key: 'pb',
    label: 'PB cette saison',
    value: String(summary.pbsThisSeason),
    sub: summary.pbsThisSeason ? `record${summary.pbsThisSeason > 1 ? 's' : ''} perso battu${summary.pbsThisSeason > 1 ? 's' : ''}` : 'pas encore cette saison',
  });
  // Quatre chiffres au plus, toujours en carré : sinon le nombre de courses complète
  if (kpis.length < 4) kpis.push({ key: 'races', label: races > 1 ? 'Courses' : 'Course', value: String(races), sub: 'en compétition' });
  if (kpis.length === 3) kpis.pop();

  const palmares: { key: string; kind: string; icon: IconName; title: string; detail: string; open: () => void }[] = [];
  for (const { championship: c, events } of quals?.qualified.slice(0, 2) ?? [])
    palmares.push({
      key: `q${c.id}`,
      kind: 'qual',
      icon: 'check',
      title: championshipShort(c),
      detail: c.provisional
        ? `${events.length}${NB}limite${events.length > 1 ? 's' : ''} atteinte${events.length > 1 ? 's' : ''} · limites ${c.limitsEdition}`
        : `${swimmer.gender === 'F' ? 'Qualifiée' : 'Qualifié'} · ${events.length}${NB}épreuve${events.length > 1 ? 's' : ''}`,
      open: () => navigate('/championships'),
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
      detail: held
        .slice(0, 2)
        .map((h) => `${eventLabel(h.swim.distance, h.swim.stroke)} (${h.band.short})`)
        .join(' · ') + (held.length > 2 ? ` · +${held.length - 2}` : ''),
      open: () => navigate('/club-records'),
    });
  if (levelTotal > 0)
    palmares.push({
      key: 'levels',
      kind: 'level',
      icon: 'target',
      title: `${levelTotal}${NB}niveau${levelTotal > 1 ? 'x' : ''} FFBN`,
      detail: [...LEVELS]
        .reverse()
        .filter((l) => reached[l])
        .map((l) => `${reached[l]}${NB}${l}`)
        .join(' · '),
      open: openFor('/levels'),
    });

  return (
    <>
      <article className="pcard" aria-label={`Fiche de ${swimmer.firstName} ${swimmer.lastName}`}>
        {/* En-tête : photo, prénom et NOM, club */}
        <header className="pcard-head">
          <Avatar swimmer={swimmer} size={84} onBrand />
          <div className="pcard-id">
            <div className="pcard-first">{swimmer.firstName}</div>
            <h2 className="pcard-last">{swimmer.lastName.toUpperCase()}</h2>
            <div className="pcard-club">
              {!club && <img className="pcard-club-logo" src="./brand/esn-mark.png" alt="" />}
              <span>{club ?? 'Ecole Seraing Natation'}</span>
            </div>
            {specialties.length > 0 && (
              <div className="pcard-tags" aria-label="Spécialités">
                {specialties.map((x) => (
                  <span key={x.stroke} className="pcard-tag">
                    <StrokeDot stroke={x.stroke} />
                    {STROKE_BY_ID[x.stroke].label}
                  </span>
                ))}
              </div>
            )}
          </div>
          {!home && <FollowButton swimmer={swimmer} />}
        </header>

        {/* Identité sportive : intitulés en capitales, valeurs alignées */}
        <dl className="pcard-facts">
          {facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>

        {summary.races > 0 && (
          <section className="pcard-section" aria-label="Chiffres clés">
            <h3 className="pcard-title">Chiffres clés</h3>
            <div className="pcard-kpis">
              {kpis.map((k) => {
                const body = (
                  <>
                    <span className="pcard-kpi-label">{k.label}</span>
                    <b className="pcard-kpi-value tnum">
                      {k.value}
                      {k.unit && <small>{NB}{k.unit}</small>}
                    </b>
                    {k.sub && <span className="pcard-kpi-sub">{k.sub}</span>}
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

        {fullProfile && topPerfs.length > 0 && (
          <section className="pcard-section" aria-label="Meilleures performances">
            <h3 className="pcard-title">Meilleures performances</h3>
            <div className="pcard-table" role="table">
              <div className="pcard-tr pcard-th" role="row">
                <span role="columnheader">Épreuve</span>
                <span role="columnheader">Temps</span>
                <span role="columnheader">Pts</span>
                <span role="columnheader">Rang BE</span>
              </div>
              {topPerfs.map(({ swim: sw, points, rank }) => (
                <button
                  key={sw.id}
                  className="pcard-tr"
                  role="row"
                  onClick={() => navigate(`/event/${id}/${sw.course}/${sw.distance}/${sw.stroke}`)}
                  aria-label={`${eventLabel(sw.distance, sw.stroke)} en ${courseLabel(sw.course)} : ${formatTime(sw.timeCs!)}, ${points} points${rank ? `, ${rankLabel(rank.rank)} en Belgique` : ''}`}
                >
                  <span className="pcard-ev" role="cell">
                    <StrokeDot stroke={sw.stroke} />
                    <span>
                      {eventLabel(sw.distance, sw.stroke)}
                      <small>
                        {courseLabel(sw.course)} · {sw.date.slice(0, 4)}
                      </small>
                    </span>
                  </span>
                  <b className="tnum" role="cell">{formatTime(sw.timeCs!)}</b>
                  <span className="tnum" role="cell">{points}</span>
                  <span className="tnum" role="cell">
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
          </section>
        )}

        {fullProfile && strengths.length > 0 && (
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
        )}

        {fullProfile && trend && (
          <section className="pcard-section" aria-label="Progression">
            <h3 className="pcard-title">Progression</h3>
            <HeroTrend trend={trend} />
          </section>
        )}

        {home && (topPerfs.length > 0 || strengths.length > 0 || trend) && (
          <button className="pcard-more" onClick={() => setFullProfile((v) => !v)} aria-expanded={fullProfile}>
            {fullProfile ? 'Réduire le profil' : 'Voir le profil complet'}
            <Icon name="chevronRight" className={fullProfile ? 'up' : 'down'} />
          </button>
        )}
      </article>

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
          <path d={area} style={{ fill: 'var(--trend-area)' }} />
          <polyline points={solid} fill="none" style={{ stroke: 'var(--trend-ink)' }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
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
          <circle
            cx={x(vals.length - 1)}
            cy={y(last.points)}
            r="3.5"
            style={{ fill: trend.ongoing ? 'var(--trend-bg)' : 'var(--trend-ink)', stroke: 'var(--trend-ink)' }}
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
