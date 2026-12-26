import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Roll } from './Roll';
import { useData } from '../store/store';
import { fullName, usePbFlags } from '../store/hooks';
import { Avatar, overlay, PbDelta, PlaceLabel, Section, Segmented } from './ui';
import { DeskColumns } from './Desk';
import { Icon } from './Icon';
import { championshipShort, useQualifying } from './Qualifying';
import { MEDAL, meetQualifications, meetRecapOf, recapText, type MeetRecap } from '../lib/meetRecap';
import { capitalize } from '../lib/text';
import { courseLabel, eventLabel } from '../lib/events';
import { formatLongDay, formatShortWeekday } from '../lib/dates';
import { formatDelta, formatTime } from '../lib/time';
import type { Meet, Swim, Swimmer } from '../store/types';
import type { Championship } from '../lib/qualifying';
import { memoLast } from '../lib/memo';
import { navigate } from '../router';
import { disqualificationReason } from '../lib/swimNotes';

const NB = '\u00a0';

// Récaps et temps limites d'une compétition gardés d'une ouverture de la page à l'autre (mêmes données)
const qualsOf = memoLast(
  (meetId: string, day: string, swims: Swim[], swimmers: Swimmer[], championships: Championship[]) =>
    meetQualifications(
      swims.filter((s) => s.meetId === meetId && (day === 'all' || s.date === day)),
      swims,
      swimmers,
      championships,
    ),
  6,
);

const NO_QUALS: ReturnType<typeof meetQualifications> = [];

const placeText = (p: number) => `${p}${p === 1 ? 're' : 'e'}`;
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
const APP_URL = 'https://cronobots.github.io/ESN/';

/** Partage du récap : feuille de partage du téléphone, sinon copie dans le presse-papiers. */
async function shareText(text: string) {
  try {
    if (navigator.share) {
      await navigator.share({ text });
      return;
    }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(text);
    overlay.toast('Récap copié : collez-le dans le groupe des parents', '📋');
  } catch {
    overlay.toast('Copie impossible sur cet appareil', '⚠️');
  }
}

/**
 * Récap de l'ESN à une compétition : chiffres du club, une ligne par nageur, records du club battus,
 * temps limites atteints et finales ; par jour si la compétition en compte plusieurs ; à partager.
 */
export function ClubMeetRecap({ meet, onJump }: { meet: Meet; onJump?: (swimmerId: string) => void }) {
  const data = useData();
  const pbFlags = usePbFlags();
  // Sous une médaille : record perso et temps gagné, premier temps, sinon l'écart avec son record
  const pbLine = (id: string, timeCs: number) => {
    const pb = pbFlags.get(id);
    if (!pb) return null;
    if (pb.isPB)
      return (
        <span className="recap-medal-pb">
          <span className="badge pb">PB</span> <PbDelta deltaCs={pb.deltaCs!} timeCs={timeCs} />
        </span>
      );
    if (pb.isFirst)
      return (
        <span className="recap-medal-pb">
          <span className="badge first">1er temps</span>
        </span>
      );
    return pb.deltaCs != null ? <span className="recap-medal-pb muted tnum">{formatDelta(pb.deltaCs)} sur son record</span> : null;
  };
  const qualifying = useQualifying();
  const [day, setDay] = useState('all');
  const full = meetRecapOf(meet.id, data.swims, data.swimmers, pbFlags, undefined, data.officialRecords);
  const shownDay = day !== 'all' && full.days.includes(day) ? day : 'all';
  const r: MeetRecap = shownDay === 'all' ? full : meetRecapOf(meet.id, data.swims, data.swimmers, pbFlags, shownDay, data.officialRecords);
  const quals = qualifying ? qualsOf(meet.id, shownDay, data.swims, data.swimmers, qualifying.championships) : NO_QUALS;

  // Rien à montrer tant que la compétition n'a pas commencé (la liste des nageurs a sa propre partie)
  const started = full.swum > 0;
  if (!full.swimmers.length || !started) return null;
  const dayLabel = shownDay === 'all' ? undefined : capitalize(formatLongDay(shownDay));

  return (
    <Section
      title="L’ESN à cette compétition"
      id="meet-club"
      action={
        started ? (
          <button className="section-link" onClick={() => void shareText(recapText(meet, r, quals, championshipShort, APP_URL, dayLabel))}>
            Partager
          </button>
        ) : undefined
      }
    >
      {full.days.length > 1 && started && (
        <div style={{ marginBottom: 12 }}>
          <Segmented
            value={shownDay}
            onChange={setDay}
            ariaLabel="Jour de la compétition"
            options={[
              { id: 'all', label: 'Tout' },
              ...full.days.map((d) => ({ id: d, label: `${capitalize(formatShortWeekday(d))} ${Number(d.slice(8))}` })),
            ]}
          />
        </div>
      )}

      {started && (
        <div className="tiles four">
          <div className="tile">
            <div className="tile-label">Nageurs</div>
            <div className="tile-value"><Roll text={String(r.swimmers.length)} id={`${meet.id}-${shownDay}-n`} /></div>
            <div className="tile-sub">de l’ESN</div>
          </div>
          <div className="tile">
            <div className="tile-label">Courses</div>
            <div className="tile-value"><Roll text={String(r.swum)} id={`${meet.id}-${shownDay}-c`} /></div>
            <div className="tile-sub">{r.total > r.swum ? `sur ${r.total} au programme` : 'nagées'}</div>
          </div>
          <div className="tile">
            <div className="tile-label">Records perso</div>
            <div className="tile-value gold"><Roll text={String(r.pbs)} id={`${meet.id}-${shownDay}-pb`} /></div>
            <div className="tile-sub">
              {r.pbs ? `${plural(r.pbSwimmers, 'nageur')} sur ${r.swimmers.length}${r.gain > 0 ? ` · −${formatTime(r.gain)}` : ''}` : 'pas encore'}
            </div>
          </div>
          <div className="tile">
            <div className="tile-label">Podiums</div>
            <div className="tile-value"><Roll text={String(r.podiums)} id={`${meet.id}-${shownDay}-p`} /></div>
            <div className="tile-sub">{r.finals.length ? `${plural(r.finals.length, 'finale')} · sans relais` : 'places 1 à 3 · sans relais'}</div>
          </div>
        </div>
      )}

      {(r.records.length > 0 || quals.length > 0) && (
        <div className="club-record-lines recap-lines">
          {r.records.map(({ swim, swimmer, band }) => (
            <span key={`r${swim.id}`} className="club-record-line">
              <Icon name="trophy" aria-hidden="true" />
              <span>
                <b>Record du club {band}</b> · {fullName(swimmer)} · {eventLabel(swim.distance, swim.stroke)} {courseLabel(swim.course)} en{' '}
                <b className="tnum">{formatTime(swim.timeCs)}</b>
              </span>
            </span>
          ))}
          {quals.map((q) => (
            <span key={`q${q.swim.id}${q.championship.id}`} className="club-record-line">
              <Icon name="target" aria-hidden="true" />
              <span>
                <b>Temps limite{q.label === 'Limite' ? '' : ` ${q.label}`}</b> · {fullName(q.swimmer)} · {eventLabel(q.swim.distance, q.swim.stroke)} en{' '}
                <b className="tnum">{formatTime(q.swim.timeCs)}</b> · {championshipShort(q.championship)}
              </span>
            </span>
          ))}
        </div>
      )}

      {/* Podiums et finales : un bloc par nageur, ses médailles puis ses autres finales */}
      {r.board.length > 0 && (
        <div className="recap-board">
          <div className="recap-board-title">
            {r.board.some((b) => b.medals.length) ? (r.finals.length ? 'Podiums et finales' : 'Podiums') : 'Finales'}
          </div>
          <DeskColumns
            items={r.board}
            weight={(b) => b.medals.length + (b.finals.length ? 1.5 : 0) + 1.5}
            render={({ swimmer, medals, finals }) => {
            const tally = [1, 2, 3].map((p) => medals.filter((m) => m.place === p).length);
            const recordIds = new Set(r.records.map((x) => x.swim.id));
            return (
              <button key={swimmer.id} className="recap-board-row" onClick={() => onJump?.(swimmer.id)}>
                <div className="recap-board-head">
                  <Avatar swimmer={swimmer} size={28} />
                  <b className="grow">{fullName(swimmer)}</b>
                  {medals.length > 0 && (
                    <span className="recap-tally" aria-label={`${tally[0]} or, ${tally[1]} argent, ${tally[2]} bronze`}>
                      {tally.map((n, i) =>
                        n ? (
                          <span key={i} className="recap-tally-item">
                            {MEDAL[i + 1]}
                            <b className="tnum">{n}</b>
                          </span>
                        ) : null,
                      )}
                    </span>
                  )}
                </div>
                {medals.map((m) => (
                  <div key={m.id} className="recap-medal">
                    <span className="recap-medal-icon" aria-hidden="true">
                      {MEDAL[m.place]}
                    </span>
                    <span className="grow">
                      {eventLabel(m.distance, m.stroke)}
                      {/* Compétition avec finales : une épreuve sans séries est une finale directe */}
                      {m.round === 'TIM' && r.finals.length > 0 ? <span className="muted"> · finale directe</span> : null}
                      {recordIds.has(m.id) && <span className="recap-record"> · record du club</span>}
                      {pbLine(m.id, m.timeCs)}
                    </span>
                    <b className="tnum">{formatTime(m.timeCs)}</b>
                  </div>
                ))}
                {finals.length > 0 && (
                  <div className="recap-finals">
                    {medals.length ? 'Autres finales' : finals.length > 1 ? 'Finales' : 'Finale'} :{' '}
                    {finals.map((f, i) => (
                      <Fragment key={f.id}>
                        {i > 0 ? ' · ' : ''}
                        <span className="nowrap">
                          {f.place ? `${placeText(f.place)} ` : ''}
                          {eventLabel(f.distance, f.stroke)} <span className="tnum">{formatTime(f.timeCs)}</span>
                          {pbFlags.get(f.id)?.isPB && <span className="good tnum"> PB {formatDelta(pbFlags.get(f.id)!.deltaCs!)}</span>}
                        </span>
                      </Fragment>
                    ))}
                  </div>
                )}
              </button>
            );
            }}
          />
        </div>
      )}

    </Section>
  );
}

/** Courses des nageurs suivis, regroupées en haut de la compétition (y compris s'ils nagent sous un autre club). */
export function FollowedMeetResults({ meet, onJump }: { meet: Meet; onJump?: (swimmerId: string) => void }) {
  const data = useData();
  const pbFlags = usePbFlags();
  const followed = useMemo(
    () => data.swimmers.filter((w) => w.relation === 'child' || w.favorite),
    [data.swimmers],
  );
  const followedIds = useMemo(() => new Set(followed.map((w) => w.id)), [followed]);
  const bySwimmer = useMemo(() => {
    const groups = new Map<string, Swim[]>();
    for (const swim of data.swims) {
      if (swim.meetId !== meet.id || swim.context !== 'competition' || !followedIds.has(swim.swimmerId)) continue;
      groups.set(swim.swimmerId, [...(groups.get(swim.swimmerId) ?? []), swim]);
    }
    for (const swims of groups.values())
      swims.sort((a, b) => a.date.localeCompare(b.date) || (a.eventNo ?? 999) - (b.eventNo ?? 999) || (a.heat ?? 999) - (b.heat ?? 999));
    return followed.flatMap((swimmer) => {
      const swims = groups.get(swimmer.id);
      return swims?.length ? [{ swimmer, swims }] : [];
    });
  }, [data.swims, followed, followedIds, meet.id]);

  if (!bySwimmer.length) return null;
  const round = (swim: Swim) => (swim.round === 'TIM' ? '' : ` · ${swim.round === 'HEAT' ? 'Séries' : swim.round === 'SEMI' ? 'Demi-finale' : 'Finale'}`);
  const status: Record<Swim['status'], string> = { OK: '', DSQ: 'DSQ · motif non disponible', DNS: 'Forfait', DNF: 'Abandon' };

  return (
    <Section title={`Mes nageurs suivis · ${bySwimmer.length} nageur${bySwimmer.length > 1 ? 's' : ''}`} id="meet-followed">
      <div className="followed-meet-list">
        {bySwimmer.map(({ swimmer, swims }) => (
          <div className="followed-meet-person" key={swimmer.id}>
            <button
              type="button"
              className="followed-meet-name"
              onClick={() => (onJump ? onJump(swimmer.id) : navigate(`/swimmer/${swimmer.id}`))}
              title="Voir ses courses"
            >
              <Avatar swimmer={swimmer} size={30} />
              <b>{fullName(swimmer)}</b>
              <span>{swims.length} course{swims.length > 1 ? 's' : ''}</span>
              <Icon name="chevronRight" aria-hidden="true" />
            </button>
            <div className="followed-meet-swims">
              {swims.map((swim) => {
                const done = swim.timeCs != null || swim.status !== 'OK';
                const pb = pbFlags.get(swim.id);
                const reason = swim.status === 'DSQ' ? disqualificationReason(swim.notes) : undefined;
                const result = done
                  ? swim.status !== 'OK'
                    ? swim.status === 'DSQ' && reason ? `DSQ · ${reason}` : status[swim.status]
                    : [formatTime(swim.timeCs!), swim.place ? <PlaceLabel key="place" place={swim.place} round={swim.round} /> : null]
                        .filter(Boolean)
                        .reduce<ReactNode[]>((parts, item, i) => (i ? [...parts, ' · ', item] : [item]), [])
                  : null;
                // Course à venir : jour, série et ligne sous l'épreuve ; heure estimée et temps d'engagement à droite
                // (tout sur la ligne de droite écrasait le nom de l'épreuve sur téléphone)
                const sub = [
                  meet.startDate !== (meet.endDate ?? meet.startDate) ? capitalize(formatLongDay(swim.date)) : null,
                  !done && swim.heat ? `Série${NB}${swim.heat}` : null,
                  !done && swim.lane != null ? `ligne${NB}${swim.lane}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <button type="button" className="followed-meet-swim" key={swim.id} onClick={() => navigate(`/swim/${swim.id}`)}>
                    <span className="followed-meet-event">
                      {swim.eventNo != null ? `Ép. ${swim.eventNo} · ` : ''}{eventLabel(swim.distance, swim.stroke)}{round(swim)}
                      {sub ? <small>{sub}</small> : null}
                    </span>
                    {done ? (
                      <span className={`followed-meet-result${reason ? ' has-dsq-reason' : ''}`} title={reason ? `Motif de disqualification : ${reason}` : undefined}>
                        <span>{result}</span>
                        {pb?.isPB && (
                          <span className="followed-meet-gain">
                            <span className="badge pb">PB</span>
                            {pb.deltaCs != null && <span className="followed-meet-delta">−{formatTime(Math.abs(pb.deltaCs))}</span>}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="followed-meet-result upcoming">
                        <b>{swim.startTime ? `≈${NB}${swim.startTime}` : 'À venir'}</b>
                        {swim.entryCs ? <small>engagé en {formatTime(swim.entryCs)}</small> : null}
                      </span>
                    )}
                    <Icon name="chevronRight" className="chev" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="section-foot">Résultats, temps d’engagement et séries réunis ici pour tes nageurs suivis, qu’ils nagent pour l’ESN ou un autre club.</div>
    </Section>
  );
}

/**
 * Nageurs de l'ESN à cette compétition : une ligne par nageur (courses nagées, meilleure place ou médailles, records
 * perso), sur toute la compétition ; un toucher mène à ses courses, plus bas sur la page.
 */
export function ClubMeetSwimmers({ meet, onJump }: { meet: Meet; onJump?: (swimmerId: string) => void }) {
  const data = useData();
  const pbFlags = usePbFlags();
  const r = meetRecapOf(meet.id, data.swims, data.swimmers, pbFlags, undefined, data.officialRecords);
  /** Médailles d'un nageur en emojis, de l'or au bronze (« 🥇🥇🥈🥉 »). */
  const medalsOf = (id: string) =>
    (r.board.find((b) => b.swimmer.id === id)?.medals ?? [])
      .map((m) => MEDAL[m.place])
      .join('');
  if (r.swimmers.length < 2) return null;
  return (
    <Section title="Nageurs de cette compétition" id="meet-club-swimmers">
      <div className="list desk-rows">
        {r.swimmers.map((s) => (
          <button key={s.swimmer.id} className="row" onClick={() => onJump?.(s.swimmer.id)}>
            <Avatar swimmer={s.swimmer} size={36} />
            <div className="row-body">
              <div className="row-title">{fullName(s.swimmer)}</div>
              <div className="row-sub">
                {s.swum === 0
                  ? s.total
                    ? `${plural(s.total, 'course')} au programme`
                    : 'Forfait'
                  : [`${s.swum}${s.total > s.swum ? ` sur ${s.total}` : ''} ${s.swum > 1 || s.total > 1 ? 'courses' : 'course'}`, s.dsq ? `${s.dsq} disq.` : null]
                      .filter(Boolean)
                      .join(' · ')}
              </div>
              {(s.best?.place || s.finals > 0) && (
                <div className="row-sub">
                  {[
                    // Médaillé : ses médailles (détail dans « L’ESN à cette compétition », en haut) ; sinon sa meilleure place
                    s.podiums
                      ? medalsOf(s.swimmer.id)
                      : s.best?.place
                        ? `${s.best.round === 'HEAT' || s.best.round === 'SEMI' ? 'Meilleur classement des séries' : 'Meilleure place'} : ${placeText(s.best.place)} (${eventLabel(s.best.distance, s.best.stroke)})`
                        : null,
                    s.finals ? plural(s.finals, 'finale') : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </div>
            <div className="row-end">
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                {s.pbs > 0 ? (
                  <span className="badge pb">{s.pbs} PB</span>
                ) : (
                  <span className="small muted">{s.swum ? 'Pas de PB' : s.total ? 'À venir' : ''}</span>
                )}
                {s.gain > 0 && <span className="small good tnum">−{formatTime(s.gain)}</span>}
              </div>
              <Icon name="chevronRight" className="chev" />
            </div>
          </button>
        ))}
      </div>
    </Section>
  );
}
