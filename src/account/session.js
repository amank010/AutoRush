/**
 * Who is signed in on this device: the session token from the API and the
 * player's details to show (their Google name, email and picture, kept only
 * here on the device). Lives in localStorage, never in the game's saves.
 */

const KEY = 'autorush.account';

export class Session {
  /** storage: a localStorage-like object (tests pass their own). */
  constructor(storage = browserStorage()) {
    this.storage = storage;
    this.listeners = new Set();
    this.data = this._read();
  }

  get signedIn() {
    return !!this.data?.token;
  }

  get token() {
    return this.data?.token ?? null;
  }

  /** { id, since, email, name, givenName, picture } or null. */
  get player() {
    return this.data?.player ?? null;
  }

  /** Signed in: { token, player } from the sign-in answer. */
  set({ token, player }) {
    this._write({ token, player });
  }

  /** A fresh token for the same player (the API renews old ones). */
  renew(token) {
    if (this.data && token) this._write({ ...this.data, token });
  }

  clear() {
    this._write(null);
  }

  /** fn(session) after every change. Returns a function that stops it. */
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _read() {
    try {
      const data = JSON.parse(this.storage?.getItem(KEY) ?? 'null');
      return data && typeof data.token === 'string' ? data : null;
    } catch {
      return null;
    }
  }

  _write(data) {
    this.data = data;
    try {
      if (data) this.storage?.setItem(KEY, JSON.stringify(data));
      else this.storage?.removeItem(KEY);
    } catch {
      /* storage unavailable (private mode): signed in for this visit only */
    }
    for (const fn of this.listeners) fn(this);
  }
}

/** localStorage, or null where the browser refuses it. */
export function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
