import { useSyncExternalStore, type ReactNode } from 'react';
import type { Swimmer } from '../store/types';
import { canAddPhoto, photosVersion, subscribePhotos } from '../lib/photo';
import { pushDevice } from '../lib/push';
import { Icon } from './Icon';
import { SheetLayout, overlay } from './ui';

/*
 * Nageur du club sans photo : la fiche explique comment en ajouter une. La photo de l'application est celle de
 * la fiche swimrankings du nageur, que la famille met elle-même avec l'application gratuite SplashMe (même
 * éditeur que swimrankings) : demande d'accès à la fiche, puis appareil photo sur la photo de profil.
 * Une famille qui ne veut pas de photo peut masquer l'explication pour ce nageur (sur cet appareil).
 */

const KEY = 'esn-photo-aide-masquee';
const SPLASHME = {
  ios: 'https://apps.apple.com/app/id584805809',
  android: 'https://play.google.com/store/apps/details?id=com.splashme',
};

const hiddenListeners = new Set<() => void>();
let hiddenVersion = 0;

function hiddenIds(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function hideFor(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set([...hiddenIds(), id])]));
  } catch {
    /* stockage refusé : masqué jusqu'à la fermeture */
  }
  memoHidden.add(id);
  hiddenVersion++;
  hiddenListeners.forEach((l) => l());
}

const memoHidden = new Set<string>();
const isHidden = (id: string) => memoHidden.has(id) || hiddenIds().includes(id);

function subscribe(cb: () => void) {
  hiddenListeners.add(cb);
  const stop = subscribePhotos(cb);
  return () => {
    hiddenListeners.delete(cb);
    stop();
  };
}

/** Le nageur est du club, n'a pas de photo, et la famille n'a pas masqué l'explication. */
export function usePhotoMissing(swimmer: Swimmer): boolean {
  // Version des photos et des masquages : recalcul seulement quand l'une change
  const key = useSyncExternalStore(
    subscribe,
    () => `${photosVersion()}-${hiddenVersion}`,
    () => 'serveur',
  );
  // Hors connexion, une photo existante ne se charge pas : pas d'explication à tort
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  return key !== 'serveur' && online && canAddPhoto(swimmer) && !isHidden(swimmer.id);
}

function PhotoHelpSheet({ swimmer, close }: { swimmer: Swimmer; close: () => void }) {
  const device = pushDevice();
  const own = swimmer.gender === 'F' ? 'votre nageuse' : 'votre nageur';
  const stores =
    device === 'ios' ? (['ios'] as const) : device === 'android' ? (['android'] as const) : (['ios', 'android'] as const);
  const steps: { title: ReactNode; note: ReactNode }[] = [
    {
      title: 'Installez l’application gratuite SplashMe',
      note: (
        <span className="photo-help-stores">
          {stores.map((s) => (
            <a key={s} className="btn ghost small" href={SPLASHME[s]} target="_blank" rel="noopener noreferrer">
              <Icon name="external" /> {s === 'ios' ? 'App Store' : 'Google Play'}
            </a>
          ))}
        </span>
      ),
    },
    {
      title: 'Créez votre compte gratuit',
      note: (
        <>
          Onglet <span className="ui-key">Configurations</span>, compte SplashID, avec votre adresse e-mail ; confirmez avec le lien reçu
          (regardez dans les spams).
        </>
      ),
    },
    {
      title: (
        <>
          Onglet <span className="ui-key">Athlètes</span> : cherchez {swimmer.firstName} {swimmer.lastName.toUpperCase()}
        </>
      ),
      note: 'Et ouvrez sa fiche.',
    },
    {
      title: 'Demandez l’autorisation de modifier la fiche',
      note: `Indiquez que c’est ${own}, puis attendez que l’accès soit accepté.`,
    },
    {
      title: (
        <>
          Touchez l’appareil photo{' '}
          <span className="ui-key">
            <Icon name="camera" />
          </span>{' '}
          sur la photo de profil
        </>
      ),
      note: (
        <>
          Puis <span className="ui-key">Choose from Gallery</span> (une photo du téléphone) ou <span className="ui-key">Take Photo</span>. Visage bien
          au centre : la photo s’affiche dans un rond.
        </>
      ),
    },
  ];
  return (
    <SheetLayout title={`Photo de ${swimmer.firstName}`} onCancel={close} cancelLabel="Fermer">
      <p className="muted photo-help-intro">
        La photo vient de la fiche officielle de {swimmer.firstName} sur swimrankings.net. Pour l’ajouter, une seule fois, avec l’application
        SplashMe :
      </p>
      <ol className="guide-steps">
        {steps.map((st, i) => (
          <li key={i}>
            <span className="guide-n" aria-hidden="true">
              {i + 1}
            </span>
            <div>
              <div className="guide-title">{st.title}</div>
              <div className="guide-note">{st.note}</div>
            </div>
          </li>
        ))}
      </ol>
      <div className="section-foot">
        La photo apparaît ensuite toute seule ici, chez toutes les familles du club (fermez puis rouvrez l’application si besoin). Elle est
        aussi visible publiquement sur swimrankings.net ; pour l’enlever : <span className="ui-key">Delete Photo</span>, au même endroit.
      </div>
      <button
        type="button"
        className="btn ghost block"
        onClick={() => {
          hideFor(swimmer.id);
          close();
        }}
      >
        Ne plus proposer de photo pour {swimmer.firstName}
      </button>
    </SheetLayout>
  );
}

export function openPhotoHelp(swimmer: Swimmer) {
  overlay.sheet((close) => <PhotoHelpSheet swimmer={swimmer} close={close} />);
}
