import { useMemo, useState } from 'react';
import { useData } from '../store/store';
import { swimsOf, useSelectedSwimmer } from '../store/hooks';
import { Empty, NavBar, Section, Segmented } from '../components/ui';
import { Icon } from '../components/Icon';
import { LevelChip, gapLabel, levelYear, useLevelGoals } from '../components/Levels';
import { gridLabel, levelStatus, LEVELS, type Level, type LevelStatus } from '../lib/levels';
import { FFBN_GRID_URL } from '../lib/ffbnGrid';
import { personalBests } from '../lib/stats';
import { COURSES, STROKES, distancesFor, eventLabel, fullEventKey } from '../lib/events';
import { formatTime } from '../lib/time';
import { navigate } from '../router';
import type { Course, Stroke } from '../store/types';
import { SwimmerChips } from '../components/SwimmerChips';
import { byPointer, useWide } from '../components/Desk';

interface Row {
  distance: number;
  stroke: Stroke;
  bestCs: number;
  status: LevelStatus;
}

/** Case d'un niveau : atteint (coche), prochain (temps à gagner), plus loin (temps à viser), ou pas de temps pour cet âge. */
function LevelCell({ status, level }: { status: LevelStatus; level: Level }) {
  const l = status.levels.find((x) => x.level === level);
  if (!l) {
    return (
      <span className="lv-cell none" aria-label={`${level} : pas de temps de référence à cet âge`}>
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
  if (status.next?.level === level) {
    return (
      <span className={`lv-cell next lvl-${level.toLowerCase()}`} aria-label={`${level} : encore ${gapLabel(l.gapCs!)} à gagner (${formatTime(l.cs)})`}>
        <b>−{gapLabel(l.gapCs!).replace(' s', '')}</b>
        <small>{formatTime(l.cs)}</small>
      </span>
    );
  }
  return (
    <span className="lv-cell later" aria-label={`${level} : ${formatTime(l.cs)} à réaliser`}>
      {formatTime(l.cs)}
    </span>
  );
}

/**
 * Niveaux FFBN d'un nageur sur toutes ses épreuves : une ligne par épreuve
 * nagée, une colonne par niveau (Mistral, Trident, Requin).
 */
export function LevelsScreen() {
  const data = useData();
  const swimmer = useSelectedSwimmer();
  // Les écussons FFBN sont évalués exclusivement sur les résultats de compétition.\n  const include = false;
  const mine = swimsOf(data.swims, swimmer?.id);
  const { reached } = useLevelGoals(swimmer, mine, include);
  const year = levelYear();

  const rowsBy = useMemo(() => {
    const out: Record<Course, Row[]> = { SCM: [], LCM: [] };
    if (!swimmer) return out;
    const bests = personalBests(mine, swimmer.id, include);
    for (const c of COURSES)
      for (const st of STROKES)
        for (const d of distancesFor(st.id, c.id)) {
          const best = bests.get(fullEventKey(c.id, d, st.id));
          if (!best?.timeCs) continue;
          const status = levelStatus(swimmer, c.id, d, st.id, year, best.timeCs);
          if (status) out[c.id].push({ distance: d, stroke: st.id, bestCs: best.timeCs, status });
        }
    return out;
  }, [mine, swimmer, include, year]);

  const [course, setCourse] = useState<Course>(() => (rowsBy.SCM.length >= rowsBy.LCM.length ? 'SCM' : 'LCM'));
  const wide = useWide();
  if (!swimmer) return <Empty icon="person" title="Aucun nageur suivi" />;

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
            ? `Le niveau Requin commence à 13 ans : ${swimmer.firstName} pourra le viser en ${swimmer.birthYear + 13}.`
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
            <Empty icon="trophy" title="Pas encore d’épreuve" text={`Aucune épreuve avec un temps de référence en bassin de ${c === 'SCM' ? '25' : '50'} m.`} />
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
                    <span className="lv-best">record {formatTime(r.bestCs)}</span>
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

  const summary = (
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
  );
  const poolSwitch = (
    <div style={{ marginTop: 14 }}>
      <Segmented
        value={course}
        onChange={setCourse}
        ariaLabel="Bassin"
        options={COURSES.map((c) => ({ id: c.id, label: `Bassin ${c.label} · ${rowsBy[c.id].length}` }))}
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
        <span className="muted">2:33.66 temps à viser ensuite</span>
      </div>
      <div className="section-foot">
        Temps de référence de la fédération francophone (grille 2026-2028) des {age != null ? gridLabel(swimmer.gender, age) : swimmer.gender === 'F' ? 'filles' : 'garçons'} en {year}, comparés au record de chaque
        épreuve. Requin : bassin de 50&nbsp;m, dès 13 ans. {byPointer('Cliquez sur', 'Touchez')} une épreuve pour sa courbe.{' '}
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
        back="/"
        wide={wide}
      />
      <main className={`page${wide ? ' wide' : ''}`}>
        <SwimmerChips swimmer={swimmer} />
        {bothPools ? (
          // Ordinateur, deux bassins : les deux tableaux côte à côte
          <>
            {summary}
            <div className="desk-cols lv-pools">
              {COURSES.map((c) => (
                <div key={c.id} className="desk-col">
                  <h2 className="section-title lv-pool-title">
                    Bassin {c.label} · {rowsBy[c.id].length} épreuve{rowsBy[c.id].length > 1 ? 's' : ''}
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
      </main>
    </>
  );
}
