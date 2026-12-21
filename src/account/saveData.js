import { mergeStars, savedStars, savedPlaces, STARS_V, DIFFS } from '../progress/stars.js';
import { mergePrizes } from '../progress/prizes.js';
/**
 * What a cloud save holds, how it is made from the game's saves on this
 * device (core/storage.js) and written back to them, and how two copies that
 * changed apart are merged.
 *
 * A cloud save (format 1):
 *   {
 *     v: 1,
 *     profile:    Profile's save: points, autos, upgrades, cities, tracks,
 *                 streaks and race counts (progress/Profile.js)
 *     challenges: today's daily challenges (progress/Challenges.js)
 *     setup:      the last race setup: auto, city, track, laps, difficulty,
 *                 time of day, camera, and whether the player chose the laps
 *                 and the difficulty themselves (lapsPicked, diffPicked, with
 *                 sv: core/settingsData.js; progress/starter.js)
 *     name:       the name used online
 *   }
 * Sound levels, vibration and graphics stay with each device.
 */

export const FORMAT = 1;
/** The settings that travel with the account (the rest are the device's own). */
export const SETUP_KEYS = ['livery', 'city', 'track', 'laps', 'difficulty', 'time', 'camera', 'sv', 'lapsPicked', 'diffPicked'];
/** The game saves a cloud save is made from: a write to one is progress to copy up. */
export const SYNCED_KEYS = new Set(['profile', 'challenges', 'settings', 'mpName']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const isDay = (value) => Number.isSafeInteger(value);

function pick(source, keys) {
  if (!isObject(source)) return null;
  const out = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return Object.keys(out).length ? out : null;
}

/**
 * What the wallet keeps once the API keeps it (account/WalletSync.js, ECONOMY
 * on): a cloud save then leaves them out, both ways.
 */
export const WALLET_KEYS = ['profile', 'challenges'];

/** A cloud save without what the wallet keeps (wallet: true), or as it is. */
export function saveView(data, { wallet = false } = {}) {
  if (!wallet || !isObject(data)) return data ?? null;
  return Object.fromEntries(Object.entries(data).filter(([key]) => !WALLET_KEYS.includes(key)));
}

/** This device's progress as a cloud save. store: core/storage.js's store(). wallet: leave out what the wallet keeps. */
export function collect(store, { wallet = false } = {}) {
  const profile = store('profile');
  const challenges = store('challenges');
  const name = store('mpName');
  return saveView(
    {
      v: FORMAT,
      profile: isObject(profile) ? profile : null,
      challenges: isObject(challenges) ? challenges : null,
      setup: pick(store('settings'), SETUP_KEYS),
      name: typeof name === 'string' && name ? name : null,
    },
    { wallet }
  );
}

/** Write a cloud save over this device's progress. The device's own settings (sound…) stay. wallet: never what the wallet keeps. */
export function apply(store, data, { wallet = false } = {}) {
  if (!wallet) {
    store('profile', isObject(data?.profile) ? data.profile : null);
    store('challenges', isObject(data?.challenges) ? data.challenges : null);
  }
  const settings = store('settings');
  const own = isObject(settings) ? Object.fromEntries(Object.entries(settings).filter(([key]) => !SETUP_KEYS.includes(key))) : {};
  store('settings', { ...own, ...(pick(data?.setup, SETUP_KEYS) ?? {}) });
  store('mpName', typeof data?.name === 'string' && data.name ? data.name : null);
}

/** Take this device's progress off it (signing out, or a deleted account): it starts as a new player. */
export const clearLocal = (store) => apply(store, null);

/** A profile save with `points` more (the sign-in bonus): counted as earned too, nothing else changes. */
export function withPoints(profile, points) {
  const p = isObject(profile) ? profile : {};
  return { ...p, points: Math.max(0, num(p.points)) + points, earned: Math.max(0, num(p.earned)) + points };
}

/** Two cloud saves hold the same progress. */
export const sameSave = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Whether a save has anything worth keeping: a race run, points earned, something bought. */
export function hasProgress(data) {
  const p = data?.profile;
  if (!isObject(p)) return false;
  const bought = (receipts) => isObject(receipts) && Object.keys(receipts).length > 0;
  return num(p.races) > 0 || num(p.earned) > 0 || num(p.points) > 0 || bought(p.cityPurchases) || bought(p.trackPurchases);
}

// ------------------------------------------------------------------ merging

/**
 * One save from two copies that changed apart: `mine` (this device) and
 * `theirs` (the account's, which another device changed), both grown from
 * `base`, the last copy this device and the account agreed on (null when
 * they never had one: a guest's progress joining an account).
 *
 *  - Points: the account's, plus what this device gained or spent since
 *    `base`. With no base, the two are added: they were earned separately.
 *  - Race, win and cup counts and lifetime points likewise.
 *  - Autos, cities and tracks: everything either copy owns.
 *  - Upgrade levels: the higher of the two.
 *  - Streaks: the best of either; the daily streak of the later day; the
 *    win streak of the copy that raced since `base`.
 *  - Today's challenges: progress and payouts from both, if it's the same day.
 *  - Race setup and online name: `prefer` says whose ('mine' or 'theirs').
 */
export function mergeSaves(base, mine, theirs, { prefer = 'mine' } = {}) {
  if (!theirs) return mine;
  if (!mine) return theirs;
  const [first, second] = prefer === 'mine' ? [mine, theirs] : [theirs, mine];
  return {
    v: FORMAT,
    profile: mergeProfiles(base?.profile ?? null, mine.profile, theirs.profile),
    challenges: mergeChallenges(mine.challenges, theirs.challenges),
    setup: first.setup ?? second.setup ?? null,
    name: first.name ?? second.name ?? null,
  };
}

const COUNTERS = ['earned', 'races', 'wins', 'cups', 'cupWins'];

export function mergeProfiles(base, mine, theirs) {
  if (!isObject(theirs)) return isObject(mine) ? mine : null;
  if (!isObject(mine)) return theirs;
  const b = isObject(base) ? base : {};
  const gained = (key) => num(mine[key]) - num(b[key]);
  const out = { ...mine, ...theirs, v: Math.max(num(mine.v), num(theirs.v)) };
  out.points = Math.max(0, num(theirs.points) + gained('points'));
  for (const key of COUNTERS) out[key] = num(theirs[key]) + Math.max(0, gained(key));
  out.owned = union(theirs.owned, mine.owned);
  // event prizes: won on either device, with the pass from whichever has it (progress/prizes.js)
  if (mine.prizes != null || theirs.prizes != null) out.prizes = mergePrizes(mine.prizes, theirs.prizes);
  out.cities = union(theirs.cities, mine.cities);
  out.cityPurchases = { ...objectOr(mine.cityPurchases), ...objectOr(theirs.cityPurchases) };
  out.trackPurchases = { ...objectOr(mine.trackPurchases), ...objectOr(theirs.trackPurchases) };
  out.stars = mergeStars(savedStars(mine), savedStars(theirs)); // (a star earned on either device stays)
  out.starsV = STARS_V;
  out.places = mergeBest(savedPlaces(mine.places), savedPlaces(theirs.places)); // (the better place on either device)
  out.levels = mergeLevels(theirs.levels, mine.levels);
  out.bestStreak = Math.max(num(mine.bestStreak), num(theirs.bestStreak));
  out.winStreak = gained('races') > 0 ? num(mine.winStreak) : num(theirs.winStreak);
  if (isDay(mine.dailyDay) && (!isDay(theirs.dailyDay) || mine.dailyDay > theirs.dailyDay)) {
    out.dailyDay = mine.dailyDay;
    out.dailyStreak = num(mine.dailyStreak);
  } else if (isDay(mine.dailyDay) && mine.dailyDay === theirs.dailyDay) {
    out.dailyStreak = Math.max(num(mine.dailyStreak), num(theirs.dailyStreak));
  }
  // the gift calendar: the furthest either device got; a full-tank start waiting on either
  if (mine.giftN != null || theirs.giftN != null) out.giftN = Math.max(num(mine.giftN), num(theirs.giftN));
  if (mine.n2oStarts != null || theirs.n2oStarts != null) out.n2oStarts = Math.max(num(mine.n2oStarts), num(theirs.n2oStarts));
  // the leaderboards' made-up name: the account's (the device that signed in first keeps it)
  if (theirs.nick || mine.nick) out.nick = theirs.nick || mine.nick;
  // the free box: the later opening (no second box from the other device); book steps paid on either
  if (mine.boxAt != null || theirs.boxAt != null) out.boxAt = Math.max(num(mine.boxAt), num(theirs.boxAt));
  if (mine.bookPaid != null || theirs.bookPaid != null) out.bookPaid = num(mine.bookPaid) | num(theirs.bookPaid);
  return out;
}

export function mergeChallenges(mine, theirs) {
  if (!isObject(theirs)) return isObject(mine) ? mine : null;
  if (!isObject(mine)) return theirs;
  if (mine.day !== theirs.day) {
    return isDay(mine.day) && (!isDay(theirs.day) || mine.day > theirs.day) ? mine : theirs;
  }
  // (a different set for the same day: another build of the game; this device's goes)
  if (String(mine.ids) !== String(theirs.ids) || !Array.isArray(theirs.progress) || !Array.isArray(theirs.paid)) return mine;
  return {
    ...theirs,
    progress: theirs.progress.map((n, i) => Math.max(num(n), num(mine.progress?.[i]))),
    paid: theirs.paid.map((paid, i) => !!paid || !!mine.paid?.[i]),
    swept: !!(theirs.swept || mine.swept),
    seen: isDay(mine.seen) && (!isDay(theirs.seen) || mine.seen > theirs.seen) ? mine.seen : theirs.seen ?? null,
  };
}

/** Best places by track and difficulty from two saves (savedPlaces): the better (lower) of each. */
function mergeBest(a, b) {
  const out = {};
  for (const src of [a, b]) {
    for (const [id, best] of Object.entries(src)) {
      for (const d of DIFFS) {
        const n = best[d];
        if (!Number.isInteger(n) || n < 1) continue;
        (out[id] ||= {})[d] = Math.min(out[id][d] || Infinity, n);
      }
    }
  }
  return out;
}

function mergeLevels(theirs, mine) {
  const out = {};
  for (const id of new Set([...Object.keys(objectOr(theirs)), ...Object.keys(objectOr(mine))])) {
    const a = objectOr(theirs?.[id]);
    const b = objectOr(mine?.[id]);
    out[id] = {};
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) out[id][key] = Math.max(num(a[key]), num(b[key]));
  }
  return out;
}

const objectOr = (value) => (isObject(value) ? value : {});
const union = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])];
