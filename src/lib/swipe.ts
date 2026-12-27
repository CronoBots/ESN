import { useEffect, useRef, type RefObject } from 'react';
import { haptic } from './motion';

/**
 * Balayage horizontal (écran tactile) : le contenu suit le doigt ; relâché assez loin ou d'un geste vif, on passe
 * au précédent ou au suivant, sinon il revient en place. Le défilement vertical reste celui de la page.
 * `ref` : zone fixe, dont le premier enfant bouge ; `handle` : partie d'où le geste peut partir.
 */
export function useSwipePages(ref: RefObject<HTMLElement | null>, onStep: (dir: -1 | 1) => void, { handle, enabled = true }: { handle?: string; enabled?: boolean } = {}) {
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    const area = ref.current;
    if (!area || !enabled) return;
    let id: number | null = null;
    let x0 = 0;
    let y0 = 0;
    let t0 = 0;
    let dx = 0;
    let swiping = false;
    let moved: HTMLElement | null = null;
    let swallow = false;
    const down = (e: PointerEvent) => {
      swallow = false;
      if (e.pointerType === 'mouse' || !e.isPrimary) return;
      if (handle && !(e.target as Element).closest(handle)) return;
      id = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      t0 = performance.now();
      dx = 0;
      swiping = false;
      moved = area.firstElementChild as HTMLElement | null;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id || !moved) return;
      dx = e.clientX - x0;
      if (!swiping) {
        const dy = Math.abs(e.clientY - y0);
        if (Math.abs(dx) < 10 && dy < 10) return;
        if (Math.abs(dx) < dy * 1.3) {
          id = null;
          return;
        }
        swiping = true;
        try {
          area.setPointerCapture(e.pointerId);
        } catch {
          /* pointeur déjà relâché */
        }
        moved.style.animation = 'none';
        moved.style.transition = 'none';
      }
      moved.style.transform = `translateX(${dx * 0.85}px)`;
      moved.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / Math.max(1, area.offsetWidth)));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      if (!swiping || !moved) return;
      swiping = false;
      swallow = true;
      const speed = Math.abs(dx) / Math.max(1, performance.now() - t0);
      const go = e.type === 'pointerup' && (Math.abs(dx) > area.offsetWidth * 0.28 || (speed > 0.4 && Math.abs(dx) > 36));
      const el = moved;
      el.style.animation = '';
      el.style.transition = go ? '' : 'transform 0.32s var(--ease-spring), opacity 0.2s';
      el.style.transform = '';
      el.style.opacity = '';
      if (go) {
        haptic();
        step.current(dx < 0 ? 1 : -1);
      }
    };
    // Fin d'un balayage sur un bouton : ce n'est pas un appui
    const click = (e: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      e.preventDefault();
      e.stopPropagation();
    };
    area.addEventListener('pointerdown', down);
    area.addEventListener('pointermove', move);
    area.addEventListener('pointerup', up);
    area.addEventListener('pointercancel', up);
    area.addEventListener('click', click, true);
    return () => {
      area.removeEventListener('pointerdown', down);
      area.removeEventListener('pointermove', move);
      area.removeEventListener('pointerup', up);
      area.removeEventListener('pointercancel', up);
      area.removeEventListener('click', click, true);
    };
  }, [ref, handle, enabled]);
}
