/**
 * Small pure helpers for the come-back features (9 Dec 2026): the free box's
 * timer, the week (track of the week, the weekly leaderboards).
 */

const pad = (n) => String(n).padStart(2, '0');

/** A wait in ms as a timer: 3:42:10 (h:mm:ss), or 42:10 under an hour. */
export function boxTime(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

const DAY = 86400000;
const IST = 5.5 * 3600000; // weeks start on Monday at midnight in India (most players)

/** The week a time falls in: Mondays 00:00 IST to the next (1 Jan 1970 was a Thursday). */
export function weekNumber(ms = Date.now()) {
  return Math.floor((Math.floor((ms + IST) / DAY) + 3) / 7);
}

/** ms till the next week starts. */
export function msToNextWeek(ms = Date.now()) {
  return (weekNumber(ms) + 1) * 7 * DAY - 3 * DAY - IST - ms;
}

/** FNV-1a: a string to a 32-bit number. */
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Track of the week (×2 race coins): one of the player's own tracks `ids`,
 * the same all week. Rendezvous hashing: a track bought mid-week moves it only
 * if the new one wins. null with fewer than two tracks (it would be every week's).
 */
export function weekTrack(ids, week = weekNumber()) {
  if (!ids || ids.length < 2) return null;
  let best = null;
  let top = -1;
  for (const id of ids) {
    const h = hash(`${week}:${id}`);
    if (h > top) {
      top = h;
      best = id;
    }
  }
  return best;
}
