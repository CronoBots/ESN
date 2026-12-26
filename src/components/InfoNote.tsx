import type { ReactNode } from 'react';
import { Icon } from './Icon';

/**
 * Explication repliée derrière un petit lien « ⓘ » (d'où viennent les chiffres, comment ça marche) : la page reste
 * courte, l'explication s'ouvre d'un toucher. Élément natif (clavier, lecteurs d'écran, sans JavaScript).
 */
export function InfoNote({ label = 'Comment ça marche ?', children }: { label?: string; children: ReactNode }) {
  return (
    <details className="info-note">
      <summary>
        <Icon name="info" />
        {label}
      </summary>
      <div className="info-note-body">{children}</div>
    </details>
  );
}
