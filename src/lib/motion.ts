/** Défilement animé, sauf si le téléphone demande de réduire les animations. */
export function smooth(): ScrollBehavior {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}
