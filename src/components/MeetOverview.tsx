import { useEffect, useMemo, useState } from 'react';
import { CLUB } from '../club';
import type { Meet } from '../store/types';
import { fetchLiveResults, isMirrored, isSettled, loadEventSheet, loadMeetProgram } from '../lib/liveResults';
import type { MeetEvent, MeetOverview } from '../lib/lenex';
import { medalTable, meetEventLabel } from '../lib/meetOverview';
import { overallRanking, type EventSheet, type SheetRow } from '../lib/heatSheet';
import { addDays, formatLongDay, todayISO } from '../lib/dates';
import { ROUND_LABEL } from '../lib/events';
import { formatTime } from '../lib/time';
import { capitalize } from '../lib/text';
import { overlay, Section, Segmented, SheetLayout } from './ui';
import { Icon } from './Icon';
import { displayName, fullYear, statusLabel } from './HeatPanel';

/*
 * Page d'une compétition : la vue d'ensemble que donnent les applications de résultats (SplashMe),
 * lue dans le même fichier officiel (live.swimrankings.net) : chiffres, médailles par club, programme
 * et classement de chaque épreuve. Rien à saisir : tout vient des résultats publiés. Sans fichier
 * LENEX (feuilles PDF seulement) : le programme de la page de la compétition, et le classement de
 * chaque épreuve lu sur sa feuille de résultats.
 */

const isEsn = (club?: string) => CLUB.match.test(club ?? '');

function useOverview(meet: Meet) {
  const today = todayISO();
  const live = today >= addDays(meet.startDate, -1) && today <= (meet.endDate ?? meet.startDate);
  const settled = isSettled(meet.endDate ?? meet.startDate, today);
  const [state, setState] = useState<{ overview: MeetOverview | null; at: number } | undefined>(undefined);
  useEffect(() => {
    if (!meet.liveId) return;
    let alive = true;
    const load = () =>
      fetchLiveResults(meet.liveId!, live, settled)
        .then((l) => alive && setState({ overview: l?.overview ?? null, at: Date.now() }))
        .catch(() => alive && setState((s) => s ?? { overview: null, at: Date.now() }));
    load();
    // Pendant la compétition : relu toutes les 5 minutes
    const timer = live ? setInterval(load, 300000) : undefined;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [meet.liveId, live, settled]);
  return { ...state, live, settled };
}

type Program = Awaited<ReturnType<typeof loadMeetProgram>>;

/** Programme lu sur la page de la compétition, quand le fichier LENEX n'est pas publié (`wanted`). */
function useProgram(meet: Meet, wanted: boolean, live: boolean): Program | undefined {
  const [program, setProgram] = useState<Program | undefined>(undefined);
  useEffect(() => {
    if (!meet.liveId || !wanted) return;
    let alive = true;
    const load = () =>
      loadMeetProgram(meet.liveId!, live)
        .then((p) => alive && setProgram(p))
        .catch(() => alive && setProgram((s) => s ?? null));
    load();
    // Pendant la compétition : relu toutes les 5 minutes (nouvelles feuilles de résultats)
    const timer = live ? setInterval(load, 300000) : undefined;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [meet.liveId, wanted, live]);
  return program;
}

const dash = (n: number) => (n ? String(n) : '–');

/** Chiffres, médailles par club et programme d'une compétition publiée en direct. */
/** Sections présentes, pour les raccourcis de la page (null : pas encore lues ou pas de fichier officiel). */
export type OverviewSections = { figures: boolean; medals: boolean; program: boolean } | null;

export function MeetOverviewSections({ meet, onSections }: { meet: Meet; onSections?: (s: OverviewSections) => void }) {
  const { overview, at, live, settled } = useOverview(meet);
  // Pas de fichier LENEX : programme de la page, classements des feuilles PDF
  const program = useProgram(meet, overview === null, live);
  const table = useMemo(() => (overview ? medalTable(overview) : []), [overview]);
  const sessions = useMemo(() => {
    const out: { key: string; date?: string; time?: string; events: MeetEvent[] }[] = [];
    for (const e of overview?.events ?? program?.events ?? []) {
      // Une séance (réunion) du fichier : son jour et son heure de début, comme sur le programme officiel
      const key = `${e.date ?? ''} ${e.session ?? e.sessionTime ?? ''}`;
      const last = out[out.length - 1];
      if (last && last.key === key) last.events.push(e);
      else out.push({ key, date: e.date, time: e.sessionTime ?? e.time, events: [e] });
    }
    return out;
  }, [overview, program]);
  const ready = !!meet.liveId && (!!overview || !!program);
  const figures = !!meet.liveId && !!overview;
  useEffect(() => {
    onSections?.(ready ? { figures, medals: table.length > 0, program: sessions.length > 0 } : null);
  }, [ready, figures, table.length, sessions.length, onSections]);
  if (!meet.liveId || (!overview && !program)) return null;
  const eventCount = overview?.events.length ?? program?.events.length ?? 0;
  /** Feuille publiée pour une épreuve du programme lu sur la page : classement, sinon séries. */
  const published = (no?: number) => (!program || no == null ? '' : program.results.has(no) ? 'Résultats' : program.starts.has(no) ? 'Séries' : '');

  // Tous les clubs médaillés, l'ESN en évidence
  const esnIndex = table.findIndex((c) => isEsn(c.club));
  const shown = table;
  const updated = at ? new Date(at).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <>
      {overview && (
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
            {overview.organizer ? `Organisation : ${overview.organizer}. ` : ''}Résultats officiels publiés sur{' '}
            {isMirrored(meet.liveId) ? 'le livetiming de l’organisateur' : 'live.swimrankings.net'}
            {live ? `, relus toutes les 5 minutes (dernière lecture à ${updated})` : settled ? ', définitifs' : ''}.
          </div>
        </Section>
      )}

      {table.length > 0 && (
        <Section id="meet-medals" title="Médailles par club" action={esnIndex >= 0 ? <span className="muted small">ESN : {esnIndex + 1}e</span> : undefined}>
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

      {sessions.length > 0 && (
        <Section id="meet-program" title={`Programme · ${eventCount} épreuves`}>
          {sessions.map((s) => (
            <div key={s.key} className="program-session">
              <div className="group-head">
                {s.date ? capitalize(formatLongDay(s.date)) : 'Programme'}
                {s.time ? ` · ${s.time}` : ''}
              </div>
              <div className="list">
                {s.events.map((e, i) => {
                  const sheet = published(e.no);
                  return (
                    <button
                      key={`${e.no ?? i}-${e.round}`}
                      className="row program-row"
                      onClick={() => openMeetEvent(meet, e, live, settled)}
                      disabled={!e.no || (!!program && !sheet)}
                    >
                      <span className="lane tnum">{e.no ?? '–'}</span>
                      <div className="row-body">
                        <div className="row-title">{meetEventLabel(e)}</div>
                        <div className="row-sub">
                          {/* Catégorie d'âge ; tour sauf « Finale directe » quand la catégorie est donnée ; heure de
                              l'épreuve seulement si elle diffère du début de la séance (déjà en titre) */}
                          {[e.category, e.category && e.round === 'TIM' ? '' : ROUND_LABEL[e.round], e.time && e.time !== s.time ? e.time : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                      {/* Classement publié : signalé ; séries seules : la ligne s'ouvre, sans mention */}
                      {sheet === 'Résultats' && <span className="program-state">Résultats</span>}
                      <Icon name="chevronRight" className="chev" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="section-foot">
            {program
              ? 'Touchez une épreuve pour son classement par catégorie d’âge (ou ses séries avant la course), lu sur les feuilles de l’organisateur ; les nageurs de l’ESN sont mis en évidence.'
              : 'Touchez une épreuve pour ses séries et son classement ; les nageurs de l’ESN sont mis en évidence.'}
          </div>
        </Section>
      )}
    </>
  );
}

function EventSheetBody({ meet, ev, live, settled }: { meet: Meet; ev: MeetEvent; live: boolean; settled: boolean }) {
  const [sheet, setSheet] = useState<EventSheet | null | undefined>(undefined);
  // Classement officiel par catégorie d'âge d'abord, comme la feuille de résultats
  const [view, setView] = useState<'overall' | 'category'>('category');
  useEffect(() => {
    let alive = true;
    loadEventSheet(meet.liveId!, ev.no!, live, settled, ev.round)
      .then((s) => alive && setSheet(s))
      .catch(() => alive && setSheet(null));
    return () => {
      alive = false;
    };
  }, [meet.liveId, ev.no, ev.round, live, settled]);
  if (sheet === undefined) return <div className="section-foot center">Chargement…</div>;
  if (!sheet || (!sheet.results.length && !sheet.heats.length))
    return <div className="section-foot center">Pas encore de séries ni de classement publiés pour cette épreuve.</div>;
  const groups = sheet.results;
  const overall = overallRanking(groups);
  const row = (r: SheetRow, lead: string | number, extra?: string) => {
    // Relais : l'équipe porte déjà le nom du club (« CLUB 1 »)
    const club = r.club && !r.name.toUpperCase().startsWith(r.club.toUpperCase()) ? r.club : null;
    const sub = [club, fullYear(r.yy), extra].filter(Boolean).join(' · ');
    return (
      <div className={`row heat-row${isEsn(r.club) ? ' mine' : ''}`}>
        <span className="lane tnum">{lead}</span>
        <div className="row-body">
          <div className="row-title">{displayName(r.name)}</div>
          {sub && <div className="row-sub">{sub}</div>}
        </div>
        <span className="row-end heat-end">
          <span className="tnum heat-time">{r.timeCs != null && r.status === 'OK' ? formatTime(r.timeCs) : r.status !== 'OK' ? statusLabel(r) : r.entryCs ? formatTime(r.entryCs) : 'NT'}</span>
          {r.points != null && <span className="heat-pts tnum">{r.points} pts</span>}
        </span>
      </div>
    );
  };
  if (groups.length) {
    return (
      <>
        {groups.length > 1 && (
          <div className="heat-switch">
            <Segmented
              value={view}
              onChange={setView}
              ariaLabel="Classement affiché"
              options={[
                { id: 'category', label: `Par catégorie (${groups.length})` },
                { id: 'overall', label: 'Toutes catégories' },
              ]}
            />
          </div>
        )}
        {view === 'overall' || groups.length === 1 ? (
          <div className="list">{overall.map((r, i) => <div key={i}>{row(r, r.overall ?? '–', groups.length > 1 ? r.category : undefined)}</div>)}</div>
        ) : (
          groups.map((g, gi) => (
            <div key={gi} className="heat-block">
              <div className="heat-cat">{g.category ?? 'Classement'}</div>
              <div className="list">{g.rows.map((r, i) => <div key={i}>{row(r, r.place ?? '–')}</div>)}</div>
            </div>
          ))
        )}
      </>
    );
  }
  return (
    <>
      {sheet.heats.map((h) => (
        <div key={h.heat} className="heat-block">
          <div className="heat-cat">
            Série {h.heat}
            {h.total ? ` sur ${h.total}` : ''}
            {h.start ? ` · ≈ ${h.start}` : ''}
          </div>
          <div className="list">{h.rows.map((r, i) => <div key={i}>{row(r, r.lane ?? '–')}</div>)}</div>
        </div>
      ))}
    </>
  );
}

/** Séries et classement d'une épreuve de la compétition (tous les nageurs, ceux de l'ESN en évidence). */
export function openMeetEvent(meet: Meet, ev: MeetEvent, live: boolean, settled: boolean) {
  if (!meet.liveId || !ev.no) return;
  overlay.sheet((close) => (
    <SheetLayout title={`${ev.no}. ${meetEventLabel(ev)}${ev.category ? ` · ${ev.category}` : ''}`} onCancel={close} cancelLabel="Fermer">
      <EventSheetBody meet={meet} ev={ev} live={live} settled={settled} />
    </SheetLayout>
  ));
}
