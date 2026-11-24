/**
 * Test doubles for the account/ tests (the game never imports this): the
 * game's store, localStorage, a clock with timers you move by hand, and an
 * in-memory accounts API that keeps saves the way api/src/db/saves.js does.
 */
import { ApiError } from './api.js';

/** core/storage.js's store() over a plain object (store.data holds the JSON). */
export function memoryStore(initial = {}) {
  const data = Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  const store = (key, value) => {
    if (value === undefined) return key in data ? JSON.parse(data[key]) : null;
    data[key] = JSON.stringify(value);
    for (const fn of store.listeners) fn(key, value);
    return value;
  };
  store.data = data;
  store.listeners = new Set();
  store.onStore = (fn) => store.listeners.add(fn);
  return store;
}

/** A localStorage stand-in. */
export function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  };
}

/** setTimeout/clearTimeout that only fire when tick() moves the clock. */
export function manualTimers() {
  let now = 0;
  let next = 1;
  const waiting = new Map();
  return {
    setTimeout(fn, ms = 0) {
      const id = next++;
      waiting.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout(id) {
      waiting.delete(id);
    },
    /** Move the clock on by ms, running what falls due (and waiting for it). */
    async tick(ms) {
      now += ms;
      for (;;) {
        const due = [...waiting].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        waiting.delete(due[0]);
        await due[1].fn();
      }
    },
    get pending() {
      return waiting.size;
    },
  };
}

/** A profile save (progress/Profile.js's shape) with `over` on top. */
export const profile = (over = {}) => ({
  v: 4,
  points: 0,
  earned: 0,
  owned: ['dilli', 'mumbai', 'chennai'],
  cities: ['gurugram'],
  cityPurchases: {},
  trackPurchases: {},
  levels: { dilli: { topSpeed: 0, accel: 0, handling: 0, gun: 0, armour: 0 } },
  winStreak: 0,
  bestStreak: 0,
  dailyDay: null,
  dailyStreak: 0,
  races: 0,
  wins: 0,
  cups: 0,
  cupWins: 0,
  ...over,
});

/**
 * The accounts API in memory, for one player: answers like the real one
 * (api/src/routes/save.js) to get('/api/save') and put('/api/save', …).
 *   offline: every request fails as if there were no connection
 *   loseAnswers: writes land, but their answers never arrive (tab closed)
 *   signedOut: every request gets 401
 */
export class FakeAccountServer {
  constructor() {
    this.save = null; // { rev, data, pushIds }
    this.offline = false;
    this.loseAnswers = false;
    this.signedOut = false;
    this.puts = 0;
  }

  /** What a device's ApiClient would be talking to. */
  get api() {
    return {
      get: async (path) => {
        this._check();
        return { save: this.save && structuredClone(this.save) };
      },
      put: async (path, { rev, data, pushId }) => {
        this._check();
        this.puts++;
        const current = this.save?.rev ?? 0;
        if (rev !== current) throw new ApiError(409, 'conflict', 'changed', { body: { error: { code: 'conflict' }, save: this.save && structuredClone(this.save) } });
        this.save = { rev: current + 1, data: structuredClone(data), pushIds: [...(this.save?.pushIds ?? []), pushId].slice(-8) };
        if (this.loseAnswers) throw new ApiError(0, 'network', 'lost');
        return { rev: current + 1 };
      },
    };
  }

  _check() {
    if (this.offline) throw new ApiError(0, 'network', 'offline');
    if (this.signedOut) throw new ApiError(401, 'signed_out', 'signed out');
  }
}
