/**
 * Keeping the player's wallet with the API (api/src/routes/wallet.js), on our
 * own site, wherever the API keeps wallets (its ECONOMY: 'shadow' or 'on').
 *
 * The game plays on exactly as before: progress/Profile.js still does
 * everything at once on the device, so nothing ever waits on the network.
 * What changes is where the truth is.
 *
 *  - Everything the player does with their coins is announced as an op
 *    (economy/bus.js) and joins the outbox, kept on the device (a closed tab
 *    or a lost connection loses nothing), to go to the API in order.
 *  - 'on': the API's answer is the truth. The device's progress becomes the
 *    API's wallet with the ops still on their way replayed on top, by the
 *    same rules (economy/apply.js), so what the player sees holds still,
 *    unless the API decided otherwise (a made-up race, a box opened on
 *    another device): then the game re-reads it (onChanged).
 *  - 'shadow': the device stays the truth. The ops go up with the coins the
 *    game counted after each (expect), and the API notes where it would differ.
 *
 * Whose: a signed-in player's (their session token), or this device's guest
 * wallet (its own guest token; POST /api/wallet/guest makes it from the
 * progress already here). Signing in brings a guest's wallet into the
 * account, once (join).
 *
 * On the device (localStorage, never in the game's saves):
 *   { owner, guest, mode, rev, outbox }
 *   owner   'g' (this device's guest wallet), 'p:<player id>', or null (none)
 *   guest   the guest wallet's token (null while it is being made)
 *   mode    'shadow' or 'on', as the API last said
 *   outbox  ops not yet answered: [{ id, kind, args, day, at, coins, race? }]
 */
import { ApiClient } from './api.js';
import { withPoints } from './saveData.js';
import { onOp, quietly } from '../economy/bus.js';
import { applyOp } from '../economy/apply.js';
import { setBoxSeed } from '../economy/dice.js';
import { Profile, dayNumber } from '../progress/Profile.js';
import { Challenges } from '../progress/Challenges.js';
import { prizeById, claimOpen } from '../progress/prizes.js';
import { DOOMSDAY } from '../race/doomsday.js';

const STATE_KEY = 'autorush.wallet';
/** Ops go up this long after the last one (a race's end goes at once). */
export const SEND_DELAY_MS = 1200;
/** Waits before trying again after a failure (then the last one, repeated). */
export const RETRY_MS = [5_000, 15_000, 60_000, 180_000];
/** Ops in one request (the API takes up to 20). */
export const BATCH = 20;
/** The longest a race's end waits for its start's ticket to come back. */
const TICKET_WAIT_MS = 4000;
/** A request this small may outlive the page (a tab closed just after a purchase). */
const KEEPALIVE_OPS = 4;

const EMPTY = { owner: null, guest: null, mode: null, rev: 0, outbox: [] };
const MODES = ['shadow', 'on'];

export class WalletSync {
  /**
   * api: account/api.js ApiClient, signing with the player's session.
   * session: account/session.js (who is signed in). store: core/storage.js.
   * storage: localStorage-like, for the state above.
   * onChanged(): the device's progress was set to the wallet's: re-read it.
   * onMode(mode): 'on' (the wallet keeps the coins), 'shadow' or null.
   * beforeCreate(): resolves once anything the cloud save hasn't sent has
   * gone (an account's wallet is made from its cloud save).
   */
  constructor({ api, session, store, storage, fetchImpl, onChanged = () => {}, onMode = () => {}, beforeCreate = async () => {}, timers = globalThis }) {
    this.api = api;
    this.session = session;
    this.store = store;
    this.storage = storage;
    this.onChanged = onChanged;
    this.onMode = onMode;
    this.beforeCreate = beforeCreate;
    this.timers = timers;
    const sync = this;
    this.guestApi = new ApiClient({ session: { get token() { return sync.state.guest; } }, fetchImpl });
    this.tickets = new Map(); // a race's start (its key) → Promise<the API's ticket, or null>
    this.raceKey = null;
    this.sending = null;
    this.again = false;
    this.timer = null;
    this.failures = 0;
    this.renewed = false; // (a guest wallet made again this visit: once at most)
    this.stop = null;
    this.onCrew = null; // (set by ui/crew/: a race counted for the player's crew, { name, races, target, done })
  }

  // ---------------------------------------------------------------- state

  /** Read fresh each time: another tab of the game may have changed it. */
  get state() {
    try {
      const st = JSON.parse(this.storage?.getItem(STATE_KEY) ?? 'null');
      return { ...EMPTY, ...st, outbox: Array.isArray(st?.outbox) ? st.outbox : [] };
    } catch {
      return { ...EMPTY };
    }
  }

  _setState(patch) {
    const next = { ...this.state, ...patch };
    try {
      this.storage?.setItem(STATE_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: this visit only */
    }
    return next;
  }

  /** The API keeps wallets this way ('shadow' or 'on'): kept, and told (onMode) when it changes. */
  _setMode(mode) {
    if (!MODES.includes(mode) || mode === this.state.mode) return;
    this._setState({ mode });
    this.onMode(mode);
  }

  /** This device has a wallet with the API (or one being made). */
  get known() {
    return !!this.state.owner;
  }

  /** The API keeps the coins ('on'): the device's are its copy. */
  get keeps() {
    return this.state.mode === 'on';
  }

  /** Ops not yet answered. */
  get pending() {
    return this.state.outbox.length > 0;
  }

  /** Whose wallet this device's progress is now: 'p:<id>' signed in, else 'g'. */
  _who() {
    return this.session.signedIn ? `p:${this.session.player.id}` : 'g';
  }

  _client() {
    return this.state.owner === 'g' ? this.guestApi : this.api;
  }

  /**
   * Whether this device can send for its wallet now: a guest's once it has
   * its token (also just after signing in: its ops go as the guest, then it
   * joins), a player's while they are signed in here.
   */
  _canSend(st = this.state) {
    return st.owner === 'g' ? !!st.guest : !!st.owner && st.owner === this._who();
  }

  // ---------------------------------------------------------------- starting

  /** Hear the game's ops (economy/bus.js): from the start, so none is missed. */
  listen() {
    this.stop ||= onOp((op) => this._heard(op));
  }

  /**
   * At the start of a visit, for a device with a wallet: the API's copy down
   * (anything still in the outbox goes first). Gives up quietly after
   * timeoutMs: the game plays on with its own copy.
   */
  async begin({ timeoutMs } = {}) {
    const st = this.state;
    if (!st.owner) return;
    const me = this._who();
    try {
      if (st.owner === 'g' && me !== 'g') return await this.signedIn({ timeoutMs }); // (signed in before the guest's could join)
      if (st.owner === 'g' && !st.guest) return await this._makeGuest({ timeoutMs }); // (it was never answered)
      if (st.owner !== me) return; // (a player whose session ended: their ops wait for them to sign in again)
      if (st.outbox.length) await this.push();
      else this._took((await this._client().get('/api/wallet', { timeoutMs })).wallet);
    } catch (err) {
      this._failed(err);
    }
  }

  /**
   * What /api/config said about wallets: 'shadow' or 'on' (a device without
   * one gets one now), 'off' (none any more: this device's progress goes on
   * as the game's own), or null (not known: nothing changes).
   */
  async configured(economy, { timeoutMs } = {}) {
    if (economy === 'off') return this.known && this._forget();
    if (!MODES.includes(economy) || this.known) return;
    try {
      if (this.session.signedIn) {
        await this.beforeCreate();
        this._setState({ ...EMPTY, owner: this._who() });
        this._setMode(economy);
        this._took((await this.api.get('/api/wallet', { timeoutMs })).wallet);
      } else {
        await this._makeGuest({ timeoutMs, mode: economy });
      }
    } catch (err) {
      this._failed(err);
    }
  }

  /** A guest wallet for this device, made from the progress on it now (everything up to this moment is in it). */
  async _makeGuest({ timeoutMs, mode = this.state.mode } = {}) {
    const body = { profile: this.store('profile'), challenges: this.store('challenges') };
    this._setState({ ...EMPTY, owner: 'g' }); // (ops from now on wait in the outbox for its token)
    this._setMode(mode);
    const answer = await this.guestApi.post('/api/wallet/guest', body, { auth: false, timeoutMs });
    if (this.state.owner !== 'g') return; // (signed in or out meanwhile)
    this._setState({ guest: answer.token });
    this._took(answer.wallet);
    if (this.pending) this.schedule(0);
  }

  /**
   * The player just signed in on this device. What was played here as a
   * guest joins the account: its guest wallet (made now if it has none yet,
   * from this device's progress, as any guest's is), after its own ops have
   * gone. economy: /api/config's word, if known (a device with no wallet
   * makes one only where wallets are kept). bonus: the sign-in bonus the API
   * just paid into the account. Returns { changed }: whether this device's
   * progress changed by more than the bonus (the game restarts with it; the
   * bonus alone it takes in place, as the cloud save does: CloudSave.link).
   */
  async signedIn({ timeoutMs, economy, bonus = 0 } = {}) {
    if (!this.session.signedIn) return { changed: false };
    const me = this._who();
    let st = this.state;
    try {
      if (st.owner === me) return { changed: false };
      if (st.owner && st.owner !== 'g') {
        // another player's wallet was here (their session ended): theirs isn't carried into this one, as with the cloud save
        this._setState({ ...EMPTY, owner: me, mode: st.mode });
        return { changed: this._took((await this.api.get('/api/wallet', { timeoutMs })).wallet) };
      }
      if (!st.guest) {
        if (st.owner !== 'g' && !MODES.includes(economy ?? st.mode)) return { changed: false }; // (no wallets: nothing to join)
        await this._makeGuest({ timeoutMs }); // (everything played here till now is in it)
        st = this.state;
        if (st.owner !== 'g' || !st.guest) return { changed: false }; // (it couldn't be made: tried again at the next start)
      }
      await this.push(); // (as the guest still)
      if (this.pending) return { changed: false }; // (offline: it joins at the next start)
      const before = { profile: this.store('profile'), challenges: this.store('challenges') };
      const answer = await this.api.post('/api/wallet/join', { guest: st.guest }, { timeoutMs });
      this._setState({ owner: me, guest: null }); // (an op heard meanwhile goes as the player)
      const wrote = this._took(answer.wallet);
      if (this.pending) this.schedule(0);
      const now = { profile: this.store('profile'), challenges: this.store('challenges') };
      return { changed: wrote && !sameProgress({ ...before, profile: withPoints(before.profile, bonus) }, now) };
    } catch (err) {
      this._failed(err);
    }
    return { changed: false };
  }

  /** Forget the wallet on this device (signing out, a deleted account: a new player's progress follows). */
  reset() {
    this.timers.clearTimeout(this.timer);
    this.timer = null;
    const mode = this.state.mode;
    try {
      this.storage?.removeItem(STATE_KEY);
    } catch {
      /* nothing to forget */
    }
    setBoxSeed(null);
    return mode;
  }

  /** No wallets any more (ECONOMY off): the device's progress is the game's own again, as it is now. */
  _forget() {
    this.reset();
    this.onMode(null);
  }

  // ---------------------------------------------------------------- ops

  _heard({ kind, args, coins }) {
    const st = this.state;
    if (!st.owner) return; // (no wallet here: when one is made, it is made from the progress as it is then)
    if (kind === 'race.start') return this._raceStart(args.track);
    const op = { id: opId(), kind, args, day: dayNumber(), at: Date.now(), coins };
    if (kind === 'race' && this.raceKey) op.race = this.raceKey;
    this._setState({ outbox: [...st.outbox, op] });
    this.schedule(kind === 'race' ? 0 : SEND_DELAY_MS);
  }

  /** A race starting: its ticket from the API (null if it can't be had: the race then goes as one without a start). */
  _raceStart(track) {
    const key = opId();
    this.raceKey = key;
    const ticket = this._canSend() ? this._client().post('/api/wallet/race', { track }, { timeoutMs: 8000 }).then((a) => (typeof a?.ticket === 'string' ? a.ticket : null), () => null) : Promise.resolve(null);
    this.tickets.set(key, ticket);
    if (this.tickets.size > 8) this.tickets.delete(this.tickets.keys().next().value);
  }

  /** Send after `delay` ms (any earlier plan is replaced). */
  schedule(delay = SEND_DELAY_MS) {
    this.timers.clearTimeout(this.timer);
    this.timer = this.timers.setTimeout(() => {
      this.timer = null;
      this.push();
    }, delay);
  }

  /** Send the outbox now. Resolves when done or given up on (`pending` then says so). */
  push() {
    if (this.sending) {
      this.again = true;
      return this.sending;
    }
    this.timers.clearTimeout(this.timer);
    this.timer = null;
    this.sending = this._send().finally(() => {
      this.sending = null;
      if (this.again) {
        this.again = false;
        this.schedule(0);
      }
    });
    return this.sending;
  }

  async _send() {
    for (;;) {
      const st = this.state;
      if (!st.outbox.length || !this._canSend(st)) return;
      const batch = st.outbox.slice(0, BATCH);
      const ops = [];
      for (const op of batch) {
        let args = op.args;
        if (op.kind === 'race' && op.race && this.tickets.has(op.race)) {
          const ticket = await within(this.tickets.get(op.race), TICKET_WAIT_MS);
          if (ticket) args = { ...args, ticket };
        }
        ops.push({ id: op.id, kind: op.kind, args, day: op.day, ...(Number.isSafeInteger(op.coins) ? { expect: { coins: op.coins } } : {}) });
      }
      let answer;
      try {
        answer = await this._client().post('/api/wallet/ops', { day: dayNumber(), ops }, { keepalive: ops.length <= KEEPALIVE_OPS });
      } catch (err) {
        return this._failed(err);
      }
      const done = new Set((answer.results ?? []).map((r) => r.id));
      this._setState({ outbox: this.state.outbox.filter((op) => !done.has(op.id)) });
      this.failures = 0;
      this._took(answer.wallet);
      if (answer.crew) this.onCrew?.(answer.crew);
      if (!done.size) return; // (never loop on an answer that took nothing)
    }
  }

  _failed(err) {
    if (err?.status === 404) return this._forget(); // (ECONOMY off: the device's progress is the game's own again)
    if (err?.status === 401) {
      // a guest token the API doesn't take any more: a new guest wallet from this device's progress, once a visit
      if (this.state.owner === 'g' && !this.renewed) {
        this.renewed = true;
        this._makeGuest().catch((e) => this._failed(e));
      }
      return; // (a player's session ended: CloudSave says so; their ops wait for them to sign in again)
    }
    if (err?.status === 409 && err.code === 'merged') {
      // that guest wallet is in an account now (signed in on another tab): its ops go as the player, if it's them
      if (this.state.owner === 'g' && this.session.signedIn) {
        this._setState({ owner: this._who(), guest: null });
        this.schedule(0);
      } else {
        this._setState({ ...EMPTY });
      }
      return;
    }
    if (err?.status === 400) {
      // an op the API won't read: never let it hold up the rest
      const [bad, ...rest] = this.state.outbox;
      console.warn('[wallet] op refused:', bad?.kind, err.message);
      this._setState({ outbox: rest });
      this.schedule(0);
      return;
    }
    if (err?.status === 429 || err?.code === 'busy') return this.schedule(err.retryAfterMs ?? 2000);
    if (err?.transient === false) return; // (anything else refused: tried again with the next op)
    this.schedule(RETRY_MS[Math.min(this.failures++, RETRY_MS.length - 1)]);
  }

  // ---------------------------------------------------------------- the truth

  /**
   * The API's wallet came: what the device's progress should be is that,
   * with the ops still on their way replayed on top. 'on': it becomes the
   * device's progress (if it differs in anything that shows). Either way,
   * the free box rolls from the seed it will have. Returns whether the
   * device's progress changed.
   */
  _took(wallet) {
    if (!wallet || typeof wallet !== 'object') return false;
    this._setMode(wallet.mode);
    this._setState({ rev: wallet.rev ?? this.state.rev });
    let state = { profile: wallet.profile, challenges: wallet.challenges, meta: { boxSeed: wallet.box } };
    for (const op of this.state.outbox) state = applyOp(state, op, replayCtx(op)).state;
    setBoxSeed(state.meta?.boxSeed ?? null);
    if (this.state.mode !== 'on') return false;
    if (sameProgress({ profile: this.store('profile'), challenges: this.store('challenges') }, state)) return false;
    this.store('profile', state.profile);
    this.store('challenges', state.challenges);
    this.onChanged();
    return true;
  }
}

/** The rules' context for replaying an op the API hasn't answered yet, as it will be when it does. */
function replayCtx(op) {
  return { now: op.at, today: op.day, eventOpen: claimOpen(prizeById(DOOMSDAY.reward), op.at), passOk: () => true };
}

/** Two moments the device and the API each stamped on one thing (a box opened, a track bought) are the same one this close. */
const SAME_MOMENT_MS = 10 * 60_000;

/**
 * Two copies of the progress show the player the same: each read the way the
 * game reads it (Profile, Challenges, on this device's day), allowing for the
 * device's clock and the API's stamping the same moment a little apart.
 */
export function sameProgress(a, b, today = dayNumber()) {
  const [x, y] = [shown(a, today), shown(b, today)];
  // (a stamp off by the trip, or the clocks' difference: theirs, so the rest can be compared whole)
  if (Math.abs((x.p.boxAt ?? 0) - (y.p.boxAt ?? 0)) < SAME_MOMENT_MS) x.p.boxAt = y.p.boxAt;
  for (const key of ['cityPurchases', 'trackPurchases', 'prizes']) {
    for (const [id, r] of Object.entries(x.p[key] ?? {})) {
      const theirs = y.p[key]?.[id];
      if (r && theirs && typeof r === 'object' && Math.abs((r.at ?? 0) - (theirs.at ?? 0)) < SAME_MOMENT_MS) r.at = theirs.at;
    }
  }
  return stable(x) === stable(y);
}

/** The progress as the game would show it: through its own classes, on a copy. */
function shown({ profile, challenges }, today) {
  const data = { profile: structuredClone(profile ?? null), challenges: structuredClone(challenges ?? null) };
  const store = (key, value) => (value === undefined ? data[key] ?? null : (data[key] = value));
  quietly(() => {
    new Profile(store).save();
    new Challenges(store, () => today).save();
  });
  const c = data.challenges;
  // (a won prize's fight, kept only to go with its claim: the API hears it before it hears the race that won it)
  for (const r of Object.values(data.profile.prizes ?? {})) if (r && typeof r === 'object') delete r.fight;
  // (seen: only whether today's were looked at; a day before shows as not)
  return { p: data.profile, c: { ...c, seen: c.seen === c.day } };
}

/** JSON with every object's keys in order (and the sets the game keeps as lists in order too). */
function stable(v, key) {
  if (Array.isArray(v)) {
    const items = v.map((x) => stable(x));
    return `[${(SETS.has(key) ? items.sort() : items).join(',')}]`;
  }
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k], k)}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
const SETS = new Set(['owned', 'cities']);

/** The promise's value, or null if it takes longer than ms. */
const within = (promise, ms) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

/** A random id for one op (letters, digits, - and _). */
function opId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
