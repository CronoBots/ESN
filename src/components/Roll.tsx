import { useLayoutEffect, useState, type CSSProperties } from 'react';
import { reducedMotion } from '../lib/motion';

/** Chiffres déjà déroulés pendant cette visite : ils ne recommencent pas à chaque passage sur la page. */
const played = new Set<string>();
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * Valeur dont les chiffres défilent jusqu'à leur place, comme sur le tableau d'affichage de la piscine,
 * la première fois qu'elle apparaît (`id` : la valeur et le nageur). Texte lu tel quel par les lecteurs
 * d'écran ; sans animation (téléphone qui les réduit, rendu serveur) : le texte seul.
 */
export function Roll({ text, id }: { text: string; id: string }) {
  const [phase, setPhase] = useState<'plain' | 'start' | 'run'>('plain');
  useLayoutEffect(() => {
    if (played.has(id) || !/\d/.test(text) || reducedMotion()) return;
    played.add(id);
    setPhase('start');
    let started = false;
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        started = true;
        setPhase('run');
      });
    });
    return () => {
      cancelAnimationFrame(raf);
      // Démontée avant le départ (double montage du mode développement) : à jouer au prochain affichage
      if (!started) played.delete(id);
    };
  }, [id, text]);
  if (phase === 'plain') return <>{text}</>;
  let k = 0;
  return (
    <span className="roll">
      <span className="sr-only">{text}</span>
      {[...text].map((c, i) =>
        /\d/.test(c) ? (
          <span key={i} className="roll-col" aria-hidden="true" style={{ '--d': phase === 'run' ? Number(c) : 0, '--k': k++ } as CSSProperties}>
            {/* Chiffre final invisible : garde la largeur et la ligne de base ; la bande 0-9 défile par-dessus */}
            <span className="roll-ph">{c}</span>
            <span className="roll-strip">
              {DIGITS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          </span>
        ) : (
          <span key={i} aria-hidden="true">
            {c}
          </span>
        ),
      )}
    </span>
  );
}
