/**
 * Derniers résultats d'un calcul, gardés tant que ses arguments (comparés un à un, par identité) ne changent
 * pas : contrairement à `useMemo`, ils survivent aux changements d'écran. Les données de l'application sont
 * remplacées (jamais modifiées sur place) à chaque mise à jour, ce qui rend la comparaison sûre. `size` :
 * nombre de jeux d'arguments gardés (le plus ancien est oublié).
 */
export function memoLast<A extends unknown[], R>(fn: (...args: A) => R, size = 1): (...args: A) => R {
  const kept: { args: A; result: R }[] = [];
  return (...args: A) => {
    const i = kept.findIndex((k) => k.args.length === args.length && k.args.every((a, j) => a === args[j]));
    if (i >= 0) {
      const hit = kept[i];
      if (i > 0) kept.splice(0, 0, ...kept.splice(i, 1));
      return hit.result;
    }
    const result = fn(...args);
    kept.unshift({ args, result });
    if (kept.length > size) kept.pop();
    return result;
  };
}
