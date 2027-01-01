import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/*
 * Revue « styles » : service worker (src/sw-template.js), écran d'ouverture et barre d'état
 * (index.html), contrastes et règles de global.css. Données fictives uniquement.
 */

const BASE = 'https://club.test/app/';
const template = readFileSync('src/sw-template.js', 'utf8');
const html = readFileSync('index.html', 'utf8');
const css = readFileSync('src/styles/global.css', 'utf8');

/* --------------------------------------------- Service worker dans un faux navigateur */

type Req = { url: string; method?: string; mode?: string };
const href = (r: Req | string) => new URL(typeof r === 'string' ? r : r.url, BASE).href;
const noSearch = (u: string) => u.split('?')[0];

class FakeCache {
  entries = new Map<string, Response>();
  async match(r: Req | string, opts?: { ignoreSearch?: boolean }) {
    const key = href(r);
    for (const [k, res] of this.entries)
      if (k === key || (opts?.ignoreSearch && noSearch(k) === noSearch(key))) return res.clone();
    return undefined;
  }
  async put(r: Req | string, res: Response) {
    this.entries.set(href(r), res);
  }
  async keys() {
    return [...this.entries.keys()].map((url) => ({ url }));
  }
  added: string[] = [];
  async add(r: Req | string) {
    this.added.push(href(r));
    this.entries.set(href(r), new Response(`précache ${href(r)}`));
  }
}

class FakeCaches {
  stores = new Map<string, FakeCache>();
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache());
    return this.stores.get(name)!;
  }
  async keys() {
    return [...this.stores.keys()];
  }
  async delete(name: string) {
    return this.stores.delete(name);
  }
  async match(r: Req | string, opts?: { ignoreSearch?: boolean }) {
    for (const c of this.stores.values()) {
      const res = await c.match(r, opts);
      if (res) return res;
    }
    return undefined;
  }
}

type Net = (r: Req | string, init?: RequestInit) => Promise<Response>;

/** Charge une version du service worker (comme le fait vite.config.ts au build). */
function loadSw(version: string, store: FakeCaches, net: { fetch: Net }, files = ['./']) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = {
    location: new URL('sw.js', BASE),
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const source = template.replace('__CACHE_VERSION__', version).replace('__PRECACHE_FILES__', JSON.stringify(files));
  new Function('self', 'caches', 'fetch', source)(self, store, (r: Req | string, init?: RequestInit) => net.fetch(r, init));
  const lifecycle = async (type: 'install' | 'activate') => {
    const waits: Promise<unknown>[] = [];
    handlers[type]({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  const request = (path: string, mode = 'cors') => {
    const ev = {
      request: { url: new URL(path, BASE).href, method: 'GET', mode },
      response: undefined as Promise<Response | undefined> | undefined,
      respondWith(p: Promise<Response | undefined>) {
        this.response = Promise.resolve(p);
      },
      waitUntil() {},
    };
    handlers.fetch(ev);
    return ev;
  };
  return { lifecycle, request };
}

// Les copies en cache sont rangées sans attendre (comme dans un vrai service worker)
const settle = () => new Promise((r) => setTimeout(r, 0));
const offline: Net = () => Promise.reject(new TypeError('hors connexion'));

describe('service worker', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('la copie hors connexion des données (calendrier, temps limites) survit à une mise à jour de l’appli', async () => {
    const store = new FakeCaches();
    const net = { fetch: (async () => new Response('{"club":"Club Fictif"}')) as Net };
    const v1 = loadSw('v1', store, net);
    await v1.lifecycle('install');
    await v1.lifecycle('activate');
    const r1 = await v1.request('data/club-calendar.json').response;
    expect(await r1!.text()).toBe('{"club":"Club Fictif"}');
    await settle();

    // Nouvelle version publiée : installée puis activée (les anciens caches de l'appli sont supprimés)
    const v2 = loadSw('v2', store, net);
    await v2.lifecycle('install');
    await v2.lifecycle('activate');
    expect(await store.keys()).not.toContain('nageo-v1');

    // À la piscine, sans réseau
    net.fetch = offline;
    const r2 = await v2.request('data/club-calendar.json').response;
    expect(r2 && (await r2.text())).toBe('{"club":"Club Fictif"}');
  });

  it('mise à jour : seuls les fichiers changés sont téléchargés, la page et les icônes toujours revérifiées', async () => {
    const store = new FakeCaches();
    const net = { fetch: offline };
    const v1 = loadSw('v1', store, net, ['./', './icons/icon-192.png', './assets/a-111.js', './assets/b-111.js']);
    await v1.lifecycle('install');
    await v1.lifecycle('activate');
    const v2 = loadSw('v2', store, net, ['./', './icons/icon-192.png', './assets/a-111.js', './assets/b-222.js']);
    await v2.lifecycle('install');
    const cache = await store.open('nageo-v2');
    expect(cache.added.map((u) => u.replace(BASE, './')).sort()).toEqual(['./', './assets/b-222.js', './icons/icon-192.png']);
    await v2.lifecycle('activate');
    // Le fichier repris reste disponible hors connexion, une fois l'ancienne version effacée
    expect(await (await v2.request('assets/a-111.js').response)!.text()).toContain('a-111.js');
  });

  it('manifeste (identité de l’application installée) relu sur le réseau, copie seulement hors connexion', async () => {
    const store = new FakeCaches();
    const cache = await store.open('nageo-v1');
    await cache.put('manifest.webmanifest', new Response('{"id":"./"}'));
    const seen: (RequestInit | undefined)[] = [];
    const net = {
      fetch: (async (_r: Req | string, init?: RequestInit) => {
        seen.push(init);
        return new Response('{"id":"/app/"}');
      }) as Net,
    };
    const sw = loadSw('v1', store, net);
    const r1 = await sw.request('manifest.webmanifest').response;
    expect(await r1!.text()).toBe('{"id":"/app/"}');
    expect(seen.at(-1)?.cache).toBe('no-cache');
    await settle();
    net.fetch = offline;
    const r2 = await sw.request('manifest.webmanifest').response;
    expect(r2 && (await r2.text())).toBe('{"id":"/app/"}');
  });

  it('les données rangées par une version précédente (dans son cache) sont reprises avant sa suppression', async () => {
    const store = new FakeCaches();
    // Version précédente : les données dans le cache versionné de l'appli
    const old = await store.open('nageo-ancienne');
    await old.put('./', new Response('<p>ancienne</p>'));
    await old.put('data/qualifying.json', new Response('{"limites":"fictives"}'));

    const net = { fetch: (async () => new Response('neuf')) as Net };
    const sw = loadSw('v2', store, net);
    await sw.lifecycle('install');
    await sw.lifecycle('activate');
    expect(await store.keys()).not.toContain('nageo-ancienne');

    net.fetch = offline;
    const res = await sw.request('data/qualifying.json').response;
    expect(res && (await res.text())).toBe('{"limites":"fictives"}');
  });

  it('une page d’erreur de l’hébergeur (panne 503) ne remplace pas la page de l’appli gardée hors connexion', async () => {
    const store = new FakeCaches();
    const net = { fetch: (async () => new Response('<p>appli</p>')) as Net };
    const sw = loadSw('v1', store, net);
    await sw.lifecycle('install');
    await sw.lifecycle('activate');
    await (await sw.request('./', 'navigate').response)!.text();
    await settle();

    // Panne : la page d'erreur est montrée en ligne…
    net.fetch = async () => new Response('Service indisponible', { status: 503 });
    const panne = await sw.request('./', 'navigate').response;
    expect(panne!.status).toBe(503);
    await settle();

    // … mais, plus tard hors connexion, l'icône ouvre toujours l'appli
    net.fetch = offline;
    const res = await sw.request('./', 'navigate').response;
    expect(res && (await res.text())).toContain('précache');
  });

  it('ouverture avec un réseau qui ne répond pas : la copie en cache s’affiche après 3 s', async () => {
    const store = new FakeCaches();
    const net = { fetch: (async () => new Response('<p>appli</p>')) as Net };
    const sw = loadSw('v1', store, net);
    await sw.lifecycle('install');
    await sw.lifecycle('activate');
    await (await sw.request('./', 'navigate').response)!.text();
    await settle();

    // Une barre de signal : la requête reste bloquée sans jamais échouer
    vi.useFakeTimers();
    net.fetch = () => new Promise(() => {});
    const ev = sw.request('./?code=fictif', 'navigate');
    await vi.advanceTimersByTimeAsync(3000);
    vi.useRealTimers();
    const res = await Promise.race([ev.response, new Promise((r) => setTimeout(() => r('écran blanc'), 50))]);
    expect(res).toBeInstanceOf(Response);
    expect(await (res as Response).text()).toContain('précache');
  });

  it('ouverture en ligne : la page du réseau reste prioritaire ; la copie hors connexion reste celle de sa version', async () => {
    const store = new FakeCaches();
    const net = { fetch: (async () => new Response('<p>v1</p>')) as Net };
    const sw = loadSw('v1', store, net);
    await sw.lifecycle('install');
    await sw.lifecycle('activate');
    await (await sw.request('./', 'navigate').response)!.text();
    await settle();

    net.fetch = async () => new Response('<p>v2</p>');
    const res = await sw.request('./', 'navigate').response;
    expect(await res!.text()).toBe('<p>v2</p>');
    await settle();

    net.fetch = offline;
    const hors = await sw.request('./', 'navigate').response;
    // Page v2 sans ses fichiers (pas encore installés) : elle figeait l'écran d'ouverture hors connexion
    expect(hors && (await hors.text())).toContain('précache');
  });

  it('ouverture juste après une mise à jour : la page est redemandée au serveur, jamais l’ancienne copie du navigateur', async () => {
    const store = new FakeCaches();
    // Le navigateur garde la page 10 minutes : sans revalidation, il rend encore l'ancienne version (fichiers supprimés)
    const net = { fetch: (async (_r, init) => new Response(init?.cache === 'no-cache' ? '<p>v2</p>' : '<p>v1 périmée</p>')) as Net };
    const sw = loadSw('v2', store, net);
    await sw.lifecycle('install');
    await sw.lifecycle('activate');
    expect(await (await sw.request('./', 'navigate').response)!.text()).toBe('<p>v2</p>');
    expect(await (await sw.request('./?code=fictif', 'navigate').response)!.text()).toBe('<p>v2</p>');
  });
});

/* --------------------------------------------- Écran d'ouverture, barre d'état, styles */

const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const over = (fg: number[], alpha: number, bg: number[]) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Bloc de déclarations d'un sélecteur (première occurrence). */
function rule(selector: string): string {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf('}', at));
}

describe('écran d’ouverture et barre d’état', () => {
  it('sans JavaScript, l’écran d’ouverture est masqué et laisse voir le message', () => {
    expect(html).toMatch(/<noscript>\s*<style>[^<]*#splash\s*\{\s*display:\s*none/);
  });

  it('iPhone : en haut de page, la zone de l’heure prend le bleu de l’en-tête (fond de html, body transparent)', () => {
    expect(css).toMatch(/html:not\(\.wco\) body \{\s*background: transparent;/);
    expect(css).toMatch(/html:not\(\.wco\):not\(\.past-head\):has\(\.page-head:not\(\.plain\)\) \{\s*background: linear-gradient\(var\(--bg-solid\), var\(--bg-solid\)\) var\(--status-bar\);/);
    expect(html).toMatch(/html\.splash\[data-theme='dark'\] \{ background: #1a3170 !important; \}/);
  });

  it('fond de l’écran d’ouverture : classe posée avant l’affichage, retirée par l’application au début du fondu', () => {
    // Pas de html:has(#splash) : l'iPhone gardait ce fond quelques secondes après le retrait de l'écran d'ouverture
    expect(html).not.toMatch(/:has\(#splash\)\s*\{/);
    const add = html.indexOf("document.documentElement.classList.add('splash');");
    expect(add).toBeGreaterThan(0);
    expect(add).toBeLessThan(html.indexOf('<div id="splash"'));
    const main = readFileSync('src/main.tsx', 'utf8');
    const hide = main.slice(main.indexOf('function hideSplash()'), main.indexOf('// Thème (déjà posé'));
    expect(hide).toMatch(/splash\.classList\.add\('hide'\);\s*\/\/[^\n]*\n\s*document\.documentElement\.classList\.remove\('splash'\);/);
    expect(hide).toContain("if (!splash) return document.documentElement.classList.remove('splash');");
  });

  it('fondu de l’écran d’ouverture : plus fixé, l’iPhone laisse voir l’en-tête et ses vagues sous l’heure', () => {
    expect(html).toMatch(/#splash \{ position: fixed; inset: 0;/);
    expect(html).toMatch(/#splash\.hide \{ position: absolute; opacity: 0; pointer-events: none; \}/);
  });

  it('Android : sous l’écran d’ouverture, le bas de l’écran (barre de navigation) prend le bleu du bas du dégradé', () => {
    expect(html).toContain("if (/android/i.test(navigator.userAgent)) document.documentElement.classList.add('android');");
    expect(html).toMatch(/#splash \{[^}]*background: linear-gradient\(180deg, #1f4fc4, #14348a\);/);
    expect(html).toMatch(/html\.splash\.android \{ background: #14348a !important; \}/);
    expect(html).toMatch(/html\[data-theme='dark'\] #splash \{ background: linear-gradient\(180deg, #1a3170, #0a1020\); \}/);
    expect(html).toMatch(/html\.splash\.android\[data-theme='dark'\] \{ background: #0a1020 !important; \}/);
  });

  it('barre d’état « default » : heure foncée ; en défilant, le contenu passe sous l’heure dans le flou d’iOS', () => {
    expect(html).toMatch(/name="apple-mobile-web-app-status-bar-style" content="default"/);
    expect(html).toMatch(/name="theme-color" content="#1a3170"/);
    const strip = css.slice(css.indexOf('html.pwa body::before {'));
    expect(strip).toMatch(/^html\.pwa body::before \{[^}]*position: fixed;[^}]*height: var\(--safe-top\);[^}]*background: transparent;/);
    expect(css).toMatch(/html\.pwa:not\(\.past-head\):not\(\.wco\):has\(\.page-head:not\(\.plain\)\) body::before \{\s*opacity: 0;/);
    // Barre d'état et barre du navigateur : couleur du fond une fois défilée (bleue sur ordinateur)
    const theme = readFileSync('src/lib/theme.ts', 'utf8');
    expect(theme).toMatch(/const blue = root\.classList\.contains\('wco'\) \|\| !root\.classList\.contains\('past-head'\);/);
    expect(readFileSync('src/App.tsx', 'utf8')).toContain('syncThemeColor();');
  });

  it('fenêtre ouverte (recherche) : la page derrière reste figée à sa place, rendue à la fermeture', () => {
    expect(css).toMatch(/html\.scroll-lock body \{[^}]*position: fixed;[^}]*top: calc\(-1 \* var\(--lock-y, 0px\)\);/);
    const ui = readFileSync('src/components/ui.tsx', 'utf8');
    expect(ui).toContain("root.classList.add('scroll-lock');");
    expect(ui).toContain("if (restore && y) window.scrollTo({ top: y, behavior: 'instant' });");
    expect(ui).not.toContain("document.body.style.overflow");
    expect(readFileSync('src/lib/scrollMemory.ts', 'utf8')).toContain("getPropertyValue('--lock-y')");
  });

  it('ordinateur : barre de titre de la fenêtre au bleu du club, déplaçable, toujours reconnue comme installée', () => {
    const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
    expect(manifest.display_override).toEqual(['window-controls-overlay']);
    expect(manifest.display).toBe('standalone');
    expect(html).toContain("matchMedia('(display-mode: window-controls-overlay)')");
    expect(html).toMatch(/wco\.matches \|\| navigator\.standalone === true \? 'pwa' : 'web'/);
    expect(css).toMatch(/html\.wco \{\s*--safe-top: env\(titlebar-area-height, 33px\);/);
    expect(css).toMatch(/html\.wco body::before \{\s*background: var\(--status-bar\);/);
    expect(css).toMatch(/html\.pwa:not\(\.past-head\):not\(\.wco\):has\(\.page-head:not\(\.plain\)\) body::before/);
    expect(css).toMatch(/html\.wco \.titlebar \{[^}]*background: var\(--status-bar\);/);
    expect(css).toMatch(/html\.wco \.titlebar::before \{[^}]*background: var\(--waves\) var\(--waves-x\) 0 \/ 160px 34px repeat-x;[^}]*mask-image: linear-gradient\(to right/);
    expect(css).toMatch(/html\.wco \.titlebar \{[^}]*app-region: drag;/);
    expect(css).toMatch(/html\.wco \.sheet,[^{]*\{[^}]*app-region: no-drag;/);
    for (const f of ['src/lib/push.ts', 'src/lib/usage.ts', 'src/screens/Install.tsx']) {
      expect(readFileSync(f, 'utf8')).toContain('(display-mode: window-controls-overlay)');
    }
  });
});

describe('styles', () => {
  it('--text-3 atteint 4,5:1 sur les cartes blanches et sur le fond', () => {
    const m = css.match(/--text-3:\s*rgba\(24, 24, 27, ([\d.]+)\)/);
    expect(m).not.toBeNull();
    const text = [24, 24, 27];
    for (const bg of ['#ffffff', '#f4f4f5']) expect(ratio(over(text, Number(m![1]), hex(bg)), hex(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it('libellés de la fiche du nageur et pastille Mistral à 4,5:1 au moins', () => {
    // Textes gris de la fiche : couleur de texte secondaire (4,5:1 vérifié), jamais une opacité réduite
    expect(rule('.pcard-kpi-sub')).toMatch(/color:\s*var\(--text-2\)/);
    expect(rule('.pcard-kpi-sub')).not.toMatch(/opacity/);
    const cell = over([255, 255, 255], 0.14, hex('#2357d0'));
    expect(ratio([255, 255, 255], cell)).toBeGreaterThanOrEqual(4.5);
    const color = rule('.lvl-chip.lvl-mistral').match(/color:\s*(#[0-9a-f]{6})/);
    expect(color).not.toBeNull();
    expect(ratio(hex(color![1]), over(hex('#0d8478'), 0.13, [255, 255, 255]))).toBeGreaterThanOrEqual(4.5);
  });

  it('le message toast ne capte pas les touchers destinés aux boutons du haut', () => {
    expect(rule('.toast')).toMatch(/pointer-events:\s*none/);
  });

  it('les dates et le lieu grisés d’un championnat ne sont pas forcés en gras noir', () => {
    expect(css).not.toMatch(/\.lvl-row\.next \.row-sub \{/);
    expect(css).toMatch(/\.lvl-row\.next \.row-sub:not\(\.muted\) \{/);
  });

  it('la barre latérale tient compte des zones sûres (paysage)', () => {
    const side = css.slice(css.indexOf('  .sidebar {', css.indexOf('@media (min-width: 900px)')));
    const block = side.slice(0, side.indexOf('}'));
    expect(block).toMatch(/padding:[^;]*var\(--safe-left\)/);
    expect(block).toMatch(/width:\s*calc\(264px \+ var\(--safe-left\)\)/);
  });

  it('le titre caché de la ligne des boutons ne prend pas de hauteur et n’est pas lu', () => {
    const block = rule('.navbar:not(.no-large) .navbar-title');
    expect(block).toMatch(/visibility:\s*hidden/);
    expect(block).toMatch(/height:\s*0/);
  });
});
