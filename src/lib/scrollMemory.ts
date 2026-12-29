/**
 * Place dans la page quittée, puis retrouvée : au retour d'une course ou d'un nageur, la liste se rouvre où on
 * l'avait laissée, sur la ligne touchée, comme dans une application du téléphone.
 */
export interface Spot {
  /** Défilement de la page (px). */
  y: number;
  /** Ligne touchée pour partir : son texte, son rang parmi les lignes au même texte, sa hauteur à l'écran. */
  row?: { text: string; nth: number; top: number };
}

const TOP: Spot = { y: 0 };
/** Dernier bouton touché, pour retrouver la même ligne au retour. */
let touched: { el: Element; at: number } | null = null;

const rowText = (el: Element) => (el.getAttribute('aria-label') ?? '') + '|' + (el.textContent ?? '').slice(0, 160);
const rows = () => [...document.querySelectorAll('.main button, .main a')];

if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target instanceof Element ? e.target.closest('.main button, .main a') : null;
      touched = el ? { el, at: Date.now() } : null;
    },
    true,
  );
  try {
    // La page est replacée ici : le navigateur ne la fait plus sauter avant la transition
    window.history.scrollRestoration = 'manual';
  } catch {
    /* réglage indisponible */
  }
}

/** Place actuelle, relevée juste avant de quitter la page. */
export function currentSpot(): Spot {
  // Page figée derrière une fenêtre ouverte (ui.tsx) : sa position est gardée dans --lock-y
  const root = document.documentElement;
  const locked = root.classList.contains('scroll-lock') ? parseFloat(root.style.getPropertyValue('--lock-y')) : NaN;
  const y = Math.max(0, Math.round(Number.isFinite(locked) ? locked : window.scrollY));
  const el = touched && Date.now() - touched.at < 1000 && touched.el.isConnected ? touched.el : null;
  touched = null;
  if (!el) return y ? { y } : TOP;
  const text = rowText(el);
  const nth = rows().filter((r) => rowText(r) === text).indexOf(el);
  return { y, row: { text, nth: Math.max(0, nth), top: Math.round(el.getBoundingClientRect().top) } };
}

/** Une tentative : vrai si la ligne (ou, à défaut, la hauteur) est retrouvée. */
function place(spot: Spot): boolean {
  if (spot.row) {
    const { text, nth, top } = spot.row;
    const el = rows().filter((r) => rowText(r) === text)[nth];
    if (el) {
      const delta = el.getBoundingClientRect().top - top;
      if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
      if (!document.activeElement || document.activeElement === document.body) (el as HTMLElement).focus({ preventScroll: true });
      return true;
    }
  }
  window.scrollTo({ top: spot.y, behavior: 'instant' });
  return !spot.row && document.documentElement.scrollHeight - window.innerHeight >= spot.y - 1;
}

let run = 0;
/**
 * Replace la page. Les longues listes se complètent juste après l'ouverture : on attend la ligne (400 ms au
 * plus), puis on corrige pendant quelques images, sauf si l'utilisateur a repris la main.
 */
export async function restoreSpot(spot: Spot): Promise<void> {
  const mine = ++run;
  if (!spot.y && !spot.row) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  const until = Date.now() + 400;
  while (!place(spot) && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 25));
    if (mine !== run) return;
  }
  let left = 12;
  const stop = () => (left = 0);
  const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
  events.forEach((n) => window.addEventListener(n, stop, { passive: true, once: true }));
  const settle = () => {
    if (left-- > 0 && mine === run) {
      place(spot);
      requestAnimationFrame(settle);
    } else events.forEach((n) => window.removeEventListener(n, stop));
  };
  requestAnimationFrame(settle);
}
