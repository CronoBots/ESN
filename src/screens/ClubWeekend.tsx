import { useMemo } from 'react';
import { compareFr } from '../lib/text';
import { useData } from '../store/store';
import { fullName, usePbFlags } from '../store/hooks';
import { Avatar, Empty, NavBar, Section, StrokeTag } from '../components/ui';
import { Icon } from '../components/Icon';
import { SwimRow } from '../components/SwimRow';
import { DeskColumns, useWide } from '../components/Desk';
import { navigate } from '../router';
import { lastClubWeekend, type ClubWeekend } from '../lib/clubWeekend';
import { addDays, formatRange, todayISO } from '../lib/dates';
import { courseLabel, eventLabel } from '../lib/events';
import { chronoCompare } from '../lib/stats';
import { formatTime, formatNumber } from '../lib/time';
import type { Swim, Swimmer } from '../store/types';

/** Dernier week-end de compétition des nageurs du club (null s'il n'y en a pas). */
export function useClubWeekend(): ClubWeekend | null {
  const data = useData();
  const pbFlags = usePbFlags();
  return useMemo(
    () => lastClubWeekend(data.swims, data.swimmers, data.meets, pbFlags, todayISO(), data.officialRecords),
    [data.swims, data.swimmers, data.meets, data.officialRecords, pbFlags],
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

function weekendTitle(w: ClubWeekend): string {
  // En cours ou à venir dans la semaine : « ce week-end » ; terminé depuis peu : « le week-end dernier »
  const today = todayISO();
  if (w.end >= today) return 'Le club ce week-end';
  return w.end >= addDays(today, -6) ? 'Le club le week-end dernier' : 'Dernière compétition du club';
}

function meetsLine(w: ClubWeekend): string {
  const names = w.meets.map((m) => m.name);
  const shown = names.length > 2 ? [...names.slice(0, 2), `${names.length - 2} autre${names.length > 3 ? 's' : ''}`] : names;
  return [shown.join('\u00a0· '), formatRange(w.start, w.end)].filter(Boolean).join('\u00a0· ');
}

function WeekendTiles({ w }: { w: ClubWeekend }) {
  return (
    <div className="tiles three weekend-tiles">
      <div className="tile">
        <div className="tile-label">Nageurs</div>
        <div className="tile-value">{w.swimmerIds.length}</div>
        <div className="tile-sub">{plural(w.swims.length, 'course')}</div>
      </div>
      <div className="tile">
        <div className="tile-label">Records perso</div>
        <div className="tile-value">{w.pbs}</div>
        <div className="tile-sub">{w.firsts ? `+ ${w.firsts} premier${w.firsts > 1 ? 's' : ''} temps` : 'battus'}</div>
      </div>
      {/* Podiums seulement quand toutes les places du week-end sont connues : sinon le total serait faux */}
      {w.swims.every((s) => s.place != null) ? (
        <div className="tile">
          <div className="tile-label">Podiums</div>
          <div className="tile-value">{w.podiums}</div>
          <div className="tile-sub">places 1 à 3</div>
        </div>
      ) : (
        <div className="tile">
          <div className="tile-label">Compétitions</div>
          <div className="tile-value">{w.meets.length}</div>
          <div className="tile-sub">{formatRange(w.start, w.end)}</div>
        </div>
      )}
    </div>
  );
}

/** Records du club battus : tous sur la page du week-end, les 3 premiers sur la carte (`max`). */
function RecordLines({ w, max }: { w: ClubWeekend; max?: number }) {
  if (!w.records.length) return null;
  const more = max != null ? w.records.length - max : 0;
  return (
    <div className="club-record-lines weekend-records">
      {w.records.slice(0, max).map(({ swim, swimmer }) => (
        <span key={swim.id} className="club-record-line">
          <Icon name="trophy" aria-hidden="true" />
          <span>
            <b>Record du club</b> · {fullName(swimmer)} · {eventLabel(swim.distance, swim.stroke)} {courseLabel(swim.course)} en{' '}
            <b className="tnum">{formatTime(swim.timeCs)}</b>
          </span>
        </span>
      ))}
      {more > 0 && (
        <span className="club-record-line club-record-more">
          + {more}
          {'\u00a0'}autre{more > 1 ? 's' : ''} record{more > 1 ? 's' : ''} du club
        </span>
      )}
    </div>
  );
}

/** Carte de l'accueil : le dernier week-end de compétition du club en un coup d'œil. */
export function ClubWeekendCard() {
  const w = useClubWeekend();
  if (!w) return null;
  return (
    <Section
      title={weekendTitle(w)}
      action={
        <button className="section-link" onClick={() => navigate('/club-weekend')}>
          Tout voir
        </button>
      }
    >
      <button className="card weekend-card" onClick={() => navigate('/club-weekend')}>
        <div className="weekend-meets">{meetsLine(w)}</div>
        <WeekendTiles w={w} />
        <RecordLines w={w} max={3} />
        {w.progress.length > 0 && (
          <>
            <div className="weekend-label">Plus belles progressions</div>
            <div className="weekend-progress">
              {w.progress.map(({ swim, swimmer, deltaCs, pct }) => (
                <span key={swim.id} className="weekend-progress-row">
                  <StrokeTag stroke={swim.stroke} distance={swim.distance} size={30} />
                  <span className="grow">
                    <b>{fullName(swimmer)}</b>
                    <span className="muted small"> · {eventLabel(swim.distance, swim.stroke)} {courseLabel(swim.course)}</span>
                  </span>
                  <span className="weekend-gain">
                    <span className="good tnum weekend-delta">−{formatTime(deltaCs)}</span>
                    <span className="muted small tnum">{formatNumber(pct, 1)} %</span>
                  </span>
                </span>
              ))}
            </div>
          </>
        )}
      </button>
    </Section>
  );
}

/** Écran « Résultats du club » : toutes les courses des nageurs de l'ESN du dernier week-end. */
export function ClubWeekendScreen() {
  const wide = useWide();
  const data = useData();
  const pbFlags = usePbFlags();
  const w = useClubWeekend();
  const meetsById = useMemo(() => new Map(data.meets.map((m) => [m.id, m])), [data.meets]);
  const bySwimmer = useMemo(() => {
    if (!w) return [];
    const swimmers = new Map(data.swimmers.map((s) => [s.id, s]));
    const groups = new Map<string, Swim[]>();
    for (const s of w.swims) {
      const g = groups.get(s.swimmerId);
      if (g) g.push(s);
      else groups.set(s.swimmerId, [s]);
    }
    return [...groups.entries()]
      .map(([id, swims]) => ({ swimmer: swimmers.get(id)!, swims: swims.sort(chronoCompare) }))
      .filter((g): g is { swimmer: Swimmer; swims: Swim[] } => !!g.swimmer)
      .sort((a, b) => compareFr(`${a.swimmer.lastName} ${a.swimmer.firstName}`, `${b.swimmer.lastName} ${b.swimmer.firstName}`));
  }, [w, data.swimmers]);

  if (!w) {
    return (
      <>
        <NavBar title="Résultats du club" back="/resultats" />
        <div className="page">
          <div className="card">
            <Empty icon="trophy" title="Pas encore de résultats" text="Les résultats des nageurs du club apparaissent ici après chaque compétition." />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <NavBar title="Résultats du club" subtitle={meetsLine(w)} back="/resultats" wide={wide} />
      <div className={`page${wide ? ' wide' : ''}`}>
        <WeekendTiles w={w} />
        <RecordLines w={w} />
        {/* Ordinateur : les nageurs sur deux colonnes */}
        <DeskColumns
          items={bySwimmer}
          weight={(g) => g.swims.length + 2}
          render={({ swimmer, swims }) => {
          const pbs = swims.filter((s) => pbFlags.get(s.id)?.isPB).length;
          const own = [...new Set(swims.map((s) => s.meetId))];
          const single = w.meets.length > 1 && own.length === 1 && own[0] ? meetsById.get(own[0]) : undefined;
          return (
            <Section
              key={swimmer.id}
              title={
                <button className="weekend-swimmer" onClick={() => navigate(`/swimmer/${swimmer.id}`)}>
                  <Avatar swimmer={swimmer} size={28} />
                  <span className="weekend-swimmer-name">
                    {fullName(swimmer)}
                    {/* Plusieurs compétitions ce week-end, une seule pour ce nageur : son nom une fois, ici */}
                    {single && <span className="weekend-swimmer-meet">{single.name}</span>}
                  </span>
                </button>
              }
              action={pbs ? <span className="badge pb">{pbs} PB</span> : undefined}
            >
              <div className="list swim-list">
                {swims.map((s) => (
                  <SwimRow key={s.id} swim={s} pb={pbFlags.get(s.id)} meet={s.meetId ? meetsById.get(s.meetId) : undefined} showMeet={w.meets.length > 1 && !single} />
                ))}
              </div>
            </Section>
          );
          }}
        />
        <div className="section-foot" style={{ marginTop: 18 }}>
          Résultats officiels publiés par les organisateurs, pour les nageurs actuels du club.
        </div>
      </div>
    </>
  );
}
