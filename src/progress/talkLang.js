/**
 * The language Rani and Ustaad talk in (the user's call, 2026-12-09): the
 * player's state's own, in its own script. Delhi and the Hindi belt get
 * Hinglish, Tamil Nadu Tamil, Andhra and Telangana Telugu, Karnataka Kannada,
 * Maharashtra Marathi, Indonesia Bahasa; anywhere else English (never Hinglish
 * outside India, even on a Hindi phone: the user's rule of 11 Dec). Settings →
 * Language picks one by hand. The rest of the game stays English for now.
 *
 * Where the player is comes from the site's API (GET /api/where: Cloudflare's
 * country and state for the address, nothing kept), asked once a week; a
 * phone set to one of these languages counts first.
 */

/** The languages, in the order Settings steps through them; 'auto' is the place's. */
export const TALK_LANGS = ['en', 'hi', 'ta', 'te', 'kn', 'mr', 'id'];
export const LANG_NAMES = { auto: 'Auto', en: 'English', hi: 'Hinglish', ta: 'தமிழ்', te: 'తెలుగు', kn: 'ಕನ್ನಡ', mr: 'मराठी', id: 'Bahasa Indonesia' };

/** Indian states (ISO 3166-2:IN) with their own language here; every other Indian state: Hinglish. */
const STATE_LANG = { TN: 'ta', PY: 'ta', AP: 'te', TG: 'te', TS: 'te', KA: 'kn', MH: 'mr', KL: 'en' };

const PLACE_KEY = 'talkWhere'; // { at, country, region }: the API's answer, a week
const PLACE_DAYS = 7;
const TIMEOUT_MS = 4000;

/** The language of a place (the API's country and region codes), or null for none of ours. */
export function placeLang(country, region) {
  const c = String(country || '').toUpperCase();
  if (c === 'ID') return 'id';
  if (c === 'IN') return STATE_LANG[String(region || '').toUpperCase()] || 'hi';
  return null;
}

/**
 * A device set to one of the languages (navigator.languages), or null. hi: whether
 * Hindi counts (it does only after the place: a Hindi phone in Chennai talks Tamil).
 */
export function deviceLang(langs = [], { hi = false } = {}) {
  for (const l of langs) {
    const m = /^([a-z]{2,3})(?:-([a-z]{2}))?/i.exec(l || '');
    if (!m) continue;
    const code = m[1].toLowerCase();
    if (['ta', 'te', 'kn', 'mr'].includes(code)) return code;
    // (Indonesian: 'id', and the old code 'in', which isn't India's 'in-IN')
    if (code === 'id' || (code === 'in' && (m[2] || '').toUpperCase() !== 'IN')) return 'id';
    if (hi && code === 'hi') return 'hi';
  }
  return null;
}

/** By the clock's time zone: India Hinglish, Indonesia Bahasa, else null. */
export function zoneLang(zone = '') {
  if (/^Asia\/(Kolkata|Calcutta)$/.test(zone)) return 'hi';
  if (/^Asia\/(Jakarta|Pontianak|Makassar|Jayapura)$/.test(zone)) return 'id';
  return null;
}

/**
 * The language to talk in. setting: Settings → Language ('auto' or one of
 * TALK_LANGS). place: { country, region } (the API's) or null. langs: the
 * device's languages. zone: its time zone.
 */
export function talkLang(setting, { place = null, langs = [], zone = '' } = {}) {
  if (TALK_LANGS.includes(setting)) return setting;
  // Outside India, Hinglish never (the user's rule, 11 Dec: a player in the USA, Europe,
  // the Gulf… may not know it): English, unless the phone itself is set to one of the
  // languages. Where the place isn't known yet, the clock's time zone says whether it's India.
  const india = place?.country ? String(place.country).toUpperCase() === 'IN' : !zone || zoneLang(zone) === 'hi';
  // (the clock only while the place isn't known: a known place outside India is English even on
  // an Indian clock, e.g. a traveller, or ?where=US-CA tried from India, 11 Dec)
  return deviceLang(langs) || (place && placeLang(place.country, place.region)) || (india && deviceLang(langs, { hi: true })) || (!place?.country && zoneLang(zone)) || 'en';
}

/** A saved place still fresh (under a week old), or null. */
export function savedPlace(store, now = Date.now()) {
  const p = store(PLACE_KEY);
  if (!p || typeof p !== 'object' || !Number.isFinite(p.at)) return null;
  if (now - p.at > PLACE_DAYS * 864e5 || now < p.at) return null;
  return { country: typeof p.country === 'string' ? p.country : null, region: typeof p.region === 'string' ? p.region : null };
}

/**
 * Where the player is: the saved answer, else the API's (then saved). Resolves
 * to { country, region } or null (no answer: offline, a portal blocking it).
 * base: the API's address ('' on our own site: net/ranks.js ranksBase).
 * override: '?where=IN-TN' for tests.
 */
export async function findPlace({ store, base = '', fetchImpl = (...a) => fetch(...a), now = Date.now(), override = null }) {
  if (override) {
    const [country, region = null] = String(override).toUpperCase().split('-');
    return { country, region };
  }
  const saved = savedPlace(store, now);
  if (saved) return saved;
  const abort = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = abort ? setTimeout(() => abort.abort(), TIMEOUT_MS) : 0;
  try {
    const res = await fetchImpl(base + '/api/where', { credentials: 'omit', signal: abort?.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const place = { country: typeof data?.country === 'string' ? data.country : null, region: typeof data?.region === 'string' ? data.region : null };
    store(PLACE_KEY, { at: now, ...place });
    return place;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
