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
/**
 * Cities this build leaves out (vite.config.js: AUTORUSH_HIDE_CITIES): the
 * Android app gets a city once it has been tried on phones. Their tracks, their
 * online cap and their own auto go with them (layouts/index.js,
 * net/Multiplayer.js, vehicles/liveries.js). Nothing hidden outside a build.
 */
// eslint-disable-next-line no-undef
export const HIDDEN_CITIES = typeof __HIDDEN_CITIES__ !== 'undefined' ? __HIDDEN_CITIES__ : missingCities();

/**
 * Cities whose files this checkout doesn't have: Indonesia's (Bandung's track, world and auto) are
 * kept out of the deployed code for now (2026-12-04), and a checkout without them hides the city by
 * itself. Looked for by Node (the unit tests, the build's own config, vite.config.js, which hands the
 * list to the game); in a browser the build's list is used.
 */
export function missingCities() {
  const fs = globalThis.process?.getBuiltinModule?.('node:fs');
  const dir = import.meta.dirname;
  if (!fs || !dir) return [];
  return fs.existsSync(dir + '/layouts/asiaafrika.js') ? [] : ['bandung'];
}

/**
 * Cities in menu order, each in a country (the home screen's country tabs). The first city of
 * each country comes free (layouts/index.js: cityUnlockPrice); the rest cost `unlockPrice`
 * coins (doubled 2026-12-09 when races started paying more).
 */
export const CITIES = [
  { id: 'gurugram', name: 'Gurugram', local: 'Gurugram', country: 'in', grandPrix: 'GURUGRAM GRAND PRIX', intro: 'Cyber City, MG Road, NH-48 and Mahipalpur', unlockPrice: 0 },
  { id: 'delhi', name: 'Delhi', local: 'Dilli', country: 'in', grandPrix: 'DELHI GRAND PRIX', intro: 'Jantar Mantar, Parliament, CP, India Gate and the Red Fort', unlockPrice: 12000 },
  { id: 'mumbai', name: 'Mumbai', local: 'Mumbai', country: 'in', grandPrix: 'MUMBAI GRAND PRIX', intro: "CSMT, the Marine Lines flyover, Marine Drive's Queen's Necklace and Flora Fountain", unlockPrice: 14400 },
  { id: 'bengaluru', name: 'Bengaluru', local: 'Namma Bengaluru', country: 'in', grandPrix: 'BENGALURU GRAND PRIX', intro: 'Indiranagar: 100 Feet Road, Double Road and CMH Road under the Purple Line', unlockPrice: 48000 },
  { id: 'manali', name: 'Manali', local: 'Manali', country: 'in', grandPrix: 'MANALI GRAND PRIX', intro: 'The Atal Tunnel: up the Dhundi hairpins in the snow, through the mountain and over the Chandra into Lahaul', unlockPrice: 84000 },
  // (Indonesia: country 'id' — the rivals there drive the Indonesian auto, crews dress for it)
  { id: 'bandung', name: 'Bandung', local: 'Bandung', country: 'id', grandPrix: 'BANDUNG GRAND PRIX', intro: 'Braga and Asia-Afrika: the Art Deco heart of the Paris of Java, past the hall of the 1955 Asian-African Conference', unlockPrice: 0 },
  // (Thailand: country 'th' — the rivals there drive the Thai tuk-tuk, crews dress for it)
  { id: 'bangkok', name: 'Bangkok', local: 'Krung Thep', country: 'th', grandPrix: 'BANGKOK GRAND PRIX', intro: 'Yaowarat: the neon of Chinatown, the canal bridges, the dragon gates and the Odeon Circle', unlockPrice: 0 },
].filter((c) => !HIDDEN_CITIES.includes(c.id));

/**
 * The countries with a city in this build, in menu order (the home's country tabs). `soon`
 * names countries shown greyed out as "more soon" (nothing to race there yet).
 */
export const COUNTRIES = [
  { id: 'in', name: 'India', short: 'IN' },
  { id: 'id', name: 'Indonesia', short: 'ID' },
  { id: 'th', name: 'Thailand', short: 'TH' },
].filter((k) => CITIES.some((c) => c.country === k.id));
export const SOON_COUNTRIES = ['Philippines'];

/** A city's country id ('in' when it names none). */
export const countryOf = (id) => CITIES.find((c) => c.id === id)?.country || 'in';
/** The cities of a country, in menu order. */
export const countryCities = (country) => CITIES.filter((c) => (c.country || 'in') === country);
/** The first city of each country: free, owned from the start. */
export const isFreeCity = (id) => CITIES.some((c) => c.id === id) && countryCities(countryOf(id))[0]?.id === id;

/** Whether a city is in Indonesia (its rivals drive the Indonesian auto). */
export const isIndonesia = (id) => CITIES.find((c) => c.id === id)?.country === 'id';
/** Whether a city is in Thailand (its rivals drive the Thai tuk-tuk). */
export const isThailand = (id) => CITIES.find((c) => c.id === id)?.country === 'th';
