import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Meet, Swimmer } from '../store/types';
import { addMonths, agendaItems, agendaRange, agendaStep, itemsOn, monthWeeks, seasonMonths, weekDays, type AgendaItem, type AgendaKind, type AgendaMode } from '../lib/agenda';
import type { ClubCalendar, ClubEvent } from '../lib/clubCalendar';
import { formatLongDay, formatMonthYear, formatRange, formatShortWeekday, seasonLabel, seasonOf, todayISO } from '../lib/dates';
import { courseLabel } from '../lib/events';
import { capitalize, deName, frSpaces } from '../lib/text';
import { useSwipePages } from '../lib/swipe';
import { navigate } from '../router';
import { GroupsBadge, openClubEvent } from './ClubCalendar';
import { openStage, openTraining } from './AgendaSheets';
import { Icon } from './Icon';
import { Section, Segmented } from './ui';

const NB = '\u00a0';
const MODE_KEY = 'esn-agenda-vue';
const KIND_LABEL: Record<AgendaKind, string> = { meet: 'Compétition', stage: 'Stage', training: 'Entraînement' };
const KINDS: AgendaKind[] = ['meet', 'stage', 'training'];
const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

function readMode(): AgendaMode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'week' || v === 'season' ? v : 'month';
  } catch {
    return 'month';
  }
}

/** Période et jour choisis, gardés quand on revient d'une compétition (le temps de la session). */
let kept: { cursor: string; day: string | null } | null = null;

const plural = (n: number, word: string) => `${n}${NB}${word}${n > 1 ? 's' : ''}`;

/** « 1 compétition, 2 entraînements » : contenu d'un jour ou d'un mois, pour les lecteurs d'écran et les vignettes. */
const summary = (items: AgendaItem[], kinds = KINDS) =>
  kinds
    .map((k) => [items.filter((it) => it.kind === k).length, KIND_LABEL[k].toLowerCase()] as const)
    .filter(([n]) => n > 0)
    .map(([n, w]) => plural(n, w))
    .join(', ');

/**
 * Calendrier interactif (onglet Agenda) : semaine, mois ou saison, avec les compétitions, les stages et les
 * entraînements annoncés. Un jour du mois ouvre son détail dessous ; un mois de la saison s'ouvre en grand.
 */
export function Agenda({ cal, meets, events, swimmer }: { cal: ClubCalendar | null; meets: Meet[]; events: ClubEvent[]; swimmer: Swimmer | null }) {
  const today = todayISO();
  const [mode, setModeState] = useState<AgendaMode>(readMode);
  const [at, setAtState] = useState(() => kept ?? { cursor: today, day: null });
  /** D'où arrive la période affichée : de la droite (suivante), de la gauche (précédente), en fondu (autre vue). */
  const [side, setSide] = useState('');
  const setAt = (cursor: string, day: string | null = null) => {
    const was = agendaRange(mode, at.cursor).from;
    const now = agendaRange(mode, cursor).from;
    if (now !== was) setSide(now > was ? ' from-right' : ' from-left');
    kept = { cursor, day };
    setAtState(kept);
  };
  const setMode = (m: AgendaMode) => {
    if (m !== mode) setSide(' zoom');
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* préférence non mémorisée */
    }
  };
  /** Changement de vue : on reste sur le jour choisi, ou sur aujourd'hui s'il est dans la période affichée. */
  const switchMode = (m: AgendaMode) => {
    const shown = agendaRange(mode, at.cursor);
    const inView = shown.from <= today && today <= shown.to;
    setAt(at.day ?? (inView ? today : at.cursor), m === 'month' ? at.day : null);
    setMode(m);
  };

  // Balayage du doigt sur le calendrier : semaine, mois ou saison d'avant ou d'après
  const area = useRef<HTMLDivElement>(null);
  useSwipePages(area, (dir) => setAt(agendaStep(mode, at.cursor, dir)));

  const { from, to } = agendaRange(mode, at.cursor);
  const items = useMemo(() => {
    // Mois : les jours voisins affichés dans la grille ont aussi leurs repères
    const weeks = mode === 'month' ? monthWeeks(at.cursor) : null;
    return agendaItems({ cal, meets, events, who: swimmer ?? undefined }, weeks ? weeks[0][0] : from, weeks ? weeks[weeks.length - 1][6] : to);
  }, [cal, meets, events, swimmer, mode, at.cursor, from, to]);
  const inPeriod = items.filter((it) => it.start <= to && it.end >= from);

  const title = mode === 'week' ? formatRange(from, to) : mode === 'month' ? capitalize(formatMonthYear(from)) : seasonLabel(seasonOf(from));
  const unit = mode === 'week' ? 'Semaine' : mode === 'month' ? 'Mois' : 'Saison';
  const suffix = mode === 'month' ? 't' : 'te';
  // La vue saison ne montre pas les entraînements : trop nombreux pour ses vignettes
  const present = KINDS.filter((k) => !(mode === 'season' && k === 'training') && inPeriod.some((it) => it.kind === k));

  return (
    <Section title={swimmer ? `Calendrier ${deName(swimmer.firstName)}` : 'Calendrier'}>
      <Segmented
        value={mode}
        onChange={switchMode}
        ariaLabel="Vue du calendrier"
        options={[
          { id: 'week', label: 'Semaine' },
          { id: 'month', label: 'Mois' },
          { id: 'season', label: 'Saison' },
        ]}
      />
      <div className="card agenda-card">
        <div className="agenda-nav">
          <button type="button" className="icon-btn" aria-label={`${unit} précéden${suffix}`} onClick={() => setAt(agendaStep(mode, at.cursor, -1))}>
            <Icon name="chevronLeft" />
          </button>
          <div className="agenda-title" aria-live="polite">
            {title}
          </div>
          {!(from <= today && today <= to) && (
            <button type="button" className="agenda-today" onClick={() => setAt(today)}>
              Aujourd’hui
            </button>
          )}
          <button type="button" className="icon-btn" aria-label={`${unit} suivan${suffix}`} onClick={() => setAt(agendaStep(mode, at.cursor, 1))}>
            <Icon name="chevronRight" />
          </button>
        </div>

        <div className="swipe-area clip" ref={area}>
        <div key={`${mode}-${from}`} className={`swipe-page${side}`}>
        {mode === 'week' && <WeekView cursor={at.cursor} items={items} today={today} cal={cal} />}
        {mode === 'month' && (
          <MonthView cursor={at.cursor} items={items} today={today} day={at.day} onDay={(d) => setAt(d, d === at.day ? null : d)} />
        )}
        {mode === 'season' && (
          <SeasonView
            cursor={at.cursor}
            items={items}
            today={today}
            onMonth={(m) => {
              setAt(m);
              setMode('month');
            }}
          />
        )}
        </div>
        </div>

        {present.length > 0 && (
          <div className="agenda-legend">
            {present.map((k) => (
              <span key={k}>
                <i className={`agenda-key ${k}`} aria-hidden="true" />
                {KIND_LABEL[k]}
              </span>
            ))}
          </div>
        )}

        {mode === 'month' && (
          <div className="agenda-detail" key={at.day ?? 'mois'}>
            {at.day ? (
              <>
                <div className="agenda-detail-title">{capitalize(formatLongDay(at.day))}</div>
                <Items items={itemsOn(items, at.day)} cal={cal} empty="Rien de prévu ce jour-là." />
              </>
            ) : (
              // Sans jour choisi : l'essentiel du mois (les entraînements se lisent jour par jour)
              <Items items={inPeriod.filter((it) => it.kind !== 'training')} cal={cal} empty="Ni compétition ni stage ce mois-ci." />
            )}
          </div>
        )}
      </div>
    </Section>
  );
}

function Items({ items, cal, empty }: { items: AgendaItem[]; cal: ClubCalendar | null; empty: string }) {
  if (!items.length) return <p className="agenda-empty">{empty}</p>;
  return (
    <div className="agenda-items">
      {items.map((it) => (
        <Item key={it.key} it={it} cal={cal} />
      ))}
    </div>
  );
}

function Item({ it, cal }: { it: AgendaItem; cal: ClubCalendar | null }) {
  const course = it.meet?.course ?? it.event?.course;
  const sub = [it.time?.replace(/ – /g, `${NB}–\u2060${NB}`), it.kind === 'training' ? null : formatRange(it.start, it.end), it.city, course ? courseLabel(course) : null]
    .filter(Boolean)
    .join(`${NB}· `);
  const open = it.meet
    ? () => navigate(`/meet/${it.meet!.id}`)
    : !cal
      ? undefined
      : it.event
        ? () => openClubEvent(it.event!, cal)
        : it.stage
          ? () => openStage(it.stage!, cal)
          : it.kind === 'training'
            ? () => openTraining(it, cal)
            : undefined;
  const body = (
    <>
      <i className={`agenda-key ${it.kind}`} aria-hidden="true" />
      <span className="agenda-item-body">
        {it.kind !== 'training' && <span className="sr-only">{KIND_LABEL[it.kind]} : </span>}
        <b>{it.title}</b>
        {sub && <small>{sub}</small>}
        {it.stage?.note && <small>{frSpaces(it.stage.note)}</small>}
        {it.groups.length > 0 && <GroupsBadge groups={it.groups} names={cal?.groupNames ?? {}} />}
      </span>
      {open && <Icon name="chevronRight" className="chev" />}
    </>
  );
  return open ? (
    <button type="button" className="agenda-item" onClick={open}>
      {body}
    </button>
  ) : (
    <div className="agenda-item">{body}</div>
  );
}

/**
 * Liste jour par jour (Accueil « Cette semaine ») : seulement les jours où il se passe quelque chose ; une
 * compétition commencée avant `from` (en cours) est rangée au premier jour.
 */
export function AgendaDays({ items, cal, from }: { items: AgendaItem[]; cal: ClubCalendar | null; from: string }) {
  const today = todayISO();
  const byDay = new Map<string, AgendaItem[]>();
  for (const it of items) {
    const d = it.start < from ? from : it.start;
    byDay.set(d, [...(byDay.get(d) ?? []), it]);
  }
  return (
    <div className="card agenda-card agenda-days">
      <div className="agenda-week">
        {[...byDay]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([d, list]) => (
            <div key={d} className={`agenda-weekday${d === today ? ' today' : ''}`}>
              <div className="agenda-weekday-date">
                <span aria-hidden="true">{formatShortWeekday(d)}</span>
                <b aria-hidden="true">{Number(d.slice(8))}</b>
                <span className="sr-only">{capitalize(formatLongDay(d))}</span>
              </div>
              <Items items={list} cal={cal} empty="–" />
            </div>
          ))}
      </div>
    </div>
  );
}

function WeekView({ cursor, items, today, cal }: { cursor: string; items: AgendaItem[]; today: string; cal: ClubCalendar | null }) {
  return (
    <div className="agenda-week">
      {weekDays(cursor).map((d) => (
        <div key={d} className={`agenda-weekday${d === today ? ' today' : ''}`}>
          <div className="agenda-weekday-date">
            <span aria-hidden="true">{formatShortWeekday(d)}</span>
            <b aria-hidden="true">{Number(d.slice(8))}</b>
            <span className="sr-only">{capitalize(formatLongDay(d))}</span>
          </div>
          <Items items={itemsOn(items, d)} cal={cal} empty="–" />
        </div>
      ))}
    </div>
  );
}

/** Repères d'un jour : fond de la compétition ou du stage, point de l'entraînement. */
function dayClass(items: AgendaItem[], day: string) {
  const on = itemsOn(items, day);
  const main = on.find((it) => it.kind !== 'training');
  return {
    on,
    main,
    cls: main ? ` ${main.kind}${main.start === day ? ' first' : ''}${main.end === day ? ' last' : ''}` : '',
    training: on.some((it) => it.kind === 'training'),
  };
}

function MonthView({ cursor, items, today, day, onDay }: { cursor: string; items: AgendaItem[]; today: string; day: string | null; onDay: (d: string) => void }) {
  const month = cursor.slice(0, 7);
  // Clavier : les flèches passent d'un jour ou d'une semaine à l'autre dans la grille
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!by) return;
    const days = [...e.currentTarget.querySelectorAll<HTMLElement>('.agenda-day')];
    const next = days[days.indexOf(document.activeElement as HTMLElement) + by];
    if (!next || !days.includes(document.activeElement as HTMLElement)) return;
    e.preventDefault();
    next.focus();
  };
  return (
    <div className="agenda-month" onKeyDown={onKey}>
      {WEEKDAYS.map((w) => (
        <span key={w} className="agenda-head" aria-hidden="true">
          {w}
        </span>
      ))}
      {monthWeeks(cursor)
        .flat()
        .map((d) => {
          const { on, cls, training } = dayClass(items, d);
          return (
            <button
              key={d}
              type="button"
              className={`agenda-day${cls}${d.slice(0, 7) !== month ? ' out' : ''}${d === today ? ' today' : ''}${d === day ? ' selected' : ''}`}
              aria-pressed={d === day}
              aria-current={d === today ? 'date' : undefined}
              aria-label={`${formatLongDay(d)}${on.length ? ` : ${summary(on)}` : ''}`}
              onClick={() => onDay(d)}
            >
              <span className="agenda-num">{Number(d.slice(8))}</span>
              {training && <i className="agenda-dot" />}
              {/* Ordinateur : le nom dans la case */}
              <span className="agenda-names">
                {on
                  .filter((it) => it.kind !== 'training')
                  .map((it) => (
                    <span key={it.key} className={it.kind}>
                      {it.title}
                    </span>
                  ))}
              </span>
            </button>
          );
        })}
    </div>
  );
}

function SeasonView({ cursor, items, today, onMonth }: { cursor: string; items: AgendaItem[]; today: string; onMonth: (m: string) => void }) {
  return (
    <div className="agenda-season">
      {seasonMonths(cursor).map((m) => {
        const next = addMonths(m, 1);
        const count = summary(items.filter((it) => it.start < next && it.end >= m), ['meet', 'stage']);
        return (
          <button
            key={m}
            type="button"
            className={`agenda-mini${today.slice(0, 7) === m.slice(0, 7) ? ' now' : ''}`}
            onClick={() => onMonth(m)}
            aria-label={`${capitalize(formatMonthYear(m))}${count ? ` : ${count}` : ''}`}
          >
            <b>{capitalize(formatMonthYear(m).split(NB)[0])}</b>
            <span className="agenda-mini-grid" aria-hidden="true">
              {monthWeeks(m)
                .flat()
                .map((d) =>
                  d.slice(0, 7) === m.slice(0, 7) ? (
                    <span key={d} className={`agenda-mini-day${dayClass(items, d).cls}${d === today ? ' today' : ''}`}>
                      {Number(d.slice(8))}
                    </span>
                  ) : (
                    <span key={d} />
                  ),
                )}
            </span>
            <small>{count || '–'}</small>
          </button>
        );
      })}
    </div>
  );
}
