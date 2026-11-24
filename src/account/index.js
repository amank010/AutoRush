/**
 * Google sign-in and cloud saves, on the game's side. main.js starts it at
 * boot (on our own site only, see availability.js); ui/account.js is its
 * button and dialog.
 *
 *   api.js             requests to the accounts API (api/, at /api)
 *   session.js         who is signed in on this device
 *   saveData.js        what a cloud save holds, and merging two copies
 *   CloudSave.js       keeping this device and the account in step
 *   googleIdentity.js  Google's sign-in button
 */
import { ApiClient } from './api.js';
import { Session, browserStorage } from './session.js';
import { CloudSave } from './CloudSave.js';
import { clearLocal, collect } from './saveData.js';
import { forgetGoogleChoice } from './googleIdentity.js';

/** The longest the game's start waits for a signed-in player's account copy. */
export const BOOT_WAIT_MS = 6000;
/** More than any sign-in bonus the API would pay: anything bigger is a mistake, not points. */
const MAX_BONUS = 100_000;

/** A sign-in bonus as the API gave it: whole points, or 0. */
export const bonusPoints = (n) => (Number.isSafeInteger(n) && n > 0 && n <= MAX_BONUS ? n : 0);

/**
 * Start accounts: resolves to the AccountService once a signed-in player's
 * progress has come down from their account (at most BOOT_WAIT_MS), before
 * the game reads its saves. store/onStore: core/storage.js. savesReady:
 * resolves when the game's saves may be read (the CrazyGames SDK's start-up,
 * see CloudSave.boot).
 */
export async function startAccounts({ store, onStore, savesReady, storage = browserStorage(), fetchImpl } = {}) {
  const service = new AccountService({ store, onStore, savesReady, storage, fetchImpl });
  await service.start();
  return service;
}

export class AccountService {
  constructor({ store, onStore, savesReady = Promise.resolve(), storage, fetchImpl }) {
    this.store = store;
    this.savesReady = savesReady;
    this.started = false; // (until then nothing here reads the game's saves)
    this.session = new Session(storage);
    this.api = new ApiClient({ session: this.session, fetchImpl });
    this.cloud = new CloudSave({
      api: this.api,
      store,
      storage,
      canSync: () => this.session.signedIn,
      onSignedOut: () => this._sessionEnded(),
      onMerged: () => this.onMerged(),
      onStatus: (status) => this._emit('status', status),
    });
    this.listeners = new Map();
    this.config = null; // { signIn, googleClientId, signInBonus } from /api/config
    /** Set by the game: re-read its saves (another device's progress came in). */
    this.onMerged = () => {};
    /** Why the session ended, for the UI to say once ('expired'), or null. */
    this.endedNote = null;
    onStore?.((key) => this.cloud.noteWrite(key));
    // a save that couldn't go up offline goes as soon as the connection is back
    globalThis.addEventListener?.('online', () => this.started && this.signedIn && this.cloud.unsaved && this.cloud.schedule(0));
    // and anything waiting goes before the tab is put away or closed
    globalThis.document?.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && this.started && this.signedIn && this.cloud.unsaved) this.cloud.push();
    });
  }

  get signedIn() {
    return this.session.signedIn;
  }

  get player() {
    return this.session.player;
  }

  /** Whether the game should show the account button: signed in, or sign-in is switched on. */
  get available() {
    return this.signedIn || !!this.config?.signIn;
  }

  /** The points an account's first sign-in brings (0: none on offer, or not known yet). */
  get bonusOffer() {
    return this.config?.signIn ? bonusPoints(this.config.signInBonus) : 0;
  }

  /**
   * A signed-in player's account copy comes down before this resolves. A
   * guest never waits: whether to offer sign-in arrives in the background
   * (a 'change' event).
   */
  async start() {
    if (this.signedIn) {
      const { token } = await this.cloud.boot({ timeoutMs: BOOT_WAIT_MS, savesReady: this.savesReady });
      if (token) this.session.renew(token);
    } else {
      this.loadConfig({ timeoutMs: BOOT_WAIT_MS }).then(() => this._emit('change'));
    }
    this.started = true;
  }

  /** /api/config (once): whether sign-in is switched on, Google's client id and the sign-in bonus. */
  async loadConfig({ timeoutMs } = {}) {
    if (this.config?.signIn) return this.config;
    try {
      this.config = await this.api.get('/api/config', { auth: false, timeoutMs });
    } catch {
      this.config = { signIn: false, googleClientId: null, signInBonus: 0 };
    }
    return this.config;
  }

  /**
   * Sign in with the credential from Google's button. Returns { changed,
   * created, bonus }: whether this device's progress changed (account
   * progress came down), in which case the game restarts to show it; whether
   * this sign-in made a new account; and the one-time sign-in bonus it
   * brought (0 after the first time), already added to the progress.
   */
  async signInWithGoogle(credential) {
    // (bonus: true tells the API this game adds the sign-in bonus: CloudSave.link does)
    const answer = await this.api.post('/api/auth/google', { credential, bonus: true }, { auth: false });
    const { created, token, player, save } = answer;
    const bonus = bonusPoints(answer.bonus);
    this.session.set({ token, player });
    this.endedNote = null;
    const { changed } = await this.cloud.link(player.id, save, { bonus });
    this._emit('change');
    return { changed, created: !!created, bonus };
  }

  /**
   * Sign out on this device. Progress not yet in the account is sent first;
   * if that can't happen, { unsaved: true } comes back unless `force`.
   * Afterwards the device holds a new player's progress (theirs is safe in
   * the account), so the game restarts.
   */
  async signOut({ force = false } = {}) {
    if (this.cloud.unsaved) await this.cloud.push();
    if (this.cloud.unsaved && !force) return { unsaved: true };
    this._forgetDevice();
    return { done: true };
  }

  /** Delete the account and everything in it, then this device's copy too. Throws ApiError on failure. */
  async deleteAccount() {
    await this.api.delete('/api/account');
    this._forgetDevice();
  }

  /** What this device's progress holds (for the delete box). */
  progress() {
    return collect(this.store);
  }

  /** fn(...) on 'status' (cloud save status) and 'change' (signed in or out). */
  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event).delete(fn);
  }

  _emit(event, ...args) {
    for (const fn of this.listeners.get(event) ?? []) fn(...args);
  }

  _forgetDevice() {
    this.session.clear();
    this.cloud.reset();
    clearLocal(this.store);
    // (the running game drops the old progress too, so nothing writes it back before the restart)
    this.onMerged();
    forgetGoogleChoice();
    this._emit('change');
  }

  /** The API stopped taking our token (it expired, or the account was deleted elsewhere). */
  _sessionEnded() {
    if (!this.signedIn) return;
    // (this device's progress stays: signing in to the same account again merges it back in)
    this.session.clear();
    this.endedNote = 'expired';
    this._emit('change');
    this.loadConfig().then(() => this._emit('change')); // (for the sign-in button)
  }
}
