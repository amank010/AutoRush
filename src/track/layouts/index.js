import { CYBER_CITY } from './cyber.js';
import { NH48 } from './nh48.js';
import { MAHIPALPUR } from './mahipalpur.js';
import { SANSAD } from './sansad.js';
import { CP } from './cp.js';
import { CPC } from './cpc.js';
import { KARTAVYA } from './kartavya.js';
import { REDFORT } from './redfort.js';
import { MARINE } from './marine.js';
import { INDIRANAGAR } from './indiranagar.js';
import { ATAL } from './atal.js';
import { ASIAAFRIKA } from './asiaafrika.js';
import { YAOWARAT } from './yaowarat.js';
import { PARK_STREET } from './parkStreet.js';
import { DOOM } from './doom.js';
import { SKY } from './sky.js';
import { RIFT } from './rift.js';
import { CITIES, isFreeCity } from '../cities.js';

// Indonesia's track (Bandung), imported like the rest since it was committed (8537e19). It was
// loaded only if its file was there (kept out of the deployed code, 2026-12-04), but that loader
// crashed the API in Cloudflare's runtime, which reads this list for the wallet's rules
// (src/economy/, 2026-12-20; there import.meta.url is undefined). A build leaves the city out with
// AUTORUSH_HIDE_CITIES (cities.js), and its tracks go with it (the filter below).

/**
 * Every race track. A race picks one of its city's (see Game.pickTrack). An event's
 * track (layout.event: Doomsday's Doom City, race/doomsday.js; Christmas's Park Street,
 * race/christmas.js) comes last: its city is none of the home screen's, so no city's
 * list, ladder or cup has it. (New tracks go before them or after: a track's index is
 * only ever looked up by its id.)
 */
export const TRACKS = [CYBER_CITY, NH48, MAHIPALPUR, SANSAD, CP, KARTAVYA, REDFORT, CPC, MARINE, INDIRANAGAR, ATAL, ASIAAFRIKA, YAOWARAT, DOOM, SKY, RIFT, PARK_STREET].filter((t) => t && (t.event || CITIES.some((c) => c.id === t.city))); // (a city this build leaves out: its tracks too)
/** The race tracks of the home screen's cities (TRACKS without an event's). */
export const CITY_TRACKS = TRACKS.filter((t) => !t.event);

/** The cities, in menu order (in their own file: the build reads it for the loading screen). */
export { CITIES };
export { COUNTRIES, SOON_COUNTRIES, countryOf, countryCities, isFreeCity } from '../cities.js';

/** The first city of each country is free (isFreeCity). Any other defaults to a paid unlock. */
export const cityUnlockPrice = (city) => isFreeCity(city.id) ? 0 : Number.isSafeInteger(city.unlockPrice) && city.unlockPrice > 0 ? city.unlockPrice : 12000;

export const trackIndex = (id) => Math.max(0, TRACKS.findIndex((t) => t.id === id));
export const cityOf = (id) => CITIES.find((c) => c.id === id) || CITIES[0];
/** Track indexes of a city, in TRACKS order. */
export const cityTracks = (city) => TRACKS.flatMap((t, i) => (t.city === city ? [i] : []));

/**
 * Tracks are bought with Rush points, one by one in their city's TRACKS
 * order: the first comes free with the city, and each next one can be bought
 * once the one before it is owned. Coins per track (a 3-lap Normal race pays
 * about 1,000-2,000 since 2026-12-09). NH-48 and Mahipalpur are the new
 * player's route (Cyber City → NH-48 → Mahipalpur, progress/starter.js), priced
 * so race 1 buys NH-48 and a race or two more buys Mahipalpur. The rest went up
 * 20% on 2026-12-10 (with every city, auto and upgrade); the route's two did not.
 */
export const TRACK_PRICES = { doom: 0, cyber: 0, nh48: 750, mahipalpur: 1500, sansad: 0, cp: 4800, kartavya: 6000, redfort: 7200, cpc: 8400, marine: 0, indiranagar: 0, atal: 0, asiaafrika: 0, yaowarat: 0 };
/** A city's track ids in the order they are bought. */
export const cityLadder = (city) => TRACKS.filter((t) => t.city === city).map((t) => t.id);
/** Points for a track (null: no such track). A city's first is free; a new track missing from the table defaults to a paid one. */
export const trackPrice = (id) => {
  const track = TRACKS.find((t) => t.id === id);
  if (!track) return null;
  if (cityLadder(track.city)[0] === id) return 0;
  const price = TRACK_PRICES[id];
  return Number.isSafeInteger(price) && price > 0 ? price : 6000;
};
