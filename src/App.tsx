import { Crash } from './components/Crash';
import { Suspense, lazy, useEffect, useState, type CSSProperties } from 'react';
import { isDemo } from './lib/demo';
import { DemoBanner } from './components/Demo';
import { getState, useData } from './store/store';
import { useRoute, navigate } from './router';
import { UiHost, overlay } from './components/ui';
import { isSyncing, mirroredChanged, shouldAutoSyncLive, syncLive, type LiveSyncResult } from './lib/liveResults';
import { Icon, type IconName } from './components/Icon';
import { SidebarExtras } from './components/SidebarExtras';
import { openGlobalSearch } from './components/GlobalSearch';
import { smooth } from './lib/motion';
import { syncThemeColor } from './lib/theme';
import { PullToRefresh, resumeRefresh } from './components/Refresh';
import { Today } from './screens/Today';
import { SwimmerTab } from './screens/Home';
import { SwimmerHistory, SwimmerProfile } from './screens/Swimmer';
import { APP_VERSION } from './version';
import { Onboarding } from './screens/Onboarding';
import { ensureClub, refreshClubRoster } from './screens/Club';
import { ClubHome } from './screens/ClubHome';
import { pushTargets, refreshPush } from './lib/push';
import { resultsMessage } from './screens/autoResults';
import { loadClubCalendar } from './components/ClubCalendar';
import { isClubCompetitionDay } from './lib/clubCalendar';
import { todayISO } from './lib/dates';
import { installedApp, pingUsage } from './lib/usage';
import type { Course, Stroke } from './store/types';

// Écrans chargés à leur première ouverture (code plus léger au démarrage ; ils restent disponibles hors ligne,
// le service worker garde tous les fichiers de l'application)
const AgendaScreen = lazy(() => import('./screens/Meets').then((m) => ({ default: m.AgendaScreen })));
const ResultsScreen = lazy(() => import('./screens/Meets').then((m) => ({ default: m.ResultsScreen })));
const MeetDetail = lazy(() => import('./screens/Meets').then((m) => ({ default: m.MeetDetail })));
const Poolside = lazy(() => import('./screens/Poolside').then((m) => ({ default: m.Poolside })));
const Relays = lazy(() => import('./screens/Relays').then((m) => ({ default: m.Relays })));
const Records = lazy(() => import('./screens/Records').then((m) => ({ default: m.Records })));
const Rankings = lazy(() => import('./screens/Records').then((m) => ({ default: m.Rankings })));
const ClubDirectoryScreen = lazy(() => import('./screens/Club').then((m) => ({ default: m.ClubDirectoryScreen })));
const ClubRecords = lazy(() => import('./screens/ClubRecords').then((m) => ({ default: m.ClubRecords })));
const ClubWeekendScreen = lazy(() => import('./screens/ClubWeekend').then((m) => ({ default: m.ClubWeekendScreen })));
const EventDetail = lazy(() => import('./screens/EventDetail').then((m) => ({ default: m.EventDetail })));
const Progression = lazy(() => import('./screens/Progression').then((m) => ({ default: m.Progression })));
const RaceSim = lazy(() => import('./screens/RaceSim').then((m) => ({ default: m.RaceSim })));
const SwimDetail = lazy(() => import('./screens/SwimDetail').then((m) => ({ default: m.SwimDetail })));
const Settings = lazy(() => import('./screens/Settings').then((m) => ({ default: m.Settings })));
const About = lazy(() => import('./screens/Settings').then((m) => ({ default: m.About })));
const LevelsScreen = lazy(() => import('./screens/Levels').then((m) => ({ default: m.LevelsScreen })));
const ChampionshipsScreen = lazy(() => import('./screens/Championships').then((m) => ({ default: m.ChampionshipsScreen })));

type Tab = { id: string; path: string; label: string; icon: IconName };
/**
 * Cinq onglets, dans l'ordre où un parent cherche : ce qui se passe maintenant (Accueil), ce qui arrive (Agenda),
 * ce qui s'est passé (Résultats), où en est son nageur (Nageur), le fonctionnement du club (Club). Les réglages
 * s'ouvrent par l'engrenage en haut de chaque onglet (et dans la barre latérale sur ordinateur).
 */
const TABS: Tab[] = [
  { id: 'home', path: '/', label: 'Accueil', icon: 'home' },
  { id: 'agenda', path: '/agenda', label: 'Agenda', icon: 'calendar' },
  { id: 'results', path: '/resultats', label: 'Résultats', icon: 'trophy' },
  { id: 'swimmer', path: '/nageur', label: 'Nageur', icon: 'person' },
  { id: 'club', path: '/esn', label: 'Club', icon: 'users' },
];

/** Onglet de la dernière page rattachée à un onglet : une fiche (compétition, course, nageur) ouverte depuis
 * l'Agenda garde l'Agenda en surbrillance. */
let lastTab = 'home';

function activeTab(path: string[]): string {
  const p = path[0] ?? '';
  switch (p) {
    case '':
      return (lastTab = 'home');
    case 'agenda':
      return (lastTab = 'agenda');
    case 'resultats':
    case 'club-weekend':
      return (lastTab = 'results');
    case 'nageur':
    case 'records':
    case 'progress':
      return (lastTab = 'swimmer');
    case 'esn':
    case 'club':
      return (lastTab = 'club');
    case 'settings':
    case 'about':
      return (lastTab = 'settings');
    case 'club-records':
    case 'rankings':
      // Records et classements du club : depuis Résultats, ou depuis la fiche d'un nageur
      return lastTab === 'swimmer' ? 'swimmer' : (lastTab = 'results');
    default:
      // Compétition, course, fiche d'un nageur, niveaux, championnats : l'onglet d'où on vient
      return lastTab === 'settings' ? 'home' : lastTab;
  }
}

/**
 * « / » : champ de recherche de la page (ou de la fenêtre ouverte) ; sans recherche sur la page, celle des
 * nageurs du club (Club › Nageurs de l'ESN), dès qu'elle est affichée.
 */
function focusSearch(inSheet: boolean) {
  const find = () =>
    [...document.querySelectorAll<HTMLInputElement>(inSheet ? '.sheet input[type="search"]' : 'main input[type="search"]')].find(
      (el) => el.offsetParent !== null,
    );
  const here = find();
  if (here || inSheet) {
    here?.focus();
    return;
  }
  navigate('/club');
  let tries = 0;
  const wait = () => {
    const el = find();
    if (el) {
      el.focus();
      el.scrollIntoView({ block: 'center' });
    } else if (++tries < 60) requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
}

function Screen({ path, query }: { path: string[]; query: URLSearchParams }) {
  const [a, b, c, d, e] = path;
  switch (a) {
    case undefined:
      return <Today />;
    case 'agenda':
      return <AgendaScreen />;
    case 'resultats':
      return <ResultsScreen />;
    case 'nageur':
      return <SwimmerTab />;
    case 'meets':
      // Ancien onglet Compétitions (liens des notifications, anciennes infos du club) : résultats d'un nageur
      // (« ?vue=mine ») ou calendrier
      return <Redirect to={query.get('vue') === 'mine' ? '/resultats?vue=mine' : '/agenda'} />;
    case 'meet':
      if (c === 'bassin') return <Poolside id={b} key={`bassin-${b}`} />;
      if (c === 'relais') return <Relays id={b} key={`relais-${b}`} />;
      return <MeetDetail id={b} key={b} />;
    case 'live':
      return <LiveRedirect liveId={b} poolside={c === 'bassin'} />;
    case 'records':
      // Meilleurs temps d'un nageur (Nageur › Tout voir) ; l'ancien « Tout le club » est dans Résultats
      return query.get('vue') === 'club' ? <Redirect to="/resultats?vue=club" /> : <Records />;
    case 'rankings':
      return <Rankings />;
    case 'club-records':
      return <ClubRecords />;
    case 'club-weekend':
      return <ClubWeekendScreen />;
    case 'progress':
      return <Progression />;
    case 'levels':
      return <LevelsScreen />;
    case 'championships':
      return <ChampionshipsScreen />;
    case 'event':
      return <EventDetail key={path.join('/')} swimmerId={b} course={c as Course} distance={Number(d)} stroke={e as Stroke} />;
    case 'course':
      return <RaceSim key={query.toString()} query={query} />;
    case 'swim':
      return <SwimDetail id={b} key={b} />;
    case 'swimmer':
      return c === 'history' ? <SwimmerHistory id={b} key={`h${b}`} /> : <SwimmerProfile id={b} key={b} />;
    case 'settings':
      return <Settings />;
    case 'about':
      return <About />;
    case 'club':
      // Nageurs de l'ESN : liste complète, recherche et filtres (Club › Nageurs de l'ESN)
      return <ClubDirectoryScreen />;
    case 'esn':
      return <ClubHome />;
    default:
      return <Today />;
  }
}

/** Ancienne adresse : remplacée par la nouvelle dans l'historique (le bouton Retour n'y revient pas). */
function Redirect({ to }: { to: string }) {
  useEffect(() => {
    navigate(to, { replace: true });
  }, [to]);
  return null;
}

/**
 * Lien d'une notification du robot (#/live/<id swimrankings>) : page de la compétition si elle est déjà dans
 * l'application, sinon les compétitions de mes nageurs (elle y arrive avec la mise à jour en arrière-plan).
 */
function LiveRedirect({ liveId, poolside }: { liveId?: string; poolside?: boolean }) {
  const meets = useData().meets;
  useEffect(() => {
    const meet = liveId ? meets.find((m) => m.liveId === liveId) : undefined;
    // Rappel « À l'appel » groupé : directement le bord de bassin de la compétition
    navigate(meet ? `/meet/${meet.id}${poolside ? '/bassin' : ''}` : '/resultats?vue=mine', { replace: true });
  }, [liveId, meets, poolside]);
  return null;
}

/** Onglet touché : s'il est déjà affiché, la page remonte en haut (habitude des applications du téléphone). */
function openTab(path: string) {
  const here = location.hash.replace(/^#/, '').split('?')[0] || '/';
  if (here === path) window.scrollTo({ top: 0, behavior: smooth() });
  else navigate(path);
}

export function App() {
  const route = useRoute();
  const data = useData();

  const showOnboarding = data.swimmers.length === 0 && !data.settings.onboarded && route.path[0] !== 'about';

  // Écrans des onglets et pages les plus ouvertes : téléchargés quand l'appli est au repos, pour qu'ils
  // s'affichent (et glissent) sans page blanche au premier toucher
  useEffect(() => {
    const load = () => {
      void import('./screens/Meets');
      void import('./screens/Club');
      void import('./screens/Records');
      void import('./screens/EventDetail');
      void import('./screens/Progression');
      void import('./screens/Settings');
      void import('./screens/SwimDetail');
      void import('./screens/Poolside');
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const timer = setTimeout(() => (w.requestIdleCallback ? w.requestIdleCallback(load, { timeout: 4000 }) : load()), 1500);
    return () => clearTimeout(timer);
  }, []);

  // Résultats du club : vérification discrète à l'ouverture et au retour dans l'app
  useEffect(() => {
    // Mise à jour silencieuse : un message seulement quand un nageur suivi a de nouveaux résultats
    // (ou un programme de compétition) ; la liste du club et les autres nageurs se mettent à jour sans rien dire
    const notify = (r: LiveSyncResult) => {
      const followed = new Set(getState().swimmers.filter((s) => s.relation === 'child' || s.favorite).map((s) => s.id));
      const mine = (list: LiveSyncResult['swimmers']) => list.some((x) => followed.has(x.swimmer.id));
      if (r.added && mine(r.swimmers)) {
        overlay.toast(resultsMessage(r, 'nouveau'), '🏊');
        if (r.pbs) overlay.celebrate();
      } else if (r.entries && mine(r.entrySwimmers)) {
        overlay.toast(resultsMessage({ added: r.entries, swimmers: r.entrySwimmers }, 'programme'), '📋');
      }
    };
    const run = () => {
      // hors-ligne ou site indisponible : nouvel essai à la prochaine ouverture
      // Jour de compétition au calendrier du club : toutes les 5 minutes, pour la trouver et suivre les résultats ;
      // application à l'écran : aussi dès qu'une nouvelle feuille de la compétition est copiée avec le site (vérifié chaque minute)
      loadClubCalendar()
        .then(async (cal) => {
          if (isSyncing()) return;
          const day = isClubCompetitionDay(cal, todayISO());
          const due =
            shouldAutoSyncLive(day) || (day && document.visibilityState === 'visible' && getState().swimmers.length > 0 && (await mirroredChanged()));
          if (due && !isSyncing()) return syncLive().then(notify);
        })
        .catch(() => {});
    };
    const t = setTimeout(run, 1500);
    // Pendant une compétition, vérification régulière tant que l'app est ouverte
    const every = setInterval(run, 60 * 1000);
    const onVisible = () => document.visibilityState === 'visible' && run();
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(t);
      clearInterval(every);
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [data.swimmers.length]);

  // Notifications : abonnement tenu à jour avec les nageurs suivis (et renouvelé s'il a expiré)
  const followKey = pushTargets(data)
    .map((s) => s.id)
    .join(',');
  useEffect(() => {
    const run = () => void refreshPush(pushTargets(getState())).catch(() => {});
    const t = setTimeout(run, 2500);
    window.addEventListener('online', run);
    return () => {
      clearTimeout(t);
      window.removeEventListener('online', run);
    };
  }, [followKey]);

  // Compteur anonyme d'utilisation : une fois par jour au plus, sans identifiant (Réglages › À propos)
  useEffect(() => {
    const t = setTimeout(() => {
      const club = getState().settings.club;
      void pingUsage(todayISO(), isDemo() ? 'demo' : club?.code && !club.expired ? 'club' : 'visiteur', installedApp()).catch(() => {});
    }, 6000);
    return () => clearTimeout(t);
  }, []);

  // Nouvelle version installée par « Actualiser » : l'application a redémarré, on relit les données
  useEffect(() => {
    const t = setTimeout(resumeRefresh, 600);
    return () => clearTimeout(t);
  }, []);

  // Liste des membres du club : nouvelle version publiée par le club → mise à jour
  useEffect(() => {
    let last = 0;
    const run = () => {
      last = Date.now();
      refreshClubRoster().catch(() => {});
    };
    const t = setTimeout(run, 800);
    // Application laissée ouverte, ou lancée hors connexion : relue au retour du réseau et à l'écran (toutes les 30 minutes au plus)
    const onVisible = () => document.visibilityState === 'visible' && last && Date.now() - last > 30 * 60000 && run();
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(t);
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // La liste du club se charge toute seule avec la clé du lien d'invitation ou celle gardée sur le
  // téléphone (au lancement, et dès que le téléphone retrouve internet si le premier lancement s'est fait hors connexion)
  useEffect(() => {
    void ensureClub();
    const retry = () => void ensureClub();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);

  // Lien d'invitation (…?cle=…) et anciens liens (…?code=… ou #/…?code=…) : la clé, lue au chargement
  // (src/lib/clubKey.ts) puis gardée sur le téléphone, est retirée de l'adresse
  const legacyCode = route.query.get('cle') ?? route.query.get('code');
  useEffect(() => {
    if (legacyCode) navigate(route.path[0] === 'club' || !route.path.length ? '/' : `/${route.path.join('/')}`, { replace: true });
  }, [legacyCode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!location.search) return;
    try {
      history.replaceState(history.state, '', `${location.pathname}${location.hash}`);
    } catch {
      /* ignore */
    }
  }, []);

  // Changement de page : le focus (resté sur un bouton disparu) passe au titre de la nouvelle page, que
  // les lecteurs d'écran annoncent
  const pageKey = route.path.join('/');
  useEffect(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    // Écran chargé à sa première ouverture : son titre arrive un peu plus tard
    const focusTitle = () => {
      if (document.activeElement && document.activeElement !== document.body) return true;
      const h = document.querySelector<HTMLElement>('.main h1');
      if (!h) return false;
      h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
      return true;
    };
    const t = setTimeout(() => focusTitle() || (t2 = window.setTimeout(focusTitle, 400)), 0);
    let t2 = 0;
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
    };
  }, [pageKey]);

  // Fin de l'écran de bienvenue : on repart du haut de la page
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [showOnboarding]);

  // Clavier (ordinateur) : Ctrl+K (ou ⌘K) cherche dans toute l'application, « / » cherche un nageur, Alt+1 à Alt+5 ouvrent les onglets
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!document.querySelector('.sheet, .action-sheet')) openGlobalSearch();
        return;
      }
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (typing || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      const sheetOpen = !!document.querySelector('.sheet');
      if (e.altKey && /^Digit[1-5]$/.test(e.code)) {
        if (sheetOpen) return;
        e.preventDefault();
        navigate(TABS[Number(e.code.slice(5)) - 1].path);
      } else if (e.key === '/' && !e.altKey) {
        e.preventDefault();
        focusSearch(sheetOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (showOnboarding) {
    return (
      <>
        <Onboarding />
        <ScrollTop />
        <UiHost />
      </>
    );
  }

  const tab = activeTab(route.path);
  const demo = isDemo();

  return (
    <div className={`app${demo ? ' demo' : ''}`}>
      <button
        type="button"
        className="skip-link"
        onClick={() => {
          const h = document.querySelector<HTMLElement>('.main h1');
          h?.setAttribute('tabindex', '-1');
          h?.focus();
        }}
      >
        Aller au contenu
      </button>
      {/* Ordinateur (application installée) : barre de titre de la fenêtre, au bleu du club, pour la déplacer */}
      <div className="titlebar" aria-hidden="true">
        <img src="./icons/favicon-64.png" alt="" width="18" height="18" />
        ESN Compétition
      </div>
      <nav className="sidebar" aria-label="Navigation principale">
        <div className="side-tabs">
        {/* Pastille de l'onglet actif : glisse d'une entrée à l'autre */}
        <span
          className={`side-pill${TABS.some((t) => t.id === tab) ? '' : ' off'}`}
          style={{ '--i': Math.max(0, TABS.findIndex((t) => t.id === tab)) } as CSSProperties}
          aria-hidden="true"
        />
        {TABS.map((t, i) => (
          <button
            key={t.id}
            className={`side-item${tab === t.id ? ' active' : ''}`}
            onClick={() => openTab(t.path)}
            aria-current={tab === t.id ? 'page' : undefined}
            aria-keyshortcuts={`Alt+${i + 1}`}
            title={`${t.label} (Alt+${i + 1})`}
          >
            <Icon name={t.icon} />
            {t.label}
          </button>
        ))}
        </div>
        <SidebarExtras tab={tab} />
        <button
          className={`side-item side-settings${tab === 'settings' ? ' active' : ''}`}
          onClick={() => navigate('/settings')}
          aria-current={tab === 'settings' ? 'page' : undefined}
        >
          <Icon name="gear" />
          Réglages
        </button>
        <div className="sidebar-foot">
          ESN Compétition {APP_VERSION}
          <br />
          Gratuit · données sur votre appareil
        </div>
      </nav>
      <main className="main" id="contenu" key={route.path.join('/') || 'home'}>
        {demo && <DemoBanner />}
        <Suspense fallback={<div className="page" aria-busy="true" />}>
          <Crash pageKey={pageKey}>
            <Screen path={route.path} query={route.query} />
          </Crash>
        </Suspense>
      </main>
      <div className="tabbar-fade" aria-hidden="true" />
      <nav className="tabbar" aria-label="Navigation principale">
        {/* Pastille de l'onglet actif : glisse d'un onglet à l'autre */}
        <span
          className={`tab-pill${TABS.some((t) => t.id === tab) ? '' : ' off'}`}
          style={{ '--i': Math.max(0, TABS.findIndex((t) => t.id === tab)) } as CSSProperties}
          aria-hidden="true"
        />
        {TABS.map((t) => (
          <button key={t.id} className={`tab${tab === t.id ? ' active' : ''}`} onClick={() => openTab(t.path)} aria-current={tab === t.id ? 'page' : undefined}>
            <Icon name={t.icon} />
            {t.label}
          </button>
        ))}
      </nav>
      <ScrollTop />
      <PullToRefresh />
      <UiHost />
    </div>
  );
}

/**
 * Bouton « Remonter » : en bas à droite, au-dessus de la barre d'onglets, semi-transparent, dès qu'on a fait
 * défiler un écran ; ramène en haut de la page (sans animation si le téléphone réduit les animations).
 */
function ScrollTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setShow(window.scrollY > window.innerHeight * 0.8);
        // Zone de l'heure (application installée) : l'en-tête du club passe sous l'heure tant qu'il est en haut ;
        // une fois défilé, zone de la couleur du fond (bleue seulement sous la barre de titre de l'ordinateur)
        const head = document.querySelector('.page-head:not(.plain)');
        const strip = parseFloat(getComputedStyle(document.body, '::before').height) || 0;
        document.documentElement.classList.toggle('past-head', !head || head.getBoundingClientRect().bottom <= strip + 8);
        syncThemeColor();
      });
    };
    onScroll();
    // Nouvel écran (sans défilement) : l'en-tête est mesuré une fois affiché
    let later = window.setTimeout(onScroll, 600);
    const onRoute = () => {
      window.clearTimeout(later);
      later = window.setTimeout(onScroll, 450);
      onScroll(); // tout de suite aussi : pas de bande foncée sous l'heure au retour sur un onglet
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('hashchange', onRoute);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('hashchange', onRoute);
      window.clearTimeout(later);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <button
      className={`scroll-top${show ? ' show' : ''}`}
      aria-label="Remonter en haut de la page"
      aria-hidden={!show}
      tabIndex={show ? 0 : -1}
      onClick={(e) => {
        window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        // Le bouton se masque en haut de page : le focus revient au début de la page
        e.currentTarget.blur();
      }}
    >
      <Icon name="arrowUp" />
    </button>
  );
}
