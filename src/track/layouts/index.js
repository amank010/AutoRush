import { CYBER_CITY } from './cyber.js';
import { NH48 } from './nh48.js';
import { MAHIPALPUR } from './mahipalpur.js';
import { SANSAD } from './sansad.js';
import { CP } from './cp.js';
import { CPC } from './cpc.js';
import { KARTAVYA } from './kartavya.js';
import { REDFORT } from './redfort.js';
import { MARINE } from './marine.js';

/** Every race track. A race picks one of its city's (see Game.pickTrack). */
export const TRACKS = [CYBER_CITY, NH48, MAHIPALPUR, SANSAD, CP, KARTAVYA, REDFORT, CPC, MARINE];

/**
 * The cities a race can be in, in menu order. A cup races the tracks the
 * player owns in one city (race/Cup.js); `grandPrix` is the name under the
 * logo, `local` what a winner is called the champion of. A city's first
 * track comes free with it (TRACK_PRICES).
 */
export const CITIES = [
  { id: 'gurugram', name: 'Gurugram', local: 'Gurugram', grandPrix: 'GURUGRAM GRAND PRIX', intro: 'Cyber City, MG Road, NH-48 and Mahipalpur', unlockPrice: 0 },
  { id: 'delhi', name: 'Delhi', local: 'Dilli', grandPrix: 'DELHI GRAND PRIX', intro: 'Jantar Mantar, Parliament, CP, India Gate and the Red Fort', unlockPrice: 5000 },
  { id: 'mumbai', name: 'Mumbai', local: 'Mumbai', grandPrix: 'MUMBAI GRAND PRIX', intro: "CSMT, the Marine Lines flyover, Marine Drive's Queen's Necklace and Flora Fountain", unlockPrice: 6000 },
];

/** Only the starter city is free. Future cities default to a paid unlock. */
export const cityUnlockPrice = (city) => city.id === 'gurugram' ? 0 : Number.isSafeInteger(city.unlockPrice) && city.unlockPrice > 0 ? city.unlockPrice : 5000;

export const trackIndex = (id) => Math.max(0, TRACKS.findIndex((t) => t.id === id));
export const cityOf = (id) => CITIES.find((c) => c.id === id) || CITIES[0];
/** Track indexes of a city, in TRACKS order. */
export const cityTracks = (city) => TRACKS.flatMap((t, i) => (t.city === city ? [i] : []));

/**
 * Tracks are bought with Rush points, one by one in their city's TRACKS
 * order: the first comes free with the city, and each next one can be bought
 * once the one before it is owned. Rush points per track (a 3-lap Normal race
 * pays about 500-1,000).
 */
export const TRACK_PRICES = { cyber: 0, nh48: 1500, mahipalpur: 2500, sansad: 0, cp: 2000, kartavya: 2500, redfort: 3000, cpc: 3500, marine: 0 };
/** A city's track ids in the order they are bought. */
export const cityLadder = (city) => TRACKS.filter((t) => t.city === city).map((t) => t.id);
/** Points for a track (null: no such track). A city's first is free; a new track missing from the table defaults to a paid one. */
export const trackPrice = (id) => {
  const track = TRACKS.find((t) => t.id === id);
  if (!track) return null;
  if (cityLadder(track.city)[0] === id) return 0;
  const price = TRACK_PRICES[id];
  return Number.isSafeInteger(price) && price > 0 ? price : 2500;
};
