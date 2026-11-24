/* global __ACCOUNTS__ */ // false in the portal builds (vite.config.js, scripts/build-portal.mjs)

/** Our own site, where the accounts API lives (api/, at /api). */
const OUR_SITE = /^(www\.)?autorush\.autos$/;
/** A dev server or the browser tests on this machine (Google allows localhost as a sign-in origin). */
const THIS_MACHINE = /^(localhost|127\.0\.0\.1)$/;

/**
 * Whether this copy of the game offers Google sign-in: only on
 * autorush.autos itself (and a local dev server), at the top level.
 *
 * Never inside a portal's frame: CrazyGames asks games that save progress
 * on their own servers to switch other logins off, and its data module
 * already keeps its players' progress in their CrazyGames accounts. The
 * portal builds leave this code out altogether.
 */
export function accountsAvailable(location = window.location, win = window) {
  if (!__ACCOUNTS__) return false;
  try {
    if (win.top !== win.self) return false;
  } catch {
    return false; // (a cross-origin frame: definitely embedded)
  }
  return OUR_SITE.test(location.hostname) || THIS_MACHINE.test(location.hostname);
}
