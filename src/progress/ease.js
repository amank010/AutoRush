/**
 * Help for a player who keeps losing (2026-12-14). GA4: of the single-player
 * races started, 81% were finished through November and 62% in the week after
 * the 6 Dec rivals (guns at parity, hunting rivals, the rubber band, non-stop
 * police fire); a race sim put an average driver last in nearly every Normal
 * race. The user wants the tension kept for players who can take it, and
 * Hard as it is (balanced by repair kits and the nitro earned from drifts).
 *
 * So, Easy and Normal single player only: a race that ends wrecked, caught,
 * given up (quit, restarted or the tab closed, out of the top 3), or in the
 * last two places makes the next race a notch gentler, up to EASE_MAX; a
 * podium takes a notch off, a win all of them. A player who wins never
 * meets any of it. Per notch (EASE):
 *  - pace: the rivals' pace, a share less (AIDriver.ease);
 *  - catchUp: a share less of the rubber band's and a hunt's extra pace;
 *  - guns: the rivals' breathers between bursts and between weapon turns,
 *    a share longer (Combat._rivalGuns);
 *  - aim: a share off their rounds' hit chance on the player (Combat._round;
 *    a hit still hits as hard as the player's: the user's parity rule). Eased,
 *    a player keeps up with the pack and so spends longer in its sights: in
 *    the sim the pace alone had them taking more fire, not less;
 *  - heat: a share less heat from each offence (race/Police.js _offence);
 *  - escape: a share off the time out of sight that gets them away (_escapeS).
 * A red light run still starts a chase, eased or not.
 * Kept in the settings (this device), ?ease=off for the browser tests.
 */
export const EASE_MAX = 3;
export const EASE = { pace: 0.03, catchUp: 0.3, guns: 0.5, aim: 0.12, heat: 0.15, escape: 0.15 };
/** Out of the top this many when giving up: it counts as a loss. */
const GAVE_UP_OUTSIDE = 3;
/** s into a race before quitting it says anything (a wrong track, a mis-tap). */
const GAVE_UP_AFTER = 20;

const clampLevel = (n) => (Number.isFinite(n) ? Math.max(0, Math.min(EASE_MAX, Math.round(n))) : 0);

/** The help a race gets: the player's level, on Easy and Normal single player only. */
export function easeFor(level, difficulty, { online = false, event = false, off = false } = {}) {
  if (off || online || event || difficulty === 'hard') return 0;
  return clampLevel(level);
}

/**
 * The level after a race. outcome: 'finished' | 'wrecked' | 'busted' |
 * 'quit' | 'restart' | 'closed'; pos: the player's place (1 first) when it
 * ended; field: how many raced; secs: how long it ran.
 */
export function easeAfter(level, { outcome, pos = 0, field = 8, secs = Infinity }) {
  const n = clampLevel(level);
  if (outcome === 'wrecked' || outcome === 'busted') return clampLevel(n + 1);
  if (outcome === 'quit' || outcome === 'restart' || outcome === 'closed') {
    return secs >= GAVE_UP_AFTER && pos > GAVE_UP_OUTSIDE ? clampLevel(n + 1) : n;
  }
  if (outcome !== 'finished' || !pos) return n;
  if (pos === 1) return 0;
  if (pos <= 3) return clampLevel(n - 1);
  if (pos >= field - 1) return clampLevel(n + 1);
  return n;
}
