// Génère le logo « ESN Compétition » et les icônes de l'application (npm run icons).
// Sources : logo officiel du club dans brand/ (non publié tel quel).
// Playwright est préinstallé globalement dans certains environnements : NODE_PATH=$(npm root -g) npm run icons
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ICONS, iconFont, iconSvg } from './icon-svg.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

const source = (file) =>
  `data:image/png;base64,${readFileSync(new URL(`../brand/${file}`, import.meta.url)).toString('base64')}`;
const folder = (name) => {
  const url = new URL(`../public/${name}/`, import.meta.url);
  mkdirSync(url, { recursive: true });
  return url;
};
const save = (dir, file, dataUrl) => writeFileSync(new URL(file, dir), Buffer.from(dataUrl.split(',')[1], 'base64'));

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');

/**
 * Logo officiel du club, intact, avec « COMPÉTITION » à la place de « NATATION »
 * (capitales grasses, vert du club, centrées sous le logo comme l'original).
 * `text: false` : logo seul (petites tailles). Renvoie { url, width, height }.
 */
const compose = (mark, color, width, text = true) =>
  page.evaluate(
    async ({ mark, color, width, text }) => {
      const img = new Image();
      img.src = mark;
      await img.decode();
      const TEXT = 'COMPÉTITION';
      const big = document.createElement('canvas');
      const g = big.getContext('2d');
      const setFont = (size) => {
        g.font = `700 ${size}px "Liberation Sans", Arial, Helvetica, sans-serif`;
        g.letterSpacing = `${size * 0.02}px`;
        return g.measureText(TEXT);
      };
      let m = setFont(100);
      const size = (100 * img.width * 0.9) / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
      m = setFont(size);
      const gap = img.width * 0.025;
      big.width = img.width;
      big.height = text ? Math.ceil(img.height + gap + m.actualBoundingBoxAscent + m.actualBoundingBoxDescent + 4) : img.height;
      g.drawImage(img, 0, 0);
      if (text) {
        setFont(size);
        g.fillStyle = color;
        const textWidth = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
        g.fillText(TEXT, (big.width - textWidth) / 2 + m.actualBoundingBoxLeft, img.height + gap + m.actualBoundingBoxAscent);
      }
      const out = document.createElement('canvas');
      out.width = width;
      out.height = Math.round((big.height * width) / big.width);
      const o = out.getContext('2d');
      o.imageSmoothingQuality = 'high';
      o.drawImage(big, 0, 0, out.width, out.height);
      return { url: out.toDataURL('image/png'), width: out.width, height: out.height };
    },
    { mark, color, width, text },
  );

const MARK = source('esn-mark.png');
const MARK_DARK = source('esn-mark-dark.png');

// Logos affichés dans l'application ; versions « -dark » (vert et bleu éclaircis) pour le thème foncé.
// Ensuite, passer les PNG en 256 couleurs (rendu identique, 5 fois plus légers).
const brand = folder('brand');
save(brand, 'esn-competition.png', (await compose(MARK, '#015B1C', 720)).url);
save(brand, 'esn-mark.png', (await compose(MARK, '', 360, false)).url);
save(brand, 'esn-competition-dark.png', (await compose(MARK_DARK, '#4CAF6A', 720)).url);
save(brand, 'esn-mark-dark.png', (await compose(MARK_DARK, '', 360, false)).url);

// Icônes de l'application (dessin : icon-svg.mjs)
const icons = folder('icons');
for (const [file, size, kind, rounded] of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><style>${iconFont()}body{margin:0;background:transparent}</style><body>${iconSvg(kind, size, rounded)}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(100);
  writeFileSync(new URL(file, icons), await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }));
}
await browser.close();
console.log('Logo et icônes générés.');
