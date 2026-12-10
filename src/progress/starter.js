/**
 * A new player's first races, the "starter route" (single player, 2026-12-09).
 * A newcomer from a link or a game portal decides in the first few minutes
 * whether to stay, so the game walks them down one route:
 *
 *   Cyber City (1 lap, Easy) → NH-48 (3 laps, Easy) → Mahipalpur (Normal)
 *
 *  - the very first race starts straight away on Cyber City, one lap, and
 *    finishing it pays a bonus (RaceRewards: REWARD.firstRace);
 *  - every place pays (RaceRewards: placePay), enough after race 1 to buy
 *    NH-48 (layouts/index.js: TRACK_PRICES), and the results offer BUY & RACE;
 *  - while on the route the rivals are Easy and hold their fire, an arrest
 *    costs no fine, and the coins pay in full (Easy's x0.8 doesn't apply);
 *  - Cyber City stays one lap on the route (a quick race again when a few
 *    coins short), NH-48 is three;
 *  - the route ends when Mahipalpur is bought (it is the first Normal race:
 *    the "FULL ACTION!" banner says so as it starts), or after ROUTE_RACES
 *    races whatever happened.
 *
 * Whatever the player picks in the race setup themselves (laps or rivals) is
 * theirs from then on: the route leaves it alone (settings.lapsPicked /
 * diffPicked, core/settingsData.js).
 *
 * `races` is Profile.races: every race the player has been through to the
 * results (finished, caught or wrecked, online or not). ?starter=off turns it
 * all off (the browser tests).
 */
export const ROUTE = ['cyber', 'nh48', 'mahipalpur'];
/** The route's last stop: owning it ends the starter races. */
export const ROUTE_GOAL = ROUTE[ROUTE.length - 1];
/** Races after which the route ends anyway (someone who never buys Mahipalpur). */
export const ROUTE_RACES = 8;
/** Kept for older callers: the route's first two stops. */
export const STARTER_RACES = 2;
export const FIRST_RACE_LAPS = 1;
const LAPS = 3; // the setup's default
const DIFFICULTY = 'normal';

/** Whether the player is still on the starter route (owning the goal ends it). */
export function onRoute(races, ownsGoal = false) {
  return !ownsGoal && races < ROUTE_RACES;
}

/**
 * The laps and rivals the next single-player race uses: what the player
 * picked, else the route's while they're on it, else the defaults.
 * track: the track the race is on (Cyber City is one lap on the route).
 */
export function starterSetup({ laps, difficulty, lapsPicked, diffPicked }, races, { track = 'cyber', ownsGoal = false } = {}) {
  const route = onRoute(races, ownsGoal);
  return {
    laps: lapsPicked ? laps : route && (races < 1 || track === ROUTE[0]) ? FIRST_RACE_LAPS : LAPS,
    difficulty: diffPicked ? difficulty : route ? 'easy' : DIFFICULTY,
  };
}

/** Whether the next single-player race is a starter race (Easy, rivals hold fire, no fine, full pay). */
export function isStarterRace({ diffPicked }, races, ownsGoal = false) {
  return !diffPicked && onRoute(races, ownsGoal);
}

/**
 * Whether the next single-player race is the first after the starter route
 * (the "FULL ACTION!" banner as it starts): once (settings.fullActionSeen),
 * and only for someone who was on the route lately.
 */
export function isFullActionRace({ diffPicked, fullActionSeen }, races, ownsGoal = false) {
  return !diffPicked && !fullActionSeen && races >= 1 && races <= ROUTE_RACES + 1 && !onRoute(races, ownsGoal);
}

/**
 * The next stop on the route for a player who owns `owned` (track ids), or
 * null when they own it all. { id, index }.
 */
export function nextOnRoute(owns) {
  const i = ROUTE.findIndex((id) => !owns(id));
  return i < 0 ? null : { id: ROUTE[i], index: i };
}
