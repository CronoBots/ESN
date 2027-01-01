import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Segmented } from './ui';
import { Icon } from './Icon';
import { courseLabel } from '../lib/events';
import { placeAt, poolOf, raceAt, type Race } from '../lib/raceSim';
import { formatDelta, formatNumber, formatTime } from '../lib/time';
import type { Course } from '../store/types';

const NB = '\u00a0';
const SPEEDS = ['1', '2', '5', '10'] as const;
type Speed = (typeof SPEEDS)[number];

const mps = (v: number) => `${formatNumber(v, 2, 2)}${NB}m/s`;
const defaultSpeed = (distance: number): Speed => (distance <= 100 ? '1' : distance <= 200 ? '2' : distance <= 400 ? '5' : '10');

export interface RaceLane {
  id: string;
  name: string;
  /** Nom à prénom abrégé, affiché sur téléphone si le nom est long. */
  short?: string;
  /** Année de naissance, à droite du nom. */
  born?: string | number;
  /** Plaque côté départ : numéro de ligne, ou lettre(s) d'un temps à battre. */
  plate?: string;
  race: Race;
  /** Pastille : photo du nageur, ou quelques lettres. */
  mark: ReactNode;
  color?: string;
  /** Temps enregistré avant la course (engagement, temps précédent) : un second point, transparent, dans sa ligne. */
  before?: Race;
  /** Temps à battre, en transparent. */
  ghost?: boolean;
  /** Nageur de la page, mis en valeur dans une série. */
  me?: boolean;
  /** Disqualifié : sa course se rejoue, sans place. */
  unranked?: boolean;
  /** Médaille officielle : couloir à sa couleur une fois la course finie. */
  medal?: { place: 1 | 2 | 3; label: string };
}

/** Le bassin : un couloir par nageur, chronomètre et commandes. Les positions sont écrites directement à chaque image. */
export function RacePool({
  lanes,
  distance,
  course,
  ranks,
  beforeLabel = '',
  children,
}: {
  lanes: RaceLane[];
  distance: number;
  course: Course;
  /** Série d'une compétition : couloirs plus fins, place de chacun pendant la course et à l'arrivée. */
  ranks?: boolean;
  /** Nom du temps d'avant la course, affiché au départ : « engagé ». */
  beforeLabel?: string;
  children?: ReactNode;
}) {
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [speed, setSpeed] = useState<Speed>(defaultSpeed(distance));
  const box = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLInputElement>(null);
  const now = useRef(0);
  const total = Math.max(...lanes.map((l) => l.race.totalCs));
  /** Dernier nageur arrivé (sans les temps à battre) : les médailles s'affichent. */
  const lastCs = Math.max(...lanes.filter((l) => !l.ghost).map((l) => l.race.totalCs));
  const plates = lanes.some((l) => l.plate);
  const firstCs = Math.min(...lanes.filter((l) => !l.ghost).map((l) => l.race.totalCs));

  const paint = () => {
    const t = Math.min(now.current, total);
    if (clock.current) clock.current.textContent = formatTime(Math.floor(t));
    if (bar.current) {
      bar.current.value = String(t);
      bar.current.setAttribute('aria-valuetext', formatTime(Math.floor(t)));
    }
    if (box.current) box.current.dataset.finished = String(t > 0 && t >= lastCs);
    const states = lanes.map((l) => raceAt(l.race, t));
    const ranked = lanes.filter((l) => !l.unranked && !l.ghost);
    // Place à l'arrivée (temps officiels) ; en cours de course, celle du dernier passage publié pour tous
    const rankOf = (l: RaceLane, done: boolean) => {
      if (!ranks || l.unranked || l.ghost || t === 0) return '';
      const at = done ? { place: 1 + ranked.filter((x) => x.race.totalCs < l.race.totalCs).length, m: 0 } : placeAt(ranked.map((x) => x.race), ranked.indexOf(l), t);
      return at ? `${at.place}${at.place === 1 ? 'er' : 'e'}${at.m ? ` · ${at.m}${NB}m` : ''}` : '';
    };
    lanes.forEach((l, i) => {
      const row = box.current?.children[i] as HTMLElement | undefined;
      if (!row) return;
      const s = states[i];
      const mover = row.querySelector<HTMLElement>('.race-mover:not(.before)');
      if (mover) {
        mover.style.transform = `translate3d(${(s.x * 100).toFixed(3)}%, 0, 0)`;
        mover.dataset.dir = s.dir === 1 ? 'out' : 'back';
        mover.dataset.moving = String(t > 0 && !s.done);
      }
      const old = row.querySelector<HTMLElement>('.race-mover.before');
      if (old && l.before) old.style.transform = `translate3d(${(raceAt(l.before, t).x * 100).toFixed(3)}%, 0, 0)`;
      // Écart avec ce temps, connu seulement à l'arrivée
      const diff = row.querySelector<HTMLElement>('.race-diff');
      if (diff && l.before) {
        const gain = l.race.totalCs - l.before.totalCs;
        diff.textContent = s.done ? formatDelta(gain) : '';
        diff.dataset.ahead = String(gain < 0);
      }
      const place = row.querySelector<HTMLElement>('.race-place');
      const info = row.querySelector<HTMLElement>('.race-time');
      const late = row.querySelector<HTMLElement>('.race-gap');
      if (info && place && late) {
        const gap = l.race.totalCs - firstCs;
        place.textContent = rankOf(l, s.done);
        late.textContent = s.done && !l.ghost && gap > 0 ? formatDelta(gap) : '';
        row.dataset.done = String(s.done);
        info.textContent = s.done
          ? formatTime(l.race.totalCs)
          : t === 0
            ? l.before && beforeLabel
              ? `${beforeLabel} ${formatTime(l.before.totalCs)}`
              : formatTime(l.race.totalCs)
            : mps(s.speed);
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
    // Course finie, même si un repère plus lent a été ajouté depuis : on repart du départ
    if (!playing && (ended || now.current >= total)) now.current = 0;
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
      <div className={`race-pool${ranks ? ' compact' : ''}${plates ? ' plates' : ''}`} data-finish={(distance / poolOf(course)) % 2 === 1 ? 'far' : 'near'} ref={box} role="img" aria-label={`Bassin de ${courseLabel(course)} : ${lanes.map((l) => `${l.plate && !l.ghost ? `ligne ${l.plate}, ` : ''}${l.name}${l.born ? `, ${l.born}` : ''} ${formatTime(l.race.totalCs)}${l.medal ? ` (${l.medal.label})` : ''}`).join(', ')}`}>
        {lanes.map((l) => (
          <div key={l.id} className={`race-lane${l.ghost ? ' ghost' : ''}${l.me ? ' me' : ''}`} data-medal={l.medal?.place}>
            {plates && (
              <span className="race-plate" aria-hidden="true">
                {l.plate}
              </span>
            )}
            <div className="race-head">
              <span className="race-who-name">
                <span className={`race-name${l.short && l.short !== l.name ? ' has-short' : ''}`} data-short={l.short}>
                  <span>{l.name}</span>
                </span>
                {l.born && <span className="race-born tnum">{l.born}</span>}
              </span>
              {l.before && <span className="race-diff tnum" />}
              <span className="race-info tnum">
                <span className="race-place" />
                <span className="race-time" />
                <span className="race-gap" />
              </span>
            </div>
            <div className="race-track">
              {l.before && (
                <div className="race-mover before">
                  <span className="race-dot" style={l.color ? { borderColor: l.color } : undefined} />
                </div>
              )}
              <div className="race-mover">
                <span className="race-dot" style={l.color ? { borderColor: l.color, color: l.color } : undefined}>
                  {typeof l.mark === 'string' ? <span className="race-mark">{l.mark}</span> : l.mark}
                </span>
              </div>
              {l.medal && <span className="race-medal">{l.medal.label}</span>}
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
        onKeyDown={(e) => {
          // Flèches : une seconde (le pas de la souris reste le centième)
          const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 100 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -100 : 0;
          if (!step) return;
          e.preventDefault();
          now.current = Math.min(total, Math.max(0, now.current + step));
          setEnded(now.current >= total);
          paint();
        }}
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
