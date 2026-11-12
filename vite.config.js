import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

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

export default defineConfig({
  base: './',
  plugins: [shortAddresses()],
  // AUTORUSH_ADS=off (scripts/build-portal.mjs) compiles the AdSense helper
  // away entirely, so the CrazyGames / itch zip has no ad code in it at all —
  // not even unreachable strings a reviewer might grep for.
  define: { __ADS__: JSON.stringify(process.env.AUTORUSH_ADS !== 'off') },
  build: {
    // three.js alone is ~600 kB; one chunk is fine for a game
    chunkSizeWarningLimit: 1200,
  },
  server: {
    // multiplayer in development: the race server (server/, port 8000)
    // behind the dev server, so phones on the same Wi-Fi reach it too
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8001', ws: true },
    },
  },
});
