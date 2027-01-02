import { useMemo, useState } from 'react';
import { useData } from '../store/store';
import { fullName, hasClubMembers, isFormerMember, swimsOf, useSelectedSwimmer } from '../store/hooks';
import { Avatar, Empty, NavBar, Section, Segmented, StrokeDot, StrokeTag } from '../components/ui';
import { DeskColumns, useWide } from '../components/Desk';
import { Icon } from '../components/Icon';
import { SwimmerChips } from '../components/SwimmerChips';
import { navigate } from '../router';
import { COURSES, STROKES, STROKE_BY_ID, distancesFor, eventLabel, courseLabel, fullEventKey } from '../lib/events';
import { countsForRecords, pointsFor, chronoCompare } from '../lib/stats';
import { todayISO, swimDate, seasonOf, seasonLabel } from '../lib/dates';
import { formatTime } from '../lib/time';
import type { Course, Gender, Stroke, Swim, Swimmer } from '../store/types';
import { findResultsNow } from './autoResults';
import { deName, queName } from '../lib/text';
import { groupName } from './Club';
import { LevelChip, levelYear } from '../components/Levels';
import { latestRankText, ranksFor } from '../lib/rankings';
import { levelStatus, officialLevelBests, previousLevelBests } from '../lib/levels';
import { ageAt } from '../lib/clubRecords';

/**
 * Meilleurs temps du nageur choisi (Nageur › « Tout voir ») : par bassin, à vie ou de la saison, nage par nage.
 * Les records et classements du club sont dans l'onglet Résultats.
 */
export function Records() {
  const wide = useWide();
  const data = useData();
  const swimmer = useSelectedSwimmer();
  const [course, setCourse] = useState<Course>(data.settings.defaultCourse);
  const [scope, setScope] = useState<'all' | 'season'>('all');
  const include = data.settings.includeTraining;
  const season = seasonOf(todayISO());
  const meetsById = useMemo(() => new Map(data.meets.map((m) => [m.id, m])), [data.meets]);

  const bests = useMemo(() => {
    const map = new Map<string, { best: Swim; count: number }>();
    if (!swimmer) return map;
    for (const s of swimsOf(data.swims, swimmer.id)) {
      if (s.course !== course || !countsForRecords(s, include)) continue;
      if (scope === 'season' && seasonOf(s.date) !== season) continue;
      const k = `${s.distance}-${s.stroke}`;
      const cur = map.get(k);
      if (!cur) map.set(k, { best: s, count: 1 });
      else {
        cur.count++;
        if (s.timeCs! < cur.best.timeCs! || (s.timeCs === cur.best.timeCs && chronoCompare(s, cur.best) < 0)) cur.best = s;
      }
    }
    return map;
  }, [data.swims, swimmer, course, include, scope, season]);

  // Niveaux FFBN : meilleur temps de l'année en compétition (règle de la page Niveaux), pas le record à vie
  const levelBests = useMemo(() => (swimmer ? officialLevelBests(data.swims, swimmer.id, levelYear()) : new Map<string, Swim>()), [data.swims, swimmer]);
  // Épreuve pas encore nagée cette année : le niveau de l'année précédente, affiché avec son année
  const levelsBefore = useMemo(() => (swimmer ? previousLevelBests(data.swims, swimmer.id, levelYear()) : new Map<string, Swim>()), [data.swims, swimmer]);

  // Compteurs pour les onglets de bassin
  const courseCounts = useMemo(() => {
    const c: Record<Course, Set<string>> = { SCM: new Set(), LCM: new Set() };
    if (swimmer)
      for (const s of swimsOf(data.swims, swimmer.id))
        if (countsForRecords(s, include)) c[s.course].add(`${s.distance}-${s.stroke}`);
    return c;
  }, [data.swims, swimmer, include]);

  return (
    <>
      <NavBar title="Meilleurs temps" subtitle={swimmer ? `Tous les meilleurs temps ${deName(swimmer.firstName)}` : undefined} back="/nageur" wide={wide} />
      <div className={`page${wide ? ' wide' : ''}`}>
        {!swimmer ? (
          <Empty icon="trophy" title="Aucun nageur" text="Ajoutez un nageur pour voir ses records." />
        ) : (
          <>
            <SwimmerChips swimmer={swimmer} />
            <Section title="Meilleurs temps">
              <div className="stack" style={{ gap: 8 }}>
                <Segmented ariaLabel="Bassin"
                  value={course}
                  onChange={setCourse}
                  options={COURSES.map((c) => ({
                    id: c.id,
                    label: `${c.long.split(' (')[0]} · ${courseCounts[c.id].size}`,
                  }))}
                />
                <Segmented ariaLabel="Meilleurs temps à vie ou de la saison"
                  value={scope}
                  onChange={setScope}
                  options={[
                    { id: 'all', label: 'Meilleurs à vie' },
                    { id: 'season', label: seasonLabel(season) },
                  ]}
                />
              </div>
            </Section>

            {bests.size === 0 ? (
              <div className="card" style={{ marginTop: 16 }}>
                <Empty
                  icon="trophy"
                  title={`Aucun temps en ${courseLabel(course)}`}
                  text={scope === 'season' ? 'Aucune course cette saison dans ce bassin.' : 'Les records apparaissent dès que des résultats sont publiés.'}
                  action={
                    <button className="btn small" onClick={() => findResultsNow(swimmer.firstName, swimmer.id)}>
                      <Icon name="sparkles" /> Rechercher ses résultats
                    </button>
                  }
                />
              </div>
            ) : (
              // Ordinateur : les nages sur deux colonnes
              <DeskColumns
                items={STROKES.map((st) => ({
                  st,
                  rows: distancesFor(st.id, course)
                    .map((d) => ({ d, entry: bests.get(`${d}-${st.id}`) }))
                    .filter((r) => r.entry),
                })).filter((g) => g.rows.length > 0)}
                weight={(g) => g.rows.length * 1.4 + 1.5}
                render={({ st, rows }) => (
                  <Section key={st.id} title={<span className="hstack" style={{ gap: 8 }}><StrokeDot stroke={st.id} />{st.label}</span>}>
                    <div className="list">
                      {rows.map(({ d, entry }) => {
                        const s = entry!.best;
                        const pts = pointsFor(s, swimmer);
                        const meet = s.meetId ? meetsById.get(s.meetId) : undefined;
                        return (
                          <button
                            key={d}
                            className="row"
                            onClick={() => navigate(`/event/${swimmer.id}/${course}/${d}/${st.id}`)}
                          >
                            <StrokeTag stroke={st.id} distance={d} />
                            <div className="row-body">
                              <div className="row-title">
                                {eventLabel(d, st.id)}
                                {(() => {
                                  const lv = levelStatus(swimmer, course, d, st.id, levelYear(), levelBests.get(fullEventKey(course, d, st.id))?.timeCs)?.reached;
                                  if (lv) return <> <LevelChip level={lv} /></>;
                                  const old = levelsBefore.get(fullEventKey(course, d, st.id));
                                  const was = old && levelStatus(swimmer, course, d, st.id, levelYear() - 1, old.timeCs)?.reached;
                                  return was ? <> <LevelChip level={was} year={levelYear() - 1} /></> : null;
                                })()}
                              </div>
                              <div className="row-sub">
                                {swimDate(s)}
                                {entry!.count > 1 ? ` · ${entry!.count} courses` : ''}
                              </div>
                              {(() => {
                                const rank = latestRankText(ranksFor(data.rankings, swimmer.id, course, d, st.id));
                                return rank ? <div className="row-sub rank-line">{rank}</div> : null;
                              })()}
                              {(meet || s.context === 'training') && (
                                <div className="row-sub">{meet ? meet.name : 'Entraînement'}</div>
                              )}
                            </div>
                            <div className="row-end">
                              <div style={{ textAlign: 'right' }}>
                                <div className="time-big">{formatTime(s.timeCs)}</div>
                                {pts != null && <div className="small muted tnum">{pts} pts</div>}
                              </div>
                              <Icon name="chevronRight" className="chev" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </Section>
                )}
              />
            )}
            <div className="section-foot" style={{ marginTop: 18 }}>
              Points World Aquatics : officiels quand ils sont publiés, sinon calculés (indicatifs).
            </div>
          </>
        )}
      </div>
    </>
  );
}

/* ======================================================================== */
/* Classements                                                               */
/* ======================================================================== */

/** Anciens membres dans les classements (préférence de l'appareil, désactivée par défaut). */
const FORMER_KEY = 'esn.rankingsFormer';

function savedWithFormer(): boolean {
  try {
    return localStorage.getItem(FORMER_KEY) === '1';
  } catch {
    return false;
  }
}

export function Rankings() {
  const wide = useWide();
  const data = useData();
  const selected = useSelectedSwimmer();
  const [stroke, setStroke] = useState<Stroke>('FREE');
  const [distance, setDistance] = useState(100);
  const [course, setCourse] = useState<Course>(data.settings.defaultCourse);
  const [gender, setGender] = useState<'all' | Gender>('all');
  const [sameYear, setSameYear] = useState(false);
  const groups = data.settings.club?.groups ?? [];
  const clubMode = hasClubMembers(data.swimmers);
  const club = clubMode && groups.length > 0;
  const [group, setGroup] = useState<string>(() => (club && selected?.group ? selected.group : 'all'));
  const hasFormer = data.swimmers.some(isFormerMember);
  const [withFormer, setWithFormer] = useState(savedWithFormer);
  const toggleFormer = () =>
    setWithFormer((v) => {
      try {
        localStorage.setItem(FORMER_KEY, v ? '0' : '1');
      } catch {
        /* préférence non mémorisée */
      }
      return !v;
    });
  const include = data.settings.includeTraining;
  const distances = distancesFor(stroke, course);
  const dist = distances.includes(distance) ? distance : distances[0];

  const ranking = useMemo(() => {
    // Meilleur temps de chaque nageur sur l'épreuve : un seul passage sur toutes les courses
    const bestOf = new Map<string, Swim>();
    for (const s of data.swims) {
      if (s.course !== course || s.distance !== dist || s.stroke !== stroke) continue;
      if (!countsForRecords(s, include)) continue;
      const best = bestOf.get(s.swimmerId);
      if (!best || s.timeCs! < best.timeCs!) bestOf.set(s.swimmerId, s);
    }
    const rows: { swimmer: Swimmer; best: Swim }[] = [];
    for (const sw of data.swimmers) {
      if (sw.former && !withFormer) continue;
      if (gender !== 'all' && sw.gender !== gender) continue;
      if (sameYear && selected?.birthYear && sw.birthYear !== selected.birthYear) continue;
      // Les anciens n'ont plus de groupe : demandés, ils restent visibles quel que soit le groupe choisi
      if (club && group !== 'all' && !sw.former && sw.group !== group) continue;
      const best = bestOf.get(sw.id);
      if (best) rows.push({ swimmer: sw, best });
    }
    return rows.sort((a, b) => a.best.timeCs! - b.best.timeCs!);
  }, [data.swimmers, data.swims, gender, sameYear, selected, course, dist, stroke, include, club, group, withFormer]);

  const leader = ranking[0]?.best.timeCs;

  const filters = (
    <div className="card" style={{ padding: '12px 12px 8px' }}>
      {club && (
        <div style={{ marginBottom: 10 }}>
          <Segmented ariaLabel="Groupe"
            value={group}
            onChange={setGroup}
            options={[{ id: 'all', label: 'Club' }, ...groups.map((g) => ({ id: g.id, label: g.name }))]}
          />
        </div>
      )}
      <div className="chips">
        {STROKES.map((s) => (
          <button key={s.id} className={`chip${stroke === s.id ? ' active' : ''}`} onClick={() => setStroke(s.id)}>
            <StrokeDot stroke={s.id} />
            {s.label}
          </button>
        ))}
      </div>
      <div className="chips" style={{ marginTop: 8 }}>
        {distances.map((d) => (
          <button key={d} className={`chip${dist === d ? ' active' : ''}`} onClick={() => setDistance(d)}>
            {d} m
          </button>
        ))}
      </div>
      <div className="stack" style={{ gap: 8, marginTop: 10 }}>
        <Segmented ariaLabel="Bassin" value={course} onChange={setCourse} options={COURSES.map((c) => ({ id: c.id, label: `Bassin ${c.label}` }))} />
        <Segmented ariaLabel="Filles ou garçons"
          value={gender}
          onChange={setGender}
          options={[
            { id: 'all', label: 'Tous' },
            { id: 'F', label: 'Filles' },
            { id: 'M', label: 'Garçons' },
          ]}
        />
      </div>
      {selected?.birthYear && (
        <label className="hstack between" style={{ padding: '12px 4px 4px', fontSize: 15 }}>
          <span>Même année {queName(selected.firstName)} ({selected.birthYear})</span>
          <button
            type="button"
            role="switch"
            aria-checked={sameYear}
            aria-label={`Même année ${queName(selected.firstName)} (${selected.birthYear})`}
            className={`toggle${sameYear ? ' on' : ''}`}
            onClick={() => setSameYear((v) => !v)}
          />
        </label>
      )}
      {hasFormer && (
        <label className="hstack between" style={{ padding: '12px 4px 4px', fontSize: 15 }}>
          <span>Anciens membres</span>
          <button type="button" role="switch" aria-checked={withFormer} aria-label="Anciens membres" className={`toggle${withFormer ? ' on' : ''}`} onClick={toggleFormer} />
        </label>
      )}
    </div>
  );
  const result = (
    <>
      <Section title={`${eventLabel(dist, stroke)} · ${courseLabel(course)}`}>
        {ranking.length === 0 ? (
          <div className="card">
            <Empty
              icon="ranking"
              title="Pas encore de classement"
              text={
                clubMode
                  ? 'Aucun nageur de cette sélection n’a encore de temps sur cette épreuve.'
                  : 'Ajoutez des nageurs suivis (coéquipiers, amis) dans Réglages pour comparer les meilleurs temps.'
              }
            />
          </div>
        ) : (
          <div className="list">
            {ranking.map((r) => {
              // Âge le jour de la course ; ex æquo : même place
              const age = ageAt(r.best, r.swimmer);
              const rank = 1 + ranking.filter((x) => x.best.timeCs! < r.best.timeCs!).length;
              return (
                <button key={r.swimmer.id} className="row rank-row" onClick={() => navigate(`/event/${r.swimmer.id}/${course}/${dist}/${stroke}`)}>
                  <span style={{ width: 28, textAlign: 'center', fontWeight: 700, fontSize: rank <= 3 ? 22 : 16 }} className="tnum">
                    {rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank}
                  </span>
                  <Avatar swimmer={r.swimmer} size={38} />
                  <div className="row-body">
                    <div className="row-title" style={{ fontWeight: r.swimmer.relation === 'child' ? 700 : 400 }}>
                      {fullName(r.swimmer)}
                    </div>
                    <div className="row-sub">
                      {[
                        age != null ? `${age}\u00a0ans` : null,
                        club ? groupName(groups, r.swimmer.group) : clubMode ? r.swimmer.birthYear : r.swimmer.club,
                        r.swimmer.former ? 'ancien membre' : null,
                      ]
                        .filter(Boolean)
                        .join('\u00a0· ')}
                    </div>
                    <div className="row-sub">{swimDate(r.best)}</div>
                  </div>
                  <div className="row-end" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                    <span className="time-big">{formatTime(r.best.timeCs)}</span>
                    {rank > 1 && leader != null && <span className="small muted tnum">+{formatTime(r.best.timeCs! - leader)}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Section>
      {STROKE_BY_ID[stroke] && !clubMode && (
        <div className="section-foot">
          Astuce : ajoutez des coéquipiers à vos nageurs suivis (Réglages) pour les comparer ici.
        </div>
      )}
    </>
  );

  return (
    <>
      <NavBar
        title="Classements"
        subtitle={club ? 'Meilleurs temps des nageurs du club, par groupe' : clubMode ? 'Meilleurs temps des nageurs du club' : 'Entre vos nageurs et les nageurs suivis'}
        back="/resultats"
        wide={wide}
      />
      <div className={`page${wide ? ' wide' : ''}`}>
        {wide ? (
          // Ordinateur : les filtres restent visibles à gauche, le classement à droite
          <div className="desk-split lead">
            <aside className="desk-side sticky" aria-label="Filtres">
              {filters}
            </aside>
            <div className="desk-main">{result}</div>
          </div>
        ) : (
          <>
            {filters}
            {result}
          </>
        )}
      </div>
    </>
  );
}
