import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { getState, initStore } from './store/store';
import { ensureClub } from './screens/Club';
import { hasClubCalendar, loadClubCalendar } from './components/ClubCalendar';
import { initTheme } from './lib/theme';
// Polices embarquées (fonctionnent hors-ligne) : Barlow pour le texte, Barlow Condensed pour les titres et les temps
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './styles/global.css';

// Écran d'ouverture (logo) : visible au moins 0,9 s au premier lancement, puis fondu ; ensuite (données
// déjà sur le téléphone) 0,4 s seulement, l'application est prête plus tôt
function hideSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return document.documentElement.classList.remove('splash');
  const min = getState().swimmers.length ? 400 : 900;
  setTimeout(() => {
    splash.classList.add('hide');
    // Fond de la page : celui de l'application dès le début du fondu (posé par index.html pour l'écran d'ouverture)
    document.documentElement.classList.remove('splash');
    setTimeout(() => splash.remove(), 400);
  }, Math.max(0, min - performance.now()));
}

// Thème (déjà posé par index.html) : suivi du téléphone en automatique
initTheme();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Pendant l'écran d'ouverture : calendrier du club (sans copie sur le téléphone) et polices, chargés en
// même temps que les données. L'Accueil arrive complet, sans cadre ni texte qui se décale ensuite.
const calendarReady = hasClubCalendar() ? Promise.resolve() : Promise.race([loadClubCalendar(), wait(2500)]);
const fontsReady = document.fonts?.load
  ? Promise.race([
      Promise.allSettled(['400 16px Barlow', '500 16px Barlow', '600 16px Barlow', '700 16px Barlow', '600 16px "Barlow Condensed"', '700 16px "Barlow Condensed"'].map((f) => document.fonts.load(f))),
      wait(1500),
    ])
  : Promise.resolve();

// Données lues dans IndexedDB, puis liste du club chargée au premier lancement, avant le premier
// affichage (sous l'écran d'ouverture) : l'application arrive directement sur les nageurs de l'ESN
initStore()
  .then(() => Promise.race([Promise.all([ensureClub(), calendarReady, fontsReady]), wait(6000)]))
  .finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  hideSplash();
});

// Service worker : application disponible hors-ligne (production uniquement)
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  const reload = () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  };
  // Nouvelle version du service worker. Au lancement, la page vient déjà du réseau : c'est la
  // nouvelle version, rien à recharger (sinon l'écran d'ouverture passait deux fois). Si la page
  // est plus ancienne (application revenue de l'arrière-plan), elle est rechargée quand elle
  // repasse en arrière-plan : jamais sous les yeux.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
    (entry ? caches.match(entry, { ignoreSearch: true }) : Promise.resolve(undefined))
      .then((current) => {
        if (current) return;
        if (document.visibilityState === 'hidden') reload();
        else
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') reload();
          });
      })
      .catch(() => {});
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        // Retour dans l'application (iPhone : elle reste ouverte en arrière-plan) : vérifier les mises à jour
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      })
      .catch(() => {
        /* environnement sans service worker (aperçu, iframe…) */
      });
  });
}

// Demande un stockage persistant (évite l'effacement automatique des données)
if (navigator.storage?.persist) {
  navigator.storage.persisted?.().then((p) => {
    if (!p) navigator.storage.persist().catch(() => {});
  });
}
