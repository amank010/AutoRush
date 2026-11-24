import { CG } from './crazygames.js';

/**
 * The game's saves on this device: store(key) reads, store(key, value)
 * writes. Never throws. Values are JSON, kept under "autorush.<key>".
 *
 * Goes through the CrazyGames data module, which syncs to the player's
 * CrazyGames account when they are logged in there and falls back to
 * localStorage everywhere else.
 *
 * onStore(fn) hears about every write (fn(key, value)): how account/ notices
 * progress to copy to the player's account.
 */
const PREFIX = 'autorush.';
const listeners = new Set();

export function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(CG.getItem(PREFIX + key));
    CG.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    return null;
  }
  for (const fn of listeners) {
    try {
      fn(key, value);
    } catch (err) {
      console.warn('[storage] listener failed:', err);
    }
  }
  return value;
}

/** Call fn(key, value) after every write. Returns a function that stops it. */
export function onStore(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
