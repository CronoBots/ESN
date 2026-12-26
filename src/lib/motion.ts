/** Défilement animé, sauf si le téléphone demande de réduire les animations. */
export function smooth(): ScrollBehavior {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

/** Le téléphone demande de réduire les animations. */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Sens d'un changement d'écran : une page qui s'ouvre, un retour, un changement d'onglet. */
export type NavKind = 'push' | 'back' | 'tab';

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void | Promise<void>) => { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> };
};

/**
 * Changement d'écran animé (View Transitions : Chrome, Edge, Safari 18 et plus) : la nouvelle page glisse
 * depuis la droite, le retour la renvoie à droite, un onglet apparaît en fondu. Ailleurs, ou si le
 * téléphone réduit les animations : changement immédiat, exactement comme avant.
 */
export function canTransition(): boolean {
  const doc = typeof document !== 'undefined' ? (document as ViewTransitionDoc) : undefined;
  return !!doc?.startViewTransition && !reducedMotion() && doc.visibilityState !== 'hidden';
}

export function navTransition(kind: NavKind, update: () => void | Promise<void>) {
  if (!canTransition()) {
    void update();
    return;
  }
  const doc = document as ViewTransitionDoc;
  if (!doc.startViewTransition) {
    void update();
    return;
  }
  const root = doc.documentElement;
  // Les blocs de la page n'apparaissent plus un à un : la transition s'en charge
  root.classList.add('vt');
  root.dataset.nav = kind;
  try {
    const t = doc.startViewTransition(update);
    // Transition remplacée par une autre (deux appuis rapides) : la page s'affiche quand même, sans erreur
    t.ready.catch(() => {});
    t.updateCallbackDone.catch(() => {});
    t.finished
      .catch(() => {})
      .finally(() => {
        if (root.dataset.nav === kind) delete root.dataset.nav;
      });
  } catch {
    delete root.dataset.nav;
    void update();
  }
}

/**
 * Écran chargé à la demande (morceau de code pas encore téléchargé) : la transition attend qu'il soit
 * affiché, au plus 400 ms, plutôt que de faire glisser une page vide.
 */
export function pageReady(): Promise<void> {
  const busy = () => !!document.querySelector('.main > .page[aria-busy="true"]');
  if (!busy()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      mo.disconnect();
      clearTimeout(timer);
      resolve();
    };
    const mo = new MutationObserver(() => !busy() && done());
    mo.observe(document.querySelector('.main') ?? document.body, { childList: true, subtree: true });
    const timer = setTimeout(done, 400);
  });
}

/** Petit « tic » sous le doigt (téléphones Android ; ignoré ailleurs) : seuil d'actualisation atteint, interrupteur. */
export function haptic() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(8);
  } catch {
    /* vibration indisponible */
  }
}
