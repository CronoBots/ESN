import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useData } from '../store/store';
import { swimsOf, usePbFlags } from '../store/hooks';
import { NavBar, PbDelta, PlaceLabel, Row, Section, Segmented, Empty, overlay } from '../components/ui';
import { Icon } from '../components/Icon';
import { navigate } from '../router';
import { groupName } from './Club';
import { useSyncStatus } from './autoResults';
import { isSyncing, loadMeetProgram, syncLive } from '../lib/liveResults';
import { formatShortWeekday, todayISO } from '../lib/dates';
import { eventLabel, ROUND_LABEL } from '../lib/events';
import { formatDelta, formatTime } from '../lib/time';
import { countsForRecords } from '../lib/stats';
import { byEvent, isSwum, poolsidePlan, type PoolItem, type PoolState } from '../lib/poolside';
import { poolsideText } from '../lib/poolsideText';
import type { Swim, Swimmer } from '../store/types';
import { useWide } from '../components/Desk';
import { onAppRefresh } from '../lib/refreshEvent';
import { disqualificationReason } from '../lib/swimNotes';

/*
 * Bord de bassin : l'ordre de passage des nageurs de l'ESN, pour l'entraîneur un jour de compétition.
 * Une seule liste, dans l'ordre des séries : qui est dans l'eau, qui part à la chambre d'appel, la suite,
 * puis les courses terminées avec leur bilan. Actualisée toute seule, l'écran reste allumé.
 */

const GROUP_KEY = 'esn-bassin-groupe';
const SYNC_EVERY = 2 * 60 * 1000;

/** Heure de l'appareil, relue toutes les 30 secondes (sections « à l'appel » et « actualisé il y a »). */
function useClock(ms = 30000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Écran maintenu allumé tant que la page est affichée (si l'appareil le permet). */
function useWakeLock(on: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    type Lock = { release: () => Promise<void>; addEventListener?: (t: string, f: () => void) => void };
    const api = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<Lock> } }).wakeLock;
    if (!on || !api?.request) return;
    let lock: Lock | null = null;
    let alive = true;
    const take = () => {
      if (!alive || lock || document.visibilityState !== 'visible') return;
      api
        .request('screen')
        .then((l) => {
          if (!alive) return void l.release().catch(() => {});
          lock = l;
          setHeld(true);
          l.addEventListener?.('release', () => {
            lock = null;
            setHeld(false);
          });
        })
        .catch(() => setHeld(false));
    };
    take();
    // Le verrou tombe quand l'écran s'éteint ou qu'on change d'application : repris au retour
    document.addEventListener('visibilitychange', take);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', take);
      lock?.release().catch(() => {});
      lock = null;
      setHeld(false);
    };
  }, [on]);
  return held;
}

type Program = Awaited<ReturnType<typeof loadMeetProgram>>;

/** Programme de la compétition (épreuves, heures, résultats publiés), relu toutes les 2 minutes le jour même. */
function useProgram(liveId: string | undefined, live: boolean): Program | undefined {
  const [program, setProgram] = useState<Program | undefined>(undefined);
  useEffect(() => {
    if (!liveId) return;
    let alive = true;
    const load = () =>
      loadMeetProgram(liveId, live)
        .then((p) => alive && setProgram(p))
        .catch(() => alive && setProgram((s) => s ?? null));
    load();
    const t = live ? setInterval(() => document.visibilityState === 'visible' && load(), SYNC_EVERY) : undefined;
    const off = onAppRefresh(load);
    return () => {
      alive = false;
      if (t) clearInterval(t);
      off();
    };
  }, [liveId, live]);
  return program;
}

/** Résultats et listes de départ relus toutes les 2 minutes, page affichée, le jour de la compétition. */
function useLiveRefresh(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const run = () => {
      if (document.visibilityState !== 'visible' || isSyncing() || navigator.onLine === false) return;
      syncLive({ force: true }).catch(() => {});
    };
    run();
    const t = setInterval(run, SYNC_EVERY);
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', run);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', run);
    };
  }, [on]);
}

function storedGroup(): string {
  try {
    return localStorage.getItem(GROUP_KEY) ?? 'all';
  } catch {
    return 'all';
  }
}

const shortName = (w?: Swimmer) => (w ? `${w.firstName} ${w.lastName ? `${w.lastName.charAt(0)}.` : ''}`.trim() : 'Nageur ESN');

const SECTIONS: { state: PoolState; title: string }[] = [
  { state: 'water', title: 'Dans l’eau' },
  { state: 'call', title: 'À l’appel' },
  { state: 'next', title: 'Ensuite' },
  { state: 'done', title: 'Terminé' },
];

export function Poolside({ id }: { id: string }) {
  const data = useData();
  const pbFlags = usePbFlags();
  const wide = useWide();
  const meet = data.meets.find((m) => m.id === id);
  const now = useClock();
  const today = todayISO();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const meetSwims = useMemo(() => data.swims.filter((s) => s.meetId === id), [data.swims, id]);
  const days = useMemo(() => [...new Set(meetSwims.map((s) => s.date))].sort(), [meetSwims]);
  const [day, setDay] = useState(() => (days.includes(today) ? today : (days.find((d) => d > today) ?? days[days.length - 1] ?? today)));
  const live = !!meet && today >= meet.startDate && today <= (meet.endDate ?? meet.startDate);
  const program = useProgram(meet?.liveId, live);
  const watching = live && day === today;
  useLiveRefresh(watching);
  const awake = useWakeLock(watching);
  const syncing = useSyncStatus() != null;
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const byId = useMemo(() => new Map(data.swimmers.map((w) => [w.id, w])), [data.swimmers]);
  const groups = data.settings.club?.groups ?? [];
  const daySwims = meetSwims.filter((s) => s.date === day);
  const followed = (w?: Swimmer) => !!w && (w.favorite || w.relation === 'child');
  // Filtres : tous, mes nageurs suivis, chaque groupe d'entraînement présent ce jour-là
  const dayGroups = [...new Set(daySwims.map((s) => byId.get(s.swimmerId)?.group).filter((g): g is string => !!g))].sort();
  const anyFollowed = daySwims.some((s) => followed(byId.get(s.swimmerId)));
  const choices = ['all', ...(anyFollowed ? ['followed'] : []), ...(dayGroups.length > 1 ? dayGroups : [])];
  const [group, setGroup] = useState(storedGroup);
  const active = choices.includes(group) ? group : 'all';
  const choose = (v: string) => {
    setGroup(v);
    try {
      localStorage.setItem(GROUP_KEY, v);
    } catch {
      /* préférence non gardée : sans conséquence */
    }
  };
  const keep = (s: Swim) => {
    const w = byId.get(s.swimmerId);
    return active === 'all' || (active === 'followed' ? followed(w) : w?.group === active);
  };
  const plan = poolsidePlan(meetSwims.filter(keep), { day, today, nowMin, program });

  // Record personnel avant chaque course de la compétition (même bassin, même épreuve) : calculé une fois par
  // mise à jour des données (pas à chaque tic de l'horloge), sur les seules courses du nageur
  const include = data.settings.includeTraining;
  const bests = useMemo(() => {
    const out = new Map<string, number | null>();
    for (const s of meetSwims) {
      let best: number | null = null;
      for (const x of swimsOf(data.swims, s.swimmerId))
        if (x.id !== s.id && x.course === s.course && x.distance === s.distance && x.stroke === s.stroke && x.date <= s.date && countsForRecords(x, include) && (best == null || x.timeCs! < best))
          best = x.timeCs!;
      out.set(s.id, best);
    }
    return out;
  }, [data.swims, meetSwims, include]);
  const bestBefore = (s: Swim) => bests.get(s.id) ?? null;

  if (!meet) {
    return (
      <>
        <NavBar title="Bord de bassin" back="/meets" large={false} />
        <main className="page">
          <Empty icon="calendar" title="Compétition introuvable" />
        </main>
      </>
    );
  }

  const lastCheck = data.settings.liveSync.lastCheck;
  const ago = lastCheck ? Math.max(0, Math.round((now.getTime() - lastCheck) / 60000)) : null;
  const status = !watching
    ? null
    : syncing
      ? 'Actualisation…'
      : !online
        ? `Hors connexion${lastCheck ? ` : données de ${new Date(lastCheck).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' })}` : ''}`
        : ago == null
          ? null
          : ago < 1
            ? 'Actualisé à l’instant'
            : `Actualisé il y a ${ago} min`;
  const current = plan.current;
  const inWater = plan.items.filter((it) => it.state === 'water');
  const upNext = plan.items.find((it) => it.state === 'call' || it.state === 'next');
  const allDone = plan.items.length > 0 && plan.items.every((it) => it.state === 'done');
  /** « Lou P. · S3 L6 » : qui, et où le trouver dans le bassin. */
  const where = (it: PoolItem) =>
    [shortName(byId.get(it.swim.swimmerId)), [it.swim.heat ? `S${it.swim.heat}` : null, it.swim.lane != null ? `L${it.swim.lane}` : null].filter(Boolean).join(' ')]
      .filter(Boolean)
      .join(' · ');
  const nextLine = (() => {
    if (!upNext) return null;
    const time = upNext.at ?? upNext.planned;
    const left = time ? toMin(time) - nowMin : null;
    const wait = left == null || left <= 0 ? null : left < 60 ? `${left} min` : `${Math.floor(left / 60)} h ${String(left % 60).padStart(2, '0')}`;
    return `Prochain départ : ${where(upNext)}${time ? ` · ≈ ${time}` : ''}${wait ? ` (dans ${wait})` : ''}`;
  })();
  /** Nageurs dans l'eau, sans doublon ; au-delà de 4, « et N autres » (la liste détaillée suit). */
  const waterLine = (() => {
    const names = [...new Set(inWater.map(where))];
    return names.length <= 4 ? names.join(', ') : `${names.slice(0, 3).join(', ')} et ${names.length - 3} autres`;
  })();

  const share = async () => {
    const text = poolsideText(meet, day, plan.items, byId);
    try {
      if (navigator.share) return void (await navigator.share({ text }));
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      overlay.toast('Programme copié : collez-le dans le groupe des parents', '📋');
    } catch {
      overlay.toast('Copie impossible sur cet appareil', '⚠️');
    }
  };

  /** Séries nagées : sa finale (ou demi-finale), dès que la liste de départ de la finale la contient. */
  const finalOf = (s: Swim) =>
    s.round === 'HEAT' || s.round === 'SEMI'
      ? meetSwims.find(
          (x) => x.swimmerId === s.swimmerId && x.distance === s.distance && x.stroke === s.stroke && (s.round === 'HEAT' ? x.round === 'FINAL' || x.round === 'SEMI' : x.round === 'FINAL'),
        )
      : undefined;

  const row = (it: PoolItem) => {
    const s = it.swim;
    const fin = isSwum(s) ? finalOf(s) : undefined;
    const w = byId.get(s.swimmerId);
    const swum = isSwum(s);
    const pb = pbFlags.get(s.id);
    const best = swum ? null : bestBefore(s);
    const dsqReason = s.status === 'DSQ' ? disqualificationReason(s.notes) : undefined;
    return (
      <button key={s.id} className={`pool-row${followed(w) ? ' mine' : ''}`} onClick={() => navigate(`/swim/${s.id}`)}>
        <div className="pool-lane tnum" aria-label={[s.heat ? `série ${s.heat}` : null, s.lane != null ? `ligne ${s.lane}` : null].filter(Boolean).join(', ') || undefined}>
          {s.heat || s.lane != null ? (
            <>
              <span>{s.heat ? `S${s.heat}` : '–'}</span>
              <span>{s.lane != null ? `L${s.lane}` : '–'}</span>
            </>
          ) : (
            <span>–</span>
          )}
        </div>
        <div className="pool-who">
          <div className="pool-name">{shortName(w)}</div>
          <div className="pool-sub tnum">
            {swum ? (
              s.status !== 'OK' ? (
                <>
                  {{ DSQ: 'Disqualification', DNS: 'Forfait', DNF: 'Abandon', OK: '' }[s.status]}
                  {dsqReason && <span className="pool-dsq-reason">Motif : {dsqReason}</span>}
                </>
              ) : (
                [s.place ? <PlaceLabel key="p" place={s.place} round={s.round} /> : null, s.entryCs && s.timeCs != null ? `eng. ${formatTime(s.entryCs)} (${formatDelta(s.timeCs - s.entryCs)})` : null]
                  .filter(Boolean)
                  .reduce<ReactNode[]>((acc, x, i) => (i ? [...acc, ' · ', x] : [x]), [])
              )
            ) : null}
            {fin && (
              <div className="pool-final">
                Qualifié{w?.gender === 'F' ? 'e' : ''} : {fin.round === 'SEMI' ? 'demi-finale' : 'finale'}
                {[fin.date !== s.date ? formatShortWeekday(fin.date) : null, fin.startTime ? `≈ ${fin.startTime}` : null, fin.heat ? `S${fin.heat}` : null, fin.lane != null ? `L${fin.lane}` : null]
                  .filter(Boolean)
                  .map((x) => ` · ${x}`)
                  .join('')}
              </div>
            )}
            {swum ? null : it.pending ? (
              'Résultats publiés, lecture en cours…'
            ) : (
              [s.entryCs ? `eng. ${formatTime(s.entryCs)}` : 'sans temps', best != null ? `PB ${formatTime(best)}` : null].filter(Boolean).join(' · ')
            )}
          </div>
        </div>
        <div className="pool-right">
          {swum && s.timeCs != null ? (
            <>
              <span className="pool-time tnum">{formatTime(s.timeCs)}</span>
              {pb?.isPB ? (
                <span className="hstack" style={{ gap: 4 }}>
                  <span className="badge pb">PB</span>
                  <PbDelta deltaCs={pb.deltaCs!} />
                </span>
              ) : pb?.isFirst ? (
                <span className="badge first">1er temps</span>
              ) : pb?.deltaCs != null ? (
                <span className="small muted tnum">+{formatTime(Math.abs(pb.deltaCs))} PB</span>
              ) : null}
            </>
          ) : swum ? (
            <span className="badge bad">{{ DSQ: 'DSQ', DNS: 'Forf.', DNF: 'Abd.', OK: '' }[s.status]}</span>
          ) : null}
        </div>
        <Icon name="chevronRight" className="chev" />
      </button>
    );
  };

  const block = (items: PoolItem[], state: PoolState) => {
    const head = items[0];
    const s = head.swim;
    const time = state === 'done' ? head.planned : (head.at ?? head.planned);
    return (
      <div key={`${s.eventNo ?? s.id}-${s.round}-${s.id}`} className={`pool-event pool-${state}`}>
        <div className="pool-event-head">
          {time && <span className="pool-at tnum">{state === 'done' ? time : `≈ ${time}`}</span>}
          <span className="pool-ev">
            {s.eventNo != null ? `Ép. ${s.eventNo} · ` : ''}
            {eventLabel(s.distance, s.stroke)}
            {s.round !== 'TIM' ? ` · ${ROUND_LABEL[s.round]}` : ''}
          </span>
          {state !== 'done' && head.at && head.planned && head.at !== head.planned && <span className="pool-was tnum">prévu {head.planned}</span>}
        </div>
        {items.map(row)}
      </div>
    );
  };

  return (
    <>
      <NavBar
        title="Bord de bassin"
        subtitle={meet.name}
        back={`/meet/${meet.id}`}
        large={false}
        wide={wide}
        right={
          plan.items.length > 0 ? (
            <button className="icon-btn" onClick={share} aria-label="Partager le programme du jour">
              <Icon name="share" />
            </button>
          ) : undefined
        }
      />
      <main className={`page poolside${wide ? ' wide' : ''}`}>
        {days.length > 1 && (
          <Segmented
            value={day}
            onChange={setDay}
            ariaLabel="Jour de la compétition"
            options={days.map((d) => ({ id: d, label: `${formatShortWeekday(d)} ${Number(d.slice(8))}/${Number(d.slice(5, 7))}` }))}
          />
        )}
        {choices.length > 1 && (
          <div className="chips pool-chips" role="group" aria-label="Nageurs affichés">
            {choices.map((v) => (
              <button key={v} className={`chip${active === v ? ' active' : ''}`} aria-pressed={active === v} onClick={() => choose(v)}>
                {v === 'all' ? 'Tous' : v === 'followed' ? 'Suivis' : groupName(groups, v)}
              </button>
            ))}
          </div>
        )}

        {watching && (
          <div className="pool-status">
            <div className="pool-status-main">
              {current || inWater.length ? <span className="live-dot" aria-hidden="true" /> : null}
              <span>
                {current
                  ? `Épreuve en cours : n° ${current.no} · ${eventLabel(current.distance, current.stroke ?? 'FREE')}`
                  : inWater.length
                    ? `Dans l’eau : ${waterLine}`
                    : allDone
                      ? 'Toutes les courses de la journée sont terminées'
                      : (nextLine ?? 'Compétition en cours')}
              </span>
            </div>
            {nextLine && (current || inWater.length > 0) && <div className="pool-status-next">{nextLine}</div>}
            <div className="pool-status-sub">
              {[plan.delayMin >= 5 ? `Retard ≈ ${plan.delayMin} min` : plan.delayMin <= -5 ? `Avance ≈ ${-plan.delayMin} min` : null, status, awake ? 'Écran maintenu allumé' : null].filter(Boolean).join(' · ')}
            </div>
          </div>
        )}

        {plan.items.length === 0 ? (
          <div className="card" style={{ marginTop: 16 }}>
            <Empty
              icon="flag"
              title="Pas de course ce jour-là"
              text="L’ordre de passage apparaît dès que l’organisateur publie les listes de départ, ou que le club publie ses inscriptions."
            />
          </div>
        ) : (
          SECTIONS.map(({ state, title }) => {
            const items = plan.items.filter((it) => it.state === state);
            if (!items.length) return null;
            // Terminé : la course la plus récente en haut
            const blocks = byEvent(items);
            if (state === 'done') blocks.reverse();
            const label = day > today && state === 'next' ? 'Programme' : title;
            return (
              <Section key={state} title={`${label} · ${items.length}`}>
                <div className="list pool-list">{blocks.map((b) => block(b, state))}</div>
              </Section>
            );
          })
        )}

        <div className="list" style={{ marginTop: 16 }}>
          <Row icon="users" iconBg="var(--brand-blue)" title="Relais" sub="Meilleures équipes de l’ESN d’après les records perso" chevron onClick={() => navigate(`/meet/${meet.id}/relais`)} />
        </div>

        <div className="section-foot" style={{ marginTop: 16 }}>
          Heures estimées d’après les listes de départ de l’organisateur, recalées sur l’épreuve en cours. « À l’appel » : série dans moins de 25
          minutes, le moment d’envoyer le nageur à la chambre d’appel.
        </div>
      </main>
    </>
  );
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
