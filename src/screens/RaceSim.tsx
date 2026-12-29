import { useMemo, useState } from 'react';
import { useData } from '../store/store';
import { fullName, swimsOf, useSelectedSwimmer } from '../store/hooks';
import { Avatar, Empty, NavBar, Section, Segmented } from '../components/ui';
import { useWide } from '../components/Desk';
import { Icon } from '../components/Icon';
import { openComparePicker, type CompareCandidate } from '../components/ComparePicker';
import { gapLabel, levelYear } from '../components/Levels';
import { COURSES, STROKES, courseLabel, distancesFor, eventLabel, isValidEvent } from '../lib/events';
import { chronoCompare, countsForRecords } from '../lib/stats';
import { gridLabel, levelStatus } from '../lib/levels';
import { clubRecordLines } from '../lib/clubRecordLines';
import { RacePool, type RaceLane as Lane } from '../components/RacePool';
import { buildRace, hasMarks, measuredMarks, passages } from '../lib/raceSim';
import { swimDate } from '../lib/dates';
import { formatNumber, formatTime } from '../lib/time';
import type { Course, Stroke, Swim, Swimmer } from '../store/types';

/** Nageurs dans le bassin en même temps. */
const MAX_LANES = 4;
const COLORS = ['#ffd23f', '#ff7a4d', '#4ff0a8', '#ff9bd2'];
const NB = '\u00a0';
/** Repère transparent : un temps à battre qui nage dans son propre couloir. */
interface Ghost {
  id: string;
  /** « Requin », « Club 12 ans ». */
  label: string;
  /** Nom complet dans la liste, avec la catégorie du record. */
  title: string;
  /** Lettre(s) dans la pastille. */
  mark: string;
  detail: string;
  cs: number;
  swim?: Swim;
}

function parseQuery(query: URLSearchParams) {
  const m = /^(\d+)-(FREE|BACK|BREAST|FLY|IM)$/.exec(query.get('epreuve') ?? '');
  const b = query.get('bassin');
  const course = b === 'SCM' || b === 'LCM' ? (b as Course) : undefined;
  const event = m ? { distance: Number(m[1]), stroke: m[2] as Stroke } : undefined;
  return { ids: (query.get('nageurs') ?? '').split(',').filter(Boolean).slice(0, MAX_LANES), course, event };
}

export function RaceSim({ query }: { query: URLSearchParams }) {
  const wide = useWide();
  const data = useData();
  const selected = useSelectedSwimmer();
  const include = data.settings.includeTraining;
  const start = useMemo(() => {
    const q = parseQuery(query);
    const ids = q.ids.filter((id) => data.swimmers.some((s) => s.id === id));
    if (!ids.length && selected) ids.push(selected.id);
    // Sans épreuve choisie : la dernière que le nageur a nagée
    const last = swimsOf(data.swims, ids[0])
      .filter((s) => countsForRecords(s, include) && isValidEvent(s.distance, s.stroke, s.course))
      .reduce<Swim | undefined>((a, s) => (!a || s.date > a.date ? s : a), undefined);
    const course = q.course ?? last?.course ?? 'SCM';
    const event = q.event && isValidEvent(q.event.distance, q.event.stroke, course) ? q.event : last && !q.course ? { distance: last.distance, stroke: last.stroke } : { distance: 50, stroke: 'FREE' as Stroke };
    return { ids, course, ...event };
    // Réglages de départ seulement : la page garde ensuite les choix faits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [ids, setIds] = useState<string[]>(start.ids);
  const [course, setCourse] = useState<Course>(start.course);
  const [distance, setDistance] = useState(start.distance);
  const [stroke, setStroke] = useState<Stroke>(start.stroke);
  /** Course choisie pour un nageur (sinon son meilleur temps). */
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [ghostIds, setGhostIds] = useState<string[]>([]);
  /** Temps précédent de chaque nageur, en transparent dans sa ligne. */
  const [previous, setPrevious] = useState(false);
  const [refId, setRefId] = useState<string | undefined>(undefined);

  const setEvent = (c: Course, d: number, st: Stroke) => {
    const list = distancesFor(st, c);
    setCourse(c);
    setStroke(st);
    setDistance(list.includes(d) ? d : (list.find((x) => x >= d) ?? list[list.length - 1]));
  };

  // Courses de l'épreuve, par nageur, de la plus rapide à la plus lente
  const bySwimmer = useMemo(() => {
    const m = new Map<string, Swim[]>();
    for (const s of data.swims) {
      if (s.course !== course || s.distance !== distance || s.stroke !== stroke || !countsForRecords(s, include)) continue;
      const l = m.get(s.swimmerId);
      if (l) l.push(s);
      else m.set(s.swimmerId, [s]);
    }
    for (const l of m.values()) l.sort((a, b) => a.timeCs! - b.timeCs!);
    return m;
  }, [data.swims, course, distance, stroke, include]);

  const swimmers = ids.map((id) => data.swimmers.find((s) => s.id === id)).filter((s): s is Swimmer => !!s);
  const swimOf = (id: string) => {
    const list = bySwimmer.get(id);
    return list?.find((s) => s.id === picked[id]) ?? list?.[0];
  };
  /** Dernier temps enregistré avant la course choisie. */
  const previousOf = (s: Swim) =>
    (bySwimmer.get(s.swimmerId) ?? []).reduce<Swim | undefined>((a, x) => (x.id !== s.id && chronoCompare(x, s) < 0 && (!a || chronoCompare(x, a) > 0) ? x : a), undefined);
  const reference = swimmers.find((s) => s.id === refId) ?? swimmers[0];

  // Temps à battre pour le nageur de référence : niveaux FFBN de son âge, records du club
  const { ghosts, levelInfo } = useMemo(() => {
    const out: Ghost[] = [];
    if (!reference) return { ghosts: out, levelInfo: null };
    const status = levelStatus(reference, course, distance, stroke, levelYear());
    for (const l of status?.levels ?? []) out.push({ id: l.level, label: l.level, title: `${l.level}, ${gridLabel(status!.gender, status!.age).replace(' de ', ' ')}`, mark: l.level[0], detail: `niveau FFBN, ${gridLabel(status!.gender, status!.age)}`, cs: l.cs });
    clubRecordLines(data, reference, course, distance, stroke).forEach((r) => {
      out.push({
        id: r.absolute ? 'club-all' : 'club-age',
        label: r.absolute ? `Club absolu${r.age ? ` (${r.age} ans)` : ''}` : `Club ${r.label}`,
        title: r.absolute ? 'Record absolu du club' : `Record du club, ${r.label}`,
        mark: 'ESN',
        detail: [r.absolute ? r.label : null, r.who, r.age ? `à ${r.age} ans` : null, r.year, r.pool ? `en bassin de ${r.pool}` : null].filter(Boolean).join(', '),
        cs: r.timeCs,
        swim: r.swim,
      });
    });
    return { ghosts: out, levelInfo: status };
  }, [data, reference, course, distance, stroke]);

  const lanes = useMemo<Lane[]>(() => {
    const out: Lane[] = [];
    swimmers.forEach((sw, i) => {
      const s = swimOf(sw.id);
      const race = s && buildRace(s, course);
      const old = race && previous ? previousOf(s) : undefined;
      if (race) out.push({ before: (old && buildRace(old, course)) || undefined, id: sw.id, name: sw.firstName, race, color: COLORS[i], mark: <Avatar swimmer={sw} size={26} /> });
    });
    for (const g of ghosts) {
      if (!ghostIds.includes(g.id)) continue;
      const race = buildRace({ distance, timeCs: g.cs, splits: g.swim?.splits, splitEvery: g.swim?.splitEvery }, course);
      if (race) out.push({ id: g.id, name: g.label, race, ghost: true, mark: g.mark });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previous, ids, picked, bySwimmer, ghosts, ghostIds, course, distance, stroke, data.swimmers]);

  const toggleGhost = (id: string) => setGhostIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const pick = () => {
    const main = swimmers[0];
    if (!main) return;
    const candidates: CompareCandidate[] = data.swimmers.filter((s) => s.id !== main.id && bySwimmer.has(s.id)).map((s) => ({ swimmer: s, bestCs: bySwimmer.get(s.id)![0].timeCs! }));
    openComparePicker({
      main,
      eventName: `${eventLabel(distance, stroke)} (bassin de ${courseLabel(course)})`,
      candidates,
      initial: ids.slice(1),
      max: MAX_LANES - 1,
      onDone: (list) => setIds([main.id, ...list]),
    });
  };

  if (!swimmers.length)
    return (
      <>
        <NavBar title="Course simulée" back="/nageur" />
        <div className="page">
          <Empty level={2} icon="pool" title="Aucun nageur" text="Choisissez un nageur dans l’onglet Nageur pour lancer une course." />
        </div>
      </>
    );

  const refSwim = reference && swimOf(reference.id);
  const real = lanes.filter((l) => !l.ghost);
  const official = real.some((l) => hasMarks(l.race));

  return (
    <>
      <NavBar title="Course simulée" subtitle={`${eventLabel(distance, stroke)} · bassin de ${courseLabel(course)}`} back="/nageur" wide={wide} />
      <div className={`page${wide ? ' wide' : ''}`}>
        <div className="stack" style={{ gap: 8 }}>
          <Segmented ariaLabel="Bassin" value={course} onChange={(c) => setEvent(c, distance, stroke)} options={COURSES.map((c) => ({ id: c.id, label: `Bassin ${c.label}` }))} />
          <div className="chips" role="group" aria-label="Nage">
            {STROKES.map((s) => (
              <button key={s.id} className={`chip${s.id === stroke ? ' active' : ''}`} aria-pressed={s.id === stroke} onClick={() => setEvent(course, distance, s.id)}>
                <span className="stroke-dot" style={{ background: `var(${s.colorVar})` }} />
                {s.label}
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="Distance">
            {distancesFor(stroke, course).map((d) => (
              <button key={d} className={`chip${d === distance ? ' active' : ''}`} aria-pressed={d === distance} onClick={() => setEvent(course, d, stroke)}>
                {d}
                {NB}m
              </button>
            ))}
          </div>
        </div>

        {lanes.length > 0 ? (
          <RacePool key={`${course}-${distance}-${stroke}`} lanes={lanes} distance={distance} course={course} beforeLabel="avant">
            <div className="chips wrap race-quick" role="group" aria-label="Dans le bassin">
              <button className="chip" onClick={pick}>
                <Icon name="plus" /> Nageur
              </button>
              {swimmers.some((sw) => swimOf(sw.id) && previousOf(swimOf(sw.id)!)) && (
                <button className={`chip${previous ? ' active' : ''}`} aria-pressed={previous} onClick={() => setPrevious((p) => !p)}>
                  Temps précédent
                </button>
              )}
              {ghosts.map((g) => (
                <button key={g.id} className={`chip${ghostIds.includes(g.id) ? ' active' : ''}`} aria-pressed={ghostIds.includes(g.id)} onClick={() => toggleGhost(g.id)}>
                  {g.label}
                </button>
              ))}
            </div>
          </RacePool>
        ) : (
          <div className="card" style={{ marginTop: 16 }}>
            <Empty icon="stopwatch" title="Pas encore de temps" text={`Aucun ${eventLabel(distance, stroke)} en bassin de ${courseLabel(course)} pour les nageurs choisis.`} />
          </div>
        )}

        <Section title="Nageurs">
          <div className="list">
            {swimmers.map((sw, i) => {
              const list = bySwimmer.get(sw.id) ?? [];
              const s = swimOf(sw.id);
              return (
                <div key={sw.id} className="row race-who">
                  <span className="race-key" style={{ background: COLORS[i] }} aria-hidden="true" />
                  <Avatar swimmer={sw} size={36} />
                  <div className="row-body">
                    <div className="row-title">{fullName(sw)}</div>
                    {s ? (
                      <select
                        className="race-select"
                        aria-label={`Course de ${fullName(sw)}`}
                        value={s.id}
                        onChange={(e) => setPicked((p) => ({ ...p, [sw.id]: e.target.value }))}
                      >
                        {list.map((x, k) => (
                          <option key={x.id} value={x.id}>
                            {[`${formatTime(x.timeCs)}`, swimDate(x), k === 0 ? 'record' : null, measuredMarks(x) ? 'passages relevés' : null].filter(Boolean).join(' · ')}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="row-sub">Pas de temps sur cette épreuve</div>
                    )}
                  </div>
                  {swimmers.length > 1 && (
                    <button className="icon-btn" aria-label={`Retirer ${fullName(sw)}`} onClick={() => setIds((l) => l.filter((x) => x !== sw.id))}>
                      <Icon name="close" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <button className="btn secondary block race-add" onClick={pick}>
            <Icon name="plus" /> {swimmers.length > 1 ? 'Changer les autres nageurs' : 'Ajouter des nageurs'}
          </button>
        </Section>

        <Section title="Temps à battre">
          {swimmers.length > 1 && (
            <div className="chips race-ref" role="group" aria-label="Repères pour">
              {swimmers.map((sw) => (
                <button key={sw.id} className={`chip${sw.id === reference.id ? ' active' : ''}`} aria-pressed={sw.id === reference.id} onClick={() => setRefId(sw.id)}>
                  Pour {sw.firstName}
                </button>
              ))}
            </div>
          )}
          {ghosts.length ? (
            <div className="list">
              {ghosts.map((g) => {
                const on = ghostIds.includes(g.id);
                const gap = refSwim?.timeCs != null ? refSwim.timeCs - g.cs : null;
                return (
                  <button
                    key={g.id}
                    type="button"
                    className="row"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggleGhost(g.id)}
                  >
                    <span className={`race-badge lvl-${g.id.toLowerCase()}`} aria-hidden="true">
                      {g.mark}
                    </span>
                    <div className="row-body">
                      <div className="row-title">{g.title}</div>
                      <div className="row-sub">
                        {gap == null ? g.detail : gap > 0 ? `${reference.firstName} : encore ${gapLabel(gap)} à gagner` : `${reference.firstName} : ${gap === 0 && g.id.startsWith('club') ? 'record détenu ou égalé' : 'temps atteint'}`}
                      </div>
                      {gap != null && g.id.startsWith('club') && <div className="row-sub">{g.detail}</div>}
                    </div>
                    <span className="row-value tnum">{formatTime(g.cs)}</span>
                    <span className={`pick-mark${on ? ' on' : ''}`} aria-hidden="true">
                      {on && <Icon name="check" />}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="muted small race-none">Pas de niveau FFBN ni de record du club connu pour {reference.firstName} sur cette épreuve.</p>
          )}
          <div className="section-foot">
            Cochez un temps : il nage en transparent dans son propre couloir.
            {levelInfo ? ` Niveaux FFBN des ${gridLabel(levelInfo.gender, levelInfo.age)} en ${levelInfo.year}, comparés à la course choisie.` : ''}
          </div>
        </Section>

        {real.length > 0 && (
          <Section title={official ? 'Temps de passage' : 'Temps et vitesse'}>
            <LapTable lanes={real} />
            <div className="section-foot">
              {official
                ? 'Temps officiels\u00a0: cumulé à chaque passage, puis temps et vitesse moyenne depuis le passage précédent. « – »\u00a0: passage non publié.'
                : 'Aucun passage publié pour cette course\u00a0: seuls le temps d’arrivée et la vitesse moyenne sont connus.'}{' '}
              Entre deux temps officiels, le nageur avance dans le bassin à sa vitesse moyenne.
              {real.length > 1 && ' En gras\u00a0: le plus rapide.'}
            </div>
          </Section>
        )}
      </div>
    </>
  );
}

function LapTable({ lanes }: { lanes: Lane[] }) {
  return (
    <div className="card race-table-card">
      <table className="table race-table">
        <thead>
          <tr>
            <th>Mètres</th>
            {lanes.map((l) => (
              <th key={l.id} className="r">
                <span className="race-key" style={{ background: l.color }} aria-hidden="true" />
                {l.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {passages(lanes.map((l) => l.race)).map((m) => {
            const times = lanes.map((l) => l.race.points.find((p) => p.m === m)?.cs);
            // Le plus rapide : seulement si le temps est publié pour tous
            const best = times.every((x) => x != null) ? Math.min(...times.map((x) => x!)) : null;
            return (
              <tr key={m}>
                <td>
                  {m}
                  {NB}m
                </td>
                {lanes.map((l, k) => {
                  const cs = times[k];
                  const lap = l.race.laps.find((x) => x.to === m);
                  return (
                    <td key={l.id} className="r">
                      {cs == null || !lap ? (
                        '–'
                      ) : (
                        <>
                          <span className={lanes.length > 1 && cs === best ? 'race-best' : undefined}>{formatTime(cs)}</span>
                          {lap.from > 0 && (
                            <small>
                              {lap.to - lap.from}
                              {NB}m en {formatTime(lap.cs)}
                            </small>
                          )}
                          <small>
                            {formatNumber(lap.speed, 2, 2)}
                            {NB}m/s
                          </small>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
