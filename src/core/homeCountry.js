import { COUNTRIES, countryCities } from '../track/cities.js';

/** Time zones of each country the game has cities in (the home's HOME tag). */
const ZONES = {
  id: ['Asia/Jakarta', 'Asia/Pontianak', 'Asia/Makassar', 'Asia/Jayapura'],
  th: ['Asia/Bangkok'],
  in: ['Asia/Kolkata', 'Asia/Calcutta'],
};

/**
 * The player's own country, guessed from the device's time zone and language
 * (no IP lookup): marked HOME on the country tabs. 'in' when it can't tell.
 * Only a country this build has cities in.
 */
export function homeCountry({ zone, langs } = {}) {
  let tz = zone;
  if (tz === undefined) {
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      tz = '';
    }
  }
  const languages = langs || (typeof navigator !== 'undefined' ? navigator.languages || [navigator.language] : []);
  const have = new Set(COUNTRIES.map((k) => k.id));
  for (const [id, zones] of Object.entries(ZONES)) if (have.has(id) && zones.includes(tz)) return id;
  // (Indonesian, the language: 'id' / 'id-ID'; the old code 'in' too)
  if (have.has('id') && languages.some((l) => /^(id|in)(-|$)/i.test(l || '') && !/^in-IN/i.test(l))) return 'id';
  // (Thai, which nobody but Thailand speaks)
  if (have.has('th') && languages.some((l) => /^th(-|$)/i.test(l || ''))) return 'th';
  return 'in';
}

/**
 * The city a first visit starts in: the player's own country's first (Bandung for someone in
 * Indonesia, the user's call of 9 Dec 2026; Bangkok in Thailand), so race 1 is on a road they know.
 * null once they've a city of their own or a race behind them.
 * kept: the settings as they were stored, before normalizeSettings fills the gaps: the 'gurugram' it
 * puts in was taken for the player's own pick, and every first visit started in India (until 27 Dec).
 */
export function firstCity(country, { kept, races = 0 } = {}) {
  if (races || (kept && typeof kept === 'object' && typeof kept.city === 'string')) return null;
  return countryCities(country)[0]?.id || null;
}
