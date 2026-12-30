/**
 * Piscines des compétitions et des entraînements (public/data/club-calendar.json, `places`) : nom, adresse postale
 * avec code postal et point GPS. La carte s'ouvre sur le point exact : Plans, Google Maps ou Waze au choix sur
 * téléphone, Google Maps sur ordinateur.
 */
export interface Place {
  name: string;
  /** Rue, numéro, code postal et commune. */
  address: string;
  /** Latitude, longitude (degrés décimaux). */
  geo?: [number, number];
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();

const isCoord = (x: unknown, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= max;

/** Piscines bien formées (nom, adresse ; point GPS gardé s'il est valide). */
export function parsePlaces(raw: unknown): Place[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is Place => !!p && typeof p.name === 'string' && !!p.name.trim() && typeof p.address === 'string' && !!p.address.trim())
    .map((p) => ({
      name: p.name.trim(),
      address: p.address.trim(),
      ...(Array.isArray(p.geo) && p.geo.length === 2 && isCoord(p.geo[0], 90) && isCoord(p.geo[1], 180) ? { geo: [p.geo[0], p.geo[1]] as [number, number] } : {}),
    }));
}

/**
 * Lieu d'une compétition ou d'un entraînement : la piscine connue dont le nom ouvre le texte (« Piscine olympique de
 * Seraing, avenue des Puddleurs 51… »), sinon le texte lui-même (le nom, puis l'adresse après la première virgule).
 */
export function placeOf(places: Place[] | undefined, text: string | undefined): Place | undefined {
  const t = text?.trim();
  if (!t) return undefined;
  const n = norm(t);
  const known = places?.find((p) => {
    const name = norm(p.name);
    return n === name || n.startsWith(`${name},`) || n.startsWith(`${name} (`);
  });
  if (known) return known;
  const i = t.indexOf(',');
  return i > 0 ? { name: t.slice(0, i).trim(), address: t.slice(i + 1).trim() } : { name: t, address: '' };
}

/** « Piscine olympique de Seraing, Avenue des Puddleurs 51, 4100 Seraing » (adresse seule si le nom y est déjà). */
export function placeLabel(p: Place): string {
  if (!p.address) return p.name;
  return norm(p.address).includes(norm(p.name)) ? p.address : `${p.name}, ${p.address}`;
}

/** Google Maps : la piscine par son nom et son adresse (fiche du lieu, entrée, avis), partout. */
export const googleMapsUrl = (p: Place) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeLabel(p))}`;

/** Plans (iPhone) : épingle au point GPS exact, au nom de la piscine ; sans point GPS, recherche de l'adresse. */
export const appleMapsUrl = (p: Place) =>
  p.geo ? `maps://?ll=${p.geo[0]},${p.geo[1]}&q=${encodeURIComponent(p.name)}` : `maps://?q=${encodeURIComponent(placeLabel(p))}`;

/** Waze : guidage direct jusqu'au point GPS (ou jusqu'à l'adresse). */
export const wazeUrl = (p: Place) =>
  p.geo ? `https://waze.com/ul?ll=${p.geo[0]},${p.geo[1]}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(placeLabel(p))}&navigate=yes`;
