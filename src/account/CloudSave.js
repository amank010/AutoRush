/**
 * Keeping this device's progress and the player's account in step.
 *
 * Local first: the game goes on reading and writing its saves on the device
 * (core/storage.js) exactly as before. This copies them up to the account a
 * moment after they change, and brings the account's copy down when the game
 * starts, so it all keeps working without a connection.
 *
 * Every write names the revision it grew from. If another device saved in
 * between, the API refuses it (409) and sends its own copy: the two are
 * merged (saveData.mergeSaves) and saved again. A write the device never
 * heard back about (the tab closed under it) is recognised next time by its
 * pushId among the save's recent ones, so its points can't count twice.
 *
 * What it remembers on the device (localStorage, never in the game's saves):
 *   { pid, rev, base, pending, savedAt }
 *   pid      the player this device's progress belongs to
 *   rev      the account's revision `base` was
 *   base     the last copy the device and the account agreed on
 *   pending  a write sent but not answered: { id, rev, data }
 */
import { apply, collect, hasProgress, mergeSaves, sameSave, SYNCED_KEYS, withPoints } from './saveData.js';

const STATE_KEY = 'autorush.cloud';
/** Changes are copied up this long after the last one (a race's results write several at once). */
export const PUSH_DELAY_MS = 2500;
/** Waits before trying again after a failure (then the last one, repeated). */
export const RETRY_MS = [5_000, 15_000, 60_000, 180_000];
const MAX_ROUNDS = 4; // conflicts merged in one go before giving up until the next change

const EMPTY = { pid: null, rev: 0, base: null, pending: null, savedAt: null };

export class CloudSave {
  /**
   * api: account/api.js ApiClient. store: core/storage.js store().
   * storage: localStorage-like, for the sync state.
   * onMerged(): another device's progress was merged in under the running game.
   * onStatus(status): 'synced' | 'saving' | 'offline' | 'error' changed.
   * onSignedOut(): the account's session no longer works (401).
   * canSync(): whether there is a session to save with (signed in).
   */
  constructor({ api, store, storage, onMerged = () => {}, onStatus = () => {}, onSignedOut = () => {}, canSync = () => true, timers = globalThis }) {
    this.api = api;
    this.store = store;
    this.storage = storage;
    this.canSync = canSync;
    this.onMerged = onMerged;
    this.onStatus = onStatus;
    this.onSignedOut = onSignedOut;
    this.timers = timers;
    this.applying = false;
    this.pushing = null; // (the push in progress, a Promise)
    this.again = false;
    this.timer = null;
    this.failures = 0;
    this.status = 'synced';
  }

  // ---------------------------------------------------------------- state

  /** Read fresh each time: another tab of the game may have saved since. */
  get state() {
    try {
      return { ...EMPTY, ...JSON.parse(this.storage?.getItem(STATE_KEY) ?? 'null') };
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

  /** Forget the account on this device (signing out, a deleted account). */
  reset() {
    this.timers.clearTimeout(this.timer);
    this.timer = null;
    try {
      this.storage?.removeItem(STATE_KEY);
    } catch {
      /* nothing to forget */
    }
    this._status('synced');
  }

  /** Progress on this device the account doesn't have yet. */
  get unsaved() {
    const st = this.state;
    return !!st.pid && (!!st.pending || !sameSave(collect(this.store), st.base));
  }

  // ---------------------------------------------------------------- starting

  /**
   * The game is starting with a signed-in player: bring the account's copy
   * down (or merge it with changes this device made offline) before the game
   * reads its saves. Gives up quietly after timeoutMs: the next save sorts
   * it out then.
   *
   * savesReady: resolves once the game's saves may be read. Where the
   * CrazyGames SDK runs (CrazyGames itself, and localhost), the first save
   * read decides for the whole visit whether saves live in its data module
   * or in localStorage (core/crazygames.js): reading before it is ready
   * would pick the wrong one. The request goes out at once regardless.
   */
  async boot({ timeoutMs, savesReady = Promise.resolve() }) {
    let answer;
    try {
      [answer] = await Promise.all([this.api.get('/api/save', { timeoutMs }), savesReady]);
    } catch (err) {
      await savesReady;
      if (err.status === 401) this.onSignedOut();
      else this._status('offline');
      return { token: null };
    }
    this._reconcile(answer.save);
    if (this.unsaved) this.schedule(0);
    else this._status('synced', Date.now());
    return { token: answer.token ?? null };
  }

  /**
   * The player just signed in on this device. Returns { changed }: whether
   * this device's progress changed (the game then restarts to show it).
   * bonus: points the sign-in brought (the one-time sign-in bonus), added to
   * this device's progress once it is the account's, so they go up with the
   * same save; they don't count as a change that needs a restart.
   *
   *  - The same account as before on this device: in step, as at boot.
   *  - A new account: this device's progress becomes the account's first save.
   *  - An account with progress, and none here: the account's comes down.
   *  - Both have progress (a guest's, never in any account): merged once.
   *  - Progress here from a different account: it isn't carried over (that
   *    would copy one account's autos into another); the account's comes down.
   */
  async link(playerId, save, { bonus = 0 } = {}) {
    const st = this.state;
    const before = collect(this.store);
    if (st.pid === playerId) {
      this._reconcile(save);
    } else if (!save) {
      this._setState({ ...EMPTY, pid: playerId, base: null });
      if (st.pid) this._apply(null); // (another account's progress)
    } else if (!hasProgress(before) || st.pid) {
      this._apply(save.data);
      this._setState({ ...EMPTY, pid: playerId, rev: save.rev, base: save.data });
    } else {
      this._apply(mergeSaves(null, before, save.data, { prefer: 'theirs' }));
      this._setState({ ...EMPTY, pid: playerId, rev: save.rev, base: save.data });
    }
    const changed = !sameSave(before, collect(this.store));
    if (bonus > 0) {
      // (as if earned here since the copy the device and the account agree on: a merge keeps it)
      this.applying = true;
      try {
        this.store('profile', withPoints(this.store('profile'), bonus));
      } finally {
        this.applying = false;
      }
    }
    // (the running game re-reads them at once: a save it made before the
    // restart that shows them must not put its old numbers back)
    if (changed || bonus > 0) this.onMerged();
    if (this.unsaved || !this.state.rev) await this.push();
    return { changed };
  }

  // ---------------------------------------------------------------- saving

  /** core/storage.js heard a write: copy progress up shortly. */
  noteWrite(key) {
    if (this.applying || !SYNCED_KEYS.has(key) || !this.canSync() || !this.state.pid) return;
    this.schedule();
  }

  /** Push after `delay` ms (any earlier plan is replaced). */
  schedule(delay = PUSH_DELAY_MS) {
    this.timers.clearTimeout(this.timer);
    this.timer = this.timers.setTimeout(() => {
      this.timer = null;
      this.push();
    }, delay);
  }

  /**
   * Copy this device's progress up now. Resolves when done (or given up on:
   * `unsaved` then says so). Calls while one is running are folded into it.
   */
  push() {
    if (this.pushing) {
      this.again = true;
      return this.pushing;
    }
    this.timers.clearTimeout(this.timer);
    this.timer = null;
    this.pushing = this._pushRounds().finally(() => {
      this.pushing = null;
      if (this.again) {
        this.again = false;
        this.schedule(0);
      }
    });
    return this.pushing;
  }

  async _pushRounds() {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      let st = this.state;
      if (!st.pid || !this.canSync()) return;
      if (st.pending) {
        // an earlier write never answered: find out whether it landed before writing over it
        try {
          this._reconcile((await this.api.get('/api/save')).save);
        } catch (err) {
          return this._failed(err);
        }
        st = this.state;
      }
      let data = collect(this.store);
      if (!hasProgress(data) && hasProgress(st.base)) {
        // never send a save with no progress over one with progress: this
        // device lost its saves (cleared, another browser profile…), not the
        // player their progress. The account's copy comes back instead.
        try {
          this._reconcile((await this.api.get('/api/save')).save, { during: true });
        } catch (err) {
          return this._failed(err);
        }
        st = this.state;
        data = collect(this.store);
      }
      if (st.rev > 0 && sameSave(data, st.base)) {
        this.failures = 0;
        return this._status('synced', Date.now());
      }
      const pending = { id: pushId(), rev: st.rev, data };
      this._setState({ pending });
      this._status('saving');
      try {
        const { rev } = await this.api.put('/api/save', { rev: st.rev, data, pushId: pending.id }, { keepalive: true });
        this._setState({ rev, base: data, pending: null, savedAt: Date.now() });
        this.failures = 0;
        if (sameSave(collect(this.store), data)) return this._status('synced', Date.now());
        // (more progress came in while it was on its way: send that too)
      } catch (err) {
        if (err.code === 'conflict') {
          this._setState({ pending: null });
          this._reconcile(err.body?.save ?? null, { during: true });
          continue;
        }
        if (!err.transient) this._setState({ pending: null }); // (refused outright: it didn't land)
        return this._failed(err);
      }
    }
    this._status('error');
  }

  _failed(err) {
    if (err.status === 401) {
      this.onSignedOut();
      return;
    }
    if (err.status === 429) {
      this.schedule(err.retryAfterMs ?? 2000);
      return;
    }
    const wait = RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)];
    this.failures++;
    this._status(err.transient ? 'offline' : 'error');
    if (err.transient) this.schedule(wait);
  }

  // ---------------------------------------------------------------- merging

  /**
   * Bring this device in step with the account's save (null: it has none).
   * during: the game is running (a merge must be shown to it, onMerged).
   */
  _reconcile(save, { during = false } = {}) {
    let st = this.state;
    if (st.pending) {
      // the unanswered write did land if its id is among the save's recent ones
      if (save?.pushIds?.includes(st.pending.id)) st = this._setState({ base: st.pending.data, rev: st.pending.rev + 1, pending: null });
      else st = this._setState({ pending: null });
    }
    const local = collect(this.store);
    if (save && !hasProgress(local) && hasProgress(save.data)) {
      // this device has lost its saves but the account hasn't: bring them back
      this._apply(save.data);
      this._setState({ rev: save.rev, base: save.data });
      if (during) this.onMerged();
      return;
    }
    const serverRev = save?.rev ?? 0;
    if (serverRev === st.rev) return; // (nothing new up there; a push sends anything new here)
    if (!save) {
      // the account's save is gone (restored from a backup?): this device's copy goes up as new
      this._setState({ rev: 0, base: null });
      return;
    }
    if (sameSave(local, st.base)) {
      this._apply(save.data); // (nothing new here: take the account's)
    } else {
      this._apply(mergeSaves(st.base, local, save.data, { prefer: 'mine' }));
    }
    this._setState({ rev: save.rev, base: save.data });
    if (during && !sameSave(local, collect(this.store))) this.onMerged();
  }

  _apply(data) {
    this.applying = true;
    try {
      apply(this.store, data);
    } finally {
      this.applying = false;
    }
  }

  _status(status, savedAt) {
    if (savedAt) this._setState({ savedAt });
    if (status === this.status && !savedAt) return;
    this.status = status;
    this.onStatus(status);
  }
}

/** A random id for one write (letters, digits, - and _). */
function pushId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
