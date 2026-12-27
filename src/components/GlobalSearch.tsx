import { useDeferredValue, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { ClubEvent } from '../lib/clubCalendar';
import { formatRange, todayISO } from '../lib/dates';
import { isDemo } from '../lib/demo';
import { courseLabel, eventLabel, parseFullEventKey } from '../lib/events';
import { PAGES, searchAll, type SearchPage } from '../lib/search';
import { formatTime } from '../lib/time';
import { navigate } from '../router';
import { fullName, mySwimmers, personalBestsOf } from '../store/hooks';
import { useData } from '../store/store';
import type { Course, Meet, Stroke, Swimmer } from '../store/types';
import { openClubEvent, useClubCalendar } from './ClubCalendar';
import { Icon } from './Icon';
import { Avatar, Empty, SheetLayout, StrokeTag, overlay } from './ui';

const NB = '\u00a0';
/** Dernières pages ouvertes par la recherche : des adresses seulement (aucun nom), sur cet appareil. */
const RECENT_KEY = 'esn-recherches';
const MAX_RECENT = 5;

function recentPaths(): string[] {
  if (isDemo()) return [];
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function remember(to: string) {
  if (isDemo()) return;
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([to, ...recentPaths().filter((x) => x !== to)].slice(0, MAX_RECENT)));
  } catch {
    /* historique non mémorisé */
  }
}

interface Entry {
  key: string;
  icon: ReactNode;
  title: string;
  sub?: string;
  value?: string;
  to?: string;
  run?: () => void;
}

const pageEntry = (p: SearchPage): Entry => ({
  key: `p-${p.to}`,
  icon: (
    <span className="gs-icon">
      <Icon name={p.icon} />
    </span>
  ),
  title: p.title,
  sub: p.sub,
  to: p.to,
});
const swimmerEntry = (s: Swimmer): Entry => ({
  key: `s-${s.id}`,
  icon: <Avatar swimmer={s} size={36} />,
  title: fullName(s),
  sub: [s.birthYear ? `${s.gender === 'F' ? 'née' : 'né'} en ${s.birthYear}` : null, s.former ? 'ancien membre' : null].filter(Boolean).join(`${NB}· `),
  to: `/swimmer/${s.id}`,
});
const meetIcon = (
  <span className="gs-icon">
    <Icon name="calendar" />
  </span>
);
const meetEntry = (m: Meet): Entry => ({ key: `m-${m.id}`, icon: meetIcon, title: m.name, sub: [formatRange(m.startDate, m.endDate), m.city].filter(Boolean).join(`${NB}· `), to: `/meet/${m.id}` });

const eventEntry = (to: string, s: Swimmer, course: Course, distance: number, stroke: Stroke): Entry => ({
  key: `e-${to}`,
  icon: <StrokeTag stroke={stroke} distance={distance} size={36} />,
  title: eventLabel(distance, stroke),
  sub: `${s.firstName}${NB}· bassin de ${courseLabel(course)}`,
  to,
});

/**
 * Recherche dans toute l'application : loupe en haut des onglets, ou Ctrl+K (⌘K) au clavier. Flèches pour
 * choisir, Entrée pour ouvrir.
 */
function GlobalSearch({ close }: { close: () => void }) {
  const data = useData();
  const cal = useClubCalendar();
  const today = todayISO();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const deferred = useDeferredValue(q);
  const mine = useMemo(() => mySwimmers(data.swimmers), [data.swimmers]);

  const sections = useMemo((): { title: string; items: Entry[] }[] => {
    if (!deferred.trim()) {
      const recent = recentPaths()
        .map((to): Entry | null => {
          const [kind, id, ...rest] = to.split('/').filter(Boolean);
          const page = PAGES.find((p) => p.to === to);
          if (page) return pageEntry(page);
          if (kind === 'meet' && !rest.length) {
            const m = data.meets.find((x) => x.id === id);
            return m ? meetEntry(m) : null;
          }
          if (kind === 'swimmer' && !rest.length) {
            const s = data.swimmers.find((x) => x.id === id);
            return s ? swimmerEntry(s) : null;
          }
          if (kind === 'event') {
            const s = data.swimmers.find((x) => x.id === id);
            const ev = parseFullEventKey(`${rest[0]}:${rest[1]}-${rest[2]}`);
            return s && ev ? eventEntry(to, s, ev.course, ev.distance, ev.stroke) : null;
          }
          return null;
        })
        .filter((x): x is Entry => !!x);
      const shown = new Set(recent.map((r) => r.to));
      return [
        { title: 'Récemment ouverts', items: recent },
        { title: 'Mes nageurs', items: mine.slice(0, 6).map(swimmerEntry).filter((e) => !shown.has(e.to)) },
        { title: 'Aller à', items: PAGES.filter((p) => ['/club-records', '/championships', '/levels', '/rankings', '/club'].includes(p.to) && !shown.has(p.to)).map(pageEntry) },
      ].filter((s) => s.items.length);
    }
    const r = searchAll(deferred, { swimmers: data.swimmers, meets: data.meets, mine, bests: (id) => personalBestsOf(data.swims, id, data.settings.includeTraining), cal, today });
    const event = (e: ClubEvent): Entry => ({
      key: `u-${e.start}-${e.name}`,
      icon: meetIcon,
      title: e.name,
      sub: [formatRange(e.start, e.end), e.city].filter(Boolean).join(`${NB}· `),
      run: () => cal && openClubEvent(e, cal),
    });
    return [
      { title: 'Nageurs', items: r.swimmers.map(swimmerEntry) },
      {
        title: 'Épreuves de mes nageurs',
        items: r.events.map((e) => ({ ...eventEntry(e.to, e.swimmer, e.best.course, e.best.distance, e.best.stroke), value: formatTime(e.best.timeCs!) })),
      },
      { title: 'Compétitions à venir', items: r.upcoming.map(event) },
      { title: r.moreMeets ? `Compétitions${NB}· ${r.meets.length} sur ${r.meets.length + r.moreMeets}` : 'Compétitions', items: r.meets.map(meetEntry) },
      { title: 'Pages', items: r.pages.map(pageEntry) },
    ].filter((s) => s.items.length);
  }, [deferred, data.swimmers, data.meets, data.swims, data.settings.includeTraining, mine, cal, today]);

  const flat = sections.flatMap((s) => s.items);
  const at = Math.min(active, flat.length - 1);
  const open = (e: Entry) => {
    if (e.to) remember(e.to);
    close();
    if (e.to) navigate(e.to);
    else e.run?.();
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!flat.length) return;
      const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length;
      setActive(next);
      listRef.current?.querySelectorAll('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Résultats encore en calcul (frappe rapide) : on n'ouvre jamais un résultat de l'ancienne recherche
      if (deferred === q && flat[at]) open(flat[at]);
    } else if (e.key === 'Escape' && q) {
      // Échap efface d'abord la recherche ; une seconde fois, il ferme la fenêtre
      e.stopPropagation();
      setQ('');
      setActive(0);
    }
  };

  let i = -1;
  return (
    <SheetLayout title="Rechercher" onCancel={close} cancelLabel="Fermer">
      <div className="sheet-search">
        <div className="search-field">
          <Icon name="search" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls="gs-list"
            aria-activedescendant={flat.length ? `gs-${at}` : undefined}
            aria-autocomplete="list"
            aria-label="Nageur, épreuve, compétition ou page"
            placeholder="Nageur, épreuve, compétition…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
              e.currentTarget.closest('.sheet-body')?.scrollTo({ top: 0 });
            }}
            onKeyDown={onKey}
            autoFocus
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {q && (
            <button
              type="button"
              className="search-clear"
              onClick={() => {
                setQ('');
                setActive(0);
                inputRef.current?.focus();
              }}
              aria-label="Effacer la recherche"
            >
              <Icon name="close" />
            </button>
          )}
        </div>
      </div>
      {flat.length === 0 ? (
        <Empty icon="search" title="Aucun résultat" text={`Essayez un prénom, une ville, un mois («${NB}novembre 2026${NB}») ou une épreuve («${NB}100 dos${NB}»).`} />
      ) : (
        <div id="gs-list" role="listbox" aria-label="Résultats" ref={listRef}>
          {sections.map((s) => (
            <div key={s.title} role="group" aria-label={s.title} className="gs-group">
              <div className="gs-title" aria-hidden="true">
                {s.title}
              </div>
              <div className="list" role="presentation">
                {s.items.map((e) => {
                  i++;
                  const n = i;
                  return (
                    <div
                      key={e.key}
                      id={`gs-${n}`}
                      role="option"
                      aria-selected={n === at}
                      className={`row gs-row${n === at ? ' on' : ''}`}
                      onClick={() => open(e)}
                      onPointerMove={(ev) => ev.pointerType === 'mouse' && n !== at && setActive(n)}
                    >
                      {e.icon}
                      <div className="row-body">
                        <div className="row-title">{e.title}</div>
                        {e.sub && <div className="row-sub">{e.sub}</div>}
                      </div>
                      {e.value && <span className="row-value tnum">{e.value}</span>}
                      <Icon name="chevronRight" className="chev" />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </SheetLayout>
  );
}

export function openGlobalSearch() {
  overlay.sheet((close) => <GlobalSearch close={close} />);
}
