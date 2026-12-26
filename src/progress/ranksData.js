/**
 * The weekly leaderboards' tracks and how long one lap of each is (m along
 * the road, measured 9 Dec 2026 from Track.length / progressAtLap(1); the
 * Atal Tunnel's shuttle: one way). The API refuses a lap quicker than
 * LAP_FLOOR_SPEED would make it, shortcuts and all: no auto laps that fast.
 */
export const LAP_METRES = {
  cyber: 2423,
  nh48: 2443,
  mahipalpur: 2377,
  sansad: 2353,
  cp: 2303,
  kartavya: 2499,
  redfort: 2451,
  cpc: 1958,
  marine: 4465,
  indiranagar: 4003,
  atal: 5937,
  asiaafrika: 2988,
  yaowarat: 3335, // (27 Dec)
};
export const LAP_FLOOR_SPEED = 70; // m/s (nitro's top is 64)
export const LAP_MAX_MS = 20 * 60 * 1000;

/** The quickest lap the API believes on a track, in ms (null: not a leaderboard track). */
export function lapFloorMs(track) {
  const m = LAP_METRES[track];
  return m ? Math.round((m / LAP_FLOOR_SPEED) * 1000) : null;
}
