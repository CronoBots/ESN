import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useData } from '../store/store';
import { fullName, swimsOf, useSelectedSwimmer } from '../store/hooks';
import { Avatar, Empty, NavBar, Section, Segmented } from '../components/ui';
import { useWide } from '../components/Desk';
import { Icon } from '../components/Icon';
import { openComparePicker, type CompareCandidate } from '../components/ComparePicker';
import { gapLabel, levelYear } from '../components/Levels';
import { COURSES, STROKES, courseLabel, distancesFor, eventLabel, isValidEvent } from '../lib/events';
import { countsForRecords } from '../lib/stats';
import { gridLabel, levelStatus } from '../lib/levels';
import { clubRecordLines } from '../lib/clubRecordLines';
import { buildRace, clubPacing, groupLaps, measuredMarks, raceAt, type Race } from '../lib/raceSim';
import { swimDate } from '../lib/dates';
import { formatDelta, formatNumber, formatTime } from '../lib/time';
import type { Course, Stroke, Swim, Swimmer } from '../store/types';

/** Nageurs dans le bassin en même temps. */
const MAX_LANES = 4;
const COLORS = ['#ffd23f', '#ff7a4d', '#4ff0a8', '#ff9bd2'];
const NB = '\u00a0';
const SPEEDS = ['1', '2', '5', '10'] as const;
type Speed = (typeof SPEEDS)[number];

const mps = (v: number) => `${formatNumber(v, 2, 2)}${NB}m/s`;
const defaultSpeed = (distance: number): Speed => (distance <= 100 ? '1' : distance <= 200 ? '2' : distance <= 400 ? '5' : '10');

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

interface Lane {
  id: string;
  name: string;
  race: Race;
  color?: string;
  swimmer?: Swimmer;
  ghost?: Ghost;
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
  const pacing = useMemo(() => clubPacing(data.swims, distance, stroke), [data.swims, distance, stroke]);

  const swimmers = ids.map((id) => data.swimmers.find((s) => s.id === id)).filter((s): s is Swimmer => !!s);
  const swimOf = (id: string) => {
    const list = bySwimmer.get(id);
    return list?.find((s) => s.id === picked[id]) ?? list?.[0];
  };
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
      const race = s && buildRace(s, course, pacing);
      if (race) out.push({ id: sw.id, name: sw.firstName, race, color: COLORS[i], swimmer: sw });
    });
    for (const g of ghosts) {
      if (!ghostIds.includes(g.id)) continue;
      const race = buildRace({ distance, stroke, timeCs: g.cs, splits: g.swim?.splits, splitEvery: g.swim?.splitEvery }, course, pacing);
      if (race) out.push({ id: g.id, name: g.label, race, ghost: g });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, picked, bySwimmer, pacing, ghosts, ghostIds, course, distance, stroke, data.swimmers]);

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
  const real = lanes.filter((l) => l.swimmer);
  const estimated = lanes.some((l) => l.race.laps.some((x) => !x.measured));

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
          <Pool key={`${course}-${distance}-${stroke}`} lanes={lanes} distance={distance} course={course}>
            <div className="chips wrap race-quick" role="group" aria-label="Dans le bassin">
              <button className="chip" onClick={pick}>
                <Icon name="plus" /> Nageur
              </button>
              {ghosts.map((g) => (
                <button key={g.id} className={`chip${ghostIds.includes(g.id) ? ' active' : ''}`} aria-pressed={ghostIds.includes(g.id)} onClick={() => toggleGhost(g.id)}>
                  {g.label}
                </button>
              ))}
            </div>
          </Pool>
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
          <Section title="Vitesse par longueur">
            <LapTable lanes={real} />
            <div className="section-foot">
              En m/s, avec le temps du tronçon. En gras : le plus rapide.
              {estimated &&
                ` ≈ : passage non relevé, vitesse estimée ${
                  pacing ? `d’après l’allure moyenne de ${pacing.races} courses du club sur cette épreuve` : 'd’après une allure type (départ plus rapide, puis léger ralentissement)'
                }. Le temps d’arrivée, lui, est toujours le temps officiel.`}
            </div>
          </Section>
        )}
      </div>
    </>
  );
}

function LapTable({ lanes }: { lanes: Lane[] }) {
  const tables = lanes.map((l) => groupLaps(l.race));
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
          {tables[0].map((row, i) => {
            const best = Math.max(...tables.map((t) => t[i].speed));
            return (
              <tr key={row.to}>
                <td>
                  {row.from}–{row.to}
                </td>
                {tables.map((t, k) => (
                  <td key={lanes[k].id} className="r">
                    <span className={lanes.length > 1 && t[i].speed === best ? 'race-best' : undefined}>
                      {t[i].measured ? '' : '≈'}
                      {formatNumber(t[i].speed, 2, 2)}
                    </span>
                    <small>{formatTime(t[i].cs)}</small>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Le bassin : un couloir par nageur, chronomètre et commandes. Les positions sont écrites directement à chaque image. */
function Pool({ lanes, distance, course, children }: { lanes: Lane[]; distance: number; course: Course; children?: ReactNode }) {
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [speed, setSpeed] = useState<Speed>(defaultSpeed(distance));
  const box = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLInputElement>(null);
  const now = useRef(0);
  const total = Math.max(...lanes.map((l) => l.race.totalCs));
  const firstCs = Math.min(...lanes.filter((l) => l.swimmer).map((l) => l.race.totalCs));

  const paint = () => {
    const t = Math.min(now.current, total);
    if (clock.current) clock.current.textContent = formatTime(Math.floor(t));
    if (bar.current) {
      bar.current.value = String(t);
      bar.current.setAttribute('aria-valuetext', formatTime(Math.floor(t)));
    }
    lanes.forEach((l, i) => {
      const row = box.current?.children[i] as HTMLElement | undefined;
      if (!row) return;
      const s = raceAt(l.race, t);
      const mover = row.querySelector<HTMLElement>('.race-mover');
      if (mover) {
        mover.style.transform = `translate3d(${(s.x * 100).toFixed(3)}%, 0, 0)`;
        mover.dataset.dir = s.dir === 1 ? 'out' : 'back';
        mover.dataset.moving = String(t > 0 && !s.done);
      }
      const info = row.querySelector<HTMLElement>('.race-info');
      if (info) {
        const gap = l.race.totalCs - firstCs;
        info.textContent = s.done
          ? `${formatTime(l.race.totalCs)}${l.swimmer && gap > 0 ? ` (${formatDelta(gap)})` : ''}`
          : t === 0
            ? formatTime(l.race.totalCs)
            : `${Math.floor(s.m)}${NB}m · ${mps(s.speed)}`;
      }
    });
  };

  // Nageurs ou repères changés : même instant, nouvelles positions
  useEffect(() => {
    now.current = Math.min(now.current, total);
    paint();
  });

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(ts) {
      // Onglet resté en arrière-plan : la course reprend où elle en était
      const dt = Math.min(100, Math.max(0, ts - last));
      last = ts;
      now.current += (dt / 10) * Number(speed);
      paint();
      if (now.current >= total) {
        now.current = total;
        setPlaying(false);
        setEnded(true);
        return;
      }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed, lanes, total]);

  const toggle = () => {
    if (!playing && now.current >= total) now.current = 0;
    setEnded(false);
    setPlaying((p) => !p);
  };

  return (
    <div className="card race-card">
      <div className="race-top">
        <span className="race-clock tnum" ref={clock}>
          0.00
        </span>
        <span className="muted small">
          {Math.max(1, distance / (course === 'SCM' ? 25 : 50))}
          {NB}longueur{distance / (course === 'SCM' ? 25 : 50) > 1 ? 's' : ''} de {course === 'SCM' ? 25 : 50}
          {NB}m
        </span>
      </div>
      <div className="race-pool" ref={box} role="img" aria-label={`Bassin de ${courseLabel(course)} : ${lanes.map((l) => `${l.name} ${formatTime(l.race.totalCs)}`).join(', ')}`}>
        {lanes.map((l) => (
          <div key={l.id} className={`race-lane${l.ghost ? ' ghost' : ''}`}>
            <div className="race-head">
              <span className="race-name">{l.name}</span>
              <span className="race-info tnum" />
            </div>
            <div className="race-track">
              <div className="race-mover">
                <span className="race-dot" style={l.color ? { borderColor: l.color, color: l.color } : undefined}>
                  {l.swimmer ? <Avatar swimmer={l.swimmer} size={26} /> : <span className="race-mark">{l.ghost!.mark}</span>}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="race-scale muted tnum" aria-hidden="true">
        <span>Départ</span>
        <span>
          {course === 'SCM' ? 25 : 50}
          {NB}m
        </span>
      </div>
      <input
        ref={bar}
        className="race-bar"
        type="range"
        min={0}
        max={total}
        step={1}
        defaultValue={0}
        aria-label="Avancement de la course"
        onInput={(e) => {
          now.current = Number(e.currentTarget.value);
          setEnded(now.current >= total);
          paint();
        }}
      />
      <div className="race-controls">
        <button className="btn" onClick={toggle}>
          <Icon name={playing ? 'pause' : ended ? 'refresh' : 'play'} /> {playing ? 'Pause' : ended ? 'Rejouer' : 'Nager'}
        </button>
        <Segmented ariaLabel="Vitesse de lecture" value={speed} onChange={setSpeed} options={SPEEDS.map((s) => ({ id: s, label: `×${s}` }))} />
      </div>
      {children}
    </div>
  );
}
