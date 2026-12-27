import { useMemo, useState } from 'react';
import type { NationalRank, Swim, Swimmer } from '../store/types';
import type { PbLookup } from '../lib/stats';
import { recapSeason, seasonRecap, gainedLabel } from '../lib/seasonRecap';
import { seasonShort, todayISO } from '../lib/dates';
import { courseLabel, eventLabel } from '../lib/events';
import { formatTime } from '../lib/time';
import { rankLabel } from '../lib/rankings';
import { Section, overlay } from './ui';
import { Icon } from './Icon';

const NB = '\u00a0';

/**
 * Bilan de la saison (en cours, ou la précédente en septembre) : chiffres clés, plus forte progression, meilleure
 * course et meilleur rang belge, avec une image à partager (dessinée sur le téléphone, rien n'est envoyé).
 */
export function SeasonRecapCard({
  swimmer,
  mine,
  pbFlags,
  rankings,
  shown,
}: {
  swimmer: Swimmer;
  mine: Swim[];
  pbFlags: PbLookup;
  rankings?: NationalRank[];
  /** Course et rang belge déjà affichés plus haut (chiffres clés de la fiche) : pas répétés à l'écran (l'image les garde) */
  shown?: { best?: Swim; rank?: NationalRank };
}) {
  const today = todayISO();
  const recap = useMemo(() => {
    const season = recapSeason(mine, today);
    return season ? seasonRecap(mine, swimmer, pbFlags, season, today, rankings) : null;
  }, [mine, swimmer, pbFlags, today, rankings]);
  const [busy, setBusy] = useState(false);
  if (!recap) return null;

  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { seasonRecapImage } = await import('../lib/recapImage');
      const blob = await seasonRecapImage(recap, swimmer);
      const name = `bilan-${seasonShort(recap.season).replace('/', '-')}-${swimmer.firstName.toLowerCase()}.png`;
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `Saison ${seasonShort(recap.season)} de ${swimmer.firstName}` });
          return;
        } catch (e) {
          if ((e as Error)?.name === 'AbortError') return;
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      overlay.toast('Image enregistrée', '🖼️');
    } catch {
      overlay.toast('Image impossible à créer sur cet appareil', '⚠️');
    } finally {
      setBusy(false);
    }
  };

  const m = recap.medals;
  const best = recap.best && !(shown?.best && sameSwim(recap.best.swim, shown.best)) ? recap.best : undefined;
  const rank = recap.rank && !(shown?.rank && sameRank(recap.rank, shown.rank)) ? recap.rank : undefined;
  const km = (recap.meters / 1000).toLocaleString('fr-BE', { maximumFractionDigits: 1 });
  const p = recap.progress;
  return (
    <Section
      title={`${recap.ongoing ? 'Saison' : 'Bilan de la saison'} ${seasonShort(recap.season)}`}
      action={
        <button className="section-link with-icon" onClick={share} disabled={busy} aria-label={`Partager le bilan de la saison ${seasonShort(recap.season)} en image`}>
          <Icon name="share" /> {busy ? 'Image…' : 'Partager'}
        </button>
      }
    >
      <div className="tiles three recap-tiles">
        <div className="tile">
          <div className="tile-label">Compétitions</div>
          <div className="tile-value tnum">{recap.meets}</div>
          <div className="tile-sub">
            {recap.races}{NB}course{recap.races > 1 ? 's' : ''}
          </div>
        </div>
        <div className="tile">
          <div className="tile-label">Records perso</div>
          <div className="tile-value tnum">{recap.pbs}</div>
          <div className="tile-sub">{recap.gainedCs ? `${gainedLabel(recap.gainedCs)} de mieux` : 'à battre'}</div>
        </div>
        {m.total ? (
          <div className="tile">
            <div className="tile-label">Médailles</div>
            <div className="tile-value tnum">{m.total}</div>
            <div className="tile-sub">
              <span className="pcard-medals" aria-label={`${m.gold} en or, ${m.silver} en argent, ${m.bronze} en bronze`}>
                {(['gold', 'silver', 'bronze'] as const)
                  .filter((k) => m[k] > 0)
                  .map((k) => (
                    <span key={k} className={`medal-${k}`}>
                      <span className="medal-dot" aria-hidden="true" /> {m[k]}
                    </span>
                  ))}
              </span>
            </div>
          </div>
        ) : (
          // Sans médaille : la distance nagée plutôt qu'un « 0 »
          <div className="tile">
            <div className="tile-label">Distance</div>
            <div className="tile-value tnum">
              {km}
              <small>{NB}km</small>
            </div>
            <div className="tile-sub">en compétition</div>
          </div>
        )}
      </div>
      {(p || best || rank) && (
        <div className="list recap-list">
          {p && (
            <div className="recap-line">
              <span className="recap-k">Plus forte progression</span>
              <span className="recap-v">
                {eventLabel(p.distance, p.stroke)} {courseLabel(p.course)}&#8239;: <span className="tnum">{formatTime(p.fromCs)}</span> → <span className="tnum">{formatTime(p.toCs)}</span>{' '}
                <span className="recap-gain tnum">−{p.pct.toLocaleString('fr-BE', { maximumFractionDigits: 1 })}{NB}%</span>
              </span>
            </div>
          )}
          {best && (
            <div className="recap-line">
              <span className="recap-k">Meilleure course</span>
              <span className="recap-v">
                {eventLabel(best.swim.distance, best.swim.stroke)} {courseLabel(best.swim.course)} en <span className="tnum">{formatTime(best.swim.timeCs)}</span> ·{' '}
                <span className="tnum">{best.points}</span>{NB}points
              </span>
            </div>
          )}
          {rank && (
            <div className="recap-line">
              <span className="recap-k">Meilleur rang belge</span>
              <span className="recap-v">
                {rankLabel(rank.rank)}
                {rank.of ? ` sur ${rank.of}` : ''} en {eventLabel(rank.distance, rank.stroke)} {courseLabel(rank.course)}
              </span>
            </div>
          )}
        </div>
      )}
      <div className="section-foot">
        {recap.ongoing ? 'Mis à jour après chaque compétition. ' : ''}
        {'«\u202fPartager\u202f» crée une image du bilan sur ce téléphone, à envoyer à la famille.'}
      </div>
    </Section>
  );
}

/** Même course (date, épreuve, bassin, temps) */
function sameSwim(a: Swim, b: Swim): boolean {
  return a === b || (a.date === b.date && a.distance === b.distance && a.stroke === b.stroke && a.course === b.course && a.timeCs === b.timeCs);
}

/** Même rang belge (saison, épreuve, bassin, place) */
function sameRank(a: NationalRank, b: NationalRank): boolean {
  return a === b || (a.season === b.season && a.distance === b.distance && a.stroke === b.stroke && a.course === b.course && a.rank === b.rank);
}
