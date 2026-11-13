/**
 * The row of links under the home menu (How to play, Tracks, About, Support,
 * Contact, Privacy) and where it may appear.
 *
 * - 'site': autorush.autos or a local dev server. The pages sit next to the
 *   game, so the links stay as they are.
 * - 'itch': the itch.io build (npm run build:itch). The pages are not in the
 *   zip, so the links point at autorush.autos and open in a new tab, tagged
 *   so Analytics counts the visits as coming from itch.io. itch.io allows
 *   links out of a game; what its guidelines rule out is making players leave
 *   to download or play it.
 * - 'other': CrazyGames or any other portal. Those don't allow links out of
 *   the game, so the row is removed (the CrazyGames build also strips it).
 */

export const SITE = 'https://autorush.autos/';
export const ITCH_HOST = /(^|\.)(itch\.io|itch\.zone|hwcdn\.net)$/;
export const SEEN_KEY = 'autorush.supportSeen'; // also written by public/page.js

export function linkMode(isSite, hostname) {
  if (isSite) return 'site';
  return ITCH_HOST.test(hostname) ? 'itch' : 'other';
}

/** A menu link's address on autorush.autos, tagged as a visit from itch.io. */
export function itchUrl(href) {
  const url = new URL(href, SITE);
  url.searchParams.set('utm_source', 'itch.io');
  url.searchParams.set('utm_medium', 'game');
  url.searchParams.set('utm_campaign', 'menu_links');
  return url.href;
}

function seen() {
  try {
    return !!localStorage.getItem(SEEN_KEY);
  } catch {
    return false; // storage blocked: the dot just stays
  }
}

/** Sets the row up for where the game is running, or removes it. */
export function setupSiteLinks(nav, mode) {
  if (!nav) return;
  if (mode === 'other') return nav.remove();
  if (mode === 'itch') {
    for (const a of nav.querySelectorAll('a')) {
      a.href = itchUrl(a.getAttribute('href'));
      a.target = '_blank';
      a.rel = 'noopener';
    }
  }
  // The dot on "Support" goes once the support page has been seen. On itch.io
  // that page opens on another site, whose storage the game can't read, so
  // clicking the link counts as seeing it.
  const dot = nav.querySelector('.support-dot');
  if (!dot) return;
  if (seen()) return dot.remove();
  nav.querySelector('.support-link')?.addEventListener('click', () => {
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      // storage blocked: the dot only goes for this visit
    }
    dot.remove();
  });
}
