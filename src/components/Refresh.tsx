import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from './Icon';
import { haptic } from '../lib/motion';
import { overlay } from './ui';
import { reloadClubCalendar } from './ClubCalendar';
import { forgetMeetDocs, syncLive } from '../lib/liveResults';
import { announceRefresh } from '../lib/refreshEvent';
import { refreshClubRoster } from '../screens/Club';
import { resultsMessage } from '../screens/autoResults';

/*
 * Actualiser l'application, d'un geste : bouton « Actualiser » en haut des onglets, ou tirer l'écran vers le
 * bas depuis le haut de la page (téléphone, tablette). Une seule action pour tout : nouvelle version de
 * l'application si elle est publiée (installée, puis l'application redémarre), résultats des compétitions,
 * liste du club et calendrier. Le reste du temps, tout se met à jour tout seul.
 */

let busy = false;
const listeners = new Set<() => void>();
function setBusy(v: boolean) {
  busy = v;
  for (const l of listeners) l();
}

/** Actualisation en cours (bouton qui tourne, geste inactif). */
export function useRefreshing(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => busy,
    () => busy,
  );
}

/** Application redémarrée sur sa nouvelle version par une actualisation : les données restent à relire. */
const RELOADED = 'esn-actualiser';
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const clock = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * Nouvelle version de l'application publiée : installée, puis l'application redémarre dessus (true). Sans
 * nouvelle version, ou installation trop longue (réseau faible : elle se terminera en arrière-plan), false.
 */
async function installUpdate(): Promise<boolean> {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  if (!reg) return false;
  await Promise.race([reg.update(), wait(6000)]).catch(() => {});
  const next = reg.installing ?? reg.waiting;
  if (!next) return false;
  overlay.toast('Nouvelle version de l’application : installation…', '⬇️');
  const activated = await new Promise<boolean>((done) => {
    const t = setTimeout(() => done(false), 20000);
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        clearTimeout(t);
        done(true);
      },
      { once: true },
    );
    next.addEventListener('statechange', () => {
      if (next.state === 'redundant') {
        clearTimeout(t);
        done(false);
      }
    });
    reg.waiting?.postMessage('SKIP_WAITING');
  });
  if (!activated) return false;
  try {
    sessionStorage.setItem(RELOADED, '1');
  } catch {
    /* les données se relisent à la prochaine actualisation */
  }
  location.reload();
  return true;
}

/** Résultats, liste du club et calendrier relus ; un message dit ce qui a changé. */
async function refreshData(updated: boolean): Promise<void> {
  forgetMeetDocs();
  const [sync] = await Promise.allSettled([syncLive({ force: true }), refreshClubRoster(), reloadClubCalendar()]);
  announceRefresh();
  const head = updated ? 'Application mise à jour · ' : '';
  if (sync.status === 'rejected') {
    overlay.toast(`${head}Résultats indisponibles pour le moment : nouvel essai dans quelques minutes`, '⚠️');
    return;
  }
  const r = sync.value;
  if (r.added) {
    overlay.toast(head + resultsMessage(r, 'nouveau'), '🏊');
    if (r.pbs) overlay.celebrate();
  } else if (r.entries) overlay.toast(head + resultsMessage({ added: r.entries, swimmers: r.entrySwimmers }, 'programme'), '📋');
  else overlay.toast(`${head}Tout est à jour (${clock()})`, updated ? '✨' : '✓');
}

let running: Promise<void> | null = null;

/** Au-delà, le bouton est libéré (réseau très lent) : la relecture se termine en arrière-plan. */
export const REFRESH_LIMIT_MS = 45000;

async function doRefresh(updated: boolean): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      overlay.toast('Pas de connexion internet : l’application montre les données de la dernière actualisation', '⚠️');
      return;
    }
    if (!updated && (await installUpdate())) return;
    await refreshData(updated);
  } catch {
    overlay.toast('Actualisation impossible pour le moment : réessayez dans un instant', '⚠️');
  }
}

/** Actualise toute l'application (bouton, geste). Une seule actualisation à la fois. */
export function refreshApp(opts: { updated?: boolean } = {}): Promise<void> {
  if (running) return running;
  setBusy(true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<void>((done) => {
    timer = setTimeout(() => {
      overlay.toast('Réseau lent : l’actualisation continue en arrière-plan, les nouveautés s’afficheront toutes seules', '⏳');
      done();
    }, REFRESH_LIMIT_MS);
  });
  // Libérée une fois terminée (même terminée aussitôt : hors connexion), ou au bout du temps maximum
  const p: Promise<void> = Promise.race([doRefresh(!!opts.updated), slow]).finally(() => {
    clearTimeout(timer);
    if (running === p) running = null;
    setBusy(false);
  });
  running = p;
  return p;
}

/** Lancement qui suit l'installation d'une nouvelle version par une actualisation : on termine (données). */
export function resumeRefresh(): void {
  let again = false;
  try {
    again = sessionStorage.getItem(RELOADED) === '1';
    sessionStorage.removeItem(RELOADED);
  } catch {
    /* rien à reprendre */
  }
  if (again) void refreshApp({ updated: true });
}

/** Bouton « Actualiser » en haut des onglets : l'icône seule sur téléphone, avec le mot sur un grand écran. */
export function RefreshButton() {
  const spinning = useRefreshing();
  return (
    <button type="button" className={`refresh-btn${spinning ? ' busy' : ''}`} onClick={() => void refreshApp()} disabled={spinning} aria-label={spinning ? 'Actualisation en cours' : 'Actualiser'} title="Actualiser : nouvelle version, résultats, liste du club">
      <Icon name="refresh" />
      <span className="refresh-label">{spinning ? 'Actualisation…' : 'Actualiser'}</span>
    </button>
  );
}

/** Bouton « Actualiser » à l'écran (haut des onglets) : c'est lui qui tourne pendant l'actualisation. */
function refreshButtonShown(): boolean {
  return [...document.querySelectorAll('.refresh-btn')].some((b) => {
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
  });
}

/** Distance à tirer (après amortissement) pour actualiser, et au plus. */
const THRESHOLD = 64;
const MAX = 96;

/**
 * Geste « tirer vers le bas » (écran tactile) : depuis le haut de la page, tirer l'écran fait descendre une
 * pastille ; relâchée assez bas, elle actualise l'application. Pas dans une fenêtre ouverte ni dans un champ.
 * En haut d'un onglet, la pastille remonte et le bouton « Actualiser » tourne (pas deux icônes) ; sur les
 * autres pages, elle reste sous la barre du haut le temps de l'actualisation.
 */
export function PullToRefresh() {
  const ref = useRef<HTMLDivElement>(null);
  const [holding, setHolding] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window.matchMedia !== 'function' || !window.matchMedia('(pointer: coarse)').matches) return;
    let startX = 0;
    let startY = 0;
    let pull = 0;
    let decided = false;
    let pulling = false;
    let frame = 0;
    const paint = () => {
      frame = 0;
      el.style.transition = 'none';
      el.style.transform = `translate(-50%, ${pull - 56}px) rotate(${pull * 3}deg)`;
      el.style.opacity = String(Math.min(1, pull / (THRESHOLD * 0.6)));
      const ready = pull >= THRESHOLD;
      // Seuil franchi : un tic sous le doigt, une seule fois
      if (ready && !el.classList.contains('ready')) haptic();
      el.classList.toggle('ready', ready);
    };
    const hide = () => {
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
      el.classList.remove('ready');
    };
    const blocked = (target: EventTarget | null) =>
      busy ||
      window.scrollY > 0 ||
      !!document.querySelector('.sheet-backdrop, .action-sheet') ||
      (target instanceof Element && !!target.closest('input, textarea, select, [contenteditable], .sheet, .no-pull'));
    const stop = () => {
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', cancel);
    };
    const move = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      const dy = t.clientY - startY;
      const dx = t.clientX - startX;
      if (!decided) {
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
        decided = true;
        // Seulement un geste vers le bas, franchement vertical, page tout en haut
        pulling = dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.5 && window.scrollY <= 0;
        if (!pulling) {
          stop();
          return;
        }
      }
      if (e.cancelable) e.preventDefault();
      pull = Math.min(MAX, Math.max(0, (dy - 8) * 0.5));
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const end = () => {
      stop();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (!pulling) return;
      pulling = false;
      if (pull < THRESHOLD) {
        hide();
        return;
      }
      if (refreshButtonShown()) {
        hide();
        void refreshApp();
        return;
      }
      // Pas de bouton à l'écran : pastille gardée en place, qui tourne, le temps de l'actualisation
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
      setHolding(true);
      void refreshApp().finally(() => {
        setHolding(false);
        hide();
      });
    };
    const cancel = () => {
      stop();
      pulling = false;
      hide();
    };
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1 || blocked(e.target)) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      pull = 0;
      decided = false;
      pulling = false;
      window.addEventListener('touchmove', move, { passive: false });
      window.addEventListener('touchend', end);
      window.addEventListener('touchcancel', cancel);
    };
    window.addEventListener('touchstart', start, { passive: true });
    return () => {
      window.removeEventListener('touchstart', start);
      stop();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div ref={ref} className={`ptr${holding ? ' holding' : ''}`} aria-hidden="true">
      <Icon name="refresh" />
    </div>
  );
}
