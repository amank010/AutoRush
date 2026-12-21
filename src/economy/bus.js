/**
 * Where the player's actions on their coins are announced: progress/Profile.js
 * and Challenges.js call emitOp() after each one ("bought track nh48", "a race
 * finished like this"), and the account's wallet sync (account/WalletSync.js)
 * listens, to send them to the API. Nothing listens in a copy of the game
 * without a wallet (the portals, ECONOMY off): then this does nothing.
 *
 * quietly(fn): run fn without announcing anything. Rules replayed on a copy
 * of the wallet (src/economy/apply.js: the API's, or the game's own replay of
 * ops still on their way) are not new actions.
 */
const listeners = new Set();
let muted = 0;

/** Announce an op: { kind, args }, and the coins the game counts after it. */
export function emitOp(kind, args = {}, coins = null) {
  if (muted) return;
  for (const fn of listeners) {
    try {
      fn({ kind, args, coins });
    } catch (err) {
      console.warn('[economy] listener failed:', err);
    }
  }
}

/** Hear every op. Returns a function that stops it. */
export function onOp(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** fn() with no ops announced. */
export function quietly(fn) {
  muted++;
  try {
    return fn();
  } finally {
    muted--;
  }
}
