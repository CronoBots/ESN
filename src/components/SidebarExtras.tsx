import { useMemo } from 'react';
import { actions, useData } from '../store/store';
import { mySwimmers, useSelectedSwimmer } from '../store/hooks';
import { navigate } from '../router';
import { liveClubMeets } from '../lib/meetRecap';
import { todayISO } from '../lib/dates';
import { Avatar } from './ui';
import { Icon } from './Icon';
import { SIDEBAR_QUERY, useMedia } from './Desk';

/** Au-delà, la liste s'arrête sur « Tous mes nageurs » (Réglages) pour ne pas pousser le reste hors de l'écran. */
const MAX_SWIMMERS = 8;

/**
 * Barre latérale (ordinateur, tablette en paysage) : mes nageurs en un clic (leur fiche, onglet Nageur)
 * et les compétitions du club en direct. Rien n'est calculé quand la barre latérale est masquée (téléphone).
 */
export function SidebarExtras({ tab }: { tab: string }) {
  const shown = useMedia(SIDEBAR_QUERY);
  if (!shown) return null;
  return <Extras tab={tab} />;
}

function Extras({ tab }: { tab: string }) {
  const data = useData();
  const selected = useSelectedSwimmer();
  const today = todayISO();
  const mine = useMemo(() => mySwimmers(data.swimmers), [data.swimmers]);
  // Compétitions en cours avec des nageurs de l'ESN (comme le bandeau « En direct » du Club)
  const live = useMemo(() => {
    const ongoing = data.meets.filter((m) => m.startDate <= today && (m.endDate ?? m.startDate) >= today);
    return ongoing.length ? liveClubMeets(ongoing, data.swims, data.swimmers, today) : [];
  }, [data.meets, data.swims, data.swimmers, today]);
  const path = location.hash.replace(/^#/, '');

  return (
    <>
      {mine.length > 0 && (
        <div className="side-group" role="group" aria-label="Mes nageurs">
          <div className="side-title">Mes nageurs</div>
          {mine.slice(0, MAX_SWIMMERS).map((s) => {
            const active = tab === 'swimmer' && s.id === selected?.id && path.startsWith('/nageur');
            return (
              <button
                key={s.id}
                className={`side-item side-swimmer${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  actions.selectSwimmer(s.id);
                  navigate('/nageur');
                }}
              >
                <Avatar swimmer={s} size={26} />
                <span className="side-name">{s.firstName}</span>
              </button>
            );
          })}
          {mine.length > MAX_SWIMMERS && (
            <button className="side-item side-more" onClick={() => navigate('/settings')}>
              Tous mes nageurs · {mine.length}
            </button>
          )}
        </div>
      )}
      {live.length > 0 && (
        <div className="side-group" role="group" aria-label="En direct">
          <div className="side-title">En direct</div>
          {live.map((m) => {
            const active = path === `/meet/${m.id}`;
            return (
              <button
                key={m.id}
                className={`side-item side-live${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => navigate(`/meet/${m.id}`)}
                title={m.name}
              >
                <span className="live-dot" aria-hidden="true" />
                <span className="side-name">{m.name}</span>
                <Icon name="chevronRight" className="chev" />
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
