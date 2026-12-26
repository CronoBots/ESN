import { reducedMotion } from './motion';

/** Couleurs du club et de l'or des records perso. */
const COLORS = ['#2357d0', '#5b8cff', '#2fb35a', '#7ed99a', '#f5b301', '#ffd85c'];

/**
 * Pluie de confettis aux couleurs du club, partant d'un élément (badge « records perso ») : 1,8 seconde,
 * dessinée dans une toile posée au-dessus de la page qui ne capte aucun toucher, puis retirée.
 * Rien si le téléphone demande de réduire les animations.
 */
export function celebrate(from: Element | null) {
  if (typeof document === 'undefined' || reducedMotion()) return;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'confetti';
  document.body.appendChild(canvas);
  ctx.scale(dpr, dpr);

  const box = from?.getBoundingClientRect();
  const ox = box ? box.left + box.width / 2 : w / 2;
  const oy = box ? box.top + box.height / 2 : h / 3;
  const parts = Array.from({ length: 110 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.1;
    const speed = 5 + Math.random() * 7;
    return {
      x: ox,
      y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      size: 5 + Math.random() * 5,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.35,
      tilt: Math.random() * Math.PI,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      round: Math.random() < 0.3,
    };
  });

  const start = performance.now();
  const duration = 1800;
  const frame = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, w, h);
    const fade = t > duration - 500 ? Math.max(0, (duration - t) / 500) : 1;
    for (const p of parts) {
      p.vy += 0.28; // pesanteur
      p.vx *= 0.985; // freinage de l'air
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.tilt += 0.12;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Le confetti tourne sur lui-même : sa hauteur visible varie
        ctx.fillRect(-p.size / 2, (-p.size / 4) * Math.abs(Math.cos(p.tilt)), p.size, (p.size / 2) * Math.abs(Math.cos(p.tilt)) + 1);
      }
      ctx.restore();
    }
    if (t < duration) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
