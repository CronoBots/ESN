import { useSyncExternalStore, type ReactNode } from 'react';

/**
 * Ordinateur : fenêtre assez large pour deux colonnes à côté de la barre latérale.
 * Même seuil que la feuille de style (« Ordinateur : grand écran » dans global.css).
 * Téléphone et tablette : la page reste sur une colonne, sans aucun changement.
 */
export const WIDE_QUERY = '(min-width: 1240px)';

/** Une requête média par texte (partagée entre les composants). */
const queries = new Map<string, MediaQueryList | null>();
function mediaList(query: string): MediaQueryList | null {
  if (!queries.has(query))
    queries.set(query, typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query) : null);
  return queries.get(query)!;
}

function subscribeTo(query: string) {
  return (cb: () => void) => {
    const mq = mediaList(query);
    if (!mq) return () => {};
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    }
    // Safari 13 et plus ancien : ancienne écriture
    mq.addListener(cb);
    return () => mq.removeListener(cb);
  };
}

const subscribers = new Map<string, (cb: () => void) => () => void>();

/** Vrai tant que la requête média correspond ; suit le redimensionnement de la fenêtre. */
export function useMedia(query: string): boolean {
  let subscribe = subscribers.get(query);
  if (!subscribe) subscribers.set(query, (subscribe = subscribeTo(query)));
  return useSyncExternalStore(
    subscribe,
    () => mediaList(query)?.matches ?? false,
    () => false,
  );
}

/** Vrai sur grand écran (ordinateur). */
export function useWide(): boolean {
  return useMedia(WIDE_QUERY);
}

/** Barre latérale affichée (tablette en paysage, ordinateur) : même seuil que la feuille de style. */
export const SIDEBAR_QUERY = '(min-width: 900px)';

/**
 * Répartit des blocs sur deux colonnes équilibrées : chaque bloc va dans la colonne la moins remplie
 * (poids ≈ hauteur, par exemple le nombre de lignes), ce qui garde l'ordre de lecture de gauche à droite
 * puis de haut en bas. Un bloc qui s'ouvre ne fait pas sauter les autres d'une colonne à l'autre.
 * Hors grand écran : les blocs les uns sous les autres, exactement comme avant.
 */
export function DeskColumns<T>({
  items,
  weight,
  render,
  className,
}: {
  items: readonly T[];
  weight: (item: T) => number;
  render: (item: T, index: number) => ReactNode;
  className?: string;
}) {
  const wide = useWide();
  if (!wide || items.length < 2) return <>{items.map(render)}</>;
  return (
    <div className={`desk-cols${className ? ` ${className}` : ''}`}>
      {splitColumns(items, weight).map((col, i) => (
        <div key={i} className="desk-col">
          {col.map(({ item, index }) => render(item, index))}
        </div>
      ))}
    </div>
  );
}

/**
 * Deux groupes de blocs côte à côte sur grand écran (`side` : le second dans une colonne étroite à droite).
 * Hors grand écran : le premier groupe puis le second, exactement comme avant.
 */
export function DeskPair({ left, right, side }: { left: ReactNode; right: ReactNode; side?: boolean }) {
  const wide = useWide();
  if (!wide) {
    return (
      <>
        {left}
        {right}
      </>
    );
  }
  return side ? (
    <div className="desk-split">
      <div className="desk-main">{left}</div>
      <aside className="desk-side">{right}</aside>
    </div>
  ) : (
    <div className="desk-cols">
      <div className="desk-col">{left}</div>
      <div className="desk-col">{right}</div>
    </div>
  );
}

/**
 * Deux colonnes équilibrées : chaque élément va dans la colonne la moins remplie (à égalité, celle de gauche).
 * Chaque colonne garde l'ordre d'origine ; `index` est la position dans la liste de départ.
 */
export function splitColumns<T>(items: readonly T[], weight: (item: T) => number): { item: T; index: number }[][] {
  const cols: { w: number; items: { item: T; index: number }[] }[] = [
    { w: 0, items: [] },
    { w: 0, items: [] },
  ];
  items.forEach((item, index) => {
    const c = cols[0].w <= cols[1].w ? cols[0] : cols[1];
    c.w += Math.max(1, weight(item));
    c.items.push({ item, index });
  });
  return cols.map((c) => c.items);
}

/** Souris et clavier (ordinateur) plutôt qu'un écran tactile. */
const MOUSE = mediaList('(hover: hover) and (pointer: fine)')?.matches ?? false;

/** Consigne à l'écran selon l'appareil : « Cliquez sur… » à la souris, « Touchez… » au doigt. */
export const byPointer = (mouse: string, touch: string) => (MOUSE ? mouse : touch);
