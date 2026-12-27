import { useData } from '../store/store';
import { hasClubMembers, isActiveMember, useSelectedSwimmer } from '../store/hooks';
import { Empty, NavBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { navigate } from '../router';
import { SwimmerChips } from '../components/SwimmerChips';
import { openFollow, openFollowPicker } from './Club';
import type { Swimmer } from '../store/types';
import { SwimmerFile } from '../components/SwimmerFile';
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
  const noChild = clubMode && !data.swimmers.some((s) => s.relation === 'child' || s.favorite);

  if (noChild) {
    return (
      <>
        <NavBar title="Nageur" subtitle="Fiche, meilleurs temps et objectifs" wide crest action={<HeadActions />} />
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
        <NavBar title="Nageur" subtitle="Fiche, meilleurs temps et objectifs" wide crest action={<HeadActions />} />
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
      {/* Même en-tête que les autres onglets ; l'écusson du club n'y est pas répété quand la carte du nageur
          (juste en dessous) le porte déjà dans son coin */}
      <NavBar title="Nageur" subtitle="Fiche, meilleurs temps et objectifs" wide crest={!isActiveMember(swimmer)} action={<HeadActions />} />
      <div className="page wide">
        <SwimmerChips swimmer={swimmer} onAdd={() => openFollow()} min={1} />
        <HomeContent swimmer={swimmer} />
      </div>
    </>
  );
}

function HomeContent({ swimmer }: { swimmer: Swimmer }) {
  return <SwimmerFile swimmer={swimmer} home />;
}
