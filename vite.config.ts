import { defineConfig, runnerImport, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Génère un service worker minimal (sw.js) avec la liste complète des fichiers
 * à mettre en cache (précache). Pas de dépendance externe : l'app fonctionne
 * hors-ligne dès la première visite.
 */
function serviceWorkerPlugin(): Plugin {
  return {
    name: 'esn-service-worker',
    apply: (_config, env) => env.command === 'build' && !env.isSsrBuild,
    generateBundle(_options, bundle) {
      const publicDir = join(process.cwd(), 'public');
      const publicFiles: string[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name);
          if (statSync(full).isDirectory()) walk(full);
          else publicFiles.push(relative(publicDir, full).split('\\').join('/'));
        }
      };
      try {
        walk(publicDir);
      } catch {
        /* pas de dossier public */
      }
      const files = ['./', ...Object.keys(bundle), ...publicFiles]
        // pdf.js (≈ 1,9 Mo) : chargé seulement quand une compétition ne publie que des PDF, puis mis en cache.
        // Polices .woff : doublons des .woff2 (lus par tous les navigateurs actuels).
        // Données du club (data/) : lues par l'application quand elles changent, pas à chaque mise à jour du code.
        // Grandes icônes (316 Ko) : lues par le téléphone à l'installation, jamais par l'application.
        .filter((f) => !f.endsWith('.map') && f !== 'sw.js' && !/^icons\/.*-512\.png$/.test(f) && !/^assets\/pdf/.test(f) && !/\.woff$/.test(f) && !/^data\//.test(f))
        .map((f) => (f === './' ? f : `./${f}`));
      const hash = createHash('sha256');
      for (const [name, chunk] of Object.entries(bundle)) {
        hash.update(name);
        hash.update(chunk.type === 'chunk' ? chunk.code : String(chunk.source));
      }
      // Une nouvelle version des données (data/) ne force pas le retéléchargement de toute l'application
      for (const f of publicFiles) if (!/^data\//.test(f)) hash.update(readFileSync(join(publicDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      const template = readFileSync(join(process.cwd(), 'src', 'sw-template.js'), 'utf8');
      const source = template
        .replace('__CACHE_VERSION__', version)
        .replace('__PRECACHE_FILES__', JSON.stringify(Array.from(new Set(files))));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/**
 * Calendriers à ajouter à l'agenda (agenda/*.ics, src/lib/agendaFile.ts) : un par groupe (entraînements,
 * compétitions et stages, auquel on s'abonne), un par compétition et par stage du calendrier du club. Écrits
 * après le service worker : ni mis en cache par l'application, ni comptés dans sa version (ce sont des données).
 */
function agendaPlugin(): Plugin {
  return {
    name: 'esn-agenda',
    apply: 'build',
    async generateBundle() {
      // Code de l'application (TypeScript) chargé par Vite lui-même : les mêmes règles que dans l'application
      const { module: lib } = await runnerImport<typeof import('./src/lib/agendaFile') & typeof import('./src/lib/clubCalendar')>('./src/lib/agendaBuild.ts');
      const { parseClubCalendar, agendaFiles } = lib;
      const raw: unknown = JSON.parse(readFileSync(join(process.cwd(), 'public', 'data', 'club-calendar.json'), 'utf8'));
      const cal = parseClubCalendar(raw);
      if (!cal) throw new Error('club-calendar.json illisible : calendriers agenda/ non créés');
      for (const f of agendaFiles(cal)) this.emitFile({ type: 'asset', fileName: f.fileName, source: f.source });
    },
  };
}

/**
 * Polices du premier écran annoncées dans la page (preload) : téléchargées en même temps que le code, au lieu
 * d'attendre qu'il démarre. L'application les attend sous l'écran d'ouverture : le texte ne se décale pas ensuite.
 */
function fontPreloadPlugin(): Plugin {
  return {
    name: 'esn-font-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const fonts = Object.keys(ctx.bundle ?? {}).filter((f) => f.endsWith('.woff2'));
        return {
          html,
          tags: fonts.map((f) => ({ tag: 'link', attrs: { rel: 'preload', href: `./${f}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head' as const })),
        };
      },
    },
  };
}

/** Date du dernier commit ; hors d'un dépôt git, celle de la construction. */
function versionDate(): string {
  try {
    return new Date(execFileSync('git', ['log', '-1', '--format=%cI'], { encoding: 'utf8' }).trim()).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

export default defineConfig({
  base: './',
  // Date de la version (bas des Réglages) : pour vérifier qu'un téléphone a bien la dernière
  // (date du commit, pas de la construction : un déploiement des données du direct ne change aucun fichier de l'application)
  define: { __BUILD_TIME__: JSON.stringify(versionDate()) },
  plugins: [react(), fontPreloadPlugin(), serviceWorkerPlugin(), agendaPlugin()],
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
} as never);
