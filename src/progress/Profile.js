import { LIVERIES, liveryOffered } from '../vehicles/liveries.js';
import { CITIES, TRACKS, cityUnlockPrice, cityLadder, trackPrice, isFreeCity } from '../track/layouts/index.js';
import { starCount, savedStars, savedPlaces, diffBits, toDiffBits, STARS_V, DIFFS } from './stars.js';
import { isNick } from './nick.js';
import { prizeById, passPrize, savedPrizes } from './prizes.js';
import { emitOp } from '../economy/bus.js';
import { boxDice } from '../economy/dice.js';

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
/**
 * The 7-day gift calendar (the user's pick, 9 Dec 2026), one gift a calendar
 * day, round and round: a missed day waits, it never drops back to day 1.
 * n2o: the next race starts with a full tank; auto: the cheapest auto not yet
 * owned (every one owned: AUTO_GIFT_COINS instead).
 */
export const GIFTS = [{ coins: 200 }, { coins: 500 }, { coins: 600 }, { coins: 800 }, { n2o: 1 }, { coins: 1200 }, { auto: true }];
export const AUTO_GIFT_COINS = 3000;
/**
 * The free box (the user's pick, 9 Dec 2026): one every BOX_EVERY ms, opened on
 * the home; coins (one of BOX_COINS) or, one time in BOX_N2O_ONE_IN, an N₂O start.
 */
export const BOX_EVERY = 4 * 3600 * 1000;
export const BOX_COINS = [200, 250, 300, 350, 400, 500];
export const BOX_N2O_ONE_IN = 6;
/**
 * The auto collection book: coins for owning this many autos (all: every auto
 * this build offers), each paid once, claimed in the book.
 */
export const BOOK = [{ autos: 3, coins: 500 }, { autos: 5, coins: 2000 }, { autos: 7, coins: 5000 }, { autos: 'all', coins: 12000 }];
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
 *
 * Each thing the player does with their coins (buying, upgrading, a gift, the
 * box, the book, a race finished) is also announced (economy/bus.js emitOp):
 * where the API keeps the wallet, account/WalletSync.js sends it there, and
 * the API applies the very same method to its own copy (economy/apply.js).
 * What happens inside a race (add, fine, recordRace…) isn't announced on its
 * own: the race's report (raceDone) carries it.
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
    for (const lv of LIVERIES) if (!lv.price && !lv.reward) this.owned.add(lv.id); // (an event's prize is won, never free)
    // event prizes won: when, the fight, and the pass the race server asks for (net/prizes.js)
    this.prizes = savedPrizes(d.prizes);
    for (const id of this.owned) if (prizeById(id) && !this.prizes[id]) this.prizes[id] = { at: 0, pass: null };
    this.levels = Object.fromEntries(LIVERIES.map(lv => [lv.id, Object.fromEntries(
      UPGRADES.map(({ key }) => [key, Math.min(MAX_LEVEL, counter(d.levels?.[lv.id]?.[key]))])
    )]));
    this.winStreak = counter(d.winStreak);
    this.bestStreak = counter(d.bestStreak);
    this.dailyDay = Number.isSafeInteger(d.dailyDay) ? d.dailyDay : null; // the day the last gift was claimed
    this.dailyStreak = counter(d.dailyStreak);
    // gifts claimed in all (the calendar's day: giftN % 7 + 1; a save from the old daily bonus
    // carries on from its streak) and full-tank starts waiting to be used
    this.giftN = d.giftN != null ? counter(d.giftN) : this.dailyStreak % GIFTS.length;
    this.n2oStarts = counter(d.n2oStarts);
    this.nick = isNick(d.nick) ? d.nick : null; // the made-up name on the leaderboards (progress/nick.js)
    this.boxAt = counter(d.boxAt); // ms: when the last free box was opened (0: never)
    this.bookPaid = counter(d.bookPaid) & ((1 << BOOK.length) - 1); // bits: BOOK step i as 1 << i
    this.races = counter(d.races);
    this.wins = counter(d.wins);
    this.cups = counter(d.cups); // cups finished (any city)
    this.cupWins = counter(d.cupWins);
    // Only an explicit paid purchase grants a city. Older builds wrote the
    // `cities` array from race history, so that array is not proof of payment.
    this.cityPurchases = Object.fromEntries(Object.entries(receiptsIn(d.cityPurchases)).filter(([, receipt]) =>
      receipt && Number.isSafeInteger(receipt.price) && receipt.price > 0 && Number.isSafeInteger(receipt.at) && receipt.at > 0
    ));
    this.cities = new Set([...CITIES.filter((c) => isFreeCity(c.id)).map((c) => c.id), ...Object.keys(this.cityPurchases)]);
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
    this.stars = Object.fromEntries(Object.entries(savedStars(d)).filter(([id]) => trackById.has(id)));
    // the best place finished on each track (single player): the ✓ 1ST on its home card
    this.places = Object.fromEntries(Object.entries(savedPlaces(d.places)).filter(([id]) => trackById.has(id)));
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
      prizes: structuredClone(this.prizes),
      cities: ['gurugram', ...Object.keys(this.cityPurchases).filter((id) => id !== 'gurugram')],
      cityPurchases: structuredClone(this.cityPurchases),
      trackPurchases: structuredClone(this.trackPurchases),
      stars: { ...this.stars },
      starsV: STARS_V,
      places: Object.fromEntries(Object.entries(this.places).map(([id, p]) => [id, { ...p }])),
      levels: this.levels,
      winStreak: this.winStreak,
      bestStreak: this.bestStreak,
      dailyDay: this.dailyDay,
      dailyStreak: this.dailyStreak,
      giftN: this.giftN,
      n2oStarts: this.n2oStarts,
      nick: this.nick,
      boxAt: this.boxAt,
      bookPaid: this.bookPaid,
      races: this.races,
      wins: this.wins,
      cups: this.cups,
      cupWins: this.cupWins,
    });
  }

  /** The three-star goals met on a track on one difficulty: bits (goal i as 1 << i). */
  starBits(trackId, difficulty = 'normal') {
    return diffBits(this.stars[trackId] || 0, difficulty);
  }

  /** The best place finished on a track on one difficulty (null: never finished there on it). */
  bestPlace(trackId, difficulty = 'normal') {
    return this.places[trackId]?.[difficulty] || null;
  }

  /** A single-player race finished in `place` on `trackId` on `difficulty`: kept if it's the best there. */
  recordPlace(trackId, place, difficulty = 'normal') {
    if (!trackById.has(trackId) || !Number.isInteger(place) || place < 1 || !DIFFS.includes(difficulty)) return;
    const best = (this.places[trackId] ||= {});
    if (best[difficulty] && best[difficulty] <= place) return;
    best[difficulty] = place;
    this.save();
  }

  /** Stars earned across every track and difficulty. */
  starTotal() {
    return Object.values(this.stars).reduce((n, b) => n + starCount(b), 0);
  }

  /** A race on `difficulty` met goals `bits` (goal i as 1 << i) on `trackId`: kept with any met before. Returns how many are new. */
  addStars(trackId, bits, difficulty = 'normal') {
    if (!trackById.has(trackId)) return 0;
    const was = this.stars[trackId] || 0;
    const now = was | toDiffBits(bits, difficulty);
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
    if (!lv || lv.reward || this.owns(id) || this.points < lv.price) return false;
    this.points -= lv.price;
    this.owned.add(id);
    this.save();
    emitOp('buy.auto', { id }, this.points);
    return true;
  }

  /**
   * An event's prize auto (lv.reward: Doomsday's Dr. D), won: the player's for good, its win
   * kept for the API (net/prizes.js) till its pass comes. False if it already was.
   */
  award(id, at = Date.now()) {
    const lv = byId.get(id);
    if (!lv?.reward || this.owns(id)) return false;
    this.owned.add(id);
    this.prizes[id] = { at, pass: null };
    this.save();
    return true;
  }

  /** The fight a prize was won in ({ ms, diff }), sent with the win. */
  prizeFight(id, { ms, diff } = {}) {
    const w = this.prizes[id];
    if (!w || w.pass || !Number.isFinite(ms)) return;
    w.fight = { ms: Math.round(ms), diff: String(diff || '') };
    this.save();
    emitOp('prizeFight', { id, ms: w.fight.ms, diff: w.fight.diff }, this.points);
  }

  /** A prize's pass from the API (a win from the account's other device brings the auto with it). */
  setPass(id, pass, at) {
    const lv = byId.get(id);
    if (!lv?.reward || passPrize(pass) !== id) return false;
    const was = this.prizes[id];
    if (was?.pass === pass && this.owned.has(id)) return false;
    this.owned.add(id);
    this.prizes[id] = { at: Number.isSafeInteger(at) && at > 0 ? at : was?.at || Date.now(), pass };
    this.save();
    emitOp('pass', { id, pass, at: this.prizes[id].at }, this.points);
    return true;
  }

  /** The pass to drive a prize online (null: none yet, or not a prize). */
  passFor(id) {
    return this.owned.has(id) ? this.prizes[id]?.pass || null : null;
  }

  ownsCity(id) {
    return CITIES.some((city) => city.id === id) && (isFreeCity(id) || Object.hasOwn(this.cityPurchases, id));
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
    emitOp('buy.city', { id }, this.points);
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
    emitOp('buy.track', { id }, this.points);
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
    emitOp('upgrade', { auto: id, key }, this.points);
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
  /**
   * The calendar's gift on day `day` (1..7) as it stands now: { day, kind:
   * 'coins' | 'n2o' | 'auto', points, auto (a livery id) }.
   */
  giftOn(day) {
    const g = GIFTS[(day - 1) % GIFTS.length];
    if (g.n2o) return { day, kind: 'n2o', points: 0 };
    if (g.auto) {
      const lv = LIVERIES.filter((l) => l.price && !this.owned.has(l.id) && liveryOffered(l)).sort((a, b) => a.price - b.price)[0];
      return lv ? { day, kind: 'auto', points: 0, auto: lv.id } : { day, kind: 'coins', points: AUTO_GIFT_COINS };
    }
    return { day, kind: 'coins', points: g.coins };
  }

  /** Today's gift if it has not been claimed yet (giftOn), else null. */
  dailyOffer(today = dayNumber()) {
    if (this.dailyDay === today) return null;
    return this.giftOn((this.giftN % GIFTS.length) + 1);
  }

  /** The gift tomorrow brings, once today's has been claimed (till then: null). */
  tomorrowOffer(today = dayNumber()) {
    if (this.dailyDay !== today) return null;
    return this.giftOn((this.giftN % GIFTS.length) + 1);
  }

  /** The calendar's day today (1..7): today's gift's, or the one just claimed. */
  giftDay(today = dayNumber()) {
    const n = this.dailyDay === today ? this.giftN - 1 : this.giftN;
    return (((n % GIFTS.length) + GIFTS.length) % GIFTS.length) + 1;
  }

  claimDaily(today = dayNumber()) {
    const offer = this.dailyOffer(today);
    if (!offer) return null;
    this.dailyDay = today;
    this.giftN++;
    this.dailyStreak = this.giftN; // (older builds read it)
    if (offer.kind === 'n2o') this.n2oStarts++;
    if (offer.kind === 'auto') this.owned.add(offer.auto);
    if (offer.points) this.add(offer.points); // saves
    else this.save();
    emitOp('daily', {}, this.points);
    return offer;
  }

  /** A race starting: a full tank from the gift calendar, if one is waiting (used up). */
  takeN2oStart() {
    if (!this.n2oStarts) return false;
    this.n2oStarts--;
    this.save();
    emitOp('n2o', {}, this.points);
    return true;
  }

  // ------------------------------------------------------------ free box
  /** ms till the next free box (0: one is waiting). */
  boxLeft(now = Date.now()) {
    if (this.boxAt > now) this.boxAt = now; // (the clock put back: start the wait again)
    return Math.min(BOX_EVERY, Math.max(0, this.boxAt + BOX_EVERY - now));
  }

  /** Open the waiting free box: { kind: 'coins', points } or { kind: 'n2o', points: 0 }; null if none waits. */
  openBox(now = Date.now(), rnd = boxDice()) {
    if (this.boxLeft(now) > 0) return null;
    this.boxAt = now;
    let got;
    if (Math.floor(rnd() * BOX_N2O_ONE_IN) === 0) {
      this.n2oStarts++;
      this.save();
      got = { kind: 'n2o', points: 0 };
    } else {
      const points = BOX_COINS[Math.min(BOX_COINS.length - 1, Math.floor(rnd() * BOX_COINS.length))];
      this.add(points); // saves
      got = { kind: 'coins', points };
    }
    emitOp('box', {}, this.points);
    return got;
  }

  // ----------------------------------------------------- collection book
  /** Autos owned that this build offers, and how many it offers. */
  autoCount() {
    const offered = LIVERIES.filter((lv) => liveryOffered(lv, (id) => this.owned.has(id)));
    return { owned: offered.filter((lv) => this.owned.has(lv.id)).length, total: offered.length };
  }

  /** The book's steps as they stand: { autos (a number), coins, paid, ready }. */
  bookSteps() {
    const { owned, total } = this.autoCount();
    return BOOK.map((b, i) => {
      const autos = b.autos === 'all' ? total : Math.min(b.autos, total);
      const paid = !!(this.bookPaid & (1 << i));
      return { i, autos, all: b.autos === 'all', coins: b.coins, paid, ready: !paid && owned >= autos };
    });
  }

  /** Steps reached and not yet claimed. */
  bookReady() {
    return this.bookSteps().filter((s) => s.ready).length;
  }

  /** Claim the book's step i: its coins, or null if it isn't reached or was paid. */
  claimBook(i) {
    const step = this.bookSteps()[i];
    if (!step?.ready) return null;
    this.bookPaid |= 1 << i;
    this.add(step.coins); // saves
    emitOp('book', { i }, this.points);
    return step;
  }

  // ------------------------------------------------------- nick and races
  /** The made-up name on the leaderboards (progress/nick.js), made once: false if it already has one or this isn't one. */
  setNick(nick) {
    if (this.nick || !isNick(nick)) return false;
    this.nick = nick;
    this.save();
    emitOp('nick', { nick }, this.points);
    return true;
  }

  /** A race on `track` is starting (where the API keeps the wallet: its ticket, the API's own clock for it). */
  raceStart(track) {
    emitOp('race.start', { track: String(track || '') }, this.points);
  }

  /**
   * A race has been banked (Game._showRewards, after add): its report
   * (economy/settle.js readReport), for the API to bank it the same way.
   */
  raceDone(report) {
    emitOp('race', { report }, this.points);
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
