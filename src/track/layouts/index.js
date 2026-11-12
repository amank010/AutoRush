import { CYBER_CITY } from './cyber.js';
import { NH48 } from './nh48.js';
import { MAHIPALPUR } from './mahipalpur.js';
import { SANSAD } from './sansad.js';
import { CP } from './cp.js';
import { CPC } from './cpc.js';
import { KARTAVYA } from './kartavya.js';
import { REDFORT } from './redfort.js';

/** Every race track. A race picks one of its city's (see Game.pickTrack). */
export const TRACKS = [CYBER_CITY, NH48, MAHIPALPUR, SANSAD, CP, KARTAVYA, REDFORT, CPC];

/**
 * The cities a race can be in, in menu order. A cup runs every track of one
 * city; `grandPrix` is the name under the logo, `local` what a winner is
 * called the champion of, `opener` the track a city's first cup starts on.
 */
export const CITIES = [
  { id: 'gurugram', name: 'Gurugram', local: 'Gurugram', grandPrix: 'GURUGRAM GRAND PRIX', intro: 'Cyber City, MG Road, NH-48 and Mahipalpur', unlockPrice: 0 },
  { id: 'delhi', name: 'Delhi', local: 'Dilli', grandPrix: 'DELHI GRAND PRIX', intro: 'Jantar Mantar, Parliament, CP, India Gate and the Red Fort', opener: 'sansad', unlockPrice: 5000 },
];

/** Only the starter city is free. Future cities default to a paid unlock. */
export const cityUnlockPrice = (city) => city.id === 'gurugram' ? 0 : Number.isSafeInteger(city.unlockPrice) && city.unlockPrice > 0 ? city.unlockPrice : 5000;

export const trackIndex = (id) => Math.max(0, TRACKS.findIndex((t) => t.id === id));
export const cityOf = (id) => CITIES.find((c) => c.id === id) || CITIES[0];
/** Track indexes of a city, in TRACKS order. */
export const cityTracks = (city) => TRACKS.flatMap((t, i) => (t.city === city ? [i] : []));
