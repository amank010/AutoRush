import { LIVERIES } from '../vehicles/liveries.js';

/** The three things an auto can be tuned in, and where they live on it. */
export const STATS = [
  { key: 'topSpeed', label: 'SPEED', part: 'ENGINE' },
  { key: 'accel', label: 'ACCEL', part: 'EXHAUST' },
  { key: 'handling', label: 'GRIP', part: 'TYRES' },
];
export const MAX_LEVEL = 5;
/** Daily login bonus, by day of the streak (day 7 and beyond pay the jackpot). */
export const DAILY = [100, 150, 200, 300, 400, 500, 1000];
/** Consecutive race wins that pay the streak bonus. */
export const STREAK_WINS = 3;

const SAVE_KEY = 'profile';
const byId = new Map(LIVERIES.map((lv) => [lv.id, lv]));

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
  /** store(key) reads, store(key, value) writes (see Game.js). */
  constructor(store) {
    this.store = store;
    const d = store(SAVE_KEY) || {};
    this.points = Math.max(0, Math.floor(d.points || 0));
    this.earned = d.earned || 0; // lifetime, for the record
    this.owned = new Set(d.owned || []);
    for (const lv of LIVERIES) if (!lv.price) this.owned.add(lv.id);
    this.levels = d.levels || {};
    this.winStreak = d.winStreak || 0;
    this.bestStreak = d.bestStreak || 0;
    this.dailyDay = d.dailyDay ?? null; // day number of the last claim
    this.dailyStreak = d.dailyStreak || 0;
    this.races = d.races || 0;
    this.wins = d.wins || 0;
    this.cups = d.cups || 0; // Gurugram Cups finished
    this.cupWins = d.cupWins || 0;
  }

  save() {
    this.store(SAVE_KEY, {
      v: 1,
      points: this.points,
      earned: this.earned,
      owned: [...this.owned],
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

  add(points) {
    const n = Math.max(0, Math.round(points));
    this.points += n;
    this.earned += n;
    this.save();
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

  level(id, key) {
    return this.levels[id]?.[key] || 0;
  }

  /** Points for the next level of one stat, or null when it is maxed. */
  upgradeCost(id, key) {
    const lv = byId.get(id);
    const n = this.level(id, key);
    if (!lv || n >= MAX_LEVEL) return null;
    return Math.round((lv.upgrade[key] * lv.upgrade.growth ** n) / 10) * 10;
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
    return lv.stats[key] + ((lv.maxStats[key] - lv.stats[key]) * n) / MAX_LEVEL;
  }

  /** The player's tuned stats for an auto. */
  statsFor(id) {
    const out = {};
    for (const { key } of STATS) out[key] = this.statAt(id, key);
    return out;
  }

  /** Stats the player can afford to upgrade on an auto they own. */
  affordableUpgrades(id) {
    if (!this.owns(id)) return [];
    return STATS.filter(({ key }) => {
      const c = this.upgradeCost(id, key);
      return c != null && c <= this.points;
    }).map((s) => s.key);
  }

  /** The cheapest locked auto the player can now afford, if any. */
  affordableUnlock() {
    return LIVERIES.filter((lv) => !this.owns(lv.id) && lv.price <= this.points).sort((a, b) => a.price - b.price)[0] || null;
  }

  /**
   * What the points are heading for: the cheapest locked auto, or once every
   * auto is owned, the cheapest upgrade left on `id`. null when it is all done.
   * { kind: 'auto' | 'upgrade', name, cost, id?, key? }
   */
  nextGoal(id) {
    const lv = LIVERIES.filter((l) => !this.owns(l.id)).sort((a, b) => a.price - b.price)[0];
    if (lv) return { kind: 'auto', name: lv.name, cost: lv.price, id: lv.id };
    let best = null;
    for (const { key, label } of STATS) {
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
