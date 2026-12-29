import { NavBar, Row, Section } from '../components/ui';
import { ClubEquipment, ClubInfos, ClubKnowHow, ClubSchedule } from '../components/ClubNews';
import { AppContact } from '../components/AppContact';
import { CLUB } from '../club';
import { useWide } from '../components/Desk';
import { HeadActions } from '../components/HeadActions';
import { Icon } from '../components/Icon';
import { navigate } from '../router';
import { useData } from '../store/store';
import { openShareApp } from '../components/Invite';
import { isDemo } from '../lib/demo';

/**
 * Onglet Club : le fonctionnement du club, la même page pour tous. D'abord ce qui est daté (infos, stages), puis
 * les horaires habituels des groupes, ce qu'il est bon de savoir, l'équipement, les nageurs de l'ESN (liste
 * complète sur sa page) et les coordonnées. Le direct et les rappels sont sur l'Accueil, les compétitions dans
 * l'Agenda et les Résultats.
 */
export function ClubHome() {
  const wide = useWide();
  const info = (
    <>
      <Section title="Contact et accès" footer={CLUB.sections.join(' · ')}>
        <div className="list">
          <Row title={CLUB.legal} sub={`Fondé en ${CLUB.founded} · ${CLUB.pool}`} />
          <Row title={CLUB.address} sub="Adresse" />
          <Row title="Téléphone" value={CLUB.phone} />
          <Row title="E-mail" value={CLUB.email} />
          <Row title="Site du club" href={CLUB.website} external />
        </div>
      </Section>
      <AppContact />
    </>
  );
  return (
    <>
      <NavBar title="Club" subtitle={CLUB.name} wide={wide} action={<HeadActions />} />
      <div className={`page${wide ? ' wide' : ''}`}>
        {wide ? (
          // Ordinateur : la vie du club au centre, les nageurs, l'équipement et les coordonnées à droite
          <div className="desk-split">
            <div className="desk-main">
              <ClubInfos />
              <ClubSchedule />
              <ClubKnowHow />
            </div>
            <aside className="desk-side" aria-label="Nageurs, équipement et contact">
              <SwimmersLink />
              <ClubEquipment />
              {info}
            </aside>
          </div>
        ) : (
          <>
            <ClubInfos />
            <ClubSchedule />
            <ClubKnowHow />
            <ClubEquipment />
            <SwimmersLink />
            {info}
          </>
        )}
      </div>
    </>
  );
}

/** Nageurs de l'ESN : recherche et liste complète sur leur page (la liste du club compte des centaines de noms). */
function SwimmersLink() {
  const data = useData();
  const club = data.settings.club;
  const active = data.swimmers.filter((s) => s.member && !s.former).length;
  return (
    <Section title="Nageurs de l’ESN">
      <button className="search-launch" onClick={() => navigate('/club?chercher=1')}>
        <Icon name="search" />
        Rechercher un nageur
      </button>
      <div className="list" style={{ marginTop: 10 }}>
        <Row
          icon="users"
          title={club ? `${active}\u00a0nageurs actifs` : 'Liste du club'}
          sub={club ? 'Par groupe ou par année · anciens membres' : 'Se charge dès que le téléphone est en ligne'}
          chevron
          onClick={() => navigate('/club')}
        />
        {/* Le club ou un parent fait venir une autre famille : lien ou QR code d'invitation (avec l'accès au club) */}
        {club && !isDemo() && (
          <Row icon="qr" iconBg="#34c759" title="Inviter une famille" sub="Lien ou QR code d’invitation à l’application" chevron onClick={openShareApp} />
        )}
      </div>
    </Section>
  );
}
