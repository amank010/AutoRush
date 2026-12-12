/**
 * Event prizes, on the game's side (src/progress/prizes.js; the API:
 * api/src/routes/prizes.js). A win is sent to the API, which records it and
 * answers with the pass the race server asks for before it seats anyone in
 * that auto online. The pass goes in the save (Profile.prizes), so it travels
 * with the player's cloud save. A win the API hasn't heard of yet (offline,
 * or the API not answering) is kept waiting in the save and sent again on the
 * next sync: at the start, after signing in, and before going online. Signed
 * in, a sync also brings back the account's wins from its other devices.
 * Our own site calls /api; the portals' copies and the app call autorush.autos
 * (CORS *), as the leaderboards do (net/ranks.js ranksBase).
 */
import { ranksBase } from './ranks.js';
import { passPrize, prizeById } from '../progress/prizes.js';

const TIMEOUT_MS = 8000;

export class PrizeClient {
  /**
   * profile: progress/Profile.js. who(): { device, token } (token: a signed-in
   * player's session, or null). base: the API's address (ranksBase()).
   */
  constructor({ profile, who, base = ranksBase(), fetchImpl = (...a) => fetch(...a) }) {
    this.profile = profile;
    this.who = who;
    this.base = base;
    this.fetch = fetchImpl;
    this.busy = null;
  }

  /** A prize just won (Profile.award first): recorded, and its pass kept. Resolves to the pass, or null (sent again later). */
  async claim(id, fight) {
    const p = this.profile;
    if (!prizeById(id) || !p.owns(id)) return null;
    if (fight) p.prizeFight(id, fight);
    const have = p.passFor(id);
    if (have) return have;
    const { device, token } = this.who();
    try {
      const data = await this._call('POST', '/api/prizes', { reward: id, device, fight: p.prizes[id]?.fight || { ms: 0 } }, token);
      if (passPrize(data.pass) !== id) return null;
      p.setPass(id, data.pass, data.at);
      return data.pass;
    } catch {
      return null;
    }
  }

  /**
   * Send any win still waiting for its pass; signed in, fetch the account's wins (those
   * from its other devices join this one's save). One sync at a time. Never throws.
   */
  sync() {
    this.busy ||= this._sync().finally(() => (this.busy = null));
    return this.busy;
  }

  async _sync() {
    const p = this.profile;
    for (const id of Object.keys(p.prizes)) if (!p.passFor(id)) await this.claim(id);
    const { device, token } = this.who();
    if (!token) return;
    try {
      const data = await this._call('GET', `/api/prizes?${new URLSearchParams({ device })}`, undefined, token);
      for (const w of Array.isArray(data.prizes) ? data.prizes : []) {
        if (prizeById(w?.reward) && passPrize(w.pass) === w.reward) p.setPass(w.reward, w.pass, w.at);
      }
    } catch {
      /* (offline, or the API not answering: next time) */
    }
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
