import { useData } from '../store/store';
import { hasClubMembers, useSelectedSwimmer } from '../store/hooks';
import { BrandLogo, Empty, NavBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { navigate } from '../router';
import { InstallBanner } from './Install';
import { SwimmerChips } from '../components/SwimmerChips';
import { deName } from '../lib/text';
import { openFollow, openFollowPicker } from './Club';
import type { Swimmer } from '../store/types';
import { SwimmerFile } from '../components/SwimmerFile';
import { LiveBanner } from '../components/LiveBanner';
import { RefreshButton } from '../components/Refresh';

export function Home() {
  const data = useData();
  const swimmer = useSelectedSwimmer();
  const clubMode = hasClubMembers(data.swimmers);
  const noChild = clubMode && !data.swimmers.some((s) => s.relation === 'child' || s.favorite);

  if (noChild) {
    return (
      <>
        <NavBar title="Mon espace" brand={<BrandLogo height={88} />} action={<RefreshButton />} />
        <main className="page">
          <Empty
            icon="person"
            title="Quels nageurs suivre ?"
            text="Choisissez dans la liste du club les nageurs à suivre (vos enfants, leurs coéquipiers…) : leurs résultats, records et progression s’afficheront ici."
            action={
              <div className="stack" style={{ width: '100%', maxWidth: 320 }}>
                <button className="btn block" onClick={() => openFollowPicker()}>
                  <Icon name="heart" /> Choisir les nageurs suivis
                </button>
                <button className="btn ghost block" onClick={() => navigate('/esn')}>
                  <Icon name="users" /> Voir l’espace du club
                </button>
              </div>
            }
          />
          {/* La vie du club, même sans nageur suivi */}
          <LiveBanner />
        </main>
      </>
    );
  }

  if (!swimmer) {
    return (
      <>
        <NavBar title="Mon espace" brand={<BrandLogo height={88} />} action={<RefreshButton />} />
        <main className="page">
          <Empty
            icon="person"
            title="Aucun nageur suivi"
            text="Choisissez dans la liste du club les nageurs à suivre : leurs résultats arrivent tout seuls."
            action={
              <button className="btn" onClick={() => openFollow()}>
                <Icon name="heart" /> Choisir dans la liste du club
              </button>
            }
          />
        </main>
      </>
    );
  }

  return (
    <>
      {/* Même en-tête que les autres onglets : grand titre, sous-titre, écusson du club */}
      <NavBar title="Mon espace" subtitle={`Fiche ${deName(swimmer.firstName)}`} wide crest action={<RefreshButton />} />
      <main className="page wide home-page">
        <SwimmerChips swimmer={swimmer} onAdd={() => openFollow()} min={1} />
        <div className="home-dashboard"><HomeContent swimmer={swimmer} /></div>
      </main>
    </>
  );
}

function HomeContent({ swimmer }: { swimmer: Swimmer }) {
  // Mon espace : la fiche complète du nageur choisi ; la vie du club est dans l'onglet Club
  return <SwimmerFile swimmer={swimmer} home afterHero={<InstallBanner />} />;
}
