import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Meet, Swim, Swimmer } from '../store/types';
import { Section, Segmented } from './ui';
import { isSettled, liveUrl, loadEventSheet } from '../lib/liveResults';
import { Icon } from './Icon';
import { ageRanking, heatsWithTimes, isSheetPb, overallRanking, podiumGap, sheetPbRef, splitLine, type EventSheet, type OverallRow, type SheetRow } from '../lib/heatSheet';
import { eventSwims, knownResult, rowIsSwimmer, sheetRecords } from '../lib/sheetRecords';
import { useData } from '../store/store';
import { todayISO, swimDate } from '../lib/dates';
import { formatDelta, formatTime } from '../lib/time';
import { placeLabel } from '../lib/text';
import { canReplay, heatMedals } from '../lib/heatReplay';
import { HeatReplay } from './HeatReplay';
import { entryNote } from '../lib/entryTargets';

/** « DUPONT, Hugo » → « Hugo DUPONT » (les feuilles de résultats écrivent « DUPONT Hugo »). */
export function displayName(name: string): string {
  const m = /^([^,]+),\s*(.+)$/.exec(name);
  return m ? `${m[2]} ${m[1]}` : name;
}

export const fullYear = (yy?: string) => (yy ? (Number(yy) < 40 ? `20${yy}` : `19${yy}`) : undefined);

/** La ligne du nageur suivi : nom, prénom (le sien ou l'un de ses autres noms) et année de naissance. */
export const isSwimmer = rowIsSwimmer;

/** Sous-titre d'une ligne : club (sauf relais, dont l'équipe porte déjà le nom : « CLUB 1 »), année, catégorie. */
export function rowSub(r: SheetRow, extra?: string | null): string {
  const club = r.club && !r.name.toUpperCase().startsWith(r.club.toUpperCase()) ? r.club : null;
  return [club, fullYear(r.yy), extra].filter(Boolean).join(' · ');
}

const MEDAL = ['', 'or', 'argent', 'bronze'];

/** Feuille de résultats marquée provisoire par l'organisateur. */
export const PROVISIONAL_NOTE = 'Résultats provisoires : l’organisateur peut encore les corriger (réclamations, vérification des temps).';

/** Classement publié mais pas lu entièrement (mise en page de la feuille inconnue de l'application). */
export const UNREADABLE_NOTE =
  'Les résultats de cette épreuve sont publiés, mais l’application n’a pas pu lire toute la feuille de l’organisateur : le classement complet est sur la feuille officielle. Les temps des nageurs de l’ESN sont bien enregistrés.';

/** Classement par âge calculé par l'application (l'organisateur n'en publie qu'un, tous âges). */
export const AGE_NOTE =
  'Par année : places calculées par l’application parmi les nageurs nés la même année (âge = année de la course − année de naissance). L’organisateur ne publie qu’un classement tous âges : ces places ne sont pas officielles, le podium et les médailles sont ceux du classement officiel.';

/** Titre d'un groupe du classement par année calculé : « Nés en 2015 · 11 ans ». */
export const bornTitle = (g: { category?: string; born?: number }) => (g.born ? `Nés en ${g.born} · ${g.category}` : (g.category ?? 'Classement'));

/**
 * Sous-titre d'une ligne du classement « Toutes catégories » : club, année, puis la catégorie et la place
 * qu'on y occupe, aux couleurs de la médaille (le podium officiel, qui se joue par catégorie).
 */
export function overallSub(r: OverallRow, medals: boolean, multi: boolean): ReactNode {
  if (!multi) return rowSub(r);
  const p = r.status === 'OK' ? r.place : undefined;
  return (
    <>
      {rowSub(r, r.category)}
      {p != null && (
        <span className={`cat-place tnum${medals && p <= 3 ? ` place-pill place-${p}` : ''}`} title={`${placeLabel(p)}${r.category ? ` en ${r.category}` : ''}`}>
          {p}
          {p === 1 ? 're' : 'e'}
        </span>
      )}
    </>
  );
}

/**
 * Ligne d'une série ou d'un classement, comme la feuille officielle (SplashMe) : place (aux couleurs de la
 * médaille sur un podium, `medals`), nom, club et année, temps et « PB » quand il bat son record connu (nageur
 * de l'ESN, `recordCs`) ou à défaut son temps d'engagement (avec le gain), points, passages ; disqualifié : son
 * temps nagé et le motif.
 */
export function RankRow({
  row,
  distance,
  mine,
  lead,
  sub,
  medals,
  rank,
  recordCs,
  onOpen,
}: {
  row: SheetRow;
  /** Distance de l'épreuve, pour savoir si tous les passages sont là. */
  distance: number | undefined;
  mine: boolean;
  lead: string | number;
  sub?: ReactNode;
  medals?: boolean;
  /** Place colorée sur le podium, si ce n'est pas la place de la catégorie (classement toutes catégories). */
  rank?: number;
  /** Record du nageur avant cette course (historique de l'application) : la référence du PB. */
  recordCs?: number;
  /** Nageur de l'ESN suivi dans l'app : sa course s'ouvre. */
  onOpen?: () => void;
}) {
  const swum = row.status === 'OK' && row.timeCs != null;
  const pb = isSheetPb(row, recordCs);
  const at = rank ?? row.place;
  const podium = medals && row.status === 'OK' && at != null && at <= 3 ? at : 0;
  const laps = splitLine(row, distance);
  const second = [
    pb ? (
      <span key="g" className="rank-gain">
        {formatDelta(row.timeCs! - sheetPbRef(row, recordCs)!)}
      </span>
    ) : null,
    row.points != null ? <span key="p">{row.points} pts</span> : null,
  ].filter(Boolean);
  const Tag = onOpen ? 'button' : 'div';
  return (
    <Tag className={`row heat-row${mine ? ' mine' : ''}${laps ? ' with-laps' : ''}`} {...(onOpen ? { type: 'button' as const, onClick: onOpen } : {})}>
      <span className={`lane tnum${podium ? ` medal-${podium}` : ''}`} title={podium ? (rank != null ? `${placeLabel(podium)} toutes catégories` : `Médaille d’${MEDAL[podium]}`) : undefined}>
        {lead}
      </span>
      <div className="row-body">
        <div className="row-title">{displayName(row.name)}</div>
        {sub && <div className="row-sub">{sub}</div>}
        {row.status === 'DSQ' && row.reason && <div className="rank-note">{row.reason}</div>}
      </div>
      <span className="row-end heat-end">
        <span className={`tnum heat-time${row.status !== 'OK' ? ' out' : ''}`}>
          {pb && <span className="badge pb">PB</span>}
          {swum ? formatTime(row.timeCs) : row.status !== 'OK' ? statusLabel(row) : row.entryCs ? formatTime(row.entryCs) : 'NT'}
        </span>
        {row.status !== 'OK' && row.swumCs != null ? (
          <span className="heat-pts tnum">{formatTime(row.swumCs)}</span>
        ) : (
          second.length > 0 && (
            <span className="heat-pts tnum">
              {second.map((x, i) => (
                <span key={i}>
                  {i ? ' · ' : ''}
                  {x}
                </span>
              ))}
            </span>
          )
        )}
      </span>
      {/* Passages sous la ligne, sur toute la largeur : à côté du temps, un 1500 m prenait 15 lignes sur téléphone */}
      {laps && <div className="rank-note heat-laps tnum">{laps}</div>}
    </Tag>
  );
}

export const statusLabel = (r: SheetRow) => (r.status === 'DSQ' ? 'Disq.' : r.status === 'DNS' ? 'Forfait' : r.status === 'DNF' ? 'Abandon' : '—');

function useSheet(meet: Meet, swim: Swim) {
  const today = todayISO();
  const from = new Date(new Date(meet.startDate).getTime() - 86400000).toISOString().slice(0, 10);
  const live = today >= from && today <= (meet.endDate ?? meet.startDate);
  // Finie depuis plus de 2 jours : classement définitif, gardé sur l'appareil après la première lecture
  const settled = isSettled(meet.endDate ?? meet.startDate, today);
  const [sheet, setSheet] = useState<EventSheet | null | undefined>(undefined);
  useEffect(() => {
    if (!meet.liveId || !swim.eventNo) return;
    let alive = true;
    const load = () =>
      loadEventSheet(meet.liveId!, swim.eventNo!, live, settled, swim.round)
        .then((s) => alive && setSheet(s))
        .catch(() => alive && setSheet((cur) => cur ?? null));
    load();
    // Pendant la compétition : séries et résultats rafraîchis toutes les minutes
    const timer = live ? setInterval(load, 60000) : undefined;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [meet.liveId, swim.eventNo, swim.round, live, settled]);
  return { sheet, live };
}

/** Morceaux de la fiche d'une série, dans l'ordre d'une colonne : résumé, bassin (grand écran), séries, classement. */
export interface HeatParts {
  summary?: ReactNode;
  pool?: ReactNode;
  heats?: ReactNode;
  ranking?: ReactNode;
}

/**
 * Pendant et après une compétition : la série du nageur ou toutes les séries
 * de l'épreuve (lignes, clubs, temps d'engagement, heure si elle est publiée), son
 * record personnel, puis le classement final dès que les résultats sont
 * publiés : général (toutes catégories) ou par catégorie.
 */
export function HeatPanel({
  meet,
  swim,
  swimmer,
  pb,
  stage,
  layout,
}: {
  meet: Meet;
  swim: Swim;
  swimmer: Swimmer;
  pb?: Swim;
  /** Grand écran : le bassin est un morceau à part (toute la largeur), pas ouvert dans la liste de la série. */
  stage?: boolean;
  /** Disposition des morceaux choisie par la page ; appelée aussi sans série. */
  layout?: (parts: HeatParts) => ReactNode;
}) {
  const { sheet, live } = useSheet(meet, swim);
  /** Série en train d'être revue dans le bassin. */
  const [replay, setReplay] = useState<number | null>(null);
  const [heatView, setHeatView] = useState<'mine' | 'all'>('mine');
  // Un seul classement publié, tous âges : classement par année de naissance calculé (jamais pour une catégorie
  // officielle de plusieurs années, « 11 - 12 ans » : nés en 2014 et en 2015 s'y disputent le même podium)
  const byAge = useMemo(() => {
    const res = sheet?.results ?? [];
    return res.length === 1 ? ageRanking(res[0].rows, Number((sheet?.header.date ?? swim.date ?? meet.startDate).slice(0, 4)), res[0].category) : [];
  }, [sheet, swim.date, meet.startDate]);
  const computed = byAge.length > 1;
  // Classements officiels par catégorie d'abord (celle du nageur en tête), comme la feuille de résultats ;
  // classement par année calculé : le classement officiel d'abord, le calcul sur demande
  const [rankChoice, setRankView] = useState<'overall' | 'category' | null>(null);
  const rankView = rankChoice ?? (computed ? 'overall' : 'category');
  const overall = useMemo(() => overallRanking(byAge.length > 1 ? byAge : (sheet?.results ?? [])), [sheet, byAge]);
  // Record de chaque nageur de l'ESN avant cette course : la référence de son « PB » dans les listes
  const data = useData();
  const recordOf = useMemo(
    () => sheetRecords(data.swims, data.swimmers, swim, data.settings.includeTraining, [swimmer]),
    [data.swims, data.swimmers, data.settings.includeTraining, swim, swimmer],
  );

  // Séries avec le temps réalisé de chacun dès qu'il est connu (classement, ou course de l'ESN dans l'app)
  const tracked = useMemo(
    () => eventSwims(data.swims, data.swimmers, swim.meetId, swim.eventNo, swim.round),
    [data.swims, data.swimmers, swim.meetId, swim.eventNo, swim.round],
  );
  const heats = useMemo(() => (sheet ? heatsWithTimes(sheet.heats, sheet.results, knownResult(tracked)) : []), [sheet, tracked]);
  const heat = useMemo(
    () => heats.find((h) => h.rows.some((r) => isSwimmer(r, swimmer))) ?? (swim.heat ? heats.find((h) => h.heat === swim.heat) : undefined),
    [heats, swimmer, swim.heat],
  );

  // Médailles : épreuve décidée (finale ou classement direct) et classement publié lu entièrement
  const medalOf = useMemo(
    () => (sheet && !sheet.unreadable && (swim.round === 'TIM' || swim.round === 'FINAL') ? heatMedals(sheet.results) : undefined),
    [sheet, swim.round],
  );

  const groups = computed ? byAge : (sheet?.results ?? []);
  const mineGroup = groups.find((g) => g.rows.some((r) => isSwimmer(r, swimmer)));
  // Par catégorie : celle du nageur d'abord
  const byCategory = mineGroup ? [mineGroup, ...groups.filter((g) => g !== mineGroup)] : groups;
  const showAllHeats = heatView === 'all' || !heat;
  const mineOverall = overall.find((r) => isSwimmer(r, swimmer));
  // Classement lu en partie seulement : sans le nageur qui a nagé, et bien plus court que les séries déjà
  // nagées (jusqu'à la sienne) ; ou feuille illisible. On renvoie alors à la feuille officielle.
  const swamBefore = heat ? heats.filter((h) => h.heat <= heat.heat).reduce((n, h) => n + h.rows.length, 0) : 0;
  const ranked = groups.reduce((n, g) => n + g.rows.length, 0);
  const unreadable =
    !!sheet?.unreadable || (swim.status === 'OK' && swim.timeCs != null && !mineGroup && swamBefore >= 4 && ranked > 0 && ranked < swamBefore * 0.6);
  const mineCat = mineGroup?.rows.find((r) => isSwimmer(r, swimmer));
  const inCat = (c?: string) => (c && !/tous\s+[âa]ges/i.test(c) ? ` en ${c.charAt(0).toLowerCase()}${c.slice(1)}` : '');
  // Écart au podium : toujours sur le classement officiel (celui de la catégorie, ou tous âges)
  const officialRows = computed ? overall.map((r) => ({ ...r, place: r.overall })) : null;
  const mineOfficial = officialRows?.find((r) => isSwimmer(r, swimmer));
  const placeNote = (
    computed
      ? [
          mineOverall?.overall ? `${swimmer.firstName} : ${placeLabel(mineOverall.overall)} sur ${overall.length} au classement officiel (tous âges)` : null,
          mineOfficial ? podiumGap(officialRows!, mineOfficial) : null,
          mineCat?.place
            ? `${placeLabel(mineCat.place)} sur ${mineGroup!.rows.length} parmi les ${swimmer.gender === 'F' ? 'nées' : 'nés'} en ${mineGroup!.born} (calcul de l’application, pas un classement officiel)`
            : null,
        ]
      : [
          mineOverall?.overall
            ? `${swimmer.firstName} : ${placeLabel(mineOverall.overall)} sur ${overall.length}${groups.length > 1 ? ' au général' : inCat(groups[0]?.category)}`
            : null,
          groups.length > 1 && mineCat?.place ? `${placeLabel(mineCat.place)} sur ${mineGroup!.rows.length}${inCat(mineGroup!.category) || ' dans sa catégorie'}` : null,
          mineGroup && mineCat ? podiumGap(mineGroup.rows, mineCat) : null,
        ]
  )
    .filter(Boolean)
    .join(', ');

  const only = (summary: ReactNode) => (layout ? layout({ summary }) : summary);
  if (!meet.liveId || !swim.eventNo) return only(null);
  if (sheet === undefined) {
    return only(live ? <div className="section-foot center" style={{ marginTop: 18 }}>Chargement de la série…</div> : null);
  }
  if (sheet === null || (!heat && !groups.length && !sheet.unreadable)) {
    return only(live ? (
      <div className="section-foot center" style={{ marginTop: 18 }}>
        La liste des séries de cette épreuve n’est pas encore publiée par l’organisateur.
      </div>
    ) : null);
  }

  const entry = swim.entryCs ?? heat?.rows.find((r) => isSwimmer(r, swimmer))?.entryCs;
  // Finales (A, B…) et demi-finales : même présentation que les séries, avec leur nom
  const unit = swim.round === 'FINAL' ? 'Finale' : swim.round === 'SEMI' ? 'Demi-finale' : 'Série';
  const units = swim.round === 'FINAL' ? 'finales' : swim.round === 'SEMI' ? 'demi-finales' : 'séries';
  const swum = swim.timeCs != null || swim.status !== 'OK';
  const eventStart = (swum ? undefined : swim.startTime) ?? sheet.header.startTime;
  // Relais : une équipe par ligne et une distance par nageur, la course ne se rejoue pas
  const relay = !!sheet.header.distance && sheet.header.distance !== swim.distance;
  // Médailles : classement d'une finale ou d'une finale directe (pas celui des séries)
  const medals = swim.round === 'TIM' || swim.round === 'FINAL';
  const replayed = heats.find((h) => h.heat === replay && canReplay(h, relay));
  const summary = (
    <>
      <div className="tiles three heat-summary">
        <div className="tile">
          {/* Heure publiée par l'organisateur : celle de la série, sinon celle de l'épreuve ; aucune : « — » */}
          <div className="tile-label">{heat?.start ? `Heure ${swim.round === 'HEAT' || swim.round === 'TIM' ? 'série' : 'prévue'}` : eventStart ? 'Heure épreuve' : 'Heure'}</div>
          <div className="tile-value tnum">{heat?.start ?? eventStart ?? '—'}</div>
          <div className="tile-sub">{swim.date ? swimDate(swim) : ''}</div>
        </div>
        <div className="tile">
          <div className="tile-label">Engagement</div>
          <div className="tile-value tnum">{entry ? formatTime(entry) : 'NT'}</div>
          <div className="tile-sub">
            {!entry && <div>sans temps</div>}
            {heat && <div>{`${unit.toLowerCase()} ${heat.heat}${heat.total ? `/${heat.total}` : ''}${swim.lane != null ? `, ligne ${swim.lane}` : ''}`}</div>}
          </div>
        </div>
        <div className="tile">
          <div className="tile-label">Record perso</div>
          <div className="tile-value tnum">{pb?.timeCs != null ? formatTime(pb.timeCs) : '—'}</div>
          <div className="tile-sub">{pb ? swimDate(pb) : 'pas encore de temps'}</div>
        </div>
      </div>
      {/* Engagement plus rapide que le record connu : d'où vient ce temps, et lequel compte */}
      {!swum && entryNote(entry, pb?.timeCs) && <div className="section-foot heat-note">{entryNote(entry, pb?.timeCs)}</div>}

    </>
  );
  const heatList = (
    <>
      {heats.length > 0 && (
        <Section
          title={showAllHeats ? `${units.charAt(0).toUpperCase()}${units.slice(1)} · ${heats.length}` : `${unit} ${heat!.heat}${heat!.total ? ` sur ${heat!.total}` : ''}`}
          action={!showAllHeats && heat?.start ? <span className="muted">{heat.start}</span> : undefined}
        >
          {heat && heats.length > 1 && (
            <div className="heat-switch">
              <Segmented
                value={heatView}
                onChange={setHeatView}
                ariaLabel={`${units.charAt(0).toUpperCase()}${units.slice(1)} affichées`}
                options={[
                  { id: 'mine', label: `Sa ${unit.toLowerCase()}` },
                  { id: 'all', label: `Toutes les ${units} (${heats.length})` },
                ]}
              />
            </div>
          )}
          {(showAllHeats ? heats : [heat!]).map((h) => (
            <div key={h.heat} className="heat-block">
              {showAllHeats && (
                <div className="heat-cat">
                  {unit} {h.heat}
                  {h.total ? ` sur ${h.total}` : ''}
                  {h.start ? ` · ${h.start}` : ''}
                </div>
              )}
              {canReplay(h, relay) && (
                <button className="btn secondary block heat-replay-btn" aria-expanded={replay === h.heat} onClick={() => setReplay((n) => (n === h.heat ? null : h.heat))}>
                  <Icon name={replay === h.heat ? 'close' : 'play'} /> {replay === h.heat ? 'Fermer le bassin' : 'Revoir la course'}
                </button>
              )}
              {!stage && replayed === h && <HeatReplay heat={h} swim={swim} swimmer={swimmer} medalOf={medalOf} />}
              <div className="list">
                {h.rows.map((r, i) => (
                  <RankRow key={i} row={r} distance={sheet.header.distance} mine={isSwimmer(r, swimmer)} lead={r.lane ?? '–'} sub={rowSub(r)} recordCs={recordOf(r)} />
                ))}
              </div>
            </div>
          ))}
          <div className="section-foot">
            {heats.some((h) => h.rows.some((r) => r.timeCs != null))
              ? 'À gauche : la ligne ; à droite : le temps réalisé (ou d’engagement si la série n’a pas encore nagé).'
              : 'À gauche : la ligne ; à droite : le temps d’engagement (meilleur temps annoncé par chaque club).'}
          </div>
        </Section>
      )}

    </>
  );
  const ranking = (
    <>
      {unreadable ? (
        <Section title={swim.round === 'HEAT' ? 'Classement des séries' : swim.round === 'SEMI' ? 'Classement des demi-finales' : 'Classement final'}>
          <div className="section-foot">{UNREADABLE_NOTE}</div>
        </Section>
      ) : groups.length > 0 && (
        <Section title={swim.round === 'HEAT' ? 'Classement des séries' : swim.round === 'SEMI' ? 'Classement des demi-finales' : 'Classement final'}>
          {groups.length > 1 && (
            <div className="heat-switch">
              <Segmented
                value={rankView}
                onChange={setRankView}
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
          {rankView === 'overall' || groups.length === 1 ? (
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
                    mine={isSwimmer(r, swimmer)}
                    lead={r.overall ?? '–'}
                    sub={computed ? rowSub(r) : overallSub(r, medals, groups.length > 1)}
                    medals={medals}
                    rank={r.overall}
                    recordCs={recordOf(r)}
                  />
                ))}
              </div>
            </div>
          ) : (
            byCategory.map((g, gi) => (
              <div key={gi} className="heat-block">
                <div className="heat-cat">
                  {bornTitle(g)}
                  <span className="heat-cat-n">{g.rows.length}</span>
                </div>
                <div className="list">
                  {g.rows.map((r, i) => (
                    <RankRow key={i} row={r} distance={sheet.header.distance} mine={isSwimmer(r, swimmer)} lead={r.place ?? '–'} sub={rowSub(r)} medals={medals && !computed} recordCs={recordOf(r)} />
                  ))}
                </div>
              </div>
            ))
          )}
          {placeNote && <div className="section-foot">{placeNote}</div>}
          {sheet.provisional && <div className="section-foot">{PROVISIONAL_NOTE}</div>}
          {computed && <div className="section-foot">{AGE_NOTE}</div>}
        </Section>
      )}
      <div className="section-foot">
        <a className="ev-source" href={sheet.source ?? liveUrl(meet.liveId)} target="_blank" rel="noopener noreferrer">
          Feuille officielle de l’organisateur
          <Icon name="chevronRight" />
        </a>
      </div>
    </>
  );
  if (layout)
    return layout({
      summary,
      pool: stage && replayed && (
        <Section title={`${unit} ${replayed.heat}${replayed.total ? ` sur ${replayed.total}` : ''} dans le bassin`} action={<button className="link-btn" onClick={() => setReplay(null)}>Fermer</button>}>
          <HeatReplay key={replayed.heat} heat={replayed} swim={swim} swimmer={swimmer} medalOf={medalOf} />
        </Section>
      ),
      heats: heatList,
      ranking,
    });
  return (
    <>
      {summary}
      {heatList}
      {ranking}
    </>
  );
}
