/**
 * The stunt chain (22 Dec 2026): driving well, one thing after another, is
 * worth more than each on its own. A near miss, a drift, a jump, an overtake,
 * a slipstream, a takedown or getting away from the police each adds a link;
 * the chain lives WINDOW s after the last one (it waits while a slide, a jump
 * or a slipstream is still going on). It pays when it runs out or the race is
 * finished, and it's lost on a wall, a post or a crash. A rival's bump doesn't
 * end it: that's not the player's driving.
 *
 * As the big racing games do it (Forza's skill chains, Need for Speed's Speed
 * Points): the longer it gets, the more there is to lose.
 */
export const CHAIN = {
  window: 5, // s after the last link
  min: 3, // links before it pays anything
  show: 2, // links before the HUD shows it
  unit: 5, // coins: pays unit · n(n+1)/2 (3: 30, 5: 75, 8: 180)
  cap: 300, // coins: the most one chain pays (before the difficulty multiplier)
  slip: 0.03, // of a tank: a slipstream this long is a link (a second in full tow)
  // links each is worth
  links: { miss: 1, drift: 1, megaDrift: 2, air: 1, overtake: 1, slip: 1, takedown: 2, wreck: 2, copDown: 2, escape: 2 },
};

/** Coins for a chain of n links (before the difficulty multiplier). */
export const chainPay = (n) => (n < CHAIN.min ? 0 : Math.min(CHAIN.cap, (CHAIN.unit * n * (n + 1)) / 2));

export class StuntChain {
  /** onEvent({ type: 'link' | 'bank' | 'lost', n, points }): for the HUD and the sounds. */
  constructor({ onEvent = null } = {}) {
    this.onEvent = onEvent;
    this.n = 0;
    this.left = 0;
    this.best = 0; // the longest one paid this race
  }

  /** 0..1 of the time left to add to it (the HUD's bar). */
  get frac() {
    return this.n ? Math.max(0, Math.min(1, this.left / CHAIN.window)) : 0;
  }

  link(kind) {
    const add = CHAIN.links[kind];
    if (!add) return;
    this.n += add;
    this.left = CHAIN.window;
    this.onEvent?.({ type: 'link', n: this.n, points: chainPay(this.n) });
  }

  /** hold: a stunt is still going on (sliding, in the air, in a slipstream): its time waits. Returns what it pays, when it ends. */
  update(dt, hold = false) {
    if (!this.n || hold) return null;
    this.left -= dt;
    return this.left > 0 ? null : this.end();
  }

  /** Over, with what it's worth: { n, points }, or null (too short to pay). */
  end() {
    const n = this.n;
    this.n = 0;
    this.left = 0;
    const points = chainPay(n);
    if (!points) {
      if (n) this.onEvent?.({ type: 'bank', n, points: 0 });
      return null;
    }
    this.best = Math.max(this.best, n);
    this.onEvent?.({ type: 'bank', n, points });
    return { n, points };
  }

  /** A wall, a post, a crash: all of it gone. */
  lose() {
    const n = this.n;
    if (!n) return;
    this.n = 0;
    this.left = 0;
    this.onEvent?.({ type: 'lost', n, points: 0 });
  }
}
