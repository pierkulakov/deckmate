import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

// 2026-11-13: theme resolution must block first paint; the static desktop pages also depend on classic script order and scope.
export function classicScriptsPlugin(sources: Record<string, URL>): Plugin {
  return {
    name: 'deckmate-classic-scripts',
    buildStart() {
      for (const source of Object.values(sources)) this.addWatchFile(fileURLToPath(source));
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        for (const name of Object.keys(sources)) html = html.replaceAll(`<script src="${name}">`, `<script vite-ignore src="${name}">`);
        return html;
      },
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(sources)) this.emitFile({ type: 'asset', fileName, source: readFileSync(source) });
    },
    configureServer(server) {
      for (const [name, source] of Object.entries(sources)) {
        server.middlewares.use(`/${name}`, (_request, response) => {
          response.setHeader('Content-Type', 'text/javascript');
          response.end(readFileSync(source));
        });
      }
    },
  };
}

export function earlyThemePlugin(): Plugin {
  return classicScriptsPlugin({ 'theme.js': new URL('../client/theme.js', import.meta.url) });
}

// 2026-11-27: the board's entry module is async. Deferred, it ran inside the parser's own task whenever its chunks
// had arrived, so compiling and evaluating the bundle formed one long block before the opening scene could paint.
// The opening scene's render-blocking module still runs first, at the end of parsing.
const builtEntryScript = /<script type="module" crossorigin src="(\/assets\/index-[\w-]+\.js)"><\/script>/u;

export function asyncEntryPlugin(): Plugin {
  return {
    name: 'deckmate-async-entry',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // 2026-11-28: a changed tag shape must stop the build; a silent miss would ship the deferred entry again.
        if (!builtEntryScript.test(html)) throw new Error('deckmate-async-entry: the built page has no <script type="module" crossorigin src="/assets/index-*.js"> entry to mark async; update the pattern in tools/classic-scripts.ts.');
        return html.replace(builtEntryScript, '<script type="module" async crossorigin src="$1"></script>');
      },
    },
  };
}

// 2026-11-22: the board page completes its static opening scene before the first paint. The module gets a stable name
// outside the hashed entry, so index.html can mark it render-blocking without waiting for the application bundle.
export function openingBootPlugin(): Plugin {
  const source = fileURLToPath(new URL('../client/opening-boot.ts', import.meta.url));
  let building = false;
  return {
    name: 'deckmate-opening-boot',
    config(_config, { command }) { building = command === 'build'; },
    buildStart() {
      if (building) this.emitFile({ type: 'chunk', id: source, fileName: 'opening-boot.js' });
    },
    configureServer(server) {
      server.middlewares.use('/opening-boot.js', (_request, response, next) => {
        server.transformRequest('/opening-boot.ts').then(result => {
          response.setHeader('Content-Type', 'text/javascript');
          response.end(result?.code ?? '');
        }, next);
      });
    },
  };
}
