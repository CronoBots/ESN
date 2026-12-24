import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../store/store';
import { fullName, swimsOf, usePbFlags } from '../store/hooks';
import { Empty, NavBar, Section } from '../components/ui';
import { useWide } from '../components/Desk';
import { SwimRow } from '../components/SwimRow';
import { firstGroups, useProgressive } from '../components/progressive';
import { formatDate, seasonLabel, seasonOf } from '../lib/dates';
import { chronoCompare } from '../lib/stats';
import { STROKES, courseLabel } from '../lib/events';
import type { Course, Stroke, Swim } from '../store/types';
import { SwimmerFile } from '../components/SwimmerFile';
import { useRoute } from '../router';
import { countedMedalSwims, medalsStart, otherClubMedals, SHOW_MEDAL_COUNTS } from '../lib/medals';
import { clubChanges, type ClubChange } from '../lib/profile';
import { ClubChangeLine, changeStartingAt } from '../components/ClubChange';

export function SwimmerProfile({ id }: { id: string }) {
  const data = useData();
  const swimmer = data.swimmers.find((s) => s.id === id);
  if (!swimmer) {
    return (
      <>
        <NavBar title="Nageur" back large={false} />
        <div className="page">
          <Empty level={2} icon="person" title="Nageur introuvable" />
        </div>
      </>
    );
  }
  // La même fiche que sur l'accueil : un nageur s'affiche partout de la même façon
  return (
    <>
      <NavBar title={fullName(swimmer)} back large={false} wide />
      <div className="page wide">
        <SwimmerFile swimmer={swimmer} />
      </div>
    </>
  );
}

/* ======================================================================== */
/* Historique complet                                                         */
/* ======================================================================== */

export function SwimmerHistory({ id }: { id: string }) {
  const wide = useWide();
  const data = useData();
  const pbFlags = usePbFlags();
  const swimmer = data.swimmers.find((s) => s.id === id);
  const [stroke, setStroke] = useState<Stroke | 'ALL'>('ALL');
  const [course, setCourse] = useState<Course | 'ALL'>('ALL');
  // Filtre : records personnels ou courses médaillées (?filtre=medailles : chiffre clé « Médailles » de la fiche)
  const initial = useRoute().query.get('filtre');
  const [only, setOnly] = useState<'all' | 'pb' | 'medals'>(initial === 'medailles' ? 'medals' : initial === 'records' ? 'pb' : 'all');
  const medalIds = useMemo(() => new Set(countedMedalSwims(swimsOf(data.swims, id), id).map((s) => s.id)), [data.swims, id]);
  const fromOther = useMemo(() => otherClubMedals(data.swims, id), [data.swims, id]);
  const medalsFrom = useMemo(() => medalsStart(swimsOf(data.swims, id)), [data.swims, id]);
  // Filtre ouvert depuis la fiche : sa pastille, au bout de la rangée, ramenée à l'écran
  const activeChip = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const chip = activeChip.current;
    const row = chip?.parentElement;
    if (chip && row && initial) row.scrollLeft = chip.offsetLeft - row.clientWidth / 2 + chip.offsetWidth / 2;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const meetsById = useMemo(() => new Map(data.meets.map((m) => [m.id, m])), [data.meets]);

  const list = useMemo(
    () =>
      swimsOf(data.swims, id)
        .filter(
          (s) =>
            (s.timeCs != null || s.status !== 'OK') &&
            (stroke === 'ALL' || s.stroke === stroke) &&
            (course === 'ALL' || s.course === course) &&
            (only !== 'pb' || pbFlags.get(s.id)?.isPB) &&
            (only !== 'medals' || medalIds.has(s.id)),
        )
        .sort(chronoCompare)
        .reverse(),
    [data.swims, id, stroke, course, only, pbFlags, medalIds],
  );

  // Changements de club (courses d'un autre club), datés sur toutes les courses : la ligne « Arrivée à l'ESN »
  // se place entre deux courses affichées, avant la première pour le nouveau club, quels que soient les filtres
  const changes = useMemo(() => clubChanges(swimsOf(data.swims, id)), [data.swims, id]);
  const changeAfter = useMemo(
    () => (changes.length ? changeStartingAt(changes, [...list].reverse(), (s) => s.date) : new Map<Swim, ClubChange>()),
    [changes, list],
  );

  const bySeason = useMemo(() => {
    const m = new Map<string, Swim[]>();
    for (const s of list) {
      const k = seasonOf(s.date);
      const season = m.get(k);
      if (season) season.push(s);
      else m.set(k, [s]);
    }
    return [...m.entries()];
  }, [list]);
  // Longue carrière (plusieurs centaines de courses) : les premières saisons tout de suite, le reste juste après
  const full = useProgressive(`${stroke}|${course}|${only}`);
  const shown = firstGroups(bySeason, ([, swims]) => swims.length, full);

  // Fiche disparue (doublon réuni à un autre nageur) : titre, retour et marges comme sur le profil
  if (!swimmer) {
    return (
      <>
        <NavBar title="Historique" back large={false} />
        <div className="page">
          <Empty level={2} icon="person" title="Nageur introuvable" />
        </div>
      </>
    );
  }

  return (
    <>
      <NavBar title="Historique" subtitle={fullName(swimmer)} back={`/swimmer/${id}`} wide={wide} />
      <div className={`page${wide ? ' wide' : ''}`}>
        <div className="chips">
          <button className={`chip${stroke === 'ALL' ? ' active' : ''}`} onClick={() => setStroke('ALL')}>
            Toutes
          </button>
          {STROKES.map((s) => (
            <button key={s.id} className={`chip${stroke === s.id ? ' active' : ''}`} onClick={() => setStroke(s.id)}>
              <span className="stroke-dot" style={{ background: `var(${s.colorVar})` }} />
              {s.label}
            </button>
          ))}
        </div>
        <div className="chips" style={{ marginTop: 8 }}>
          {(['ALL', 'SCM', 'LCM'] as const).map((c) => (
            <button key={c} className={`chip${course === c ? ' active' : ''}`} onClick={() => setCourse(c)}>
              {c === 'ALL' ? 'Tous bassins' : courseLabel(c)}
            </button>
          ))}
          <button
            ref={only === 'pb' ? activeChip : undefined}
            className={`chip${only === 'pb' ? ' active' : ''}`}
            aria-pressed={only === 'pb'}
            onClick={() => setOnly((v) => (v === 'pb' ? 'all' : 'pb'))}>
            🏆 Records perso
          </button>
          {SHOW_MEDAL_COUNTS && medalIds.size > 0 && (
            <button
              ref={only === 'medals' ? activeChip : undefined}
              className={`chip${only === 'medals' ? ' active' : ''}`}
              aria-pressed={only === 'medals'}
              onClick={() => setOnly((v) => (v === 'medals' ? 'all' : 'medals'))}>
              🥇 Médailles
              <span className="count">{medalIds.size}</span>
            </button>
          )}
        </div>
        {only === 'medals' && (
          <div className="section-foot" style={{ margin: '8px 4px 0' }}>
            Places 1 à 3 dans sa catégorie, telles que publiées dans les résultats, depuis le {formatDate(medalsFrom)}.
            {fromOther.other > 0 && ` Dont ${medalIds.size - fromOther.other} avec l’ESN et ${fromOther.other} pour un autre club, avant l’ESN.`}
            {fromOther.pendingMeets > 0 &&
              ` Places de ${fromOther.pendingMeets} compétition${fromOther.pendingMeets > 1 ? 's' : ''} pour un autre club pas encore relevées : leurs médailles s’ajouteront.`}
          </div>
        )}
        {list.length === 0 ? (
          <div className="card" style={{ marginTop: 16 }}>
            <Empty level={2} icon="list" title="Aucune course" text="Modifiez les filtres pour voir d’autres courses." />
          </div>
        ) : (
          shown.map(([season, swims]) => (
            <Section key={season} title={seasonLabel(season)} action={<span className="muted small">{swims.length} courses</span>}>
              <div className="list swim-list desk-rows">
                {swims.map((s) => (
                  <Fragment key={s.id}>
                    <SwimRow swim={s} pb={pbFlags.get(s.id)} meet={s.meetId ? meetsById.get(s.meetId) : undefined} />
                    {changeAfter.has(s) && <ClubChangeLine change={changeAfter.get(s)!} />}
                  </Fragment>
                ))}
              </div>
            </Section>
          ))
        )}
      </div>
    </>
  );
}

