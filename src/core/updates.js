import { ownSite } from './ads.js';

/**
 * A new version of the game going up while somebody is playing. The site is
 * replaced in one go (Cloudflare): the game already open keeps running the
 * old code, and a file of it it hasn't needed yet (a track's map) is gone.
 * So the game checks now and then which build is live (version.json, written
 * beside it by vite.config.js) and, when it's another, says so and restarts
 * into it (ui/update.js), instead of breaking later.
 */

/** This build (vite.config.js); 'dev' under the dev server and in tests. */
export const BUILD = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';
export const CHECK_EVERY = 120_000; // ms between looks while the game is on screen
const CHECK_SOON = 30_000; // ms: back on screen after this long away, a look at once
const FIRST_AFTER = 15_000; // ms after the game starts: the first look

/** Is `live` (version.json) another build than this one? Garbage counts as no. */
export function isNewer(live, build = BUILD) {
  return !!live && typeof live.build === 'string' && live.build.length > 0 && live.build !== build;
}

/** An error loading one of this version's own files that the new version has replaced. */
export function staleFile(err) {
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload/i.test(String(err?.message ?? err ?? ''));
}

/**
 * Look for a new version: onNew() once, when there is one. Only on the game's
 * own site (portals ship their own copies; dev has no version.json) unless
 * `force` (?updates=1, for tests: it looks at once). Returns stop().
 */
export function watchVersion(onNew, { force = false, fetcher = (url) => fetch(url, { cache: 'no-store' }) } = {}) {
  let stopped = false;
  let last = 0;
  const found = () => {
    if (stopped) return;
    stopped = true;
    onNew();
  };
  // (a file of this version gone: the site has moved on under it. Not cancelled:
  // the import still fails as it was going to, and its caller copes, World.buildTrack)
  const onPreload = () => found();
  const onStale = () => found();
  window.addEventListener('vite:preloadError', onPreload);
  window.addEventListener('autorush:stale', onStale);
  const look = async () => {
    if (stopped || document.hidden) return;
    last = Date.now();
    try {
      const r = await fetcher(`version.json?t=${Date.now()}`);
      if (r.ok && isNewer(await r.json())) found();
    } catch {
      /* offline, or no version.json here: next time */
    }
  };
  const onVisible = () => {
    if (!document.hidden && Date.now() - last > CHECK_SOON) look();
  };
  const polling = force || ownSite();
  let timer = 0;
  let first = 0;
  if (polling) {
    timer = setInterval(look, CHECK_EVERY);
    first = setTimeout(look, force ? 0 : FIRST_AFTER);
    document.addEventListener('visibilitychange', onVisible);
  }
  return () => {
    stopped = true;
    clearInterval(timer);
    clearTimeout(first);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('vite:preloadError', onPreload);
    window.removeEventListener('autorush:stale', onStale);
  };
}
