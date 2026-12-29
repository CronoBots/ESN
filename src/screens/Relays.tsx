import { useMemo, useState } from 'react';
import { useData } from '../store/store';
import { NavBar, Section, Segmented, Empty, StrokeTag } from '../components/ui';
import { navigate } from '../router';
import { countsForRecords } from '../lib/stats';
import { courseLabel, STROKE_BY_ID } from '../lib/events';
import { formatTime } from '../lib/time';
import { RELAY_CATEGORIES, relayAgeOk, relayTeams, type RelayCandidate, type RelayCategory, type RelayGender, type RelayKind } from '../lib/relays';
import type { Stroke, Swimmer } from '../store/types';
import { DeskColumns, useWide } from '../components/Desk';
import { useClubCalendar } from '../components/ClubCalendar';
import { clubEventOf } from '../lib/clubCalendar';
import { Icon } from '../components/Icon';

/*
 * Relais d'une compétition, pour l'entraîneur : les meilleures équipes de l'ESN (A, puis B) d'après les
 * records personnels en 50 m dans le bassin de la compétition, en nage libre ou en 4 nages, filles,
 * garçons ou mixte, par catégorie d'âge du règlement. Les nageurs engagés à la compétition, ou tous les nageurs actifs.
 */

export function Relays({ id }: { id: string }) {
  const data = useData();
  const meet = data.meets.find((m) => m.id === id);
  const wide = useWide();
  const cal = useClubCalendar();
  const noRelays = !!(meet && clubEventOf(cal, meet)?.noRelays);
  const [kind, setKind] = useState<RelayKind>('FREE');
  const [gender, setGender] = useState<RelayGender>('F');
  const [category, setCategory] = useState<RelayCategory>('open');
  const engagedIds = useMemo(() => new Set(data.swims.filter((s) => s.meetId === id).map((s) => s.swimmerId)), [data.swims, id]);
  const [scope, setScope] = useState<'meet' | 'all'>(() => (engagedIds.size >= 4 ? 'meet' : 'all'));
  const year = Number((meet?.startDate ?? '').slice(0, 4)) || new Date().getFullYear();
  const include = data.settings.includeTraining;

  // Records perso en 50 m de chaque nage, dans le bassin de la compétition
  const candidates = useMemo(() => {
    if (!meet) return [];
    const best = new Map<string, Partial<Record<Stroke, number>>>();
    for (const s of data.swims) {
      if (s.distance !== 50 || s.course !== meet.course || !countsForRecords(s, include) || s.timeCs == null) continue;
      const b = best.get(s.swimmerId) ?? {};
      if (b[s.stroke] == null || s.timeCs < b[s.stroke]!) b[s.stroke] = s.timeCs;
      best.set(s.swimmerId, b);
    }
    return data.swimmers
      .filter((w) => w.member && !w.former && (w.gender === 'F' || w.gender === 'M'))
      .filter((w) => (scope === 'meet' ? engagedIds.has(w.id) : true))
      .filter((w) => relayAgeOk(w.birthYear != null ? year - w.birthYear : undefined, category))
      .map((w): RelayCandidate => ({ id: w.id, gender: w.gender as 'F' | 'M', best: best.get(w.id) ?? {} }));
  }, [meet, data.swims, data.swimmers, include, scope, engagedIds, category, year]);
  const teams = useMemo(() => relayTeams(candidates, kind, gender), [candidates, kind, gender]);
  const byId = useMemo(() => new Map<string, Swimmer>(data.swimmers.map((w) => [w.id, w])), [data.swimmers]);

  if (!meet) {
    return (
      <>
        <NavBar title="Relais" back="/resultats" large={false} />
        <div className="page">
          <Empty icon="calendar" title="Compétition introuvable" />
        </div>
      </>
    );
  }

  return (
    <>
      <NavBar title="Relais" subtitle={meet.name} back={`/meet/${meet.id}/bassin`} large={false} wide={wide} />
      <div className={`page relays${wide ? ' wide' : ''}`}>
        {noRelays && (
          <div className="callout" style={{ marginBottom: 14 }}>
            <Icon name="info" />
            <div>Pas de relais au programme de cette compétition : ces équipes sont données à titre indicatif.</div>
          </div>
        )}
        <Segmented
          value={kind}
          onChange={setKind}
          ariaLabel="Relais"
          options={[
            { id: 'FREE', label: '4 × 50 libre' },
            { id: 'MEDLEY', label: '4 × 50 4 nages' },
          ]}
        />
        <div className="chips pool-chips" role="group" aria-label="Filles, garçons ou mixte">
          {(
            [
              ['F', 'Filles'],
              ['M', 'Garçons'],
              ['X', 'Mixte'],
            ] as const
          ).map(([g, label]) => (
            <button key={g} className={`chip${gender === g ? ' active' : ''}`} aria-pressed={gender === g} onClick={() => setGender(g)}>
              {label}
            </button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="Âge" style={{ marginTop: 8 }}>
          {RELAY_CATEGORIES.map((c) => (
            <button key={c.id} className={`chip${category === c.id ? ' active' : ''}`} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="Nageurs" style={{ marginTop: 8 }}>
          <button className={`chip${scope === 'meet' ? ' active' : ''}`} aria-pressed={scope === 'meet'} onClick={() => setScope('meet')}>
            Engagés ici <span className="count">{engagedIds.size}</span>
          </button>
          <button className={`chip${scope === 'all' ? ' active' : ''}`} aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
            Tous les actifs
          </button>
        </div>

        {teams.length === 0 ? (
          <div className="card" style={{ marginTop: 16 }}>
            <Empty
              icon="users"
              title="Pas assez de nageurs"
              text={`Il faut 4 nageurs${gender === 'X' ? ' (2 filles et 2 garçons)' : ''} avec un temps en 50 m ${kind === 'MEDLEY' ? 'dans chaque nage ' : 'libre '}en bassin de ${courseLabel(meet.course)}.`}
            />
          </div>
        ) : (
          // Ordinateur : équipes côte à côte (A et B, puis C et D…)
          <DeskColumns
            items={teams}
            weight={() => 1}
            render={(t, i) => (
              <Section key={i} title={`Équipe ${String.fromCharCode(65 + i)}`} action={<span className="relay-total tnum">{formatTime(t.totalCs)}</span>}>
                <div className="list">
                  {t.legs.map((l, j) => {
                    const w = byId.get(l.swimmerId);
                    return (
                      <button key={l.swimmerId} className="row" onClick={() => navigate(`/swimmer/${l.swimmerId}`)}>
                        <span className="relay-leg tnum">{j + 1}</span>
                        <StrokeTag stroke={l.stroke} distance={50} size={34} />
                        <div className="row-body">
                          <div className="row-title">{w ? `${w.firstName} ${w.lastName}` : 'Nageur ESN'}</div>
                          <div className="row-sub">
                            {STROKE_BY_ID[l.stroke].label}
                            {w?.birthYear ? ` · ${year - w.birthYear} ans` : ''}
                          </div>
                        </div>
                        <span className="tnum" style={{ fontWeight: 600 }}>
                          {formatTime(l.timeCs)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Section>
            )}
          />
        )}

        <div className="section-foot" style={{ marginTop: 16 }}>
          Somme des records perso en 50 m (bassin de {courseLabel(meet.course)}) : une estimation, les départs lancés du relais font souvent
          mieux. {kind === 'MEDLEY' ? 'Ordre du 4 nages : dos, brasse, papillon, libre ; chaque nageur une seule fois.' : 'Du plus rapide au moins rapide : l’ordre de départ reste au choix de l’entraîneur.'}{' '}
          Un nageur peut nager dans une catégorie plus âgée, sauf les 8-9-10 ans, qui restent entre eux (règlement FFBN). L’organisateur peut fixer
          d’autres catégories.
        </div>
      </div>
    </>
  );
}
