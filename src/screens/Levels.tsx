import { useMemo, useState } from 'react';
import { useData } from '../store/store';
import { swimsOf, useSelectedSwimmer } from '../store/hooks';
import { Empty, NavBar, Section, Segmented } from '../components/ui';
import { Icon } from '../components/Icon';
import { LevelChip, gapLabel, levelYear, useLevelGoals } from '../components/Levels';
import { gridLabel, levelStatus, LEVELS, officialLevelBests, previousLevelBests, type Level, type LevelStatus } from '../lib/levels';
import { FFBN_GRID_URL } from '../lib/ffbnGrid';
import { COURSES, STROKES, distancesFor, eventLabel, fullEventKey } from '../lib/events';
import { formatTime } from '../lib/time';
import { navigate } from '../router';
import type { Course, Stroke } from '../store/types';
import { SwimmerChips } from '../components/SwimmerChips';
import { byPointer, useWide } from '../components/Desk';

interface Row {
  distance: number;
  stroke: Stroke;
  /** Meilleur temps de l'année ; absent : épreuve pas encore nagée, temps à viser seulement. */
  bestCs?: number;
  /** Pas encore nagée cette année : meilleur temps de l'année précédente. */
  previousCs?: number;
  status: LevelStatus;
}

/** Case d'un niveau : atteint (coche), prochain (temps à gagner), plus loin (temps à viser), ou pas de temps pour cet âge. */
function LevelCell({ status, level }: { status: LevelStatus; level: Level }) {
  const l = status.levels.find((x) => x.level === level);
  if (!l) {
    return (
      <span className="lv-cell none" aria-label={`${level} : pas de temps de référence à cet âge`}>
        –
      </span>
    );
  }
  if (l.reached) {
    return (
      <span className={`lv-cell done lvl-${level.toLowerCase()}`} aria-label={`${level} atteint (${formatTime(l.cs)})`}>
        <Icon name="check" />
      </span>
    );
  }
  if (l.before) {
    return (
      <span className="lv-cell later before" aria-label={`${level} : ${formatTime(l.cs)}, déjà nagé plus vite en ${status.year - 1}, à refaire en ${status.year}`}>
        <b>{formatTime(l.cs)}</b>
        <small>fait en {status.year - 1}</small>
      </span>
    );
  }
  if (status.next?.level === level && l.gapCs != null) {
    return (
      <span className={`lv-cell next lvl-${level.toLowerCase()}`} aria-label={`${level} : encore ${gapLabel(l.gapCs)} à gagner (${formatTime(l.cs)})`}>
        <b>−{gapLabel(l.gapCs).replace(' s', '')}</b>
        <small>{formatTime(l.cs)}</small>
      </span>
    );
  }
  return (
    <span className={`lv-cell later${status.levels[0].gapCs == null && !status.levels[0].before && !status.reached ? ' aim' : ''}`} aria-label={`${level} : ${formatTime(l.cs)} à réaliser`}>
      {formatTime(l.cs)}
    </span>
  );
}

/**
 * Niveaux FFBN d'un nageur : une ligne par épreuve de la grille à son âge (nagée ou non : les temps à viser sont
 * toujours affichés), une colonne par niveau (Mistral, Trident, Requin).
 */
export function LevelsScreen() {
  const data = useData();
  const swimmer = useSelectedSwimmer();
  const mine = swimsOf(data.swims, swimmer?.id);
  const { reached, reachedBefore } = useLevelGoals(swimmer, mine);
  const year = levelYear();

  const rowsBy = useMemo(() => {
    const out: Record<Course, Row[]> = { SCM: [], LCM: [] };
    if (!swimmer) return out;
    const bests = officialLevelBests(mine, swimmer.id, year);
    const before = previousLevelBests(mine, swimmer.id, year);
    for (const c of COURSES)
      for (const st of STROKES)
        for (const d of distancesFor(st.id, c.id)) {
          const best = bests.get(fullEventKey(c.id, d, st.id));
          const previousCs = before.get(fullEventKey(c.id, d, st.id))?.timeCs ?? undefined;
          const status = levelStatus(swimmer, c.id, d, st.id, year, best?.timeCs, previousCs);
          if (status) out[c.id].push({ distance: d, stroke: st.id, bestCs: best?.timeCs ?? undefined, previousCs, status });
        }
    return out;
  }, [mine, swimmer, year]);

  /** Épreuves nagées cette année dans un bassin. */
  const swum = (c: Course) => rowsBy[c].filter((r) => r.bestCs != null).length;
  const [course, setCourse] = useState<Course>(() => {
    const known = (c: Course) => rowsBy[c].filter((r) => r.bestCs != null || r.previousCs != null).length;
    return known('SCM') >= known('LCM') ? 'SCM' : 'LCM';
  });
  const wide = useWide();
  if (!swimmer) return <Empty level={2} icon="person" title="Aucun nageur suivi" />;

  const age = rowsBy[course][0]?.status.age ?? rowsBy.SCM[0]?.status.age ?? rowsBy.LCM[0]?.status.age;

  // Tableau d'un bassin : une ligne par épreuve, une colonne par niveau qui a un temps de référence
  const poolTable = (c: Course) => {
    const rows = rowsBy[c];
    const columns = LEVELS.filter((l) => rows.some((r) => r.status.levels.some((x) => x.level === l)));
    // Pourquoi la colonne Requin manque : bassin de 25 m, ou moins de 13 ans
    const requinNote =
      rows.length && !columns.includes('Requin')
        ? c === 'SCM'
          ? 'Le niveau Requin se nage seulement en bassin de 50 m.'
          : age != null && age < 13 && swimmer.birthYear
            ? `Le niveau Requin commence à 13 ans : ${swimmer.firstName} pourra le viser en ${swimmer.birthYear + 13}.`
            : null
        : null;
    return (
      <>
        {requinNote && (
          <p className="lv-note">
            <LevelChip level="Requin" /> {requinNote}
          </p>
        )}
        {rows.length === 0 ? (
          <div className="card" style={{ marginTop: 14 }}>
            <Empty level={2} icon="trophy" title="Pas de temps de référence" text={`La grille de la fédération n’a pas de temps à cet âge en bassin de ${c === 'SCM' ? '25' : '50'} m.`} />
          </div>
        ) : (
          <Section>
            <div className="lv-table" style={{ ['--lv-cols' as string]: columns.length }}>
              <div className="lv-head" aria-hidden="true">
                <span>Épreuve</span>
                {columns.map((l) => (
                  <span key={l}>
                    <LevelChip level={l} />
                  </span>
                ))}
              </div>
              {rows.map((r) => (
                <button key={`${r.distance}-${r.stroke}`} className="lv-row" onClick={() => navigate(`/event/${swimmer.id}/${c}/${r.distance}/${r.stroke}`)}>
                  <span className="lv-event">
                    <span className="lv-name">{eventLabel(r.distance, r.stroke)}</span>
                    <span className="lv-best">{r.bestCs != null ? `${formatTime(r.bestCs)} en ${year}` : r.previousCs != null ? `${formatTime(r.previousCs)} en ${year - 1}` : `pas encore nagé en ${year}`}</span>
                  </span>
                  {columns.map((l) => (
                    <LevelCell key={l} status={r.status} level={l} />
                  ))}
                </button>
              ))}
            </div>
          </Section>
        )}
      </>
    );
  };
  // Ordinateur : les deux bassins côte à côte quand chacun a des épreuves (plus de bouton pour passer de l'un à l'autre)
  const bothPools = wide && rowsBy.SCM.length > 0 && rowsBy.LCM.length > 0;

  const beforeText = LEVELS.filter((l) => reachedBefore[l]).map((l) => `${reachedBefore[l]}\u00a0${l}`).join(' · ');
  const summary = (
    <>
    <div className="lv-summary" role="list" aria-label="Épreuves par plus haut niveau atteint">
      {LEVELS.map((l) => {
        // Requin : seulement dès 13 ans ; avant, pas de « 0 » décourageant
        const later = l === 'Requin' && age != null && age < 13;
        return (
          <div key={l} className={`lv-tile lvl-${l.toLowerCase()}${reached[l] ? ' on' : ''}`} role="listitem">
            <span className="lv-tile-n">{later ? '–' : reached[l]}</span>
            <span className="lv-tile-l">{l}</span>
            <span className="lv-tile-s">{later ? 'dès 13 ans' : `épreuve${reached[l] > 1 ? 's' : ''}`}</span>
          </div>
        );
      })}
    </div>
    {beforeText && (
      <p className="lv-note">
        En {year - 1} : {beforeText}. Les niveaux se refont chaque année, avec les temps du nouvel âge.
      </p>
    )}
    </>
  );
  const poolSwitch = (
    <div style={{ marginTop: 14 }}>
      <Segmented
        value={course}
        onChange={setCourse}
        ariaLabel="Bassin"
        options={COURSES.map((c) => ({ id: c.id, label: `Bassin ${c.label} · ${swum(c.id)}` }))}
      />
    </div>
  );
  const legend = (
    <>
      <div className="lv-legend">
        <span>
          <span className="lv-cell done lvl-trident" aria-hidden="true">
            <Icon name="check" />
          </span>
          atteint
        </span>
        <span>
          <b>−2.35</b> à gagner pour le prochain niveau
        </span>
        <span className="muted">2:33.66 temps à viser</span>
      </div>
      <div className="section-foot">
        Temps de référence de la fédération francophone (grille 2026-2028) des {age != null ? gridLabel(swimmer.gender, age) : swimmer.gender === 'F' ? 'filles' : 'garçons'} en {year}, comparés au meilleur temps de {year} en compétition, ou à celui de {year - 1} tant que l’épreuve n’a pas été nagée. Requin : bassin de 50&nbsp;m, dès 13 ans. {byPointer('Cliquez sur', 'Touchez')} une épreuve pour sa courbe.{' '}
        <a href={FFBN_GRID_URL} target="_blank" rel="noreferrer">
          Voir la grille
        </a>
      </div>
    </>
  );

  return (
    <>
      <NavBar
        title="Niveaux FFBN"
        subtitle={age ? `${swimmer.firstName} · ${swimmer.gender === 'F' ? 'filles' : 'garçons'}, ${age >= 19 ? '19 ans et plus' : `${age} ans`} en ${year}` : swimmer.firstName}
        back="/nageur"
        wide={wide}
      />
      <div className={`page${wide ? ' wide' : ''}`}>
        <SwimmerChips swimmer={swimmer} />
        {bothPools ? (
          // Ordinateur, deux bassins : les deux tableaux côte à côte
          <>
            {summary}
            <div className="desk-cols lv-pools">
              {COURSES.map((c) => (
                <div key={c.id} className="desk-col">
                  <h2 className="section-title lv-pool-title">
                    Bassin {c.label} · {swum(c.id)} épreuve{swum(c.id) > 1 ? 's' : ''} nagée{swum(c.id) > 1 ? 's' : ''}
                  </h2>
                  {poolTable(c.id)}
                </div>
              ))}
            </div>
            {legend}
          </>
        ) : wide ? (
          // Ordinateur, un bassin : résumé et légende à gauche, le tableau à droite
          <div className="desk-split lead">
            <aside className="desk-side sticky" aria-label="Résumé">
              {summary}
              {poolSwitch}
              {legend}
            </aside>
            <div className="desk-main">{poolTable(course)}</div>
          </div>
        ) : (
          <>
            {summary}
            {poolSwitch}
            {poolTable(course)}
            {legend}
          </>
        )}
      </div>
    </>
  );
}
