import { useMemo, useState } from 'react';
import { useData } from '../store/store';
import { fullName, hasClubMembers, sortSwimmers, swimsOf, usePbFlags } from '../store/hooks';
import { ageAt, bandForAge, clubRecords, recordComplete, recordKey, type ClubRecord } from '../lib/clubRecords';
import { holderSwimmer, officialBest } from '../lib/officialRecords';

/** Ligne « Record du club » d'une épreuve : temps relevé ou record de la liste officielle du club. */
interface ClubRecordLine {
  key: string;
  timeCs: number;
  who: string;
  year?: string;
  /** Bassin du record de la liste quand ce n'est pas celui de la page. */
  pool?: string;
  own: boolean;
  /** Ligne correspondante dans les records du club (bonne liste, catégorie et épreuve). */
  to: string;
}
import { Avatar, Empty, NavBar, Section, Segmented, StrokeTag } from '../components/ui';
import { useWide, byPointer } from '../components/Desk';
import { Icon } from '../components/Icon';
import { ProgressChart, type ChartSeries } from '../components/Chart';
import { SwimRow } from '../components/SwimRow';
import { COURSES, distancesFor, eventLabel, courseLabel, isValidEvent } from '../lib/events';
import { countsForRecords, eventHistory, eventStats, pointsFor } from '../lib/stats';
import { swimDate } from '../lib/dates';
import { formatDelta, formatTime, pacePer100 } from '../lib/time';
import { navigate } from '../router';
import type { Course, Stroke } from '../store/types';
import { findResultsNow } from './autoResults';
import { addCompare, openComparePicker, type CompareCandidate } from '../components/ComparePicker';
import { LevelLadder, levelYear } from '../components/Levels';
import { levelStatus } from '../lib/levels';
import { QualifyingSection } from '../components/Qualifying';
import { NationalRankSection } from '../components/NationalRanks';
import { listName } from '../lib/text';

const COMPARE_COLORS = ['var(--chart-line)', 'var(--chart-2)', 'var(--chart-3)'];

export function EventDetail({ swimmerId, course, distance, stroke }: { swimmerId: string; course: Course; distance: number; stroke: Stroke }) {
  const wide = useWide();
  const data = useData();
  const pbFlags = usePbFlags();
  const swimmer = data.swimmers.find((s) => s.id === swimmerId);
  const include = data.settings.includeTraining;
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const meetsById = useMemo(() => new Map(data.meets.map((m) => [m.id, m])), [data.meets]);

  const history = useMemo(() => eventHistory(swimsOf(data.swims, swimmerId), swimmerId, course, distance, stroke), [data.swims, swimmerId, course, distance, stroke]);
  const stats = useMemo(() => eventStats(history, include), [history, include]);
  // Nageurs ayant nagé cette épreuve, avec leur meilleur temps (un seul passage sur les courses)
  const candidates = useMemo<CompareCandidate[]>(() => {
    const bestBy = new Map<string, number>();
    for (const x of data.swims) {
      if (x.swimmerId === swimmerId || x.course !== course || x.distance !== distance || x.stroke !== stroke) continue;
      if (x.timeCs == null || !countsForRecords(x, include)) continue;
      const b = bestBy.get(x.swimmerId);
      if (b == null || x.timeCs < b) bestBy.set(x.swimmerId, x.timeCs);
    }
    return data.swimmers.filter((s) => bestBy.has(s.id)).map((s) => ({ swimmer: s, bestCs: bestBy.get(s.id)! }));
  }, [data.swims, data.swimmers, swimmerId, course, distance, stroke, include]);
  const byId = new Map(candidates.map((c) => [c.swimmer.id, c]));
  // Raccourcis : les nageurs suivis (pas encore comparés), les autres via la recherche
  const shortcuts = sortSwimmers(candidates.map((c) => c.swimmer).filter((s) => (s.favorite || s.relation === 'child') && !compareIds.includes(s.id))).slice(0, 3);
  // Records du club sur cette épreuve : tous âges et à l'âge du nageur cette année.
  // Calculés avant le retour « Nageur introuvable » : les hooks restent les mêmes à chaque rendu,
  // même quand la fiche disparaît (doublon réuni par la liste du club, autre onglet).
  const clubRecs = useMemo(() => {
    if (!swimmer?.member || !hasClubMembers(data.swimmers)) return [];
    const band = bandForAge(ageAt({ date: `${new Date().getFullYear()}-01-01` }, swimmer));
    const k = recordKey(distance, stroke);
    // Record de la liste officielle du club s'il est plus rapide que les temps relevés (tous bassins, comme la liste)
    const pick = (bandId: string, rec: ClubRecord | undefined): ClubRecordLine | undefined => {
      const off = officialBest(data.officialRecords, swimmer.gender, bandId, distance, stroke);
      if (off && (!rec || off.timeCs < rec.swim.timeCs))
        return {
          key: `liste-${bandId}`,
          timeCs: off.timeCs,
          who: holderSwimmer(off, data.swimmers) ? fullName(holderSwimmer(off, data.swimmers)!) : listName(off.holder),
          year: off.date?.slice(0, 4),
          pool: off.course && off.course !== course ? courseLabel(off.course) : undefined,
          own: holderSwimmer(off, data.swimmers)?.id === swimmer.id,
          to: `/club-records?vue=liste&sexe=${swimmer.gender}&cat=${off.section}&epreuve=${distance}-${stroke}`,
        };
      return rec
        ? {
            key: rec.swim.id,
            timeCs: rec.swim.timeCs,
            who: fullName(rec.swimmer),
            year: rec.swim.date.slice(0, 4),
            own: rec.swimmer.id === swimmer.id,
            to: `/club-records?vue=${course}&sexe=${swimmer.gender}&age=${bandId}&epreuve=${distance}-${stroke}`,
          }
        : undefined;
    };
    const out: (ClubRecordLine & { label: string })[] = [];
    const atAge = band ? pick(band.id, clubRecords(data.swims, data.swimmers, { course, gender: swimmer.gender, band }).get(k)) : undefined;
    if (band && atAge) out.push({ label: `à ${band.label}`, ...atAge });
    const all = pick('all', clubRecords(data.swims, data.swimmers, { course, gender: swimmer.gender }).get(k));
    if (all && all.key !== atAge?.key) out.push({ label: 'tous âges', ...all });
    return out;
  }, [data.swims, data.swimmers, data.officialRecords, swimmer, course, distance, stroke]);

  if (!swimmer) {
    return (
      <>
        <NavBar title={eventLabel(distance, stroke)} back="/records" large={false} />
        <div className="page">
          <Empty icon="person" title="Nageur introuvable" />
        </div>
      </>
    );
  }

  const valid = history.filter((s) => countsForRecords(s, include));
  const series: ChartSeries[] = [
    {
      id: swimmer.id,
      label: swimmer.firstName,
      color: COMPARE_COLORS[0],
      points: valid.map((s) => ({
        date: s.date,
        dayRange: s.dayRange,
        cs: s.timeCs!,
        pb: pbFlags.get(s.id)?.isPB,
        swimId: s.id,
        label: s.meetId ? meetsById.get(s.meetId)?.name : s.context === 'training' ? 'Entraînement' : undefined,
      })),
    },
    ...compareIds
      .map((id, i) => {
        const sw = data.swimmers.find((s) => s.id === id);
        if (!sw) return null;
        return {
          id,
          label: sw.firstName,
          color: COMPARE_COLORS[(i + 1) % COMPARE_COLORS.length],
          points: eventHistory(data.swims, id, course, distance, stroke)
            .filter((s) => countsForRecords(s, include))
            .map((s) => ({ date: s.date, dayRange: s.dayRange, cs: s.timeCs!, swimId: s.id, label: s.meetId ? meetsById.get(s.meetId)?.name : undefined })),
        } as ChartSeries;
      })
      .filter((s): s is ChartSeries => !!s),
  ];
  const best = stats.best;
  // Niveaux FFBN de l'âge atteint cette année, comparés au record
  const levels = levelStatus(swimmer, course, distance, stroke, levelYear(), best?.timeCs);
  const bestPts = best ? pointsFor(best, swimmer) : null;
  const otherCourse: Course = course === 'SCM' ? 'LCM' : 'SCM';
  const otherValid = isValidEvent(distance, stroke, otherCourse);
  const go = (c: Course, d: number) => navigate(`/event/${swimmerId}/${c}/${d}/${stroke}`, { replace: true });

  return (
    <>
      <NavBar
        title={eventLabel(distance, stroke)}
        subtitle={`${fullName(swimmer)} · bassin de ${courseLabel(course)}`}
        back="/records"
        wide={wide}
        right={
          <button className="icon-btn" onClick={() => navigate(`/swimmer/${swimmer.id}`)} aria-label={`Fiche de ${fullName(swimmer)}`} title="Fiche du nageur">
            <Icon name="person" />
          </button>
        }
      />
      <div className={`page${wide ? ' wide' : ''}`}>
        <div className="stack" style={{ gap: 8 }}>
          <div className="chips">
            {distancesFor(stroke, course).map((d) => (
              <button key={d} className={`chip${d === distance ? ' active' : ''}`} onClick={() => go(course, d)}>
                {d} m
              </button>
            ))}
          </div>
          {otherValid && (
            <Segmented ariaLabel="Bassin" value={course} onChange={(c) => go(c, distance)} options={COURSES.map((c) => ({ id: c.id, label: `Bassin ${c.label}` }))} />
          )}
        </div>

        {valid.length === 0 ? (
          <div className="card" style={{ marginTop: 16 }}>
            <Empty
              icon="chart"
              title="Pas encore de temps"
              text={`Aucun ${eventLabel(distance, stroke)} en bassin de ${courseLabel(course)} pour ${swimmer.firstName}.`}
              action={
                <button className="btn small" onClick={() => findResultsNow(swimmer.firstName)}>
                  <Icon name="sparkles" /> Rechercher ses résultats
                </button>
              }
            />
          </div>
        ) : (
          <>
            <div className="card" style={{ marginTop: 16, padding: '18px 16px 8px' }}>
              <div className="hstack" style={{ alignItems: 'flex-start' }}>
                <StrokeTag stroke={stroke} distance={distance} size={44} />
                <div className="grow">
                  <div className="muted small" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em' }}>
                    Record personnel
                  </div>
                  <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.05 }} className="tnum">
                    {formatTime(best!.timeCs)}
                  </div>
                  <div className="muted small" style={{ marginTop: 2 }}>
                    {swimDate(best!)}
                    {best!.meetId && meetsById.get(best!.meetId) ? `\u00a0· ${meetsById.get(best!.meetId)!.name}` : ''}
                    {bestPts != null ? `\u00a0· ${bestPts}\u00a0pts` : ''}
                  </div>
                </div>
              </div>

              {clubRecs.length > 0 && (
                <div className="club-record-lines links">
                  {clubRecs.map(({ label, timeCs, who, year, pool, own, key, to }) => {
                    const gap = best?.timeCs != null ? best.timeCs - timeCs : 0;
                    const official = key.startsWith('liste-');
                    // Chaque ligne ouvre sa liste : la catégorie d'âge du record, pas « toutes catégories »
                    return (
                      <button key={label} className="club-record-line" onClick={() => navigate(to)}>
                        <Icon name="trophy" aria-hidden="true" />
                        <span>
                          {official || recordComplete(course, distance, stroke) ? 'Record du club' : 'Meilleur temps connu à l’ESN'} {label} :{' '}
                          {own ? (
                            <b>{swimmer.firstName} le détient ({formatTime(timeCs)})</b>
                          ) : (
                            <>
                              <b className="tnum">{formatTime(timeCs)}</b> · {who}
                              {year ? `, ${year}` : ''}
                              {pool ? ` (${pool})` : ''}
                              {gap > 0 ? <span className="muted tnum"> · encore {formatTime(gap)}</span> : null}
                            </>
                          )}
                        </span>
                        <Icon name="chevronRight" className="club-record-chev" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              )}

              {candidates.length > 0 && (
                <div className="compare-bar">
                  <div className="compare-label">Comparer avec</div>
                  <div className="compare-chips">
                    {compareIds.map((id, i) => {
                      const c = byId.get(id);
                      if (!c) return null;
                      return (
                        <button
                          key={id}
                          className="chip active"
                          onClick={() => setCompareIds((ids) => ids.filter((x) => x !== id))}
                          aria-label={`Retirer ${fullName(c.swimmer)} de la comparaison`}
                        >
                          <span className="line-key" style={{ background: COMPARE_COLORS[(i + 1) % COMPARE_COLORS.length] }} />
                          {c.swimmer.firstName}
                          <Icon name="close" />
                        </button>
                      );
                    })}
                    {shortcuts.map((o) => (
                      <button key={o.id} className="chip" onClick={() => setCompareIds((ids) => addCompare(ids, o.id))}>
                        <Avatar swimmer={o} size={20} />
                        {o.firstName}
                      </button>
                    ))}
                    <button
                      className="chip"
                      onClick={() =>
                        openComparePicker({
                          main: swimmer,
                          eventName: eventLabel(distance, stroke),
                          candidates,
                          initial: compareIds,
                          onDone: setCompareIds,
                        })
                      }
                    >
                      <Icon name="search" />
                      {compareIds.length || shortcuts.length ? 'Autre nageur' : 'Choisir un nageur'}
                    </button>
                  </div>
                </div>
              )}

              <div style={{ marginTop: 14 }}>
                <ProgressChart
                  series={series}
                  goalCs={levels?.next?.cs}
                  height={250}
                  onOpen={(id) => navigate(`/swim/${id}`)}
                  ariaLabel={`Progression sur ${eventLabel(distance, stroke)} : ${valid.length} temps, record ${formatTime(best!.timeCs)}`}
                />
                <div className="muted small center" style={{ padding: '4px 0 8px' }}>
                  Plus bas = plus rapide · cercle doré : record{levels?.next ? ` · pointillé : niveau ${levels.next.level}` : ''} · {byPointer('survolez', 'touchez')} la courbe, puis ouvrez la course
                </div>
              </div>
            </div>

            <Section title="Statistiques">
              <div className="tiles desk-more">
                {stats.count > 1 && (
                <div className="tile">
                  <div className="tile-label">Progression totale</div>
                  <div className={`tile-value tnum ${stats.totalGainCs > 0 ? 'good' : ''}`}>
                    {stats.totalGainCs > 0 ? formatDelta(-stats.totalGainCs) : '—'}
                  </div>
                  <div className="tile-sub">
                    {stats.totalGainCs > 0 ? `${stats.totalGainPct.toLocaleString('fr-BE', { maximumFractionDigits: 1 })} % depuis le 1er temps` : 'depuis le premier temps'}
                  </div>
                </div>
                )}
                {/* Toute la progression date de cette année : la tuile répéterait la précédente */}
                {stats.count > 1 && stats.yearGainCs !== stats.totalGainCs && (
                <div className="tile">
                  <div className="tile-label">12 derniers mois</div>
                  <div className={`tile-value tnum ${stats.yearGainCs && stats.yearGainCs > 0 ? 'good' : ''}`}>
                    {stats.yearGainCs != null && stats.yearGainCs > 0 ? formatDelta(-stats.yearGainCs) : '—'}
                  </div>
                  <div className="tile-sub">{stats.yearGainCs != null && stats.yearGainCs <= 0 ? 'pas de record cette année' : 'gagnées sur le record'}</div>
                </div>
                )}
                <div className="tile">
                  <div className="tile-label">Dernier temps</div>
                  <div className="tile-value tnum">{formatTime(stats.latest!.timeCs)}</div>
                  <div className={`tile-sub ${stats.latestVsBestCs === 0 ? 'good' : ''}`}>
                    {stats.latestVsBestCs === 0 ? 'C’est le record !' : `${formatDelta(stats.latestVsBestCs!)} du record`}
                  </div>
                </div>
                {/* Tendance et régularité : seulement quand il y a assez de courses pour les calculer */}
                {stats.trendCsPerMonth != null && (
                <div className="tile">
                  <div className="tile-label">Tendance</div>
                  <div className={`tile-value tnum ${stats.trendCsPerMonth != null && stats.trendCsPerMonth < 0 ? 'good' : ''}`}>
                    {stats.trendCsPerMonth != null ? formatDelta(Math.round(stats.trendCsPerMonth)) : '—'}
                  </div>
                  <div className="tile-sub">par mois (10 dernières)</div>
                </div>
                )}
                {stats.consistencyCs != null && (
                <div className="tile">
                  <div className="tile-label">Régularité</div>
                  <div className="tile-value tnum">{stats.consistencyCs != null ? `±${formatTime(stats.consistencyCs)}` : '—'}</div>
                  <div className="tile-sub">écart sur les 5 dernières</div>
                </div>
                )}
                <div className="tile">
                  <div className="tile-label">Courses</div>
                  <div className="tile-value">{stats.count}</div>
                  <div className="tile-sub">
                    {stats.pbCount > 0 ? `dont ${stats.pbCount} record${stats.pbCount > 1 ? 's' : ''} battu${stats.pbCount > 1 ? 's' : ''}` : stats.count === 1 ? 'premier temps sur l’épreuve' : 'pas de record battu'}
                  </div>
                </div>
                {/* Allure aux 100 m : utile au-delà du 100 m seulement */}
                {distance > 100 && (
                <div className="tile">
                  <div className="tile-label">Allure record</div>
                  <div className="tile-value tnum">{formatTime(pacePer100(best!.timeCs!, distance))}</div>
                  <div className="tile-sub">aux 100 m</div>
                </div>
                )}
                {bestPts != null && (
                <div className="tile">
                  <div className="tile-label">Points (record)</div>
                  <div className="tile-value">{bestPts}</div>
                  <div className="tile-sub">World Aquatics{best!.points == null ? ' (estimé)' : ''}</div>
                </div>
                )}
              </div>
            </Section>

            {/* Objectifs : niveaux FFBN, puis temps limites des championnats */}
            {levels && <LevelLadder status={levels} course={course} />}

            <QualifyingSection swimmer={swimmer} swims={data.swims} course={course} distance={distance} stroke={stroke} />

            <NationalRankSection swimmerId={swimmer.id} course={course} distance={distance} stroke={stroke} />
          </>
        )}

        {history.length > 0 && (
          <Section title="Historique" footer={`${history.length} course${history.length > 1 ? 's' : ''} sur cette épreuve.`}>
            <div className="list desk-rows">
              {[...history].reverse().map((s) => (
                <SwimRow key={s.id} swim={s} pb={pbFlags.get(s.id)} meet={s.meetId ? meetsById.get(s.meetId) : undefined} showCourse={false} />
              ))}
            </div>
          </Section>
        )}
      </div>
    </>
  );
}
