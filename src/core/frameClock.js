/**
 * The clock the race runs on, frame by frame. A screen shows frames a whole number of its own
 * refreshes apart, but what the browser says of when each one was is rounded (Safari: to a whole
 * millisecond, 8, 8, 9 for a 120 Hz screen's 8.33) or a little early or late, and moving
 * everything by that much makes even frames look uneven. So a frame's step is the refreshes it
 * took, and what that is off by is made up over the next few (none of it is ever lost).
 *
 * It also learns the screen's rate (hz), from the frames themselves.
 */
const WINDOW = 90; // frames it learns from
const EVERY = 30; // … how often
const LONG = 0.05; // s: a longer frame says nothing about the screen (a hitch, a load)
const OFF = 0.0016; // s a frame may be off a whole number of refreshes and still be taken for it
const PAY = 0.12; // of what is owed, paid back a frame …
const PAY_MAX = 0.0003; // … and s at the most

export class FrameClock {
  constructor() {
    this.raws = [];
    this.n = 0;
    this.period = 0; // s between the screen's refreshes, as near as we know (0: not yet)
    this.hz = 60; // the screen's rate (the most it has been seen to do)
    this.owed = 0; // s
  }

  /** raw: s since the last frame, as the browser has it. Returns the s to move everything by. */
  step(raw) {
    if (raw > 0.002 && raw < LONG) {
      this.raws.push(raw);
      if (this.raws.length > WINDOW) this.raws.shift();
      if (++this.n % EVERY === 0) this._learn();
    }
    const p = this.period;
    const whole = p ? Math.round(raw / p) : 0;
    if (whole < 1 || whole > 4 || Math.abs(raw - whole * p) > Math.min(OFF, p * 0.3)) {
      const out = Math.max(0, raw + this.owed);
      this.owed = 0;
      return out;
    }
    this.owed += raw - whole * p;
    const pay = Math.max(-PAY_MAX, Math.min(PAY_MAX, this.owed * PAY));
    this.owed -= pay;
    return whole * p + pay;
  }

  /** The refresh: the mean of the frames about as short as the shortest quarter of them. */
  _learn() {
    if (this.raws.length < EVERY) return;
    const sorted = this.raws.slice().sort((a, b) => a - b);
    const q = sorted[sorted.length >> 2];
    let sum = 0, n = 0;
    for (const t of sorted) {
      if (t < q * 0.8 || t > q * 1.25) continue;
      sum += t;
      n++;
    }
    this.period = sum / n;
    if (n >= sorted.length * 0.25) this.hz = Math.max(this.hz, Math.min(400, 1 / this.period));
  }
}
