import { useRef } from 'react';
import { actions, useData } from '../store/store';
import { hasClubMembers, mySwimmers, useSelectedSwimmer } from '../store/hooks';
import { Empty, NavBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { navigate } from '../router';
import { SwimmerChips } from '../components/SwimmerChips';
import { openFollow, openFollowPicker } from './Club';
import type { Swimmer } from '../store/types';
import { SwimmerFile } from '../components/SwimmerFile';
import { useSwipePages } from '../lib/swipe';
import { HeadActions } from '../components/HeadActions';

/**
 * Onglet Nageur : la fiche complète du nageur choisi parmi les nageurs suivis (chiffres clés, meilleurs temps,
 * objectifs, progression, saison par saison). Ce qui se passe maintenant (direct, rappels, prochaine et dernière
 * compétition) est sur l'Accueil.
 */
export function SwimmerTab() {
  const data = useData();
  const swimmer = useSelectedSwimmer();
  const clubMode = hasClubMembers(data.swimmers);
  // Glisser l'en-tête bleu de la fiche : nageur suivi précédent ou suivant (dans l'ordre des pastilles)
  const area = useRef<HTMLDivElement>(null);
  const mine = swimmer ? mySwimmers(data.swimmers, swimmer) : [];
  const at = mine.findIndex((s) => s.id === swimmer?.id);
  const last = useRef(at);
  const from = last.current === at ? '' : at > last.current ? ' from-right' : ' from-left';
  const side = useRef(from);
  if (last.current !== at) {
    last.current = at;
    side.current = from;
  }
  useSwipePages(area, (dir) => mine.length > 1 && actions.selectSwimmer(mine[(at + dir + mine.length) % mine.length].id), { handle: '.pcard-head', enabled: mine.length > 1 });
  const noChild = clubMode && !data.swimmers.some((s) => s.relation === 'child' || s.favorite);

  if (noChild) {
    return (
      <>
        <NavBar title="Nageur" subtitle="Fiche, meilleurs temps et objectifs" wide action={<HeadActions />} />
        <div className="page wide">
          <Empty
            icon="person"
            title="Quels nageurs suivre ?"
            text="Choisissez dans la liste du club les nageurs à suivre (vos enfants, leurs coéquipiers…) : leurs résultats, records et progression s’afficheront ici."
            action={
              <div className="stack" style={{ width: '100%', maxWidth: 320 }}>
                <button className="btn block" onClick={() => openFollowPicker()}>
                  <Icon name="heart" /> Choisir les nageurs suivis
                </button>
                <button className="btn ghost block" onClick={() => navigate('/club?chercher=1')}>
                  <Icon name="search" /> Rechercher un nageur
                </button>
              </div>
            }
          />
        </div>
      </>
    );
  }

  if (!swimmer) {
    return (
      <>
        <NavBar title="Nageur" subtitle="Fiche, meilleurs temps et objectifs" wide action={<HeadActions />} />
        <div className="page wide">
          <Empty
            icon="person"
            title="Aucun nageur suivi"
            text="Choisissez dans la liste du club les nageurs à suivre : leurs résultats arrivent tout seuls."
            action={
              <button className="btn" onClick={() => openFollow()}>
                <Icon name="heart" /> Choisir dans la liste du club
              </button>
            }
          />
        </div>
      </>
    );
  }

  return (
    <>
      <NavBar title="Nageur" subtitle="Fiche, meilleurs temps et objectifs" wide action={<HeadActions />} />
      <div className="page wide">
        <SwimmerChips swimmer={swimmer} onAdd={() => openFollow()} min={1} />
        <div className="swipe-area" ref={area}>
          <div key={swimmer.id} className={`swipe-page${side.current}`}>
            <HomeContent swimmer={swimmer} />
          </div>
        </div>
      </div>
    </>
  );
}

function HomeContent({ swimmer }: { swimmer: Swimmer }) {
  return <SwimmerFile swimmer={swimmer} home />;
}
