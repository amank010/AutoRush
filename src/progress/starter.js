/**
 * A new player's first races, the "starter races" (single player). A
 * newcomer from a link or a game portal decides in the first few minutes
 * whether to stay, so their first two races are gentle:
 *
 *  - set to Easy (the race setup says so): the easy rivals, two police units
 *    at most and no roadblocks;
 *  - the rivals hold their fire, and an arrest costs no fine;
 *  - the points pay in full (Easy's x0.8 doesn't apply);
 *  - the very first race is one lap, and finishing it pays a bonus
 *    (RaceRewards: REWARD.firstRace).
 *
 * From the third race the game is back to Normal by itself (the "FULL
 * ACTION!" banner says so as it starts). Whatever the player picks in the
 * race setup themselves (laps or rivals) is theirs from then on: the starter
 * leaves it alone (settings.lapsPicked / diffPicked, core/settingsData.js).
 *
 * `races` is Profile.races: every race the player has been through to the
 * results (finished, caught or wrecked, online or not). ?starter=off turns it
 * all off (the browser tests).
 */
export const STARTER_RACES = 2;
export const FIRST_RACE_LAPS = 1;
const LAPS = 3; // the setup's default
const DIFFICULTY = 'normal';

/**
 * The laps and rivals the next single-player race uses: what the player
 * picked, else the starter's while they're new, else the defaults.
 */
export function starterSetup({ laps, difficulty, lapsPicked, diffPicked }, races) {
  return {
    laps: lapsPicked ? laps : races < 1 ? FIRST_RACE_LAPS : LAPS,
    difficulty: diffPicked ? difficulty : races < STARTER_RACES ? 'easy' : DIFFICULTY,
  };
}

/** Whether the next single-player race is a starter race. */
export function isStarterRace({ diffPicked }, races) {
  return !diffPicked && races < STARTER_RACES;
}

/** Whether the next single-player race is the first after the starter races (the banner as it starts). */
export function isFullActionRace({ diffPicked }, races) {
  return !diffPicked && races === STARTER_RACES;
}
