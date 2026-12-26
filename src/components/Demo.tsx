import { Icon } from './Icon';
import { openShareDemo } from './Invite';
import { openClubRequest } from './Feedback';
import { startDemo, stopDemo } from '../lib/demo';

/** Bandeau de la démonstration, en haut de chaque écran : nageurs fictifs, partager, quitter. */
export function DemoBanner() {
  return (
    <div className="demo-banner" role="region" aria-label="Démonstration">
      <span className="demo-badge">Démo</span>
      <span className="demo-text">
        Nageurs fictifs<span className="demo-more"> · rien n’est enregistré</span>
      </span>
      <button type="button" className="demo-btn" onClick={openShareDemo} aria-label="Partager la démo">
        <Icon name="share" />
        <span className="demo-btn-label">Partager</span>
      </button>
      <button type="button" className="demo-btn quit" onClick={stopDemo}>
        Quitter
      </button>
    </div>
  );
}

/** Écran d'accueil d'un visiteur : essayer l'application sans lien d'invitation. */
export function DemoInvite() {
  return (
    <div className="demo-card">
      <div>
        <b>Pas encore de lien d’invitation ?</b>
        <span>Découvrez toute l’application avec des nageurs fictifs : rien n’est enregistré sur votre téléphone.</span>
      </div>
      <button type="button" className="btn ghost block" onClick={startDemo}>
        <Icon name="sparkles" /> Essayer la démo
      </button>
    </div>
  );
}

/** « Votre club aussi ? » : pour les visiteurs d'autres clubs (entraîneurs, comités, parents). */
export function ClubPitch() {
  return (
    <section className="club-pitch" aria-labelledby="club-pitch-title">
      <h2 id="club-pitch-title">Votre club aussi ?</h2>
      <p>
        ESN Compétition est née à l’ESN Seraing. Montrez la démo à votre comité ou à vos entraîneurs : le lien ne contient aucune donnée du club et peut circuler
        librement.
      </p>
      <button type="button" className="btn ghost block" onClick={openShareDemo}>
        <Icon name="share" /> Partager la démo
      </button>
      <button type="button" className="btn ghost block" onClick={openClubRequest}>
        <Icon name="edit" /> Demander pour mon club
      </button>
    </section>
  );
}
