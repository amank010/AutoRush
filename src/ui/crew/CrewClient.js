/**
 * The crews' addresses (api/src/routes/crews.js), and what this device
 * remembers of the player's crew between visits (the menu's dot and label
 * need no answer first).
 */
export const CREW_KEY = 'autorush.crew';

const read = (storage, key) => {
  try {
    return JSON.parse(storage?.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};
const write = (storage, key, value) => {
  try {
    if (value == null) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(value));
  } catch {
    /* no storage: this visit only */
  }
};

export class CrewClient {
  constructor({ api, storage = globalThis.localStorage }) {
    this.api = api;
    this.storage = storage;
    this.data = null; // the player's own crew, as last heard ({ crew, me, members … } or { crew: null })
  }

  /** { name, tag, shape, c1, c2 } of the player's crew, as this device last knew it (null: none). */
  get known() {
    return read(this.storage, CREW_KEY);
  }

  /** Keep an answer that is the player's own crew. */
  _mine(data) {
    this.data = data;
    const c = data?.crew;
    write(this.storage, CREW_KEY, c ? { id: c.id, name: c.name, tag: c.tag, shape: c.shape, c1: c.c1, c2: c.c2 } : null);
    return data;
  }

  /** Signed out: nothing of the crew stays on the device. */
  forget() {
    this.data = null;
    write(this.storage, CREW_KEY, null);
  }

  list({ q = '', kind = '', ranked = false, week = 'this' } = {}) {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (kind) p.set('kind', kind);
    if (ranked) p.set('ranked', '1');
    if (week === 'last') p.set('week', 'last');
    return this.api.get(`/api/crews?${p}`);
  }
  async mine() {
    return this._mine(await this.api.get('/api/crew'));
  }
  /** One crew: { id } or { invite }. */
  one(by) {
    return this.api.get(`/api/crew?${new URLSearchParams(by)}`);
  }

  async make(details) {
    return this._mine(await this.api.post('/api/crew', details));
  }
  async edit(details) {
    return this._mine(await this.api.post('/api/crew/edit', details));
  }
  /** by: { id } or { invite }. me: their name in it; auto: the id of the auto they drive now. The crew, joined; or { asked: true }. */
  async join(by, me, auto) {
    const data = await this.api.post('/api/crew/join', { ...by, me, auto });
    return data.asked ? data : this._mine(data);
  }
  unask(id) {
    return this.api.post('/api/crew/leave', { id });
  }
  async leave() {
    await this.api.post('/api/crew/leave', {});
    this._mine({ crew: null });
  }
  async rename(name) {
    return this._mine(await this.api.post('/api/crew/me', { name }));
  }
  async member(mid, what) {
    return this._mine(await this.api.post('/api/crew/member', { mid, do: what }));
  }
  async call(pin) {
    return this._mine(await this.api.post('/api/crew/call', { pin }));
  }
  report(id, reason) {
    return this.api.post('/api/crew/report', { id, reason });
  }

  /**
   * Collect a week's goal: { coins, week }, coins: what this device must add
   * itself (0 where the API keeps the coins: they come with the wallet).
   * An answer lost on the way is asked for again: this device knows it was
   * asked for here, so the coins are added once.
   */
  async collect(week, { keeps = false } = {}) {
    const key = 'autorush.crewGoal';
    const asked = read(this.storage, key);
    const lost = asked?.week === week && !asked.done; // (asked here before, and never answered)
    if (!lost) write(this.storage, key, { week });
    const r = await this.api.post('/api/crew/goal', { week });
    write(this.storage, key, { week, done: true });
    return { week, coins: keeps || (r.again && !lost) ? 0 : r.coins, pay: r.coins };
  }
}
