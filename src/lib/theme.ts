import { useSyncExternalStore } from 'react';
import { reducedMotion } from './motion';

/**
 * Thème de l'application : clair (blanc), foncé (pour le soir) ou automatique (foncé quand le téléphone est
 * en mode sombre, souvent programmé au coucher du soleil). Choix gardé sur l'appareil ; le premier affichage
 * le lit déjà dans index.html (aucun éclair blanc à l'ouverture le soir).
 */
export type ThemePref = 'auto' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

const KEY = 'esn-theme';
/** Couleur du fond de chaque thème : la même que --bg. */
export const THEME_BG: Record<Theme, string> = { light: '#f4f4f5', dark: '#0a1020' };
/** Bleu de l'en-tête du club (--status-bar) : barre du navigateur et barre d'état tant que l'en-tête est en haut
 * de l'écran, barre de titre de la fenêtre sur ordinateur. */
export const THEME_BAR: Record<Theme, string> = { light: '#1f4fc4', dark: '#1a3170' };

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function darkQuery(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
}

export function themePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function resolveTheme(pref: ThemePref = themePref()): Theme {
  if (pref !== 'auto') return pref;
  return darkQuery()?.matches ? 'dark' : 'light';
}

/**
 * Couleur de la barre d'état et de la barre du navigateur (theme-color) : bleu du club tant que l'en-tête du
 * club est en haut de l'écran, couleur du fond une fois la page défilée et sur les fiches (pas de bande bleue
 * sous l'heure ; html.past-head, posé au défilement dans App.tsx). Barre de titre de la fenêtre sur
 * ordinateur (html.wco) : toujours bleue.
 */
export function syncThemeColor(theme?: Theme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const t: Theme = theme ?? (root.dataset.theme === 'dark' ? 'dark' : 'light');
  const blue = root.classList.contains('wco') || !root.classList.contains('past-head');
  const color = (blue ? THEME_BAR : THEME_BG)[t];
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && meta.getAttribute('content') !== color) meta.setAttribute('content', color);
}

/** Thème affiché : attribut data-theme de la page, barre du navigateur et barre d'état assorties. */
export function applyTheme(theme: Theme = resolveTheme()) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (root.dataset.theme !== theme) root.dataset.theme = theme;
  syncThemeColor(theme);
}

type TransitionDoc = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void>; ready: Promise<void> } };

/** Nouveau choix : appliqué tout de suite, avec un fondu d'un thème à l'autre (sauf animations réduites). */
export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* stockage refusé : le choix vaut jusqu'à la fermeture */
  }
  const next = resolveTheme(pref);
  const change = () => {
    memo = pref;
    applyTheme(next);
    emit();
  };
  if (typeof document === 'undefined') return change();
  const doc = document as TransitionDoc;
  if (doc.startViewTransition && !reducedMotion() && document.documentElement.dataset.theme !== next) {
    document.documentElement.classList.add('vt-theme');
    const t = doc.startViewTransition(change);
    t.ready.catch(() => {});
    t.finished.catch(() => {}).finally(() => document.documentElement.classList.remove('vt-theme'));
  } else change();
}

let memo: ThemePref | null = null;
const snapshot = () => (memo ??= themePref());

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Choix du réglage (Automatique, Clair, Foncé). */
export function useThemePref(): ThemePref {
  return useSyncExternalStore(subscribe, snapshot, () => 'auto');
}

/** Thème affiché en ce moment (suit le téléphone en automatique). */
export function useTheme(): Theme {
  return useSyncExternalStore(
    subscribe,
    () => (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'),
    () => 'light',
  );
}

/** Au démarrage : thème appliqué (déjà posé par index.html) et suivi du téléphone en automatique. */
export function initTheme() {
  applyTheme();
  darkQuery()?.addEventListener?.('change', () => {
    if (themePref() !== 'auto') return;
    applyTheme();
    emit();
  });
}
