import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyTheme, resolveTheme, setThemePref, themePref, THEME_BG } from '../src/lib/theme';

const ROOT = join(__dirname, '..');
const css = readFileSync(join(ROOT, 'src/styles/global.css'), 'utf8');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');

/* Contraste WCAG */
type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const v = h.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)) as RGB;
};
const lum = (c: RGB) => {
  const f = (v: number) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const ratio = (a: RGB, b: RGB) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const over = (fg: RGB, alpha: number, bg: RGB): RGB => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha)) as RGB;

/** Variables du thème foncé (bloc :root[data-theme='dark']). */
const darkBlock = css.slice(css.indexOf(":root[data-theme='dark'] {"), css.indexOf('}', css.indexOf(":root[data-theme='dark'] {")));
const dark = (name: string) => {
  const m = darkBlock.match(new RegExp(`--${name}:\\s*([^;]+);`));
  expect(m, `--${name} en thème foncé`).not.toBeNull();
  return m![1].trim();
};
const rgba = (v: string): [RGB, number] => {
  if (v.startsWith('#')) return [hex(v), 1];
  const p = v.match(/rgba?\(([^)]+)\)/)![1].split(',').map(Number);
  return [[p[0], p[1], p[2]], p[3] ?? 1];
};

describe('thème foncé : réglage et premier affichage', () => {
  it('le thème est posé dans index.html avant le premier affichage (pas d’éclair blanc le soir)', () => {
    const inline = html.indexOf("localStorage.getItem('esn-theme')");
    expect(inline).toBeGreaterThan(0);
    expect(inline).toBeLessThan(html.indexOf('<div id="splash"'));
    expect(html).toContain("matchMedia('(prefers-color-scheme: dark)')");
    expect(html).toContain('<meta name="color-scheme" content="light dark" />');
    // Fond et écran d'ouverture foncés (de la zone de l'heure au fond de l'application), logo blanc
    expect(html).toMatch(/html\[data-theme='dark'\] \{ background: #0a1020; \}/);
    expect(html).toMatch(/html\[data-theme='dark'\] #splash \{ background: linear-gradient\(180deg, #1a3170, #0a1020\); \}/);
    expect(html).toContain('./brand/esn-competition-blanc.png');
    expect(THEME_BG.dark).toBe('#0a1020');
    expect(dark('bg')).toBe(THEME_BG.dark);
  });

  it('foncé par défaut, sans choix enregistré, et aucun plantage', () => {
    expect(themePref()).toBe('dark');
    expect(html).toContain("pref === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : pref !== 'light'");
    expect(resolveTheme('auto')).toBe('light');
    expect(resolveTheme('dark')).toBe('dark');
    expect(resolveTheme('light')).toBe('light');
    expect(() => applyTheme('dark')).not.toThrow();
    expect(() => setThemePref('dark')).not.toThrow();
  });

  it('logo de l’application : version éclaircie en thème foncé', () => {
    const ui = readFileSync(join(ROOT, 'src/components/ui.tsx'), 'utf8');
    expect(ui).toContain("const dark = useTheme() === 'dark';");
    expect(ui).toContain("src={`./brand/${base}${dark ? '-dark' : ''}.png`}");
  });

  it('fiche d’un nageur du club : logo tout en blanc dans le coin de l’en-tête bleu', () => {
    const file = readFileSync(join(ROOT, 'src/components/SwimmerFile.tsx'), 'utf8');
    expect(file).toMatch(/<BrandLogo variant="mark" height=\{\d+\} className="pcard-corner-logo" \/>/);
    const css = readFileSync(join(ROOT, 'src/styles/global.css'), 'utf8');
    expect(css).toMatch(/\.pcard-corner-logo img \{[^}]*filter: brightness\(0\) invert\(1\)/);
  });

  it('réglage Thème dans Réglages › Préférences : Auto, Clair, Foncé', () => {
    const settings = readFileSync(join(ROOT, 'src/screens/Settings.tsx'), 'utf8');
    expect(settings).toMatch(/<ThemeField \/>/);
    for (const label of ["label: 'Auto'", "label: 'Clair'", "label: 'Foncé'"]) expect(settings).toContain(label);
  });
});

describe('thème foncé : couleurs lisibles (4,5:1 au moins)', () => {
  const card = hex(dark('card'));
  const card2 = hex(dark('card-2'));
  const bg = hex(dark('bg'));

  it('textes principaux et secondaires sur le fond et les cartes', () => {
    for (const name of ['text', 'text-2', 'text-3']) {
      const [c, a] = rgba(dark(name));
      for (const surface of [bg, card, card2]) expect(ratio(over(c, a, surface), surface), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('bleu des liens, vert, rouge, orange et or sur les cartes', () => {
    for (const name of ['accent', 'success', 'danger', 'warning', 'gold']) {
      expect(ratio(hex(dark(name)), card), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('texte blanc sur les fonds pleins : boutons bleus, niveaux FFBN, en-tête de la carte du nageur', () => {
    const white: RGB = [255, 255, 255];
    for (const name of ['accent-fill', 'brand-solid', 'lvl-mistral', 'lvl-trident', 'lvl-requin']) {
      expect(ratio(white, hex(dark(name))), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('fonds colorés sous un texte blanc : jamais la couleur éclaircie des textes', () => {
    // Un fond « --accent » ou « --brand-blue » sous un texte blanc serait illisible en foncé (2,5:1)
    expect(css).not.toMatch(/background: var\(--accent\);\s*color: #fff;/);
    expect(css).toMatch(/\[data-theme='dark'\] \.live-banner \{\s*background: var\(--brand-solid\);/);
  });

  it('niveaux FFBN écrits en couleur, éclaircis sur les cartes foncées', () => {
    for (const [sel, color] of [
      ['.lvl-chip.lvl-mistral', '#2fbfae'],
      ['.lvl-chip.lvl-trident', '#8aa9ff'],
    ]) {
      expect(css).toContain(`[data-theme='dark'] ${sel}`);
      expect(ratio(hex(color), card)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
