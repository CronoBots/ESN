import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../store/store';
import { fullName, swimsOf, usePbFlags } from '../store/hooks';
import { Empty, NavBar, Section } from '../components/ui';
import { SwimRow } from '../components/SwimRow';
import { firstGroups, useProgressive } from '../components/progressive';
import { formatDate, seasonLabel, seasonOf } from '../lib/dates';
import { chronoCompare } from '../lib/stats';
import { STROKES, courseLabel } from '../lib/events';
import type { Course, Stroke, Swim } from '../store/types';
import { SwimmerFile } from '../components/SwimmerFile';
import { useRoute } from '../router';
import { countedMedalSwims, MEDALS_SINCE, SHOW_MEDAL_COUNTS } from '../lib/medals';
import { clubChanges, swimClub, type ClubChange } from '../lib/profile';
import { Icon } from '../components/Icon';

export function SwimmerProfile({ id }: { id: string }) {
  const data = useData();
  const swimmer = data.swimmers.find((s) => s.id === id);
  if (!swimmer) {
    return (
      <>
        <NavBar title="Nageur" back large={false} />
        <main className="page">
          <Empty icon="person" title="Nageur introuvable" />
        </main>
      </>
    );
  }
  // La même fiche que sur l'accueil : un nageur s'affiche partout de la même façon
  return (
    <>
      <NavBar title={fullName(swimmer)} back large={false} wide />
      <main className="page wide">
        <SwimmerFile swimmer={swimmer} />
      </main>
    </>
  );
}

/* ======================================================================== */
/* Historique complet                                                         */
/* ======================================================================== */

export function SwimmerHistory({ id }: { id: string }) {
  const data = useData();
  const pbFlags = usePbFlags();
  const swimmer = data.swimmers.find((s) => s.id === id);
  const [stroke, setStroke] = useState<Stroke | 'ALL'>('ALL');
  const [course, setCourse] = useState<Course | 'ALL'>('ALL');
  // Filtre : records personnels ou courses médaillées (?filtre=medailles : chiffre clé « Médailles » de la fiche)
  const initial = useRoute().query.get('filtre');
  const [only, setOnly] = useState<'all' | 'pb' | 'medals'>(initial === 'medailles' ? 'medals' : initial === 'records' ? 'pb' : 'all');
  const medalIds = useMemo(() => new Set(countedMedalSwims(swimsOf(data.swims, id), id).map((s) => s.id)), [data.swims, id]);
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

  // Changements de club (courses d'un autre club, avant l'ESN), datés sur toutes les courses : la ligne
  // « Arrivée à l'ESN » se place entre deux courses affichées de clubs différents, quels que soient les filtres
  const changes = useMemo(() => clubChanges(swimsOf(data.swims, id)), [data.swims, id]);
  const changeAfter = useMemo(() => {
    const out = new Map<string, ClubChange>();
    if (!changes.length) return out;
    for (let i = 0; i + 1 < list.length; i++) {
      const newer = list[i];
      const older = list[i + 1];
      if (swimClub(newer) === swimClub(older)) continue;
      const c = changes.find((x) => x.to === swimClub(newer) && x.from === swimClub(older) && x.firstTo <= newer.date && x.lastFrom >= older.date);
      if (c) out.set(newer.id, c);
    }
    return out;
  }, [changes, list]);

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
        <main className="page">
          <Empty icon="person" title="Nageur introuvable" />
        </main>
      </>
    );
  }

  return (
    <>
      <NavBar title="Historique" subtitle={fullName(swimmer)} back={`/swimmer/${id}`} />
      <main className="page">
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
            Places 1 à 3 dans sa catégorie, telles que publiées dans les résultats, depuis le {formatDate(MEDALS_SINCE)}.
          </div>
        )}
        {list.length === 0 ? (
          <div className="card" style={{ marginTop: 16 }}>
            <Empty icon="list" title="Aucune course" text="Modifiez les filtres pour voir d’autres courses." />
          </div>
        ) : (
          shown.map(([season, swims]) => (
            <Section key={season} title={seasonLabel(season)} action={<span className="muted small">{swims.length} courses</span>}>
              <div className="list swim-list">
                {swims.map((s) => (
                  <Fragment key={s.id}>
                    <SwimRow swim={s} pb={pbFlags.get(s.id)} meet={s.meetId ? meetsById.get(s.meetId) : undefined} />
                    {changeAfter.has(s.id) && <ClubChangeLine change={changeAfter.get(s.id)!} />}
                  </Fragment>
                ))}
              </div>
            </Section>
          ))
        )}
      </main>
    </>
  );
}

/** Changement de club dans l'historique : arrivée à l'ESN (ou changement d'un autre club à un autre). */
function ClubChangeLine({ change }: { change: ClubChange }) {
  const from = change.from ?? 'l’ESN';
  const to = change.to ?? 'l’ESN';
  return (
    <div className="club-change" role="note">
      <span className="club-change-icon" aria-hidden="true">
        <Icon name="swap" />
      </span>
      <div className="row-body">
        <div className="row-title">{change.to == null ? 'Arrivée à l’ESN' : `Passage à ${to}`}</div>
        <div className="row-sub">
          Avant : {from} (dernière course le {formatDate(change.lastFrom)}). Première course pour {to} le {formatDate(change.firstTo)}.
        </div>
      </div>
    </div>
  );
}
