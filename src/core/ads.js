/**
 * Google AdSense, on our own site only.
 *
 * The same build ships to CrazyGames and itch.io, where third-party ads are
 * not allowed (and CrazyGames runs its own — see core/crazygames.js). So the
 * loader below refuses to do anything unless the page is really
 * autorush.autos, served at the top level rather than inside somebody's
 * iframe. Everywhere else every function here is a no-op.
 *
 * index.html carries the <meta name="google-adsense-account"> tag and
 * public/ads.txt names the publisher, which is what AdSense verifies the
 * site with; the script itself is only fetched when an ad is actually going
 * to be shown.
 */

/* global __ADS__ */ // replaced with a literal at build time (vite.config.js)

const PUBLISHER = 'ca-pub-9020731041350452';

/**
 * Ad unit slot IDs, from AdSense › Ads › By ad unit. Empty means "not created
 * yet": the slot stays hidden and no ad is requested, so the game works the
 * same before and after the account is approved.
 */
export const SLOTS = {
  // "results-screen" display unit on the post-race results screen (compiled
  // out of the CrazyGames and itch builds along with the rest of the ad code)
  // (`typeof`: outside a build — the unit tests import this — there is no __ADS__ at all)
  results: typeof __ADS__ === 'boolean' && __ADS__ ? '6807667957' : '',
  // "online-screen" unit: the Online screen's banner, under FIND RACE / CREATE A
  // ROOM (the user's call, 2026-12-06). Its <ins> sizes are fixed in styles.css
  // (.lobby-ad), not "auto": the panel keeps the box's room before the ad arrives.
  lobby: typeof __ADS__ === 'boolean' && __ADS__ ? '4985245007' : '',
};

const OUR_SITE = /^(www\.)?autorush\.autos$/;

/** True on autorush.autos itself, not on a portal and not in an iframe. */
export function ownSite() {
  if (!__ADS__) return false;
  try {
    if (!OUR_SITE.test(location.hostname)) return false;
    return window.top === window.self;
  } catch {
    return false; // cross-origin frame: definitely embedded
  }
}

/** A dev server on this machine or the local network, not embedded anywhere. */
export function localSite() {
  try {
    return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname) && window.top === window.self;
  } catch {
    return false;
  }
}

let loading = null;
let blocked = false; // the script never arrived (an ad blocker): stop opening slots for it

/** Fetch adsbygoogle.js once, on first use. Resolves false if it never lands. */
function loadScript() {
  if (loading) return loading;
  loading = new Promise((resolve) => {
    const s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${PUBLISHER}`;
    s.addEventListener('load', () => resolve(true), { once: true });
    s.addEventListener('error', () => { blocked = true; resolve(false); }, { once: true }); // ad blocker
    document.head.appendChild(s);
  });
  return loading;
}

const filled = new WeakSet();

/**
 * Show the ad in `container` (a wrapper holding one <ins class="adsbygoogle">).
 *
 * Called when the surrounding screen becomes visible, never while a race is
 * running: AdSense measures the slot when it is pushed, and a slot inside a
 * `display: none` screen has no width, which wastes the impression. Pushing
 * the same <ins> twice is an error, so each one is filled once per page load.
 */
export async function showAd(container, slot) {
  if (!__ADS__ || !container || !slot || !ownSite()) return;
  // (blocked: hidden once, then left alone, so a screen shown again doesn't open and shut an empty box)
  if (blocked) return container.classList.add('hidden');
  const ins = container.querySelector('ins.adsbygoogle');
  if (!ins || filled.has(ins)) return;

  ins.dataset.adClient = PUBLISHER;
  ins.dataset.adSlot = slot;
  container.classList.remove('hidden');
  // A slot with no width yet (the screen is mid-transition) would come back
  // unfilled, so wait for layout before asking for the ad.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (!ins.offsetWidth) return container.classList.add('hidden');
  if (!(await loadScript())) return container.classList.add('hidden');

  filled.add(ins);
  try {
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  } catch (err) {
    console.warn('[adsense]', err);
    container.classList.add('hidden');
  }
}
