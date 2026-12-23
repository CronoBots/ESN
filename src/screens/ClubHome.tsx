import { NavBar, Row, Section } from '../components/ui';
import { LiveBanner } from '../components/LiveBanner';
import { ClubWeekendCard } from './ClubWeekend';
import { ClubDirectory } from './Club';
import { ClubNews } from '../components/ClubNews';
import { CLUB } from '../club';
import { useWide } from '../components/Desk';
import { RefreshButton } from '../components/Refresh';

/**
 * Onglet Club : la vie du club, la même page pour tous. Le direct, les infos du club en cours (horaires exceptionnels,
 * stages) et l'annuaire donnent les accès les plus rapides, puis viennent le dernier week-end et les coordonnées du club (le partage de l'application est dans Réglages).
 * Les compétitions (calendrier, résultats) sont dans l'onglet Compétitions, les records et les
 * classements de l'ESN dans l'onglet Records (« Tout le club »).
 */
export function ClubHome() {
  const wide = useWide();
  const info = (
    <Section title="Le club" footer={CLUB.sections.join(' · ')}>
      <div className="list">
        <Row title={CLUB.legal} sub={`Fondé en ${CLUB.founded} · ${CLUB.pool}`} />
        <Row title={CLUB.address} sub="Adresse" />
        <Row title="Téléphone" value={CLUB.phone} />
        <Row title="E-mail" value={CLUB.email} />
        <Row title="Site du club" href={CLUB.website} external />
      </div>
    </Section>
  );
  return (
    <>
      <NavBar title="Club" subtitle={CLUB.name} crest wide={wide} action={<RefreshButton />} />
      <main className={`page${wide ? ' wide' : ''}`}>
        {wide ? (
          // Ordinateur : les nageurs au centre, la vie du club (direct, dernier week-end, coordonnées) à droite
          <div className="desk-split">
            <div className="desk-main">
              <ClubDirectory />
            </div>
            <aside className="desk-side" aria-label="Vie du club">
              <LiveBanner />
              <ClubNews />
              <ClubWeekendCard />
              {info}
            </aside>
          </div>
        ) : (
          <>
            <LiveBanner />
            <ClubNews />
            <ClubDirectory />
            <ClubWeekendCard />
            {info}
          </>
        )}
      </main>
    </>
  );
}
