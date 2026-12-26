import { Fragment, useEffect, useMemo, useRef } from 'react';
import type { Swim, Swimmer } from '../store/types';
import { useData } from '../store/store';
import { swimsOf, usePbFlags } from '../store/hooks';
import { meetTimeline, pointsFor, type PbLookup, type TimelineEntry } from '../lib/stats';
import { courseLabel, eventLabel, ROUND_LABEL, STATUS_SHORT } from '../lib/events';
import { addDays, formatRange, fromISO, todayISO } from '../lib/dates';
import { formatDelta, formatTime } from '../lib/time';
import { navigate } from '../router';
import { Avatar, PbDelta, PlaceLabel, StrokeTag } from './ui';
import { Icon } from './Icon';
import { ColumnChart } from './Chart';
import { deName } from '../lib/text';
import { isDemo } from '../lib/demo';
import { celebrate } from '../lib/confetti';

const MONTHS = ['JANV', 'FÉVR', 'MARS', 'AVR', 'MAI', 'JUIN', 'JUIL', 'AOÛT', 'SEPT', 'OCT', 'NOV', 'DÉC'];

/** Pavé date (mois + jour) des listes de compétitions. */
export function DateBlock({ iso, accent }: { iso: string; accent?: boolean }) {
  const d = fromISO(iso);
  return (
    <span className={`date-block${accent ? ' accent' : ''}`} aria-hidden="true">
      <span className="m">{MONTHS[d.getMonth()]}</span>
      <span className="d">{d.getDate()}</span>
    </span>
  );
}

/** Compétitions (avec résultats) du nageur, de la plus ancienne à la plus récente. */
export function useTimeline(swimmer: Swimmer | undefined): TimelineEntry[] {
  const data = useData();
  const pbFlags = usePbFlags();
  return useMemo(
    () => (swimmer ? meetTimeline(swimsOf(data.swims, swimmer.id), data.meets, swimmer, pbFlags) : []),
    [data.swims, data.meets, swimmer, pbFlags],
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

/** « ▲ +30 pts » : meilleure performance comparée à la compétition précédente. */
export function trendLabel(t: number) {
  return `${t > 0 ? '▲ +' : t < 0 ? '▼ −' : '= '}${Math.abs(t)} pts`;
}

/** Carte d'une compétition passée, avec les résultats du nageur. */
export function TimelineMeetCard({
  entry,
  swimmer,
  pbFlags,
}: {
  entry: TimelineEntry;
  swimmer: Swimmer;
  pbFlags: PbLookup;
}) {
  const meta = [formatRange(entry.startDate, entry.endDate), entry.city, entry.course ? courseLabel(entry.course) : null].filter(
    Boolean,
  );
  const open = entry.meet ? () => navigate(`/meet/${entry.meet!.id}`) : undefined;
  // Compétition nagée pour un autre club (historique d'avant l'ESN)
  const otherClub = entry.swims.find((s) => s.otherClub)?.otherClub;
  return (
    <article className="tl-card">
      <button className="tl-head" type="button" onClick={open} disabled={!open}>
        <DateBlock iso={entry.startDate} />
        <div className="row-body">
          <div className="tl-title">{entry.name}</div>
          <div className="row-sub">{meta.join('\u00a0· ')}</div>
          <div className="tl-badges">
            {otherClub && (
              <span className="badge other-club" title={`Nagé pour ${otherClub} : temps personnels, hors records du club`}>
                {otherClub}
              </span>
            )}
            <span className="badge">{plural(entry.swims.length, 'course')}</span>
            {entry.pbs > 0 && <span className="badge pb">{plural(entry.pbs, 'record')}</span>}
            {entry.trend != null && (
              <span
                className={`badge ${entry.trend > 0 ? 'good' : ''}`}
                title="Meilleure performance comparée à la compétition précédente"
              >
                {trendLabel(entry.trend)}
              </span>
            )}
          </div>
        </div>
        {open && <Icon name="chevronRight" className="chev" />}
      </button>
      <div className="tl-results">
        {entry.swims.map((s) => (
          <SwimRow key={s.id} s={s} swimmer={swimmer} pbFlags={pbFlags} />
        ))}
      </div>
    </article>
  );
}

/** Une course d'une compétition passée : épreuve, place, points, temps et record perso ; ouvre la course. */
function SwimRow({ s, swimmer, pbFlags }: { s: Swim; swimmer: Swimmer; pbFlags: PbLookup }) {
  const pb = pbFlags.get(s.id);
  const pts = pointsFor(s, swimmer);
  const sub = [
    s.round !== 'TIM' ? ROUND_LABEL[s.round] : null,
    s.place ? <PlaceLabel key="p" place={s.place} round={s.round} /> : null,
    pts != null ? `${pts} pts` : null,
  ].filter(Boolean);
  return (
    <button type="button" className="tl-swim" onClick={() => navigate(`/swim/${s.id}`)}>
      <StrokeTag stroke={s.stroke} distance={s.distance} size={30} />
      <div className="row-body">
        <div className="tl-event">{eventLabel(s.distance, s.stroke)}</div>
        {sub.length > 0 && (
          <div className="tl-sub">
            {sub.map((x, i) => (
              <Fragment key={i}>
                {i > 0 && '\u00a0· '}
                {x}
              </Fragment>
            ))}
          </div>
        )}
      </div>
      <div className="tl-time">
        {/* Disqualification : son temps seulement s'il existe (pas le « 0.00 » d'un fichier LENEX) */}
        <span className="time-big">{s.status === 'OK' || (s.status === 'DSQ' && (s.timeCs ?? 0) > 0) ? formatTime(s.timeCs) : ''}</span>
        <span className="hstack" style={{ gap: 4, justifyContent: 'flex-end' }}>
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
            <span className="small muted tnum">{formatDelta(pb.deltaCs)}</span>
          ) : null}
        </span>
      </div>
    </button>
  );
}

/** Les courses les plus marquantes d'abord : records perso (plus gros gain), puis les meilleurs points. */
function highlights(swims: Swim[], swimmer: Swimmer, pbFlags: PbLookup, n: number): Swim[] {
  const score = (s: Swim) => {
    const pb = pbFlags.get(s.id);
    if (s.status !== 'OK') return -1;
    return (pb?.isPB ? 10000 + Math.abs(pb.deltaCs ?? 0) : 0) + (pointsFor(s, swimmer) ?? 0);
  };
  return [...swims].sort((a, b) => score(b) - score(a)).slice(0, n);
}

/**
 * Accueil « Derniers résultats » : une carte par compétition, même quand plusieurs nageurs suivis y étaient ;
 * pour chacun, ses deux courses les plus marquantes, puis le lien vers le récap complet.
 */
export function MeetHighlightsCard({ items, pbFlags }: { items: { swimmer: Swimmer; entry: TimelineEntry }[]; pbFlags: PbLookup }) {
  const { entry } = items[0];
  const meta = [formatRange(entry.startDate, entry.endDate), entry.city, entry.course ? courseLabel(entry.course) : null].filter(Boolean);
  const open = entry.meet ? () => navigate(`/meet/${entry.meet!.id}`) : undefined;
  const races = items.reduce((n, x) => n + x.entry.swims.length, 0);
  const pbs = items.reduce((n, x) => n + x.entry.pbs, 0);
  const many = items.length > 1;
  // Compétition récente avec des records perso : petite fête une seule fois (puis plus jamais pour elle)
  const pbRef = useRef<HTMLSpanElement>(null);
  const end = entry.endDate ?? entry.startDate;
  // Réglages › « Célébrer les records » coupé : pas de fête
  const celebrateOn = useData().settings.celebrate !== false;
  useEffect(() => {
    const badge = pbRef.current;
    if (!celebrateOn || pbs === 0 || !badge || typeof IntersectionObserver === 'undefined') return;
    if (!isDemo() && addDays(end, 10) < todayISO()) return;
    // Démo : une fête par visite ; club : une seule pour cette compétition
    const key = `esn-fete-${entry.key}`;
    const store = () => (isDemo() ? sessionStorage : localStorage);
    try {
      if (store().getItem(key) === '1') return;
    } catch {
      return; // stockage indisponible : pas de fête plutôt qu'une fête à chaque ouverture
    }
    let timer = 0;
    // Quand le badge « records perso » est bien visible à l'écran
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        timer = window.setTimeout(() => {
          try {
            store().setItem(key, '1');
          } catch {
            /* ignore */
          }
          celebrate(badge);
        }, 450);
      },
      { threshold: 1 },
    );
    io.observe(badge);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, [entry.key, end, pbs, celebrateOn]);
  return (
    <article className="tl-card tl-highlights">
      <button className="tl-head" type="button" onClick={open} disabled={!open}>
        <DateBlock iso={entry.startDate} />
        <div className="row-body">
          <div className="tl-title">{entry.name}</div>
          <div className="row-sub">{meta.join('\u00a0· ')}</div>
          <div className="tl-badges">
            <span className="badge">{plural(races, 'course')}</span>
            {pbs > 0 && (
              <span className="badge pb" ref={pbRef}>
                {plural(pbs, 'record')} perso
              </span>
            )}
          </div>
        </div>
        {open && <Icon name="chevronRight" className="chev" />}
      </button>
      {items.map(({ swimmer, entry: e }) => (
        <div key={swimmer.id} className="tl-results">
          {many && (
            <div className="tl-who">
              <Avatar swimmer={swimmer} size={22} />
              {swimmer.firstName}
            </div>
          )}
          {highlights(e.swims, swimmer, pbFlags, 2).map((s) => (
            <SwimRow key={s.id} s={s} swimmer={swimmer} pbFlags={pbFlags} />
          ))}
        </div>
      ))}
      {open && (
        <button type="button" className="tl-more" onClick={open}>
          Voir le récap complet
          <Icon name="chevronRight" />
        </button>
      )}
    </article>
  );
}

/**
 * Évolution de compétition en compétition : meilleure performance (points
 * World Aquatics) de chaque compétition, dans l'ordre chronologique.
 */
export function EvolutionCard({ timeline, swimmer, limit }: { timeline: TimelineEntry[]; swimmer: Swimmer; limit?: number }) {
  const withPts = timeline.filter((e) => e.best);
  if (withPts.length < 2) return null;
  const list = limit ? withPts.slice(-limit) : withPts;
  const last = withPts[withPts.length - 1];
  const first = withPts[0];
  const total = last.best!.points - first.best!.points;
  return (
    <div className="card pad evo">
      <div className="evo-head">
        <div>
          <div className="evo-label">Dernière compétition</div>
          <div className="evo-value tnum">
            {last.best!.points} <small>pts</small>
          </div>
        </div>
        {last.trend != null && (
          <div className="evo-delta">
            <span className={`evo-chip ${last.trend > 0 ? 'good' : last.trend < 0 ? 'bad' : ''}`}>{trendLabel(last.trend)}</span>
            <span className="small muted">vs compétition précédente</span>
          </div>
        )}
      </div>
      <ColumnChart
        ariaLabel={`Meilleure performance ${deName(swimmer.firstName)} à chacune de ses ${withPts.length} compétitions, en points World Aquatics`}
        data={list.map((e) => ({
          key: e.key,
          date: e.startDate,
          value: e.best!.points,
          title: e.name,
          lines: [
            `${eventLabel(e.best!.swim.distance, e.best!.swim.stroke)} en ${formatTime(e.best!.swim.timeCs)}`,
            ...(e.pbs ? [plural(e.pbs, 'record') + ' battu' + (e.pbs > 1 ? 's' : '')] : []),
          ],
        }))}
        onOpen={(key) => {
          if (timeline.find((e) => e.key === key)?.meet) navigate(`/meet/${key}`);
        }}
      />
      <div className="evo-foot">
        Chaque colonne = la meilleure course d’une compétition (points World Aquatics : plus c’est haut, mieux c’est).
        {total !== 0 && ` ${total > 0 ? '+' : '−'}${Math.abs(total)} pts depuis la première compétition suivie.`}
      </div>
    </div>
  );
}
