import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { smooth } from '../lib/motion';
import { CLUB } from '../club';
import type { Meet, Round, Swim, Swimmer } from '../store/types';
import { useData } from '../store/store';
import { usePbFlags } from '../store/hooks';
import { navigate } from '../router';
import { fetchLiveResults, isMirrored, isSettled, liveUrl, loadEventSheet, loadMeetProgram } from '../lib/liveResults';
import type { MeetEvent, MeetOverview } from '../lib/lenex';
import { medalTable, meetEventLabel, programDayStart, programFocus, programSessions, programTime, programWindow, type ProgramSession } from '../lib/meetOverview';
import { ageRanking, eventInProgress, heatsWithTimes, overallRanking, podiumGap, sheetFigures, type EventSheet, type OverallRow, type SheetRow } from '../lib/heatSheet';
import { addDays, formatLongDay, todayISO } from '../lib/dates';
import { ROUND_LABEL } from '../lib/events';
import { formatTime } from '../lib/time';
import { capitalize, placeLabel } from '../lib/text';
import { overlay, Section, Segmented, SheetLayout, StrokeTag } from './ui';
import { Icon } from './Icon';
import { AGE_NOTE, bornTitle, fullYear, isSwimmer, overallSub, PROVISIONAL_NOTE, RankRow, rowSub, UNREADABLE_NOTE } from './HeatPanel';
import { eventSwims, knownResult, sameRound, sheetRecords } from '../lib/sheetRecords';
import { byPointer } from './Desk';
import { onAppRefresh } from '../lib/refreshEvent';

/*
 * Page d'une compétition : la vue d'ensemble que donnent les applications de résultats (SplashMe),
 * lue dans le même fichier officiel (live.swimrankings.net) : chiffres, médailles par club, programme
 * et classement de chaque épreuve. Rien à saisir : tout vient des résultats publiés. Sans fichier
 * LENEX (feuilles PDF seulement) : le programme de la page de la compétition, et le classement de
 * chaque épreuve lu sur sa feuille de résultats.
 */

const isEsn = (club?: string) => CLUB.match.test(club ?? '');

function useOverview(meet: Meet | undefined) {
  const today = todayISO();
  const liveId = meet?.liveId;
  const live = !!meet && today >= addDays(meet.startDate, -1) && today <= (meet.endDate ?? meet.startDate);
  const settled = !!meet && isSettled(meet.endDate ?? meet.startDate, today);
  const [state, setState] = useState<{ overview: MeetOverview | null; at: number } | undefined>(undefined);
  useEffect(() => {
    if (!liveId) return;
    let alive = true;
    const load = () =>
      fetchLiveResults(liveId, live, settled)
        .then((l) => alive && setState({ overview: l?.overview ?? null, at: Date.now() }))
        .catch(() => alive && setState((s) => s ?? { overview: null, at: Date.now() }));
    load();
    // Pendant la compétition : relu toutes les 5 minutes
    const timer = live ? setInterval(load, 300000) : undefined;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [liveId, live, settled]);
  return { ...state, live, settled };
}

type Program = Awaited<ReturnType<typeof loadMeetProgram>>;

/** Programme lu sur la page de la compétition, quand le fichier LENEX n'est pas publié (`wanted`). */
function useProgram(liveId: string | undefined, wanted: boolean, live: boolean): Program | undefined {
  const [program, setProgram] = useState<Program | undefined>(undefined);
  useEffect(() => {
    if (!liveId || !wanted) return;
    let alive = true;
    const load = () =>
      loadMeetProgram(liveId, live)
        .then((p) => alive && setProgram(p))
        .catch(() => alive && setProgram((s) => s ?? null));
    load();
    // Pendant la compétition : relu toutes les 5 minutes (nouvelles feuilles de résultats), et à chaque actualisation
    const timer = live ? setInterval(load, 300000) : undefined;
    const off = onAppRefresh(load);
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
      off();
    };
  }, [liveId, wanted, live]);
  return program;
}

/**
 * Lecture en direct d'une compétition (live.swimrankings.net), partagée par les parties de sa page : fichier LENEX
 * (chiffres, médailles, programme), sinon programme de sa page et feuilles PDF. Relue toutes les 5 minutes pendant
 * la compétition, et à chaque actualisation.
 */
export function useMeetLive(meet: Meet | undefined) {
  const o = useOverview(meet);
  // Pas de fichier LENEX : programme de la page, classements des feuilles PDF
  const program = useProgram(meet?.liveId, o.overview === null, o.live);
  return { ...o, program };
}

export type MeetLive = ReturnType<typeof useMeetLive>;

/** Raccourcis de la page : parties présentes (pas encore lues, ou pas de fichier officiel : aucune). */
export function liveSections(meet: Meet, info: MeetLive): { figures: boolean; medals: boolean; program: boolean } {
  const ok = !!meet.liveId;
  return {
    figures: ok && !!info.overview,
    medals: ok && !!info.overview?.medals.length,
    program: ok && (info.overview?.events ?? info.program?.events ?? []).length > 0,
  };
}

type ProgramScope = 'followed' | 'esn' | 'all';
const PROGRAM_SCOPE = 'esn-programme-vue';

/** Épreuves affichées : nageurs suivis, ESN ou programme complet ; choix gardé sur l'appareil. */
function useProgramScope(): [ProgramScope, (v: ProgramScope) => void] {
  const [scope, setScope] = useState<ProgramScope>(() => {
    try {
      const saved = localStorage.getItem(PROGRAM_SCOPE);
      return saved === 'all' || saved === 'followed' ? saved : 'esn';
    } catch {
      return 'esn';
    }
  });
  const save = (v: ProgramScope) => {
    setScope(v);
    try {
      localStorage.setItem(PROGRAM_SCOPE, v);
    } catch {
      /* préférence non mémorisée */
    }
  };
  return [scope, save];
}

const dash = (n: number) => (n ? String(n) : '–');

const OUT: Record<Swim['status'], string> = { OK: '', DSQ: 'disq.', DNS: 'forfait', DNF: 'abandon' };

/**
 * Nageurs de l'ESN d'une épreuve du programme, un par ligne, tous. Avant la course : série, ligne et heure de
 * passage estimée de sa série ; après : place (couleur du podium), PB et temps. Colonnes alignées d'un nageur à
 * l'autre (place à gauche, heure à droite).
 */
export function ProgramSwims({
  swims,
  round,
  names,
  pbs,
  mine,
}: {
  swims: Swim[];
  round: Round;
  names: Map<string, Swimmer>;
  pbs: Pick<Map<string, { isPB: boolean }>, 'get'>;
  /** Nos nageurs (enfants, nageurs suivis, nageur choisi) ; sinon enfants et nageurs suivis. */
  mine?: Set<string>;
}) {
  const podium = round === 'TIM' || round === 'FINAL';
  const swum = (s: Swim) => s.timeCs != null || s.status !== 'OK';
  const placed = swims.some((s) => s.status === 'OK' && s.place != null);
  // Heure de passage : celle de sa série (liste de départ), recalée sur l'avancement de la compétition
  const at = (s: Swim) => (!swum(s) && s.heat != null && s.startTime ? s.startTime : undefined);
  const timed = swims.some((s) => at(s));
  // Places données par catégorie d'âge (benjamines, minimes…) : deux « 8e » de deux catégories. Dès que les
  // nageurs sont classés dans plusieurs catégories, un groupe par catégorie, la plus jeune d'abord (comme la
  // feuille officielle) ; les courses sans catégorie connue à la fin, sans titre
  const cats = [...new Set(swims.flatMap((s) => (s.ageGroup ? [s.ageGroup] : [])))];
  const youngest = (c: string) => Math.max(...swims.filter((s) => s.ageGroup === c).map((s) => names.get(s.swimmerId)?.birthYear ?? 0));
  const groups: [string | undefined, Swim[]][] =
    cats.length > 1
      ? [
          ...cats.sort((a, b) => youngest(b) - youngest(a)).map((c): [string, Swim[]] => [c, swims.filter((s) => s.ageGroup === c)]),
          [undefined, swims.filter((s) => !s.ageGroup)],
        ]
      : [[undefined, swims]];
  return (
    <ul className="program-esn">
      {groups.flatMap(([cat, list]) => [
        cat ? (
          <li key={`cat-${cat}`} className="program-cat">
            {capitalize(cat)}
          </li>
        ) : null,
        ...list.map((s) => {
        const w = names.get(s.swimmerId);
        const where = [s.heat ? `série ${s.heat}` : null, s.lane != null ? `ligne ${s.lane}` : null].filter(Boolean).join(' · ');
        const place = s.status === 'OK' && s.place != null ? s.place : undefined;
        // Nos nageurs (enfants, nageurs suivis, nageur choisi dans l’onglet Nageur) : ressortent dans la liste
        const fav = mine ? mine.has(s.swimmerId) : !!w && (w.favorite || w.relation === 'child');
        return (
          <li key={s.id} className={`program-swim${fav ? ' fav' : ''}`}>
            {placed && (
              <span className={`program-place tnum${place != null && podium && place <= 3 ? ` place-pill place-${place}` : ''}`}>
                {place != null ? `${place}${place === 1 ? 're' : 'e'}` : ''}
              </span>
            )}
            <span className="program-who">
              {fav && (
                <>
                  <Icon name="heartFill" className="program-fav" />
                  <span className="sr-only">Suivi : </span>
                </>
              )}
              {w ? `${w.firstName}${w.lastName ? ` ${w.lastName.charAt(0)}.` : ''}` : 'ESN'}
            </span>
            {swum(s) ? (
              <span className="program-res">
                {pbs.get(s.id)?.isPB && <span className="badge pb">PB</span>}
                {s.status !== 'OK' ? <span className="program-out">{OUT[s.status]}</span> : <b className="tnum">{formatTime(s.timeCs!)}</b>}
              </span>
            ) : (
              <span className="program-where">{where || (s.entryCs != null ? `engagement ${formatTime(s.entryCs)}` : '')}</span>
            )}
            {timed && (
              <span className="program-at tnum" aria-label={at(s) ? `vers ${at(s)}` : undefined}>
                {at(s) ?? ''}
              </span>
            )}
          </li>
        );
        }),
      ])}
    </ul>
  );
}

/** Chiffres et médailles par club d'une compétition publiée en direct (fichier LENEX). */
export function MeetOverviewSections({ meet, info }: { meet: Meet; info: MeetLive }) {
  const { overview, at, live, settled } = info;
  const table = useMemo(() => (overview ? medalTable(overview) : []), [overview]);
  if (!meet.liveId || !overview) return null;

  // Tous les clubs médaillés, l'ESN en évidence
  const esnIndex = table.findIndex((c) => isEsn(c.club));
  const shown = table;
  const updated = at ? new Date(at).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <>
      <Section title="La compétition en chiffres" id="meet-figures">
        <div className="tiles three">
          <div className="tile">
            <div className="tile-label">Nageurs</div>
            <div className="tile-value">{overview.athletes}</div>
            <div className="tile-sub">au total</div>
          </div>
          <div className="tile">
            <div className="tile-label">Clubs</div>
            <div className="tile-value">{overview.clubs}</div>
            <div className="tile-sub">engagés</div>
          </div>
          <div className="tile">
            <div className="tile-label">Courses</div>
            <div className="tile-value">{overview.entries}</div>
            <div className="tile-sub">{overview.relayEntries ? `+ ${overview.relayEntries} relais` : 'individuelles'}</div>
          </div>
        </div>
        <div className="section-foot">
          {overview.organizer ? `Organisation : ${overview.organizer}. ` : ''}Résultats officiels publiés sur{' '}
          {isMirrored(meet.liveId) ? 'le livetiming de l’organisateur' : 'live.swimrankings.net'}
          {live ? `, relus toutes les 5 minutes (dernière lecture à ${updated})` : settled ? ', définitifs' : ''}.
        </div>
      </Section>

      {table.length > 0 && (
        <Section id="meet-medals" title="Médailles par club" action={esnIndex >= 0 ? <span className="muted small">ESN : {esnIndex + 1}e</span> : undefined}>
          <div className="card medal-table" role="table" aria-label="Médailles par club">
            <div className="mt-head" role="row">
              <span role="columnheader">Club</span>
              <span role="columnheader" aria-label="Or">
                <span className="medal-dot gold" />
              </span>
              <span role="columnheader" aria-label="Argent">
                <span className="medal-dot silver" />
              </span>
              <span role="columnheader" aria-label="Bronze">
                <span className="medal-dot bronze" />
              </span>
            </div>
            {shown.map((c) => {
              const rank = table.indexOf(c) + 1;
              return (
                <div key={c.club} className={`mt-row${isEsn(c.club) ? ' mine' : ''}`} role="row">
                  <span className="mt-club" role="cell">
                    <b className="tnum">{rank}</b>
                    <span>
                      <span className="mt-name">{c.club.replace(/\s+a\.?s\.?b\.?l\.?$/i, '')}</span>
                      <small>
                        Garçons {c.men.join(' · ')} · Filles {c.women.join(' · ')}
                      </small>
                    </span>
                  </span>
                  {c.total.map((n, i) => (
                    <span key={i} className="mt-n tnum" role="cell">
                      {dash(n)}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
          <div className="section-foot">
            Une médaille par place de 1 à 3 de chaque classement par catégorie d’âge, relais compris. Quand une épreuve a une finale, seule la
            finale compte (pas le classement des éliminatoires).
          </div>
        </Section>
      )}
    </>
  );
}

/** Épreuves précédentes ajoutées à chaque appui sur « Revoir les épreuves précédentes ». */
const EARLIER_STEP = 5;

/**
 * Programme d'une compétition, en haut de sa page : l'épreuve en cours (ou la prochaine), les dernières épreuves
 * classées juste avant, les suivantes ; les épreuves précédentes et la suite du programme à la demande. Sous chaque
 * épreuve, les nageurs de l'ESN (série, ligne, heure ; puis place et temps).
 */
export function MeetProgram({ meet, info }: { meet: Meet; info: MeetLive }) {
  const { overview, program, live, settled } = info;
  const data = useData();
  const pbFlags = usePbFlags();
  const names = useMemo(() => new Map(data.swimmers.map((w) => [w.id, w])), [data.swimmers]);
  // Nos nageurs, mis en avant dans les listes : enfants, nageurs suivis, et celui choisi dans l’onglet Nageur
  const selectedId = data.settings.selectedSwimmerId;
  const mine = useMemo(
    () => new Set([...data.swimmers.filter((w) => w.favorite || w.relation === 'child').map((w) => w.id), ...(selectedId ? [selectedId] : [])]),
    [data.swimmers, selectedId],
  );
  const meetSwims = useMemo(() => data.swims.filter((s) => s.meetId === meet.id && s.eventNo != null), [data.swims, meet.id]);
  const allEvents = useMemo(() => overview?.events ?? program?.events ?? [], [overview, program]);
  // Nageurs connus de chaque épreuve : classés d'abord (par place, puis temps), puis par heure de passage
  const allOf = useMemo(
    () =>
      new Map(
        allEvents.map((e) => [
          e,
          e.no == null
            ? []
            : meetSwims
                .filter((s) => s.eventNo === e.no && sameRound(s.round, e.round))
                .sort(
                  (a, b) =>
                    (a.place ?? 999) - (b.place ?? 999) ||
                    (a.timeCs ?? Infinity) - (b.timeCs ?? Infinity) ||
                    (a.heat ?? 999) - (b.heat ?? 999) ||
                    (a.lane ?? 99) - (b.lane ?? 99),
                ),
        ]),
      ),
    [allEvents, meetSwims],
  );
  const esnOf = useMemo(
    () => new Map(allEvents.map((e) => [e, (allOf.get(e) ?? []).filter((s) => {
      const swimmer = names.get(s.swimmerId);
      return !!swimmer?.member && !swimmer.former && !s.otherClub;
    })])),
    [allEvents, allOf, names],
  );
  const followedOf = useMemo(() => new Map(allEvents.map((e) => [e, (allOf.get(e) ?? []).filter((s) => mine.has(s.swimmerId))])), [allEvents, allOf, mine]);
  const esnCount = useMemo(() => allEvents.filter((e) => esnOf.get(e)!.length > 0).length, [allEvents, esnOf]);
  const followedCount = useMemo(() => allEvents.filter((e) => followedOf.get(e)!.length > 0).length, [allEvents, followedOf]);
  // Trois vues rapides : nageurs suivis, équipe ESN entière, ou tout le programme officiel.
  const [scope, setScopeState] = useProgramScope();
  const onlyEsn = scope === 'esn' && esnCount > 0;
  const onlyFollowed = scope === 'followed' && followedCount > 0;
  const visibleOf = (e: MeetEvent) => onlyEsn ? esnOf.get(e) ?? [] : onlyFollowed ? followedOf.get(e) ?? [] : allOf.get(e) ?? [];
  // Épreuves précédentes et suite du programme demandées ; repartent de l'épreuve en cours à chaque changement de filtre
  const [more, setMore] = useState<{ earlier: number; rest: boolean }>({ earlier: 0, rest: false });
  // Jours précédents dépliés (le lendemain, samedi est replié)
  const [openDays, setOpenDays] = useState<string[]>([]);
  const setScope = (v: ProgramScope) => {
    setScopeState(v);
    setMore({ earlier: 0, rest: false });
    setOpenDays([]);
  };
  const today = todayISO();
  // Épreuve en cours (feuilles PDF) : celle qui suit la dernière épreuve classée du jour, gardée pour se situer
  const current = useMemo(() => (program && live ? eventInProgress(program.events, program.results, today) : undefined), [program, live, today]);
  const keep = useMemo(
    () => (onlyEsn ? (e: MeetEvent) => esnOf.get(e)!.length > 0 || e === current : onlyFollowed ? (e: MeetEvent) => followedOf.get(e)!.length > 0 || e === current : undefined),
    [onlyEsn, onlyFollowed, esnOf, followedOf, current],
  );
  const listed = useMemo(() => (keep ? allEvents.filter(keep) : allEvents), [allEvents, keep]);
  // Où se situer : l'épreuve en cours, sinon celle qui suit la dernière nagée (classement publié, jour passé ;
  // fichier LENEX : courses de l'ESN nagées)
  const focus = useMemo(() => {
    const swum = (s: Swim) => s.timeCs != null || s.status !== 'OK';
    const done = (e: MeetEvent) =>
      (!!e.date && e.date < today) ||
      (e.no != null && (program ? program.results.has(e.no) : visibleOf(e).length > 0 && visibleOf(e).every(swum)));
    return programFocus(listed, { current, done, live });
  }, [listed, current, today, program, esnOf, allOf, followedOf, scope, live]);
  // Le lendemain : le programme commence aux épreuves du jour ; chaque jour précédent, replié sous son en-tête
  const dayStart = programDayStart(listed, focus, today);
  const { from, to } = programWindow(listed.length, focus, { ...more, dayStart });
  const pastDays = useMemo(() => {
    const byDay = new Map<string, MeetEvent[]>();
    if (dayStart != null) for (const e of listed.slice(0, dayStart)) if (e.date) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
    return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [listed, dayStart]);
  const sessions = useMemo(() => {
    const shown = new Set([...listed.slice(from, to), ...pastDays.filter(([d]) => openDays.includes(d)).flatMap(([, es]) => es)]);
    return programSessions(allEvents, keep, (e) => shown.has(e));
  }, [allEvents, keep, listed, from, to, pastDays, openDays]);
  if (!meet.liveId || sessions.length === 0) return null;
  const eventCount = allEvents.length;
  /** Feuille publiée pour une épreuve du programme lu sur la page : classement, sinon séries. */
  const published = (no?: number) => (!program || no == null ? '' : program.results.has(no) ? 'Résultats' : program.starts.has(no) ? 'Séries' : '');
  const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const filterOptions: { id: ProgramScope; label: string }[] = [];
  if (followedCount > 0) filterOptions.push({ id: 'followed', label: `Suivis (${followedCount})` });
  if (esnCount > 0) filterOptions.push({ id: 'esn', label: `ESN (${esnCount})` });
  filterOptions.push({ id: 'all', label: `Tout (${eventCount})` });
  /** Résumé d'un jour replié : épreuves, records personnels et podiums de l'ESN (« 20 épreuves · 14 PB · 9 podiums »). */
  const daySummary = (es: MeetEvent[]) => {
    const swims = es.flatMap(visibleOf);
    const pbs = swims.filter((x) => pbFlags.get(x.id)?.isPB).length;
    const podiums = swims.filter((x) => x.status === 'OK' && x.place != null && x.place <= 3 && (x.round === 'TIM' || x.round === 'FINAL')).length;
    const nb = (n: number, word: string) => `${n}\u00a0${word}${n > 1 ? 's' : ''}`;
    return [nb(es.length, 'épreuve'), pbs ? `${pbs}\u00a0PB` : '', podiums ? nb(podiums, 'podium') : ''].filter(Boolean).join(' · ');
  };
  /** Une séance du programme : son en-tête, puis ses épreuves et les nageurs connus. */
  const renderSession = (s: ProgramSession) => (
    <div key={s.key} className="program-session">
      <div className="group-head program-head">
        <span>
          {s.date ? capitalize(formatLongDay(s.date)) : 'Programme'}
          {s.time ? ` · ${s.time}` : ''}
        </span>
        <span className="program-head-n">{onlyEsn || onlyFollowed ? `${s.kept} sur ${s.total}` : plural(s.total, 'épreuve')}</span>
      </div>
      <div className="list">
        {s.events.map((e, i) => {
          const sheet = published(e.no);
          const esn = visibleOf(e);
          const now = e === current;
          // Heure de l'épreuve, recalée le jour même sur l'avancement de la compétition
          const when = programTime(e, s, e.no != null ? program?.times?.get(e.no) : undefined);
          // Catégorie d'âge ; tour sauf « Finale directe » quand la catégorie est donnée
          const sub = [e.category, e.category && e.round === 'TIM' ? '' : ROUND_LABEL[e.round]].filter(Boolean).join(' · ');
          return (
            <button
              key={`${e.no ?? i}-${e.round}`}
              id={now ? 'program-now' : undefined}
              className={`row program-row${now ? ' now' : ''}`}
              onClick={() => openMeetEvent(meet, e, live, settled)}
              disabled={!e.no || (!!program && !sheet)}
            >
              {e.stroke ? (
                <StrokeTag stroke={e.stroke} distance={e.distance} size={40} outline={!sheet} />
              ) : (
                <span className="program-distance" aria-hidden="true">{e.distance}</span>
              )}
              <div className="row-body">
                <div className="row-title">{meetEventLabel(e)}</div>
                <div className="row-sub">
                  {sub}
                  {/* Épreuve en cours ; classement publié : signalé ; séries seules : la ligne s'ouvre, sans mention */}
                  {now ? (
                    <span className={`program-state live${sub ? ' after' : ''}`}>
                      <span className="live-dot" aria-hidden />
                      En cours
                    </span>
                  ) : (
                    sheet === 'Résultats' && <span className={`program-state${sub ? ' after' : ''}`}>Résultats</span>
                  )}
                </div>
              </div>
              <span className="program-when">
                {when && <b className="tnum">{when}</b>}
                {e.no != null && <small className="tnum">Ép. {e.no}</small>}
              </span>
              <Icon name="chevronRight" className="chev program-chev" />
              {esn.length > 0 && <ProgramSwims swims={esn} round={e.round} names={names} pbs={pbFlags} mine={mine} />}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <Section id="meet-program" title={`Programme · ${eventCount} épreuves`}>
      {/* Nageurs suivis, équipe ESN complète ou tout le programme officiel. */}
      {(esnCount > 0 || followedCount > 0) && (
        <div className="program-filter">
          <Segmented
            value={onlyEsn ? 'esn' : onlyFollowed ? 'followed' : 'all'}
            onChange={setScope}
            ariaLabel="Épreuves affichées"
            options={filterOptions}
          />
        </div>
      )}
      {/* Épreuve en cours, lisible dès l'ouverture de la page (les derniers résultats la précèdent) : y descendre */}
      {current && listed.includes(current) && (
        <button
          type="button"
          className="program-now"
          onClick={() => document.getElementById('program-now')?.scrollIntoView({ behavior: smooth(), block: 'center' })}
        >
          <span className="live-dot" aria-hidden />
          <span className="program-now-text">
            En cours{current.no != null ? ` : n°\u00a0${current.no}` : ''} · {meetEventLabel(current)}
          </span>
          <Icon name="chevronDown" />
        </button>
      )}
      {/* Le lendemain : chaque jour précédent replié sous son en-tête (résumé), déplié ou replié d'un toucher */}
      {pastDays.length > 0 && (
        <div className="program-sessions program-past">
          {pastDays.map(([d, es]) => {
            const open = openDays.includes(d);
            return (
              <Fragment key={d}>
                <button
                  type="button"
                  className="program-fold"
                  aria-expanded={open}
                  onClick={() => setOpenDays((o) => (open ? o.filter((x) => x !== d) : [...o, d]))}
                >
                  <Icon name="chevronRight" className="program-fold-chev" />
                  <span className="program-fold-text">
                    <b>{capitalize(formatLongDay(d))}</b>
                    <small>{daySummary(es)}</small>
                  </span>
                  <span className="program-fold-act">{open ? 'Replier' : 'Voir'}</span>
                </button>
                {open && sessions.filter((x) => x.date === d).map(renderSession)}
              </Fragment>
            );
          })}
        </div>
      )}
      {/* Épreuves d'avant (du jour) : ajoutées juste au-dessus de celles déjà affichées, sans déplacer la page */}
      {from > (dayStart ?? 0) && (
        <button type="button" className="program-more" onClick={() => setMore((m) => ({ ...m, earlier: m.earlier + EARLIER_STEP }))}>
          <Icon name="arrowUp" />
          <span>Revoir les épreuves précédentes</span>
          <span className="program-more-n tnum">{from - (dayStart ?? 0)}</span>
        </button>
      )}
      <div className="program-sessions">{sessions.filter((x) => !pastDays.some(([d]) => d === x.date)).map(renderSession)}</div>
      {to < listed.length && (
        <button type="button" className="program-more" onClick={() => setMore((m) => ({ ...m, rest: true }))}>
          <Icon name="chevronDown" />
          <span>Suite du programme</span>
          <span className="program-more-n tnum">{listed.length - to}</span>
        </button>
      )}
      <div className="section-foot">
        {`${onlyEsn ? 'Épreuves où nage l’ESN, et celle en cours. ' : onlyFollowed ? 'Épreuves de tes nageurs suivis, et celle en cours. ' : ''}À gauche, l’heure de l’épreuve (recalée le jour même sur l’avancement de la compétition) et son numéro. Pour chaque nageur connu : sa série, sa ligne et l’heure estimée de sa série, puis sa place et son temps. ${byPointer('Cliquez sur', 'Touchez')} une épreuve pour ${program ? 'son classement complet par catégorie d’âge (ou ses séries avant la course), lu sur les feuilles de l’organisateur' : 'ses séries et son classement complet'}.`}
      </div>
    </Section>
  );
}

const clock = (at: number) => new Date(at).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' });

/** Bloc d'en-tête d'une épreuve : intitulé, catégorie, tour, jour et heure, état de la feuille, chiffres. */
function EventHead({ ev, state, figures }: { ev: MeetEvent; state?: ReactNode; figures: [number, string][] }) {
  // Heure de l'épreuve, sinon celle du début de sa séance
  const when = ev.time ?? (ev.sessionTime ? `séance de ${ev.sessionTime}` : '');
  const meta = [ev.category, ROUND_LABEL[ev.round], ev.date ? capitalize(formatLongDay(ev.date)) : '', when].filter(Boolean).join(' · ');
  return (
    <div className="card ev-head">
      <div className="ev-head-top">
        <div className="ev-name">{meetEventLabel(ev)}</div>
        {state}
      </div>
      {meta && <div className="ev-meta">{meta}</div>}
      {figures.length > 0 && (
        <div className="ev-figures">
          {figures.map(([n, label]) => (
            <div key={label} className="ev-fig">
              <b className="tnum">{n}</b>
              <span>{label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Squelette pendant la lecture de la feuille : la place de l'en-tête et des premières lignes. */
function SheetSkeleton() {
  return (
    <div className="ev-skeleton" aria-busy="true" aria-label="Chargement du classement">
      <div className="card ev-head">
        <span className="skel" style={{ width: '62%', height: 16 }} />
        <span className="skel" style={{ width: '44%' }} />
        <span className="skel" style={{ width: '100%', height: 34, marginTop: 6 }} />
      </div>
      <div className="list">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="row heat-row">
            <span className="lane skel" />
            <div className="row-body">
              <span className="skel" style={{ width: `${58 - (i % 3) * 9}%` }} />
              <span className="skel" style={{ width: '30%', marginTop: 6 }} />
            </div>
            <span className="skel" style={{ width: 52 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function EventSheetBody({ meet, ev, live, settled, close }: { meet: Meet; ev: MeetEvent; live: boolean; settled: boolean; close: () => void }) {
  const data = useData();
  const [state, setState] = useState<{ sheet: EventSheet | null; at: number } | undefined>(undefined);
  // Classement officiel par catégorie d'âge d'abord, comme la feuille de résultats (classement par année
  // calculé : le classement officiel d'abord)
  const [viewChoice, setView] = useState<'overall' | 'category' | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      loadEventSheet(meet.liveId!, ev.no!, live, settled, ev.round)
        .then((s) => alive && setState({ sheet: s, at: Date.now() }))
        .catch(() => alive && setState((cur) => cur ?? { sheet: null, at: Date.now() }));
    load();
    // Pendant la compétition : relue toutes les minutes, comme le panneau d'une course
    const timer = live ? setInterval(load, 60000) : undefined;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [meet.liveId, ev.no, ev.round, live, settled]);

  // Courses des nageurs suivis dans cette épreuve : leur ligne ouvre la course dans l'app
  const tracked = useMemo(() => eventSwims(data.swims, data.swimmers, meet.id, ev.no, ev.round), [data.swims, data.swimmers, meet.id, ev.no, ev.round]);
  // Record de chaque nageur de l'ESN avant cette épreuve : la référence de son « PB »
  const recordOf = useMemo(
    () =>
      sheetRecords(
        data.swims,
        data.swimmers,
        tracked[0]?.swim,
        data.settings.includeTraining,
        tracked.map((t) => t.swimmer),
      ),
    [data.swims, data.swimmers, data.settings.includeTraining, tracked],
  );
  const opener = (r: SheetRow) => {
    const t = tracked.find((x) => isSwimmer(r, x.swimmer));
    return t
      ? () => {
          close();
          navigate(`/swim/${t.swim.id}`);
        }
      : undefined;
  };

  if (state === undefined) return <SheetSkeleton />;
  const { sheet, at } = state;
  if (!sheet || (!sheet.results.length && !sheet.heats.length))
    return (
      <>
        <EventHead ev={ev} figures={[]} />
        <div className="section-foot center">{sheet?.unreadable ? UNREADABLE_NOTE : 'Pas encore de séries ni de classement publiés pour cette épreuve.'}</div>
      </>
    );
  // Un seul classement publié (tous âges) : classement par âge calculé d'après l'année de naissance
  const byAge =
    sheet.results.length === 1 ? ageRanking(sheet.results[0].rows, Number((sheet.header.date ?? meet.startDate).slice(0, 4)), sheet.results[0].category) : [];
  const computed = byAge.length > 1;
  const view = viewChoice ?? (computed ? 'overall' : 'category');
  const groups = computed ? byAge : sheet.results;
  const overall = overallRanking(groups);
  const mine = (r: SheetRow) => isEsn(r.club);
  // Médailles : classement d'une finale ou d'une finale directe (pas celui des séries)
  const medals = ev.round === 'TIM' || ev.round === 'FINAL';
  const relay = ev.relay > 1;
  const source = sheet.source ?? liveUrl(meet.liveId!);
  const foot = (text: string) => (
    <div className="section-foot ev-foot">
      {text}
      {live && (
        <span className="ev-read">
          <span className="live-dot" aria-hidden />
          Relu à {clock(at)}, puis chaque minute.
        </span>
      )}
      <a className="ev-source" href={source} target="_blank" rel="noopener noreferrer">
        Feuille officielle de l’organisateur
        <Icon name="chevronRight" />
      </a>
    </div>
  );

  // Séries avec le temps réalisé de chacun dès qu'il est connu (classement, ou course de l'ESN dans l'app)
  const heats = heatsWithTimes(sheet.heats, sheet.results, knownResult(tracked));
  // Classement lu en partie seulement : un nageur de l'ESN classé n'y est pas, et il est bien plus court que les
  // séries nagées jusqu'à la sienne ; ou feuille illisible. Les séries restent affichées, avec les temps connus.
  const ranked = groups.reduce((n, g) => n + g.rows.length, 0);
  const unreadable =
    !!sheet.unreadable ||
    tracked.some(({ swim, swimmer }) => {
      if (swim.status !== 'OK' || swim.timeCs == null || groups.some((g) => g.rows.some((r) => isSwimmer(r, swimmer)))) return false;
      const h = heats.find((x) => x.rows.some((r) => isSwimmer(r, swimmer)));
      const before = h ? heats.filter((x) => x.heat <= h.heat).reduce((n, x) => n + x.rows.length, 0) : 0;
      return before >= 4 && ranked > 0 && ranked < before * 0.6;
    });

  if (groups.length && !unreadable) {
    const f = sheetFigures(groups, recordOf);
    // Par âge calculé : les nageurs de l'ESN dans l'ordre du classement officiel, avec leur place parmi leur âge
    // Écart au podium : toujours sur le classement officiel
    const officialRows = computed ? overall.map((r) => ({ ...r, place: r.overall })) : [];
    const esn: { row: SheetRow & Partial<OverallRow>; group: (typeof groups)[number] }[] = computed
      ? overall.filter(mine).map((row) => ({ row, group: byAge.find((g) => g.category === row.category)! }))
      : groups.flatMap((g) => g.rows.filter(mine).map((row) => ({ row, group: g })));
    const figures: [number, string][] = [
      [f.ranked, relay ? (f.ranked > 1 ? 'équipes' : 'équipe') : f.ranked > 1 ? 'classés' : 'classé'],
      ...(relay ? [] : [[f.pb, 'PB'] as [number, string]]),
      [f.dsq, 'disq.'],
      ...(esn.length ? [[esn.length, 'ESN'] as [number, string]] : groups.length > 1 ? [[groups.length, computed ? 'années' : 'catégories'] as [number, string]] : []),
    ];
    return (
      <div className="ev-sheet">
        <EventHead ev={ev} state={<span className="badge good">{sheet.provisional ? 'Provisoires' : 'Résultats'}</span>} figures={figures} />
        {sheet.provisional && <div className="section-foot">{PROVISIONAL_NOTE}</div>}
        {esn.length > 0 && (
          <div className="heat-block ev-esn">
            <div className="heat-cat">L’ESN dans cette épreuve</div>
            <div className="list">
              {esn.map(({ row, group }, i) => (
                <RankRow
                  key={i}
                  row={row}
                  distance={sheet.header.distance}
                  mine={false}
                  lead={(computed ? row.overall : row.place) ?? '–'}
                  sub={[
                    relay ? null : fullYear(row.yy),
                    computed ? null : groups.length > 1 ? group.category : null,
                    computed ? podiumGap(officialRows, { ...row, place: row.overall }) : podiumGap(group.rows, row),
                    computed && row.place ? `${placeLabel(row.place)} de son année (calcul, non officiel)` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  medals={medals}
                  rank={computed ? row.overall : undefined}
                  recordCs={recordOf(row)}
                  onOpen={opener(row)}
                />
              ))}
            </div>
          </div>
        )}
        {groups.length > 1 && (
          <div className="heat-switch">
            <Segmented
              value={view}
              onChange={setView}
              ariaLabel="Classement affiché"
              options={
                computed
                  ? [
                      { id: 'overall', label: 'Officiel' },
                      { id: 'category', label: `Par année (${groups.length})` },
                    ]
                  : [
                      { id: 'category', label: `Par catégorie (${groups.length})` },
                      { id: 'overall', label: 'Toutes catégories' },
                    ]
              }
            />
          </div>
        )}
        {view === 'overall' || groups.length === 1 ? (
          <div className="heat-block">
            <div className="heat-cat">
              {groups.length > 1 ? (computed ? 'Classement officiel, tous âges' : 'Toutes catégories, au temps') : (groups[0].category ?? 'Classement')}
              <span className="heat-cat-n">{overall.length}</span>
            </div>
            <div className="list">
              {overall.map((r, i) => (
                <RankRow
                  key={i}
                  row={r}
                  distance={sheet.header.distance}
                  mine={mine(r)}
                  lead={r.overall ?? '–'}
                  sub={computed ? rowSub(r) : overallSub(r, medals, groups.length > 1)}
                  medals={medals}
                  rank={r.overall}
                  recordCs={recordOf(r)}
                  onOpen={mine(r) ? opener(r) : undefined}
                />
              ))}
            </div>
          </div>
        ) : (
          groups.map((g, gi) => (
            <div key={gi} className="heat-block">
              <div className="heat-cat">
                {bornTitle(g)}
                <span className="heat-cat-n">{g.rows.length}</span>
              </div>
              <div className="list">
                {g.rows.map((r, i) => (
                  <RankRow key={i} row={r} distance={sheet.header.distance} mine={mine(r)} lead={r.place ?? '–'} sub={rowSub(r)} medals={medals && !computed} recordCs={recordOf(r)} onOpen={mine(r) ? opener(r) : undefined} />
                ))}
              </div>
            </div>
          ))
        )}
        {foot(
          relay
            ? 'Places et médailles par catégorie d’âge, comme sur la feuille officielle.'
            : `${computed ? AGE_NOTE : 'Places et médailles par catégorie d’âge, comme sur la feuille officielle.'} PB : temps meilleur que le record du nageur (pour l’ESN, son meilleur temps connu avant la course ; pour les autres clubs, le temps d’engagement), avec le temps gagné en vert.`,
        )}
      </div>
    );
  }

  const entrants = heats.reduce((n, h) => n + h.rows.length, 0);
  const esn = heats.flatMap((h) => h.rows.filter(mine).map((row) => ({ row, heat: h })));
  const swum = heats.some((h) => h.rows.some((r) => r.timeCs != null || r.status !== 'OK'));
  const figures: [number, string][] = [
    [heats.length, heats.length > 1 ? 'séries' : 'série'],
    [entrants, relay ? (entrants > 1 ? 'équipes' : 'équipe') : entrants > 1 ? 'engagés' : 'engagé'],
    ...(esn.length ? [[esn.length, 'ESN'] as [number, string]] : []),
  ];
  return (
    <div className="ev-sheet">
      <EventHead ev={ev} state={unreadable ? <span className="badge good">Résultats</span> : <span className="badge">Séries</span>} figures={figures} />
      {unreadable && <div className="section-foot">{UNREADABLE_NOTE}</div>}
      {esn.length > 0 && (
        <div className="heat-block ev-esn">
          <div className="heat-cat">L’ESN dans cette épreuve</div>
          <div className="list">
            {esn.map(({ row, heat }, i) => (
              <RankRow
                key={i}
                row={row}
                distance={sheet.header.distance}
                mine={false}
                lead={row.lane ?? '–'}
                sub={[`Série ${heat.heat}${heat.total ? ` sur ${heat.total}` : ''}`, row.lane != null ? `ligne ${row.lane}` : null, heat.start ? `≈ ${heat.start}` : null].filter(Boolean).join(' · ')}
                onOpen={opener(row)}
              />
            ))}
          </div>
        </div>
      )}
      {heats.map((h) => (
        <div key={h.heat} className="heat-block">
          <div className="heat-cat">
            Série {h.heat}
            {h.total ? ` sur ${h.total}` : ''}
            {h.start ? ` · ≈ ${h.start}` : ''}
          </div>
          <div className="list">
            {h.rows.map((r, i) => (
              <RankRow key={i} row={r} distance={sheet.header.distance} mine={mine(r)} lead={r.lane ?? '–'} sub={rowSub(r)} onOpen={mine(r) ? opener(r) : undefined} />
            ))}
          </div>
        </div>
      ))}
      {foot(
        swum
          ? 'À gauche : la ligne ; à droite : le temps réalisé (ou d’engagement si le nageur n’a pas encore nagé).'
          : 'À gauche : la ligne ; à droite : le temps d’engagement (le meilleur temps annoncé par chaque club). Heures estimées par l’organisateur.',
      )}
    </div>
  );
}

/** Séries et classement d'une épreuve de la compétition (tous les nageurs, ceux de l'ESN en évidence). */
export function openMeetEvent(meet: Meet, ev: MeetEvent, live: boolean, settled: boolean) {
  if (!meet.liveId || !ev.no) return;
  overlay.sheet((close) => (
    <SheetLayout title={`Épreuve ${ev.no}`} onCancel={close} cancelLabel="Fermer">
      <EventSheetBody meet={meet} ev={ev} live={live} settled={settled} close={close} />
    </SheetLayout>
  ));
}
