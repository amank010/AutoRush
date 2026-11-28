/**
 * The cities a race can be in, in menu order. A cup races the tracks the
 * player owns in one city (race/Cup.js); `grandPrix` is the name under the
 * logo, `local` what a winner is called the champion of. A city's first
 * track comes free with it (TRACK_PRICES in layouts/index.js).
 *
 * Kept apart from the tracks so the build can read it on its own: the
 * loading screen names a different city's grand prix each time the page
 * loads, from this list (vite.config.js), so a new city joins it by itself.
 */
export const CITIES = [
  { id: 'gurugram', name: 'Gurugram', local: 'Gurugram', grandPrix: 'GURUGRAM GRAND PRIX', intro: 'Cyber City, MG Road, NH-48 and Mahipalpur', unlockPrice: 0 },
  { id: 'delhi', name: 'Delhi', local: 'Dilli', grandPrix: 'DELHI GRAND PRIX', intro: 'Jantar Mantar, Parliament, CP, India Gate and the Red Fort', unlockPrice: 5000 },
  { id: 'mumbai', name: 'Mumbai', local: 'Mumbai', grandPrix: 'MUMBAI GRAND PRIX', intro: "CSMT, the Marine Lines flyover, Marine Drive's Queen's Necklace and Flora Fountain", unlockPrice: 6000 },
  { id: 'bengaluru', name: 'Bengaluru', local: 'Namma Bengaluru', grandPrix: 'BENGALURU GRAND PRIX', intro: 'Indiranagar: 100 Feet Road, Double Road and CMH Road under the Purple Line', unlockPrice: 20000 },
  { id: 'manali', name: 'Manali', local: 'Manali', grandPrix: 'MANALI GRAND PRIX', intro: 'The Atal Tunnel: up the Dhundi hairpins in the snow, through the mountain and over the Chandra into Lahaul', unlockPrice: 35000 },
];
