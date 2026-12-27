import { Icon, type IconName } from '../components/Icon';
import { ClubPitch, DemoInvite } from '../components/Demo';
import { navigate } from '../router';
import { BrandLogo } from '../components/ui';
import { clubProblem, ensureClub } from './Club';
import { ClubKeyPrompt } from '../components/ClubKey';
import { useEffect, useState } from 'react';
import { useData } from '../store/store';

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'download', title: 'Résultats officiels automatiques', text: 'Suivez votre enfant : ses résultats de compétition arrivent tout seuls.' },
  { icon: 'chart', title: 'Progression compétition après compétition', text: 'Points, records battus et courbes nage par nage, saison par saison.' },
  { icon: 'trophy', title: 'Records et classements', text: 'Meilleurs temps à vie ou de la saison, en 25\u00a0m et en 50\u00a0m.' },
  { icon: 'calendar', title: 'Programme des compétitions', text: 'Épreuves, séries, lignes, rappels dans le calendrier.' },
  { icon: 'stopwatch', title: 'Séries et classements', text: 'Toutes les séries d’une épreuve, heure estimée et classement final.' },
  { icon: 'bell', title: 'Notifications pendant les compétitions', text: 'Le résultat de votre enfant sur votre téléphone, sans ouvrir l’application.' },
  { icon: 'pool', title: 'Bord de bassin', text: 'Ordre de passage du club, chambre d’appel et heure estimée de chaque course.' },
];

export function Onboarding() {
  // Écran affiché seulement pendant le premier chargement de la liste du club (ou s'il a échoué hors connexion)
  const [loading, setLoading] = useState(true);
  // Sans lien d'invitation (ou avec un lien périmé) : la liste du club ne s'ouvre pas
  const [needKey, setNeedKey] = useState(false);
  // Appareil verrouillé : le club a changé de clé et ce téléphone n'a pas encore ouvert le nouveau lien
  const renew = !!useData().settings.lockedOut;
  const retry = () => {
    setLoading(true);
    void ensureClub().then((ok) => {
      if (ok) navigate('/', { replace: true });
      else {
        setNeedKey(clubProblem() === 'key');
        setLoading(false);
      }
    });
  };
  useEffect(retry, []);
  return (
    <main className="onboard">
      <BrandLogo height={110} />
      <h1>
        Chaque centième
        <br />
        <span>compte.</span>
      </h1>
      <p className="lead">L’application compétition des nageurs de l’ESN Seraing : résultats officiels, records et progression.</p>
      <div style={{ marginTop: 14 }}>
        <span className="free-tag">✓ Gratuit · sans pub · sans compte</span>
      </div>
      <div className="onboard-actions">
        {needKey && !loading ? (
          <ClubKeyPrompt renew={renew} onOpen={() => navigate('/', { replace: true })} />
        ) : (
        <>
        <div className="onboard-join" role="status">
          <span className="join-icon" aria-hidden="true">
            <Icon name={loading ? 'users' : 'info'} />
          </span>
          <div>
            <b>{loading ? 'Chargement des nageurs de l’ESN…' : 'Connexion internet nécessaire'}</b>
            <span>
              {loading
                ? 'Quelques secondes, la première fois seulement.'
                : 'Les nageurs du club se chargent dès que le téléphone est connecté à internet, la première fois seulement.'}
            </span>
          </div>
        </div>
        {!loading && (
          <button className="btn block" onClick={retry}>
            <Icon name="download" /> Réessayer
          </button>
        )}
        </>
        )}
        {!loading && <DemoInvite />}
      </div>
      <div className="features">
        {FEATURES.map((f) => (
          <div className="feature" key={f.title}>
            <span className="fi">
              <Icon name={f.icon} />
            </span>
            <div>
              <b>{f.title}</b>
              <span>{f.text}</span>
            </div>
          </div>
        ))}
      </div>
      <ClubPitch />
    </main>
  );
}
