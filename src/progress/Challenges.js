import { dayNumber } from './Profile.js';
import { mulberry32 } from '../world/textures.js';
import { emitOp } from '../economy/bus.js';

/** Points for today's easy, medium and hard challenge. */
export const CHALLENGE_REWARD = [200, 400, 750];
/** Extra for finishing all three in one day. */
export const SWEEP_BONUS = 500;

const SAVE_KEY = 'challenges';
const plural = (n, one, many) => (n === 1 ? one : many.replace('#', n));

/**
 * Everything a challenge can count, with its goal at each tier (easy,
 * medium, hard). `stat` names a field of the race stats handed to record();
 * challenges in the same `group` are never offered on the same day, and one
 * with a `minTier` is never the easy one (a new player can't win yet).
 */
const POOL = [
  { id: 'finish', stat: 'finish', goals: [1, 3, 5], text: (n) => plural(n, 'Finish a race', 'Finish # races') },
  { id: 'podium', stat: 'podium', group: 'place', goals: [1, 2, 4], text: (n) => plural(n, 'Finish on the podium', 'Finish on the podium # times') },
  { id: 'win', stat: 'win', group: 'place', minTier: 1, goals: [1, 2, 3], text: (n) => plural(n, 'Win a race', 'Win # races') },
  { id: 'overtake', stat: 'overtake', goals: [5, 12, 25], text: (n) => `Overtake ${n} autos` },
  // (half what it was once the cans were halved for the weapons in the road: nitroSpots SPREAD)
  { id: 'nitro', stat: 'nitro', goals: [4, 10, 20], text: (n) => `Collect ${n} N₂O canisters` },
  { id: 'throttle', stat: 'throttleKm', minTier: 1, goals: [1, 2, 4], text: (n) => plural(n, 'Drive 1 km flat out', 'Drive # km flat out') },
  { id: 'takedown', stat: 'takedown', goals: [1, 3, 5], text: (n) => plural(n, 'Take down a rival', 'Take down # rivals') },
  { id: 'clean', stat: 'clean', goals: [1, 2, 3], text: (n) => plural(n, 'Finish a race with no scratch', 'Finish # races with no scratch') },
  { id: 'lead', stat: 'lapLeader', minTier: 1, goals: [1, 2, 4], text: (n) => plural(n, 'Lead a lap', 'Lead # laps') },
  // (where 'perfect' was, a perfect start, before single player had none: in the same
  // place in the list, so every day's set stays as it was apart from this one)
  { id: 'wreck', stat: 'wreck', goals: [1, 2, 4], text: (n) => plural(n, 'Shoot a rival to pieces', 'Shoot # rivals to pieces') },
  { id: 'triple', stat: 'triple', minTier: 1, goals: [1, 2, 3], text: (n) => plural(n, 'Pull off a triple overtake', 'Pull off # triple overtakes') },
  { id: 'cup', stat: 'cup', minTier: 1, goals: [1, 1, 2], text: (n) => plural(n, 'Finish a cup', 'Finish # cups') },
  { id: 'drift', stat: 'driftM', goals: [150, 400, 1000], text: (n) => `Drift ${n} m in total` },
];
/** The day's pool order: shuffled by a hash of the day number. */
function shuffled(day) {
  let h = Math.imul(day ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  const rnd = mulberry32(h ^ (h >>> 16));
  const bag = [...POOL];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

/** One per tier from `bag`, skipping `avoid` (ids) while anything else fits. */
function pick(bag, avoid = []) {
  const picked = [];
  for (let tier = 0; tier < 3; tier++) {
    const ok = (c) => !picked.includes(c) && (c.minTier || 0) <= tier && !picked.some((p) => p.group && p.group === c.group);
    picked.push(bag.find((c) => ok(c) && !avoid.includes(c.id)) || bag.find(ok));
  }
  return picked;
}

const EPOCH = 20454; // 1 Jan 2026: each day's set follows on from the day before's since then
const sets = new Map();

/**
 * The day's three challenges: the same for everybody on that day, and none
 * of yesterday's, so "come back tomorrow" always means new ones.
 */
export function challengesFor(day) {
  if (!sets.has(day)) {
    let prev = [];
    for (let d = Math.min(day, EPOCH); d <= day; d++) prev = sets.get(d) || pick(shuffled(d), prev.map((c) => c.id));
    sets.set(day, prev);
  }
  return sets.get(day).map((c, tier) => ({ id: c.id, stat: c.stat, tier, goal: c.goals[tier], text: c.text(c.goals[tier]), reward: CHALLENGE_REWARD[tier] }));
}

/** Milliseconds until local midnight, when the next three arrive. */
export function msToReset(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next - now;
}

/** "7H 12M" / "12M" until the reset. */
export function resetText(now = new Date()) {
  const m = Math.max(1, Math.ceil(msToReset(now) / 60000));
  const h = Math.floor(m / 60);
  return h ? `${h}H ${m % 60}M` : `${m}M`;
}

/**
 * Daily challenges: three a day (an easy, a medium and a hard one), new at
 * local midnight. Like the points, progress only counts a finished race, so
 * quitting or restarting mid-race adds nothing. Each pays once, straight into
 * that race's rewards, and all three in a day pay a sweep bonus on top.
 */
export class Challenges {
  /**
   * store(key) reads, store(key, value) writes (core/storage.js). today(): the
   * player's calendar day; this device's unless told (the API passes the
   * player's own, as its clock runs on UTC: src/economy/).
   */
  constructor(store, today = dayNumber) {
    this.store = store;
    this.today = today;
    this.load();
  }

  /** Read the saved day (again: also when another device's progress was merged in, account/). */
  load() {
    const d = this.store(SAVE_KEY) || {};
    // Only today's saved set can still count. Do not generate thousands of
    // days (or loop forever) from a corrupt date in a saved profile.
    this.day = d.day === this.today() ? d.day : null;
    this.list = this.day == null ? [] : challengesFor(this.day);
    // progress belongs to the day's list: if the list differs (a new build
    // changed the pool), the day starts over rather than mixing them up
    const same = this.list.length === 3 && Array.isArray(d.ids) && Array.isArray(d.progress) && d.progress.length === 3 && Array.isArray(d.paid) && d.paid.length === 3 && d.ids.join() === this.list.map((c) => c.id).join();
    this.progress = same ? d.progress.map((n, i) => Number.isFinite(+n) ? Math.min(this.list[i].goal, Math.max(0, +n)) : 0) : [0, 0, 0];
    this.paid = same ? d.paid.map(Boolean) : [false, false, false];
    this.swept = same && !!d.swept;
    this.seen = d.seen ?? null; // the last day the player looked at the list
    this.refresh();
  }

  save() {
    this.store(SAVE_KEY, { v: 1, day: this.day, ids: this.list.map((c) => c.id), progress: this.progress, paid: this.paid, swept: this.swept, seen: this.seen });
  }

  /** The player has seen today's list (no more "new" dot). */
  markSeen() {
    if (this.seen === this.day) return;
    this.seen = this.day;
    this.save();
    emitOp('seen'); // (where the API keeps them: economy/bus.js)
  }

  get unseen() {
    return this.seen !== this.day;
  }

  /** Start the day's set if the calendar has moved on. True when it did. */
  refresh(today = this.today()) {
    if (this.day === today) return false;
    this.day = today;
    this.list = challengesFor(today);
    this.progress = [0, 0, 0];
    this.paid = [false, false, false];
    this.swept = false;
    this.save();
    return true;
  }

  get doneCount() {
    return this.paid.filter(Boolean).length;
  }

  /** The challenges with their progress, for the UI. */
  rows() {
    return this.list.map((c, i) => ({ ...c, progress: Math.min(c.goal, this.progress[i]), done: this.paid[i] }));
  }

  /**
   * Indexes of challenges that these (partial, mid-race) stats would
   * complete — for the "challenge complete" banner before it is banked.
   */
  wouldComplete(stats) {
    const out = [];
    this.list.forEach((c, i) => {
      if (!this.paid[i] && this.progress[i] + (stats[c.stat] || 0) >= c.goal) out.push(i);
    });
    return out;
  }

  /**
   * Count one finished race. stats: { finish, podium, win, overtake, … }.
   * Returns what it paid: { done: [challenge…], sweep: points, total, fresh: [index…] }.
   */
  record(stats) {
    this.refresh();
    const done = [];
    const fresh = [];
    this.list.forEach((c, i) => {
      if (this.paid[i]) return;
      this.progress[i] = Math.min(c.goal, this.progress[i] + (stats[c.stat] || 0));
      if (this.progress[i] >= c.goal) {
        this.paid[i] = true;
        done.push(c);
        fresh.push(i);
      }
    });
    let sweep = 0;
    if (!this.swept && this.paid.every(Boolean)) {
      this.swept = true;
      sweep = SWEEP_BONUS;
    }
    this.save();
    const total = done.reduce((s, c) => s + c.reward, 0) + sweep;
    return { done, sweep, total, fresh };
  }
}
