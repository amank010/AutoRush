/**
 * The weekly leaderboards, on the game's side (the API: api/src/routes/laps.js).
 * After a single-player race the player's best lap goes up if it beats what
 * this device sent this week; the Ranks screen (ui/ranks.js) reads a board.
 * Our own site (and a dev server) calls /api; every other copy of the game,
 * the portals' and the app's, calls autorush.autos (the API answers them: CORS *).
 */
import { weekNumber } from '../progress/comeback.js';
import { lapFloorMs } from '../progress/ranksData.js';

const SITE = 'https://autorush.autos';
const OWN = /^((www\.)?autorush\.autos|localhost|127\.0\.0\.1)$/;
const TIMEOUT_MS = 8000;
const SENT_KEY = 'rankSent'; // { week, best: { track: ms } }: what this device sent this week

/** Where the API is from this page. */
export function ranksBase(location = globalThis.location) {
  return location && OWN.test(location.hostname) ? '' : SITE;
}

export class Ranks {
  /**
   * store: core/storage.js. who(): { nick, device, token } (token: a signed-in
   * player's session, or null). base: ranksBase().
   */
  constructor({ store, who, base = ranksBase(), fetchImpl = (...a) => fetch(...a) }) {
    this.store = store;
    this.who = who;
    this.base = base;
    this.fetch = fetchImpl;
    this.cache = new Map(); // `${track}|${scope}` → { at, data }
  }

  /** This week's best sent from here on a track (ms), or null. */
  sentBest(track, week = weekNumber()) {
    const s = this.store(SENT_KEY);
    return s?.week === week ? s.best?.[track] ?? null : null;
  }

  /**
   * A race's best lap (seconds) on a track: up to the board if it beats this
   * week's sent from here. Resolves to the API's answer ({ rank, total, kept,
   * best }), or null (not sent, or the API couldn't be reached).
   */
  async post(track, seconds, auto) {
    const ms = Math.round(seconds * 1000);
    const floor = lapFloorMs(track);
    if (!floor || !Number.isFinite(ms) || ms < floor) return null;
    const week = weekNumber();
    const sent = this.sentBest(track, week);
    if (sent != null && sent <= ms) return null;
    const { nick, device, token } = this.who();
    try {
      const data = await this._call('POST', '/api/laps', { track, ms, auto, nick, device }, token);
      const s = this.store(SENT_KEY);
      const best = s?.week === week ? { ...s.best } : {};
      best[track] = Math.min(ms, data.best ?? ms);
      this.store(SENT_KEY, { week, best });
      for (const key of this.cache.keys()) if (key.startsWith(`${track}|`)) this.cache.delete(key);
      return data;
    } catch {
      return null;
    }
  }

  /** A board: { week, scope, country, total, rows, me, resetsIn }. Throws when the API can't be reached. */
  async board(track, scope = 'world', { fresh = false } = {}) {
    const key = `${track}|${scope}`;
    const hit = this.cache.get(key);
    if (!fresh && hit && Date.now() - hit.at < 30_000) return hit.data;
    const { device, token } = this.who();
    const data = await this._call('GET', `/api/laps?${new URLSearchParams({ track, scope, device })}`, undefined, token);
    this.cache.set(key, { at: Date.now(), data });
    return data;
  }

  async _call(method, path, body, token) {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const res = await this.fetch(this.base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'omit', signal: abort.signal });
      const data = /application\/json/i.test(res.headers.get('content-type') || '') ? await res.json() : null;
      if (!res.ok || !data) throw new Error(data?.error?.code || `status ${res.status}`);
      return data;
    } finally {
      clearTimeout(timer);
    }
  }
}
