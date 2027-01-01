import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';
import { haptic } from '../lib/motion';
import { useTheme } from '../lib/theme';
import { markPhotoFailed, markPhotoLoaded, photoFailed, swimmerPhotoUrls } from '../lib/photo';
import { bindLayers, goBack, isLayerAbove, popLayer, pushLayer, useRoute } from '../router';
import { STROKE_BY_ID } from '../lib/events';
import { formatDelta, formatDeltaPct } from '../lib/time';
import { getState } from '../store/store';
import type { Round, Stroke, Swimmer } from '../store/types';

/* ------------------------------------------------------------------------ */
/* Hôte global : feuilles modales, confirmations, toasts, confettis          */
/* ------------------------------------------------------------------------ */

interface SheetEntry {
  id: number;
  render: (close: () => void) => ReactNode;
  closing: boolean;
  /** Entrée d'historique de la fenêtre (bouton retour). */
  layer: string;
}
interface ActionEntry {
  id: number;
  title?: string;
  message?: string;
  actions: { label: string; destructive?: boolean; onSelect: () => void }[];
  cancelLabel: string;
  onCancel?: () => void;
  layer?: string;
}
interface ToastEntry {
  id: number;
  text: string;
  icon?: string;
}

interface UiState {
  sheets: SheetEntry[];
  action: ActionEntry | null;
  toast: ToastEntry | null;
  confetti: number;
}

let ui: UiState = { sheets: [], action: null, toast: null, confetti: 0 };
const uiListeners = new Set<() => void>();
let seq = 1;
const setUi = (patch: Partial<UiState>) => {
  ui = { ...ui, ...patch };
  uiListeners.forEach((l) => l());
};

/** Ferme une feuille ; fermée par un bouton (pas par le bouton retour), elle retire son entrée d'historique. */
function closeSheet(id: number, fromHistory = false) {
  const entry = ui.sheets.find((s) => s.id === id);
  if (!entry || entry.closing) return;
  setUi({ sheets: ui.sheets.map((s) => (s.id === id ? { ...s, closing: true } : s)) });
  setTimeout(() => setUi({ sheets: ui.sheets.filter((s) => s.id !== id) }), 230);
  if (!fromHistory) popLayer(entry.layer);
}

/** Ferme la confirmation ouverte, puis lance l'action choisie (ou l'annulation). */
function dismissAction(run?: () => void, fromHistory = false) {
  const a = ui.action;
  if (!a) return;
  setUi({ action: null });
  if (!fromHistory && a.layer) popLayer(a.layer);
  run?.();
}

// Bouton retour (Android, navigateur, geste de Safari) : il ferme les fenêtres au lieu de changer de page
bindLayers({
  isOpen: (token) => ui.sheets.some((s) => s.layer === token && !s.closing) || ui.action?.layer === token,
  closeAbove: (token) => {
    if (ui.action?.layer && isLayerAbove(ui.action.layer, token)) dismissAction(ui.action.onCancel, true);
    for (const s of [...ui.sheets].reverse()) if (!s.closing && isLayerAbove(s.layer, token)) closeSheet(s.id, true);
  },
});

/** Durée d'un message : le temps de le lire (2,6 s au moins, 9 s au plus). */
export const toastMs = (text: string) => Math.min(9000, Math.max(2600, 1200 + text.length * 60));

export const overlay = {
  /** Ouvre une feuille modale ; renvoie une fonction de fermeture. */
  sheet(render: (close: () => void) => ReactNode): () => void {
    const id = seq++;
    setUi({ sheets: [...ui.sheets, { id, render, closing: false, layer: pushLayer() }] });
    return () => closeSheet(id);
  },

  actions(opts: Omit<ActionEntry, 'id' | 'cancelLabel' | 'layer'> & { cancelLabel?: string }) {
    if (ui.action) dismissAction(ui.action.onCancel);
    setUi({ action: { ...opts, cancelLabel: opts.cancelLabel ?? 'Annuler', id: seq++, layer: pushLayer() } });
  },

  confirm(opts: { title: string; message?: string; confirmLabel: string; destructive?: boolean }): Promise<boolean> {
    return new Promise((resolve) => {
      overlay.actions({
        title: opts.title,
        message: opts.message,
        actions: [{ label: opts.confirmLabel, destructive: opts.destructive, onSelect: () => resolve(true) }],
        onCancel: () => resolve(false),
      });
    });
  },

  toast(text: string, icon = '✓') {
    const id = seq++;
    setUi({ toast: { id, text, icon } });
    setTimeout(() => {
      if (ui.toast?.id === id) setUi({ toast: null });
    }, toastMs(text));
  },

  celebrate() {
    // Réglage « Célébrer les records » désactivé : ni confettis ni vibration
    if (!getState().settings.celebrate) return;
    setUi({ confetti: ui.confetti + 1 });
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate?.([30, 40, 30]);
      } catch {
        /* ignore */
      }
    }
  },
};

function useUi(): UiState {
  return useSyncExternalStore(
    (l) => {
      uiListeners.add(l);
      return () => uiListeners.delete(l);
    },
    () => ui,
  );
}

/**
 * Le glissé (dx, dy depuis le début du toucher) peut-il faire défiler un élément de la fenêtre
 * ouverte, sous le doigt ? Une liste en butée (tout en haut et on tire vers le bas, ou tout en bas
 * et on pousse vers le haut) ne défile plus : le geste n'est alors transmis à rien d'autre.
 */
function canScrollInside(target: EventTarget | null, dx: number, dy: number): boolean {
  let el = target instanceof Element ? target : null;
  if (el?.closest('input[type="range"]')) return true;
  const vertical = Math.abs(dy) >= Math.abs(dx);
  while (el && el !== document.body) {
    const st = getComputedStyle(el);
    if (vertical) {
      if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 1) {
        if (dy > 0) return el.scrollTop > 0;
        if (dy < 0) return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
        return true;
      }
    } else if (/(auto|scroll)/.test(st.overflowX) && el.scrollWidth > el.clientWidth + 1) return true;
    if (el.classList.contains('sheet') || el.classList.contains('action-sheet')) return false;
    el = el.parentElement;
  }
  return false;
}

/**
 * Page figée derrière une fenêtre ouverte, à sa place : sur iPhone, le clavier de la recherche (champ
 * focalisé à l'ouverture) faisait défiler la page derrière la fenêtre. Position rendue à la fermeture ;
 * scrollMemory lit --lock-y si on change de page depuis la fenêtre.
 */
let pageLock: { y: number } | null = null;
function lockPage() {
  if (pageLock) return;
  const y = Math.max(0, Math.round(window.scrollY));
  pageLock = { y };
  const root = document.documentElement;
  root.style.setProperty('--lock-y', `${y}px`);
  root.classList.add('scroll-lock');
}
function unlockPage(restore: boolean) {
  if (!pageLock) return;
  const { y } = pageLock;
  pageLock = null;
  const root = document.documentElement;
  root.classList.remove('scroll-lock');
  root.style.removeProperty('--lock-y');
  if (restore && y) window.scrollTo({ top: y, behavior: 'instant' });
}

export function UiHost() {
  const state = useUi();
  const anyOpen = state.sheets.length > 0 || !!state.action;
  // Nouvelle page ouverte depuis une fenêtre (résultat de recherche) : elle part de son propre haut, sans
  // reprendre la position de l'ancienne (avant le déblocage ci-dessous, d'où l'ordre des deux effets)
  const raw = useRoute().raw;
  const lockedRaw = useRef(raw);
  useLayoutEffect(() => {
    if (lockedRaw.current === raw) return;
    lockedRaw.current = raw;
    unlockPage(false);
  }, [raw]);
  useLayoutEffect(() => {
    if (anyOpen) {
      lockedRaw.current = raw;
      lockPage();
    } else unlockPage(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyOpen]);
  // Fenêtre ouverte : la page derrière n'est plus atteignable au clavier ni par un lecteur d'écran
  useEffect(() => {
    const root = document.getElementById('root');
    if (root) root.inert = anyOpen;
  }, [anyOpen]);
  useEffect(() => {
    if (!anyOpen) return;
    // Fenêtre ouverte : un glissé ne fait défiler que la liste de la fenêtre, et seulement si elle
    // peut encore défiler dans ce sens. Sinon rien ne bouge : ni la page derrière, ni (iPhone, clavier
    // ouvert) la zone visible, qui emportait la fenêtre avec elle pendant la saisie.
    let x0 = 0;
    let y0 = 0;
    const onStart = (e: TouchEvent) => {
      x0 = e.touches[0]?.clientX ?? 0;
      y0 = e.touches[0]?.clientY ?? 0;
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !e.cancelable) return;
      const dx = e.touches[0].clientX - x0;
      const dy = e.touches[0].clientY - y0;
      if (!canScrollInside(e.target, dx, dy)) e.preventDefault();
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
    };
  }, [anyOpen]);

  // Clavier ouvert (iPhone) : la page garde sa hauteur, seule la zone visible rétrécit. Les feuilles
  // se placent au-dessus du clavier grâce à --kb (hauteur du clavier) et --vvh (hauteur visible).
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement.style;
    const update = () => {
      root.setProperty('--vvh', `${Math.round(vv.height)}px`);
      root.setProperty('--kb', `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (ui.action) dismissAction(ui.action.onCancel);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const top = state.sheets.filter((s) => !s.closing).at(-1)?.id;
  return createPortal(
    <>
      {state.sheets.map((s) => (
        <SheetFrame key={s.id} entry={s} covered={!!state.action || s.id !== top} />
      ))}
      {state.action && <ActionSheet action={state.action} />}
      {/* Zone d'annonce toujours présente : un message qui y arrive est lu par les lecteurs d'écran */}
      <div className="toast-wrap" role="status" aria-live="polite" aria-atomic="true">
        {state.toast && (
          <div className="toast" key={state.toast.id}>
            <span className="t-icon" aria-hidden="true">
              {state.toast.icon}
            </span>
            {state.toast.text}
          </div>
        )}
      </div>
      {state.confetti > 0 && <Confetti key={state.confetti} />}
    </>,
    document.body,
  );
}

/** Focus donné à la fenêtre à son ouverture, rendu à ce qui l'a ouverte à sa fermeture. */
function useDialogFocus(ref: { current: HTMLElement | null }, first?: () => HTMLElement | null | undefined) {
  // Élément qui avait le focus avant l'ouverture, relevé au premier rendu (avant un éventuel autoFocus)
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  useEffect(() => {
    // Champ déjà focalisé dans la fenêtre (recherche avec autoFocus : clavier de l'iPhone) : on n'y touche pas
    if (!ref.current?.contains(document.activeElement)) (first?.() ?? ref.current)?.focus({ preventScroll: true });
    return () => {
      // Après le démontage, le temps que la page redevienne atteignable (root.inert retiré)
      requestAnimationFrame(() => {
        if (opener?.isConnected && !opener.closest('[inert]')) opener.focus({ preventScroll: true });
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function ActionSheet({ action }: { action: NonNullable<UiState['action']> }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useDialogFocus(ref, () => ref.current?.querySelector<HTMLElement>('button.cancel'));
  return (
        <>
          <div
            className="sheet-backdrop"
            style={{ zIndex: 120 }}
            onClick={() => dismissAction(action.onCancel)}
          />
          <div
            ref={ref}
            className="action-sheet"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={action.title ? `${id}-t` : undefined}
            aria-describedby={action.message ? `${id}-m` : undefined}
            aria-label={action.title ? undefined : action.cancelLabel}
          >
            <div className="group">
              {(action.title || action.message) && (
                <div className="msg">
                  {action.title && <strong id={`${id}-t`}>{action.title}</strong>}
                  {action.message && <span id={`${id}-m`}>{action.message}</span>}
                </div>
              )}
              {action.actions.map((a) => (
                <button
                  key={a.label}
                  className={a.destructive ? 'destructive' : ''}
                  onClick={() => dismissAction(a.onSelect)}
                >
                  {a.label}
                </button>
              ))}
            </div>
            <div className="group cancel">
              <button
                className="cancel"
                onClick={() => dismissAction(action.onCancel)}
              >
                {action.cancelLabel}
              </button>
            </div>
          </div>
        </>
  );
}

/**
 * Feuille fermée d'un glissé vers le bas, depuis son en-tête (la barrette grise) : elle suit le doigt, se
 * ferme si on la tire assez loin ou d'un geste vif, sinon revient en place. Au toucher seulement.
 */
function useSwipeToClose(ref: { current: HTMLDivElement | null }, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const backdrop = el.previousElementSibling instanceof HTMLElement ? el.previousElementSibling : null;
    let id: number | null = null;
    let y0 = 0;
    let t0 = 0;
    let dy = 0;
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (e.pointerType === 'mouse' || !t.closest('.sheet-head') || t.closest('button, a, input, select, textarea')) return;
      id = e.pointerId;
      y0 = e.clientY;
      t0 = performance.now();
      dy = 0;
      try {
        el.setPointerCapture(id);
      } catch {
        /* pointeur déjà relâché */
      }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      dy = Math.max(0, e.clientY - y0);
      el.style.animation = 'none';
      el.style.transition = 'none';
      el.style.transform = `translateY(${dy}px)`;
      if (backdrop) {
        backdrop.style.transition = 'none';
        backdrop.style.opacity = String(1 - Math.min(1, dy / Math.max(1, el.offsetHeight)) * 0.8);
      }
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      const speed = dy / Math.max(1, performance.now() - t0);
      if (e.type === 'pointerup' && (dy > Math.min(140, el.offsetHeight * 0.3) || (speed > 0.5 && dy > 30))) {
        // Fermeture : l'animation de sortie part de la position du doigt
        el.style.animation = '';
        el.style.transition = '';
        closeRef.current();
        return;
      }
      el.style.transition = 'transform 0.32s var(--ease-spring)';
      el.style.transform = '';
      if (backdrop) {
        backdrop.style.transition = 'opacity 0.3s ease';
        backdrop.style.opacity = '';
      }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, [ref]);
}

function SheetFrame({ entry, covered }: { entry: SheetEntry; covered: boolean }) {
  const close = () => closeSheet(entry.id);
  const ref = useRef<HTMLDivElement>(null);
  // Feuille avec une recherche : hauteur fixe (classe plutôt que « :has() », absent des navigateurs plus anciens) ;
  // la fenêtre porte le titre de sa feuille (lecteurs d'écran)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.classList.toggle('has-search', !!el.querySelector('.sheet-search'));
    const title = el.querySelector<HTMLElement>('.sheet-title');
    if (title) {
      title.id ||= `sheet-title-${entry.id}`;
      el.setAttribute('aria-labelledby', title.id);
    } else el.removeAttribute('aria-labelledby');
  });
  useDialogFocus(ref);
  useSwipeToClose(ref, close);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !ui.action && ui.sheets[ui.sheets.length - 1]?.id === entry.id) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <div className={`sheet-backdrop${entry.closing ? ' closing' : ''}`} onClick={close} />
      <div ref={ref} className={`sheet${entry.closing ? ' closing' : ''}`} role="dialog" aria-modal="true" tabIndex={-1} inert={covered || entry.closing}>
        {entry.render(close)}
      </div>
    </>
  );
}

/** En-tête + corps standard d'une feuille. */
export function SheetLayout({
  title,
  onCancel,
  cancelLabel = 'Annuler',
  onDone,
  doneLabel = 'OK',
  doneDisabled,
  children,
}: {
  title: string;
  onCancel: () => void;
  cancelLabel?: string;
  onDone?: () => void;
  doneLabel?: string;
  doneDisabled?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <div className="sheet-head">
        <div>
          <button className="icon-btn" onClick={onCancel}>
            {cancelLabel}
          </button>
        </div>
        <h2 className="sheet-title">{title}</h2>
        <div style={{ textAlign: 'right' }}>
          {onDone && (
            <button className="icon-btn strong" onClick={onDone} disabled={doneDisabled} style={doneDisabled ? { opacity: 0.35 } : undefined}>
              {doneLabel}
            </button>
          )}
        </div>
      </div>
      <div className="sheet-body">{children}</div>
    </>
  );
}

/* ------------------------------------------------------------------------ */
/* Barre de navigation                                                       */
/* ------------------------------------------------------------------------ */

/** Au-delà, le titre ne tient pas dans la barre du haut : il reste aussi en grand dans la page. */

/** Nom de l'application (titre de la fenêtre). */
const APP_NAME = 'ESN Compétition';

export function NavBar({
  title,
  subtitle,
  back,
  large = true,
  right,
  left,
  wide,
  brand,
  action,
}: {
  title: string;
  subtitle?: ReactNode;
  back?: string | boolean;
  large?: boolean;
  right?: ReactNode;
  left?: ReactNode;
  wide?: boolean;
  /** Logo centré à la place du grand titre (accueil) ; le titre reste lu par les lecteurs d'écran. */
  brand?: ReactNode;
  /** Boutons à droite du grand titre (« Actualiser », Réglages). */
  action?: ReactNode;
}) {
  // Titre en grand dans la page ; sans titre en grand (fiches), il s'affiche dans la ligne des boutons
  const bigTitle = large;
  // Titre de la fenêtre (barre de titre de l'application installée, barre des tâches, Alt+Tab, historique)
  useEffect(() => {
    document.title = title && title !== APP_NAME ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
  const header = (
    <header className={`navbar${bigTitle ? '' : ' no-large'}${wide ? ' wide' : ''}${bigTitle && !back && !left && !right ? ' bare' : ''}`}>
      <div className="navbar-row">
        <div className="navbar-left">
          {back ? (
            <button
              className="icon-btn back"
              aria-label="Retour"
              onClick={() => goBack(typeof back === 'string' ? back : '/')}
            >
              <Icon name="chevronLeft" />
            </button>
          ) : (
            left
          )}
        </div>
        {large ? <div className="navbar-title">{title}</div> : <h1 className="navbar-title">{title}</h1>}
        <div className="navbar-right">{right}</div>
      </div>
    </header>
  );
  if (!large) return header;
  // Grand titre : en-tête aux couleurs du club (bande bleue ESN et ligne d'eau), sauf sous le logo centré
  return (
    <div className={`page-head${brand ? ' plain' : ''}`}>
      {header}
      <div className={`large-head${wide ? ' wide' : ''}${brand ? ' brand' : ''}`}>
        {brand ? (
          <>
            <h1 className="sr-only">{title}</h1>
            <div className="large-brand">{brand}</div>
            {action && <div className="large-brand-action">{action}</div>}
          </>
        ) : (
          <div className="large-title-row">
            <h1 className="large-title">{title}</h1>
            {action && <div className="large-title-end">{action}</div>}
          </div>
        )}
        {subtitle && <div className="large-subtitle">{subtitle}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Petits composants                                                         */
/* ------------------------------------------------------------------------ */

const AVATAR_GRADIENTS = [
  // Initiales blanches lisibles sur les deux couleurs de chaque dégradé (4,8:1 et plus)
  ['#1f6fe0', '#4b47c9'],
  ['#d81b4a', '#b04f00'],
  ['#14803a', '#00767a'],
  ['#9333c9', '#4b47c9'],
  ['#d0186f', '#9333c9'],
  ['#b04f00', '#cf2e24'],
  ['#0a78ad', '#1f5fd0'],
  ['#6b6b72', '#48484a'],
];

export function Avatar({
  swimmer,
  size = 44,
  onBrand,
}: {
  swimmer: Pick<Swimmer, 'firstName' | 'lastName' | 'color'> & Partial<Pick<Swimmer, 'member' | 'former' | 'swimrankingsId'>>;
  size?: number;
  /** Sur un fond bleu ESN : pastille blanche translucide au lieu du dégradé */
  onBrand?: boolean;
}) {
  const [a, b] = AVATAR_GRADIENTS[swimmer.color % AVATAR_GRADIENTS.length];
  const initials = `${swimmer.firstName?.[0] ?? ''}${swimmer.lastName?.[0] ?? ''}`.toUpperCase();
  // Photo swimrankings des nageurs actifs du club (lib/photo) ; en échec, l'adresse suivante, puis les initiales
  const [, retry] = useState(0);
  const photo = swimmerPhotoUrls(swimmer).find((u) => !photoFailed(u));
  return (
    <span
      className={`avatar${onBrand ? ' on-brand' : ''}`}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${a}, ${b})` }}
      aria-hidden="true"
    >
      {initials}
      {photo && (
        <img
          key={photo}
          className="avatar-photo"
          src={photo}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => markPhotoLoaded(photo)}
          onError={() => {
            markPhotoFailed(photo);
            retry((n) => n + 1);
          }}
        />
      )}
    </span>
  );
}

/** Pastille de la nage ; `outline` : course à venir (contour seulement, la pastille pleine = course nagée). */
export function StrokeTag({ stroke, distance, size = 40, outline }: { stroke: Stroke; distance?: number; size?: number; outline?: boolean }) {
  const info = STROKE_BY_ID[stroke];
  return (
    <span
      className={outline ? 'stroke-tag outline' : 'stroke-tag'}
      style={
        { '--tag-color': `var(${info.colorVar}-tag)`, width: size, height: size, fontSize: size < 36 ? 10 : 12 } as CSSProperties
      }
      aria-hidden="true"
    >
      {distance ?? info.short}
    </span>
  );
}

export function StrokeDot({ stroke }: { stroke: Stroke }) {
  return <span className="stroke-dot" style={{ background: `var(${STROKE_BY_ID[stroke].colorVar})` }} aria-hidden="true" />;
}

/**
 * Pastille du sélecteur : sous le bouton choisi (position et largeur réelles), sans glisser au premier affichage.
 * Les mesures de tous les sélecteurs de l'écran sont groupées juste avant l'image suivante : toutes les lectures
 * d'abord, puis les écritures (et seulement si la place change). Mesurer chaque sélecteur à son affichage
 * recalculait la mise en page de tout l'écran autant de fois qu'il y a de sélecteurs (lent à l'ouverture d'une
 * compétition).
 */
const thumbQueue = new Set<HTMLDivElement>();
let thumbFrame = 0;

function placeThumb(el: HTMLDivElement | null) {
  if (!el || typeof requestAnimationFrame === 'undefined') return;
  thumbQueue.add(el);
  thumbFrame ||= requestAnimationFrame(placeThumbs);
}

function placeThumbs() {
  thumbFrame = 0;
  const reads = [...thumbQueue].map((el) => {
    const active = el.isConnected ? el.querySelector<HTMLElement>('button.active') : null;
    return { el, x: active?.offsetLeft ?? 0, w: active?.offsetWidth ?? 0 };
  });
  thumbQueue.clear();
  for (const { el, x, w } of reads) {
    if (!w) continue;
    if (el.style.getPropertyValue('--seg-x') !== `${x}px`) el.style.setProperty('--seg-x', `${x}px`);
    if (el.style.getPropertyValue('--seg-w') !== `${w}px`) el.style.setProperty('--seg-w', `${w}px`);
    if (!el.classList.contains('has-thumb')) requestAnimationFrame(() => el.classList.add('has-thumb'));
  }
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: { id: T; label: ReactNode }[];
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  // Pastille qui glisse sous l'option choisie (placée d'après la largeur réelle des boutons)
  const box = useRef<HTMLDivElement>(null);
  // À chaque affichage (choix, libellés qui changent) : mesure groupée avant l'image suivante, sans coût si rien ne bouge
  useLayoutEffect(() => placeThumb(box.current));
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => placeThumb(el));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="segmented" role="group" aria-label={ariaLabel} ref={box}>
      <span className="seg-thumb" aria-hidden="true" />
      {options.map((o) => (
        <button
          key={o.id}
          aria-pressed={o.id === value}
          className={o.id === value ? 'active' : ''}
          onClick={() => onChange(o.id)}
          type="button"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`toggle${on ? ' on' : ''}`}
      disabled={disabled}
      onClick={() => {
        haptic();
        onChange(!on);
      }}
    />
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  placeholder = '–',
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  min?: number;
  max?: number;
  placeholder?: string;
}) {
  return (
    <div className="stepper">
      <button type="button" aria-label="Diminuer" onClick={() => onChange(value == null || value <= min ? undefined : value - 1)}>
        −
      </button>
      <span>{value ?? placeholder}</span>
      <button type="button" aria-label="Augmenter" onClick={() => onChange(Math.min(max, (value ?? min - 1) + 1))}>
        +
      </button>
    </div>
  );
}

export function Row({
  icon,
  iconBg,
  title,
  sub,
  value,
  chevron,
  onClick,
  href,
  external,
  danger,
  accent,
  children,
  className = '',
}: {
  icon?: IconName;
  iconBg?: string;
  title?: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  chevron?: boolean;
  /** Avec `href` : appelé au toucher du lien (il peut l'empêcher, pour proposer un choix sur téléphone). */
  onClick?: (e?: MouseEvent) => void;
  href?: string;
  external?: boolean;
  danger?: boolean;
  accent?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const cls = `row${icon ? ' with-icon' : ''}${danger ? ' danger' : ''}${accent ? ' accent' : ''} ${className}`;
  const content = (
    <>
      {icon && (
        <span className="row-icon" style={iconBg ? { background: iconBg } : undefined}>
          <Icon name={icon} />
        </span>
      )}
      {children ?? (
        <div className="row-body">
          <div className="row-title">{title}</div>
          {sub && <div className="row-sub">{sub}</div>}
        </div>
      )}
      {value != null && <div className="row-value">{value}</div>}
      {external && <Icon name="external" className="chev" style={{ width: 20, height: 20, color: 'var(--accent)' }} />}
      {chevron && <Icon name="chevronRight" className="chev" />}
    </>
  );
  if (href)
    return (
      <a className={cls} href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined} onClick={onClick}>
        {content}
      </a>
    );
  if (onClick)
    return (
      <button className={cls} onClick={() => onClick()} type="button">
        {content}
      </button>
    );
  return <div className={cls}>{content}</div>;
}

export function Empty({ icon, title, text, action, level = 3 }: { icon: IconName | string; title: string; text?: ReactNode; action?: ReactNode; level?: 2 | 3 }) {
  const isIcon = icon.length > 2;
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <div className="empty">
      <span className="empty-icon">{isIcon ? <Icon name={icon as IconName} /> : icon}</span>
      <H>{title}</H>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Section({
  title,
  action,
  caption,
  footer,
  children,
  id,
}: {
  title?: ReactNode;
  action?: ReactNode;
  caption?: string;
  footer?: ReactNode;
  children: ReactNode;
  /** Ancre (raccourcis d'une page longue) */
  id?: string;
}) {
  return (
    <section className="section" id={id}>
      {(title || action) && (
        <div className="section-head">
          {title && <h2 className="section-title">{title}</h2>}
          {action}
        </div>
      )}
      {caption && <p className="section-caption">{caption}</p>}
      {children}
      {footer && <div className="section-foot">{footer}</div>}
    </section>
  );
}

/* ------------------------------------------------------------------------ */
/* Confettis (célébration d'un record personnel)                             */
/* ------------------------------------------------------------------------ */

function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth;
    const H = window.innerHeight;
    c.width = W * dpr;
    c.height = H * dpr;
    ctx.scale(dpr, dpr);
    const colors = ['#0a84ff', '#ffd60a', '#30d158', '#ff375f', '#bf5af2', '#64d2ff', '#ff9f0a'];
    const parts = Array.from({ length: 140 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * 80,
      y: H * 0.35,
      vx: (Math.random() - 0.5) * 14,
      vy: -Math.random() * 14 - 6,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 8,
      c: colors[Math.floor(Math.random() * colors.length)],
    }));
    let frame = 0;
    let raf = 0;
    const tick = () => {
      frame++;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += 0.35;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.globalAlpha = Math.max(0, 1 - frame / 160);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)));
        ctx.restore();
      }
      if (frame < 160) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="confetti" style={{ width: '100vw', height: '100vh' }} />;
}

/* ------------------------------------------------------------------------ */
/* Logo « ESN Compétition » (couleurs officielles en thème clair, version     */
/* éclaircie en thème sombre)                                                 */
/* ------------------------------------------------------------------------ */

export function BrandLogo({
  height = 40,
  variant = 'full',
  className = '',
}: {
  height?: number;
  /** full = logo du club + « COMPÉTITION » ; mark = logo du club seul (petites tailles) */
  variant?: 'full' | 'mark';
  className?: string;
}) {
  const base = variant === 'full' ? 'esn-competition' : 'esn-mark';
  // Thème foncé : même logo, vert et bleu éclaircis pour rester lisibles sur le fond noir
  const dark = useTheme() === 'dark';
  return (
    <span className={`brand-logo ${className}`} style={{ height }} role="img" aria-label={variant === 'full' ? 'ESN Compétition' : 'ESN Seraing'}>
      <img src={`./brand/${base}${dark ? '-dark' : ''}.png`} alt="" height={height} />
    </span>
  );
}

/**
 * Place dans une épreuve : sur le podium d'une finale (ou d'une finale directe), aux couleurs de la
 * médaille ; sinon en texte simple. Les séries ne donnent pas de médaille.
 */
/** Place d'une course, aux couleurs du podium ; `group` : catégorie d'âge du classement (« benjamine »). */
export function PlaceLabel({ place, round, group }: { place: number; round?: Round; group?: string }) {
  const label = `${place}${place === 1 ? 're' : 'e'}\u00a0place`;
  // Tranche d'âge (« 11 – 12 ans ») jamais coupée en deux lignes
  const cat = group ? `\u00a0· ${group.replace(/(\d)\s*([-–])\s*(?=\d)/g, '$1\u00a0$2\u2060\u00a0').replace(/(\d)\s+ans/g, '$1\u00a0ans')}` : '';
  if (place > 3 || (round && round !== 'TIM' && round !== 'FINAL')) return <>{label + cat}</>;
  return (
    <>
      <span className={`place-pill place-${place}`}>{label}</span>
      {cat}
    </>
  );
}

/** Gain sur le record personnel : « −2.45 (−3,0 %) » ; sur un petit écran, le pourcentage passe à la ligne. */
export function PbDelta({ deltaCs, timeCs }: { deltaCs: number; timeCs?: number | null }) {
  const pct = timeCs != null ? formatDeltaPct(deltaCs, timeCs) : '';
  return (
    <span className="small good tnum pb-delta">
      {formatDelta(deltaCs)}
      {pct && <span className="pb-pct"> ({pct})</span>}
    </span>
  );
}
