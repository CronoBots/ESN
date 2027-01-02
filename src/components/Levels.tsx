import { useMemo } from 'react';
import type { Course, Swim, Swimmer } from '../store/types';
import { gridLabel, levelStatus, relativeGap, LEVELS, officialLevelBests, previousLevelBests, type Level, type LevelStatus } from '../lib/levels';
import { FFBN_GRID_URL } from '../lib/ffbnGrid';
import { courseLabel, eventLabel } from '../lib/events';
import { formatTime } from '../lib/time';
import { todayISO } from '../lib/dates';
import { navigate } from '../router';
import { Section, StrokeTag } from './ui';
import { Icon } from './Icon';

/** Année des niveaux : celle d'aujourd'hui (âge atteint dans l'année). */
export const levelYear = () => Number(todayISO().slice(0, 4));

/** « 0.85 s » sous la minute, « 1:02.40 » au-delà. */
export function gapLabel(cs: number): string {
  return cs < 6000 ? `${(cs / 100).toFixed(2)} s` : formatTime(cs);
}

/** `year` : niveau d'une année passée, toujours affiché avec elle. */
export function LevelChip({ level, year }: { level: Level; year?: number }) {
  return <span className={`lvl-chip lvl-${level.toLowerCase()}`}>{year ? `${level}\u00a0${year}` : level}</span>;
}

/** Fiche d'une épreuve : les niveaux FFBN de l'âge du nageur, atteints ou à atteindre. */
export function LevelLadder({ status, course, previousCs }: { status: LevelStatus; course: Course; previousCs?: number | null }) {
  return (
    <Section
      title="Niveaux FFBN"
      action={
        <span className="muted lvl-who">
          {status.gender === 'F' ? 'Filles' : 'Garçons'}&nbsp;· {status.age >= 19 ? '19 ans et plus' : `${status.age} ans`} en {status.year}
        </span>
      }
    >
      <div className="list">
        {status.levels.map((l) => {
          const isNext = status.next?.level === l.level;
          return (
            <div key={l.level} className={`row lvl-row${isNext ? ' next' : ''}`}>
              <span className={`lvl-mark lvl-${l.level.toLowerCase()}${l.reached ? ' on' : ''}`} aria-hidden="true">
                {l.reached && <Icon name="check" />}
              </span>
              <div className="row-body">
                <div className="row-title">{l.level}</div>
                <div className="row-sub">
                  {l.reached
                    ? 'Atteint'
                    : l.before
                      ? `Déjà nagé plus vite en ${status.year - 1}, à refaire en ${status.year}`
                      : l.gapCs != null
                        ? `Encore ${gapLabel(l.gapCs)} à gagner${previousCs != null ? ` sur ${status.year - 1}` : ''}`
                        : `Pas encore de temps en ${status.year}`}
                </div>
              </div>
              <span className="row-value tnum">{formatTime(l.cs)}</span>
            </div>
          );
        })}
      </div>
      <div className="section-foot">
        Temps de référence de la fédération francophone (grille 2026-2028) des {gridLabel(status.gender, status.age)} en {status.year}, comparés au meilleur temps de {status.year} en compétition{previousCs != null ? ` (pas encore nagé : ${formatTime(previousCs)} en ${status.year - 1} sert de point de départ)` : ''},
        bassin de {courseLabel(course)}.{course === 'SCM' && status.age >= 13 ? ' Le niveau Requin se nage en bassin de 50 m.' : ''}{' '}
        <a href={FFBN_GRID_URL} target="_blank" rel="noreferrer">
          Voir la grille
        </a>
      </div>
    </Section>
  );
}

interface LevelGoal {
  course: Course;
  distance: number;
  stroke: Swim['stroke'];
  bestCs: number;
  /** Année du temps : la précédente tant que l'épreuve n'est pas nagée cette année. */
  bestYear: number;
  status: LevelStatus;
}

/** Niveaux d'un nageur sur toutes ses épreuves (meilleur temps de chaque bassin). */
export function useLevelGoals(swimmer: Swimmer | undefined, swims: Swim[]) {
  const year = levelYear();
  return useMemo(() => {
    const all: LevelGoal[] = [];
    if (swimmer) {
      for (const best of officialLevelBests(swims, swimmer.id, year).values()) {
        const status = levelStatus(swimmer, best.course, best.distance, best.stroke, year, best.timeCs);
        if (status) all.push({ course: best.course, distance: best.distance, stroke: best.stroke, bestCs: best.timeCs!, bestYear: year, status });
      }
      for (const best of previousLevelBests(swims, swimmer.id, year).values()) {
        const status = levelStatus(swimmer, best.course, best.distance, best.stroke, year, null, best.timeCs);
        if (status) all.push({ course: best.course, distance: best.distance, stroke: best.stroke, bestCs: best.timeCs!, bestYear: year - 1, status });
      }
    }
    // Les plus proches d'abord (écart relatif au temps à réaliser)
    const next = all.filter((g) => g.status.next).sort((a, b) => relativeGap(a.status)! - relativeGap(b.status)!);
    const count = (list: (Level | undefined)[]) => Object.fromEntries(LEVELS.map((l) => [l, list.filter((x) => x === l).length])) as Record<Level, number>;
    const reached = count(all.map((g) => g.status.reached));
    // Niveaux de l'année précédente, avec sa grille et l'âge d'alors
    const reachedBefore = count(
      swimmer
        ? [...officialLevelBests(swims, swimmer.id, year - 1).values()].map((b) => levelStatus(swimmer, b.course, b.distance, b.stroke, year - 1, b.timeCs)?.reached)
        : [],
    );
    return { next, reached, reachedBefore, year };
  }, [swimmer, swims, year]);
}

/** Fiche : le prochain niveau de chaque épreuve, les plus proches d'abord. */
export function LevelGoals({ swimmer, swims }: { swimmer: Swimmer; swims: Swim[] }) {
  const { next } = useLevelGoals(swimmer, swims);
  if (!next.length) return null;
  return (
    <Section
      title="Prochains niveaux"
      action={
        <button className="section-link" onClick={() => navigate('/levels')}>
          Tous les niveaux
        </button>
      }
    >
      <div className="list">
        {next.map((g) => (
          <button
            key={`${g.course}-${g.distance}-${g.stroke}`}
            className="row"
            onClick={() => navigate(`/event/${swimmer.id}/${g.course}/${g.distance}/${g.stroke}`)}
          >
            <StrokeTag stroke={g.stroke} distance={g.distance} />
            <div className="row-body">
              <div className="row-title">
                {eventLabel(g.distance, g.stroke)}&nbsp;· {courseLabel(g.course)}
              </div>
              <div className="row-sub">
                <LevelChip level={g.status.next!.level} /> {formatTime(g.status.next!.cs)}&nbsp;· {formatTime(g.bestCs)} en&nbsp;{g.bestYear}
              </div>
            </div>
            <div className="row-end">
              <div style={{ textAlign: 'right' }}>
                <div className="time-big tnum">{gapLabel(g.status.next!.gapCs!)}</div>
                <div className="small muted">à gagner</div>
              </div>
              <Icon name="chevronRight" className="chev" />
            </div>
          </button>
        ))}
      </div>
      <div className="section-foot">
        Niveaux de la fédération francophone (Mistral, Trident, Requin) : grille des {gridLabel(next[0].status.gender, next[0].status.age)} en {next[0].status.year}.{next.some((g) => g.bestYear < g.status.year) ? ` Épreuve pas encore nagée en ${next[0].status.year} : écart avec le meilleur temps de ${next[0].status.year - 1}.` : ''}
      </div>
    </Section>
  );
}
