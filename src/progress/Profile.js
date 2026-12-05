import { LIVERIES, liveryOffered } from '../vehicles/liveries.js';
import { CITIES, TRACKS, cityUnlockPrice, cityLadder, trackPrice } from '../track/layouts/index.js';
import { mergeStars, starCount } from './stars.js';

/** The three things an auto can be tuned in, and where they live on it. */
export const STATS = [
  { key: 'topSpeed', label: 'SPEED', part: 'ENGINE' },
  { key: 'accel', label: 'ACCEL', part: 'EXHAUST' },
  { key: 'handling', label: 'GRIP', part: 'TYRES' },
];
/**
 * The two for a fight (weapons/arsenal.js): GUNS, how hard the guns hit (damage
 * x the stat); ARMOUR, how little a hit takes off the auto's health (damage
 * / the stat). The same on every auto, from 1 to MAX at the top level.
 */
export const COMBAT = [
  { key: 'gun', label: 'GUNS', part: 'GUN POWER' },
  { key: 'armour', label: 'ARMOUR', part: 'BODY' },
];
export const COMBAT_MAX = { gun: 1.6, armour: 1.75 };
/** Everything an auto can be upgraded in (the garage's two tabs). */
export const UPGRADES = [...STATS, ...COMBAT];
export const MAX_LEVEL = 5;
/** Daily login bonus, by day of the streak (day 7 and beyond pay the jackpot). */
export const DAILY = [100, 150, 200, 300, 400, 500, 1000];
/** Consecutive race wins that pay the streak bonus. */
export const STREAK_WINS = 3;

const SAVE_KEY = 'profile';
// 4: tracks are bought one by one (trackPurchases); a save older than that
// that had bought a city keeps every track of it
const SAVE_V = 4;
const byId = new Map(LIVERIES.map((lv) => [lv.id, lv]));
const trackById = new Map(TRACKS.map((t) => [t.id, t]));
const receiptsIn = (raw) => raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
const counter = (value) => {
  const n = Math.floor(Number(value));
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
};

/**
 * The first level's price of an upgrade: a livery's own (liveries.js), or for
 * the guns and armour, from its driving upgrades' (dearer autos, dearer guns).
 */
function upgradeBase(lv, key) {
  if (lv.upgrade[key]) return lv.upgrade[key];
  const avg = (lv.upgrade.topSpeed + lv.upgrade.accel + lv.upgrade.handling) / 3;
  return Math.round((avg * (key === 'gun' ? 1.15 : 1.05)) / 10) * 10;
}

/** Local calendar day as a day number (so "yesterday" is exactly n - 1). */
export function dayNumber(date = new Date()) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}

/**
 * The player's progress: points wallet, autos owned, upgrade levels, win
 * streak and daily streak. Persisted through the game's save function (the
 * CrazyGames data module, falling back to localStorage).
 */
export class Profile {
  /** store(key) reads, store(key, value) writes (core/storage.js). */
  constructor(store) {
    this.store = store;
    this.load();
  }

  /**
   * Read the saved progress (again). Also when the save changed under the
   * game: progress from the player's other device merged in (account/).
   */
  load() {
    const d = this.store(SAVE_KEY) || {};
    this.points = counter(d.points);
    this.earned = counter(d.earned); // lifetime, for the record
    this.owned = new Set(Array.isArray(d.owned) ? d.owned.filter(id => typeof id === 'string') : []);
    for (const lv of LIVERIES) if (!lv.price) this.owned.add(lv.id);
    this.levels = Object.fromEntries(LIVERIES.map(lv => [lv.id, Object.fromEntries(
      UPGRADES.map(({ key }) => [key, Math.min(MAX_LEVEL, counter(d.levels?.[lv.id]?.[key]))])
    )]));
    this.winStreak = counter(d.winStreak);
    this.bestStreak = counter(d.bestStreak);
    this.dailyDay = Number.isSafeInteger(d.dailyDay) ? d.dailyDay : null;
    this.dailyStreak = counter(d.dailyStreak);
    this.races = counter(d.races);
    this.wins = counter(d.wins);
    this.cups = counter(d.cups); // cups finished (any city)
    this.cupWins = counter(d.cupWins);
    // Only an explicit paid purchase grants a city. Older builds wrote the
    // `cities` array from race history, so that array is not proof of payment.
    this.cityPurchases = Object.fromEntries(Object.entries(receiptsIn(d.cityPurchases)).filter(([, receipt]) =>
      receipt && Number.isSafeInteger(receipt.price) && receipt.price > 0 && Number.isSafeInteger(receipt.at) && receipt.at > 0
    ));
    this.cities = new Set(['gurugram', ...Object.keys(this.cityPurchases)]);
    // Tracks: a city's first comes with it, the others are bought one by one
    // (price 0: kept from a city bought before tracks were sold one by one)
    this.trackPurchases = Object.fromEntries(Object.entries(receiptsIn(d.trackPurchases)).filter(([id, receipt]) =>
      trackById.has(id) && receipt && Number.isSafeInteger(receipt.price) && receipt.price >= 0 && Number.isSafeInteger(receipt.at) && receipt.at > 0
    ));
    const old = !(Number.isSafeInteger(d.v) && d.v >= SAVE_V);
    if (old) {
      // a city bought before this came with every one of its tracks (its unlock box said so)
      const at = Date.now();
      for (const city of Object.keys(this.cityPurchases)) {
        for (const id of cityLadder(city)) this.trackPurchases[id] ||= { price: 0, at, via: 'city' };
      }
    }
    // three-star goals met, by track (progress/stars.js): bits, goal i as 1 << i
    this.stars = Object.fromEntries(Object.entries(mergeStars(d.stars, null)).filter(([id]) => trackById.has(id)));
    // (someone who raced before this: told once why tracks they raced are locked now)
    this.olderSave = old && this.races > 0;
    if (old || !d.cityPurchases || !d.trackPurchases) this.save();
  }

  save() {
    this.store(SAVE_KEY, {
      v: SAVE_V,
      points: this.points,
      earned: this.earned,
      owned: [...this.owned],
      cities: ['gurugram', ...Object.keys(this.cityPurchases).filter((id) => id !== 'gurugram')],
      cityPurchases: structuredClone(this.cityPurchases),
      trackPurchases: structuredClone(this.trackPurchases),
      stars: { ...this.stars },
      levels: this.levels,
      winStreak: this.winStreak,
      bestStreak: this.bestStreak,
      dailyDay: this.dailyDay,
      dailyStreak: this.dailyStreak,
      races: this.races,
      wins: this.wins,
      cups: this.cups,
      cupWins: this.cupWins,
    });
  }

  /** The three-star goals met on a track: bits (goal i as 1 << i). */
  starBits(trackId) {
    return this.stars[trackId] || 0;
  }

  /** Stars earned across every track. */
  starTotal() {
    return Object.values(this.stars).reduce((n, b) => n + starCount(b), 0);
  }

  /** A race met goals `bits` on `trackId`: kept with any met before. Returns how many are new. */
  addStars(trackId, bits) {
    if (!trackById.has(trackId)) return 0;
    const was = this.starBits(trackId);
    const now = was | (bits & 7);
    if (now === was) return 0;
    this.stars[trackId] = now;
    this.save();
    return starCount(now) - starCount(was);
  }

  add(points) {
    if (typeof points !== 'number' || !Number.isFinite(points)) return;
    const n = Math.max(0, Math.round(points));
    if (!Number.isSafeInteger(n) || !n) return;
    this.points = Math.min(Number.MAX_SAFE_INTEGER, this.points + n);
    this.earned = Math.min(Number.MAX_SAFE_INTEGER, this.earned + n);
    this.save();
  }

  /** A police fine: up to `points` off the wallet (never below zero). Returns what was taken. */
  fine(points) {
    if (typeof points !== 'number' || !Number.isFinite(points)) return 0;
    const n = Math.min(this.points, Math.max(0, Math.round(points)));
    if (!n) return 0;
    this.points -= n;
    this.save();
    return n;
  }

  // ------------------------------------------------------------- garage
  owns(id) {
    return this.owned.has(id);
  }

  unlock(id) {
    const lv = byId.get(id);
    if (!lv || this.owns(id) || this.points < lv.price) return false;
    this.points -= lv.price;
    this.owned.add(id);
    this.save();
    return true;
  }

  ownsCity(id) {
    return CITIES.some((city) => city.id === id) && (id === 'gurugram' || Object.hasOwn(this.cityPurchases, id));
  }

  cityCost(id) {
    const city = CITIES.find((city) => city.id === id);
    return city ? cityUnlockPrice(city) : null;
  }

  unlockCity(id) {
    const cost = this.cityCost(id);
    if (cost == null || this.ownsCity(id) || !Number.isSafeInteger(this.points) || this.points < cost) return false;
    this.points -= cost;
    this.cityPurchases[id] = { price: cost, at: Date.now() };
    this.cities.add(id);
    this.save();
    return true;
  }

  // ------------------------------------------------------------- tracks
  /** A track can be raced (and hosted online): its city is owned, and it is the city's free first track or was bought. */
  ownsTrack(id) {
    const track = trackById.get(id);
    return !!track && this.ownsCity(track.city) && (cityLadder(track.city)[0] === id || Object.hasOwn(this.trackPurchases, id));
  }

  trackCost(id) {
    return trackPrice(id);
  }

  /** The tracks of a city the player owns, in buying order. */
  ownedTracks(city) {
    return cityLadder(city).filter((id) => this.ownsTrack(id));
  }

  /** Every track the player owns, any city (what they can host online). */
  allOwnedTracks() {
    return TRACKS.filter((t) => this.ownsTrack(t.id)).map((t) => t.id);
  }

  /** The one track of a city that can be bought now (the first not owned), or null. */
  nextTrack(city) {
    if (!this.ownsCity(city)) return null;
    return cityLadder(city).find((id) => !this.ownsTrack(id)) || null;
  }

  /** The track a locked one waits for (bought one by one), or null if it can be bought now. */
  trackBlocker(id) {
    const track = trackById.get(id);
    if (!track || this.ownsTrack(id)) return null;
    const next = this.nextTrack(track.city);
    return next && next !== id ? next : null;
  }

  unlockTrack(id) {
    const track = trackById.get(id);
    const cost = trackPrice(id);
    if (!track || cost == null || this.ownsTrack(id) || this.nextTrack(track.city) !== id) return false;
    if (!Number.isSafeInteger(this.points) || this.points < cost) return false;
    this.points -= cost;
    this.trackPurchases[id] = { price: cost, at: Date.now() };
    this.save();
    return true;
  }

  /** The next track of a city if the player can afford it now: { id, name, price } or null. */
  affordableTrack(city) {
    const id = this.nextTrack(city);
    const price = id && trackPrice(id);
    return id && price <= this.points ? { id, name: trackById.get(id).short, price } : null;
  }

  level(id, key) {
    return this.levels[id]?.[key] || 0;
  }

  /** Points for the next level of one stat, or null when it is maxed. */
  upgradeCost(id, key) {
    const lv = byId.get(id);
    const n = this.level(id, key);
    if (!lv || !UPGRADES.some(s => s.key === key) || n >= MAX_LEVEL) return null;
    return Math.round((upgradeBase(lv, key) * lv.upgrade.growth ** n) / 10) * 10;
  }

  upgrade(id, key) {
    const cost = this.upgradeCost(id, key);
    if (cost == null || !this.owns(id) || this.points < cost) return false;
    this.points -= cost;
    (this.levels[id] ||= {})[key] = this.level(id, key) + 1;
    this.save();
    return true;
  }

  /** A stat value at a given upgrade level (defaults to the current one). */
  statAt(id, key, n = this.level(id, key)) {
    const lv = byId.get(id);
    const base = lv.stats[key] ?? 1;
    const top = lv.maxStats[key] ?? COMBAT_MAX[key] ?? base;
    return base + ((top - base) * n) / MAX_LEVEL;
  }

  /** The player's tuned stats for an auto (the guns and armour too). */
  statsFor(id) {
    const out = {};
    for (const { key } of UPGRADES) out[key] = this.statAt(id, key);
    return out;
  }

  /** Stats the player can afford to upgrade on an auto they own. */
  affordableUpgrades(id) {
    if (!this.owns(id)) return [];
    return UPGRADES.filter(({ key }) => {
      const c = this.upgradeCost(id, key);
      return c != null && c <= this.points;
    }).map((s) => s.key);
  }

  /** The cheapest locked auto the player can now afford, if any. */
  affordableUnlock() {
    return LIVERIES.filter((lv) => liveryOffered(lv) && !this.owns(lv.id) && lv.price <= this.points).sort((a, b) => a.price - b.price)[0] || null;
  }

  /**
   * The cheapest locked auto, city or next track, then the cheapest remaining upgrade.
   * { kind: 'auto' | 'city' | 'track' | 'upgrade', name, cost, id?, key? }
   */
  nextGoal(id) {
    const unlocks = [
      ...LIVERIES.filter((lv) => liveryOffered(lv) && !this.owns(lv.id)).map((lv) => ({ kind: 'auto', name: lv.name, cost: lv.price, id: lv.id })),
      ...CITIES.filter((city) => !this.ownsCity(city.id)).map((city) => ({ kind: 'city', name: city.name, cost: cityUnlockPrice(city), id: city.id })),
      ...CITIES.map((city) => this.nextTrack(city.id)).filter(Boolean).map((t) => ({ kind: 'track', name: trackById.get(t).short, cost: trackPrice(t), id: t })),
    ].sort((a, b) => a.cost - b.cost);
    if (unlocks.length) return unlocks[0];
    let best = null;
    for (const { key, label } of UPGRADES) {
      const cost = this.upgradeCost(id, key);
      if (cost != null && (!best || cost < best.cost)) best = { kind: 'upgrade', name: `${label} LV ${this.level(id, key) + 1}`, cost, key };
    }
    return best;
  }

  // -------------------------------------------------------------- streaks
  /** Today's daily bonus if it has not been claimed yet: { day, points }. */
  dailyOffer(today = dayNumber()) {
    if (this.dailyDay === today) return null;
    const day = this.dailyDay === today - 1 ? this.dailyStreak + 1 : 1;
    return { day, points: DAILY[Math.min(day, DAILY.length) - 1] };
  }

  /**
   * The daily bonus tomorrow brings, { day, points }, once today's has been
   * claimed (till then tomorrow's depends on whether today's is: null).
   */
  tomorrowOffer(today = dayNumber()) {
    if (this.dailyDay !== today) return null;
    const day = this.dailyStreak + 1;
    return { day, points: DAILY[Math.min(day, DAILY.length) - 1] };
  }

  claimDaily(today = dayNumber()) {
    const offer = this.dailyOffer(today);
    if (!offer) return null;
    this.dailyDay = today;
    this.dailyStreak = offer.day;
    this.add(offer.points); // saves
    return offer;
  }

  /** Count a finished cup (position: the final standing). */
  recordCup(position) {
    this.cups++;
    if (position === 1) this.cupWins++;
    this.save();
  }

  /**
   * Count a finished race. Returns the win streak after it and whether this
   * win completed a streak (every STREAK_WINS wins in a row pays out).
   */
  recordRace(position) {
    this.races++;
    if (position === 1) {
      this.wins++;
      this.winStreak++;
      this.bestStreak = Math.max(this.bestStreak, this.winStreak);
    } else this.winStreak = 0;
    const streakBonus = position === 1 && this.winStreak % STREAK_WINS === 0;
    this.save();
    return { streak: this.winStreak, streakBonus };
  }
}
