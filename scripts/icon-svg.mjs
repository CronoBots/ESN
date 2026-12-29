// Dessin de l'icône de l'application (choix « A6 ») : logo du club en blanc sur le bleu foncé du thème, lumière au
// centre, ligne d'eau aux couleurs des vrais couloirs. Rendu en PNG par scripts/generate-icons.mjs.
import { readFileSync } from 'node:fs';

const base64 = (path) => readFileSync(new URL(`../${path}`, import.meta.url)).toString('base64');
const RATIO = 503 / 1200;
const ROPE = ['#dc2740', '#dc2740', '#dc2740', '#fff', '#fff', '#2f6df6', '#2f6df6', '#fff', '#2f6df6', '#2f6df6', '#fff', '#fff', '#dc2740', '#dc2740', '#dc2740'];

/** Police « COMPÉTITION », à placer dans la page qui affiche l'icône. */
export const iconFont = () =>
  `@font-face{font-family:Icone;font-weight:700;src:url(data:font/woff2;base64,${base64('node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2')})}`;

const wave = (y, opacity) =>
  `<path d="M-20 ${y} q66 -22 133 0 t133 0 t133 0 t133 0 t133 0" fill="none" stroke="#fff" stroke-opacity="${opacity}" stroke-width="5"/>`;

function rope(y, h) {
  const w = 560 / ROPE.length;
  const floats = ROPE.map((color, i) => {
    const x = -24 + i * w + 1.5;
    return `<rect x="${x}" y="${y}" width="${w - 3}" height="${h}" rx="${h * 0.24}" fill="${color}"/>
      <rect x="${x + 3}" y="${y + h * 0.12}" width="${w - 9}" height="${h * 0.22}" rx="${h * 0.1}" fill="#fff" opacity=".45"/>
      <rect x="${x}" y="${y + h * 0.68}" width="${w - 3}" height="${h * 0.32}" rx="${h * 0.16}" fill="#000" opacity=".2"/>`;
  });
  return `<rect x="-24" y="${y + h / 2 - 3}" width="560" height="6" fill="#0c2264"/>${floats.join('')}`;
}

const logo = (width, cy) =>
  `<image href="data:image/png;base64,${base64('brand/esn-mark.png')}" x="${(512 - width) / 2}" y="${cy - (width * RATIO) / 2}" width="${width}" height="${width * RATIO}" style="filter:brightness(0) invert(1) drop-shadow(0 6px 10px rgba(3,10,40,.45))"/>`;
const text = (y, size) =>
  `<text x="258" y="${y}" text-anchor="middle" font-family="Icone" font-weight="700" font-size="${size}" letter-spacing="5" fill="#fff">COMPÉTITION</text>`;

/**
 * `full` : icône complète ; `maskable` : tout dans le cercle visible sur Android ; `small` : onglet du navigateur,
 * sans texte. `rounded` : coins arrondis (iPhone et Android arrondissent eux-mêmes les leurs).
 */
export function iconSvg(kind, size, rounded) {
  const drawing = {
    full: wave(76, 0.12) + wave(136, 0.09) + logo(420, 206) + text(364, 74) + rope(424, 22),
    maskable: wave(76, 0.12) + wave(116, 0.09) + logo(330, 216) + text(342, 58) + rope(390, 20),
    small: logo(470, 214) + rope(370, 54),
  }[kind];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}" style="display:block">
    <defs>
      <linearGradient id="fond" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f3d8f"/><stop offset="1" stop-color="#0a1020"/></linearGradient>
      <radialGradient id="lumiere" cx=".5" cy=".36" r=".6"><stop offset="0" stop-color="#4f86ff" stop-opacity=".55"/><stop offset="1" stop-color="#4f86ff" stop-opacity="0"/></radialGradient>
      <clipPath id="coins"><rect width="512" height="512" rx="${rounded ? 114 : 0}"/></clipPath>
    </defs>
    <g clip-path="url(#coins)">
      <rect width="512" height="512" fill="url(#fond)"/><rect width="512" height="512" fill="url(#lumiere)"/>
      ${drawing}
    </g>
  </svg>`;
}

/** Fichiers de public/icons/ : nom, taille, dessin, coins arrondis. */
export const ICONS = [
  ['icon-192.png', 192, 'full', true],
  ['icon-512.png', 512, 'full', true],
  ['maskable-512.png', 512, 'maskable', false],
  ['apple-touch-icon.png', 180, 'full', false],
  ['favicon-64.png', 64, 'small', true],
];
