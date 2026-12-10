import { COUNTRIES } from '../track/cities.js';

/** Time zones of each country the game has cities in (the home's HOME tag). */
const ZONES = {
  id: ['Asia/Jakarta', 'Asia/Pontianak', 'Asia/Makassar', 'Asia/Jayapura'],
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
  return 'in';
}
