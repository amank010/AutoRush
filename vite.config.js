import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { CITIES, missingCities } from './src/track/cities.js';

/**
 * Cities a build leaves out (AUTORUSH_HIDE_CITIES=bandung,…): the Android app
 * ships a city only once it has been tried on phones (scripts/build-app.mjs).
 * The game reads the list as __HIDDEN_CITIES__ (track/cities.js).
 */
// (and a city whose files this checkout doesn't have: Indonesia's, kept out of the deployed code for now)
const HIDDEN_CITIES = [...new Set([...(process.env.AUTORUSH_HIDE_CITIES || '').split(',').map((c) => c.trim()).filter(Boolean), ...missingCities()])];

/**
 * The loading screen names a different city's grand prix each time the page
 * loads (the script after #loading in index.html). Its list is written in
 * here from the game's own cities, so a new city in src/track/cities.js is
 * on it without anyone touching the page.
 */
const LOADER_LIST = /\/\* city-list \*\/ \[[^\]]*\]/;
function loaderCities() {
  const names = CITIES.filter((c) => !HIDDEN_CITIES.includes(c.id)).map((c) => c.grandPrix);
  return {
    name: 'loader-cities',
    transformIndexHtml(html) {
      if (!LOADER_LIST.test(html)) return html;
      return html.replace(LOADER_LIST, `/* city-list */ ${JSON.stringify(names)}`);
    },
  };
}

/**
 * The short addresses (/about, /tracks/red-fort …) on the dev and preview
 * servers too. Cloudflare reads public/_redirects on the live site; without
 * this, Vite answers any unknown path with the game's index.html. Only the
 * redirect lines (301/302) apply here: the "/ /index.html 200" rewrite is
 * what Vite does anyway.
 */
function shortAddresses() {
  const rules = new Map();
  for (const line of readFileSync(new URL('./public/_redirects', import.meta.url), 'utf8').split('\n')) {
    const [from, to, code] = line.trim().split(/\s+/);
    if (from?.startsWith('/') && /^30[12]$/.test(code)) rules.set(from, [to, +code]);
  }
  const redirect = (req, res, next) => {
    const [path, query] = req.url.split('?');
    const rule = rules.get(path);
    if (!rule) return next();
    res.statusCode = rule[1];
    res.setHeader('Location', rule[0] + (query ? '?' + query : ''));
    res.end();
  };
  return {
    name: 'short-addresses',
    configureServer: (server) => void server.middlewares.use(redirect),
    configurePreviewServer: (server) => void server.middlewares.use(redirect),
  };
}

/**
 * Which build this is: the commit Cloudflare builds (Workers Builds sets
 * WORKERS_CI_COMMIT_SHA), else the time of the build. The game carries it
 * (__BUILD_ID__) and so does version.json beside it: a game left open while a
 * new version goes up sees the two differ and restarts into it (core/updates.js).
 */
const BUILD_ID = (process.env.WORKERS_CI_COMMIT_SHA || process.env.CF_PAGES_COMMIT_SHA || '').slice(0, 12) || Date.now().toString(36);

function versionFile() {
  return {
    name: 'version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) + '\n' });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [shortAddresses(), versionFile(), loaderCities()],
  // AUTORUSH_ADS=off (scripts/build-portal.mjs) compiles the AdSense helper
  // away entirely, so the CrazyGames / itch zip has no ad code in it at all —
  // not even unreachable strings a reviewer might grep for. AUTORUSH_ACCOUNTS=off
  // does the same for Google sign-in (account/): portals have their own logins.
  define: {
    __ADS__: JSON.stringify(process.env.AUTORUSH_ADS !== 'off'),
    __ACCOUNTS__: JSON.stringify(process.env.AUTORUSH_ACCOUNTS !== 'off'),
    __BUILD_ID__: JSON.stringify(BUILD_ID),
    __HIDDEN_CITIES__: JSON.stringify(HIDDEN_CITIES),
  },
  build: {
    // three.js alone is ~600 kB; one chunk is fine for a game
    chunkSizeWarningLimit: 1200,
  },
  server: {
    // multiplayer in development: the race server (server/, port 8000)
    // behind the dev server, so phones on the same Wi-Fi reach it too; and
    // the accounts API (api/, `npm run api`) at /api, as on the live site.
    // (vite preview uses the same, for the browser tests)
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8000', ws: true },
      '/api': { target: process.env.AUTORUSH_API || 'http://127.0.0.1:8787' },
    },
  },
});
