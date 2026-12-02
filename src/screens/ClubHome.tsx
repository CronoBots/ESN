import { NavBar, Row, Section } from '../components/ui';
import { LiveBanner } from '../components/LiveBanner';
import { openShareApp } from '../components/Invite';
import { ClubWeekendCard } from './ClubWeekend';
import { ClubDirectory } from './Club';
import { CLUB } from '../club';

/**
 * Onglet Club : la vie du club, la même page pour tous. La compétition en cours, le dernier week-end,
 * tous les nageurs de l'ESN, puis les coordonnées du club et le partage de l'application.
 * Les compétitions (calendrier, résultats) sont dans l'onglet Compétitions, les records et les
 * classements de l'ESN dans l'onglet Records (« Tout le club »).
 */
export function ClubHome() {
  return (
    <>
      <NavBar title="Club" subtitle={CLUB.name} crest />
      <main className="page">
        <LiveBanner />
        <ClubWeekendCard />
        <ClubDirectory />
        <Section title="Le club" footer={CLUB.sections.join(' · ')}>
          <div className="list">
            <Row title={CLUB.legal} sub={`Fondé en ${CLUB.founded} · ${CLUB.pool}`} />
            <Row title={CLUB.address} sub="Adresse" />
            <Row title="Téléphone" value={CLUB.phone} />
            <Row title="E-mail" value={CLUB.email} />
            <Row title="Site du club" href={CLUB.website} external />
            <Row icon="qr" iconBg="#34c759" title="Partager l’application aux parents" sub="QR code à scanner, lien ou affiche à imprimer" chevron onClick={openShareApp} />
          </div>
        </Section>
      </main>
    </>
  );
}
