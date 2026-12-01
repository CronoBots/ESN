import type { Swimmer } from '../store/types';

/*
 * Index des nageurs partagé par les calculs de records (records du club, liste officielle du club).
 * Ces calculs dépendent des courses et de ce qui définit un membre (identité, sexe, année de naissance,
 * membre ou ancien membre, noms), pas des nageurs suivis : toucher un cœur recrée la liste des nageurs
 * sans changer la signature, et les calculs gardés restent valables. Ils retiennent l'identifiant du
 * nageur, relu ici dans la liste du moment (fiche à jour : nageur suivi ou non).
 */

const signatures = new WeakMap<Swimmer[], number>();
const signatureIds = new Map<string, number>();

/** Numéro de la signature des membres d'une liste de nageurs (même numéro tant qu'elle ne change pas). */
export function membersSignature(swimmers: Swimmer[]): number {
  let id = signatures.get(swimmers);
  if (id == null) {
    const sig = swimmers
      .filter((s) => s.member)
      .map((s) => [s.id, s.gender, s.birthYear ?? '', s.former ? 1 : 0, s.lastName, s.firstName, ...(s.aliases ?? []).flatMap((a) => [a.lastName, a.firstName])].join('\u0001'))
      .join('\u0002');
    id = signatureIds.get(sig);
    if (id == null) {
      id = signatureIds.size + 1;
      signatureIds.set(sig, id);
    }
    signatures.set(swimmers, id);
  }
  return id;
}

const indexes = new WeakMap<Swimmer[], Map<string, Swimmer>>();

/** Nageurs par identifiant, construit une fois par liste. */
export function swimmersById(swimmers: Swimmer[]): Map<string, Swimmer> {
  let m = indexes.get(swimmers);
  if (!m) indexes.set(swimmers, (m = new Map(swimmers.map((s) => [s.id, s]))));
  return m;
}

/**
 * Calcul gardé tant que l'objet `owner` (liste des courses, liste officielle…) existe et que la clé ne change
 * pas : libéré avec l'ancienne liste, sans taille limite à régler.
 */
export function remember<O extends object, T>(store: WeakMap<O, Map<string, T>>, owner: O, key: string, compute: () => T): T {
  let byKey = store.get(owner);
  if (!byKey) store.set(owner, (byKey = new Map()));
  let v = byKey.get(key);
  if (v === undefined) byKey.set(key, (v = compute()));
  return v;
}
