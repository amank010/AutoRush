import { wrapAngle } from '../track/Track.js';

// An auto's flashers: the hazard lights while it is parked (the showroom,
// the garage), and an indicator through a real turn of the road.
//
// Headings follow Track's: atan2(x, z), so turning left adds to it (the
// model's left is +X) and a right turn takes from it. Steering +1 is right.

/** A real indicator relay flashes 60-120 times a minute: this one, at the calm end. */
export const FLASH_HZ = 1;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/**
 * How lit a flasher is (0..1), `u` flashes after it came on: it glows up
 * in a tenth of the cycle and fades away as a bulb does, then stays dark
 * till the next.
 */
export function flashLevel(u) {
  const f = u - Math.floor(u);
  return smooth(0, 0.1, f) * (1 - smooth(0.45, 0.6, f));
}

/**
 * What counts as a turn: the road bending tighter than `radius` metres
 * (a junction, a U-turn), through `angle` radians or more in all. Gentle
 * bends never do (Marine Drive's sweep, the circles of Connaught Place,
 * the corners of the hexagon round India Gate, ~50 m), nor does a lane's
 * jink. The bend runs on either way for as long as it keeps turning the
 * same way tighter than `easeRadius`; two bends the same way with no more
 * than `join` metres of straight between them are one turn.
 */
export const TURN = { radius: 45, angle: (40 * Math.PI) / 180, easeRadius: 200, join: 12 };

/**
 * When the indicator comes on: the driver has steered into the turn
 * (`steer`) and the auto has made `half` of it, so it is surely going
 * round (not a swerve, not a wiggle left and right). It goes off once the
 * turn is `made`, `tail` s later and after `minOn` s at least (two
 * flashes); it gives up if the auto backs out of the turn below `quit`.
 * `before`/`after`: metres of road either side of a turn that are still
 * part of it.
 */
export const SIGNAL = { steer: 0.2, half: 0.5, made: 0.9, quit: 0.25, minSpeed: 2, tail: 0.5, minOn: 1.65, before: 30, after: 20 };

/**
 * The turns on a lap, found from the road's curvature. Each is
 * { s0, s1, len, angle (rad: + left), side (1 left, -1 right), h0 (the
 * road's heading at s0) }; `at[i]` is the turn sample i belongs to (its
 * window: SIGNAL.before ahead of it to SIGNAL.after past it), or -1.
 */
export function findTurns(track) {
  const { N, ds, curv, heading } = track;
  const kMin = 1 / TURN.radius;
  const kEase = 1 / TURN.easeRadius;
  // lap order from a straight bit (the lap's first sample can be mid-turn)
  let start = 0;
  while (start < N - 1 && Math.abs(curv[start]) >= kEase) start++;
  const at0 = (k) => (start + k) % N;
  // every bend: a run of road turning one way, tight somewhere or not
  const bends = [];
  for (let k = 0; k < N; ) {
    const sign = Math.sign(curv[at0(k)]);
    const turning = (j) => j < N && Math.sign(curv[at0(j)]) === sign && Math.abs(curv[at0(j)]) >= kEase;
    if (!turning(k)) {
      k++;
      continue;
    }
    const bend = { k, n: 0, sign, tight: false };
    for (; turning(k + bend.n); bend.n++) if (Math.abs(curv[at0(k + bend.n)]) >= kMin) bend.tight = true;
    k += bend.n;
    // a bend that straightens for a moment and goes on turning the same way is one turn
    const last = bends.at(-1);
    if (last && last.sign === sign && (bend.k - last.k - last.n) * ds <= TURN.join) {
      last.n = bend.k + bend.n - last.k;
      last.tight ||= bend.tight;
    } else bends.push(bend);
  }
  const list = [];
  for (const { k, n, tight } of bends) {
    let angle = 0;
    for (let j = k; j < k + n - 1; j++) angle += wrapAngle(heading[at0(j + 1)] - heading[at0(j)]);
    if (!tight || Math.abs(angle) < TURN.angle) continue;
    const s0 = at0(k) * ds;
    const len = n * ds;
    list.push({ s0, s1: (s0 + len) % (N * ds), len, angle, side: Math.sign(angle), h0: heading[at0(k)] });
  }
  list.sort((p, q) => p.s0 - q.s0);
  // each sample to the turn whose bend is nearest
  const at = new Int16Array(N).fill(-1);
  const gap = new Float32Array(N).fill(Infinity);
  list.forEach((t, n) => {
    const from = Math.floor((t.s0 - SIGNAL.before) / ds);
    const to = Math.ceil((t.s0 + t.len + SIGNAL.after) / ds);
    for (let j = from; j <= to; j++) {
      const i = ((j % N) + N) % N;
      const s = j * ds;
      const d = s < t.s0 ? t.s0 - s : s > t.s0 + t.len ? s - t.s0 - t.len : 0;
      if (d < gap[i]) {
        gap[i] = d;
        at[i] = n;
      }
    }
  });
  return { list, at };
}

const CACHE = new WeakMap();
/** findTurns(track), worked out once per track. */
export function turnsOf(track) {
  let t = CACHE.get(track);
  if (!t) CACHE.set(track, (t = findTurns(track)));
  return t;
}

/**
 * One auto's flashers. update() each frame; then left/right say what
 * each side's flasher is doing: -1 not flashing, else how lit it is just
 * now, 0 (dark between flashes) to 1 (flashLevel).
 */
export class Indicators {
  constructor() {
    this.phase = Math.random(); // (parked autos side by side don't flash in step)
    this.reset();
  }

  reset() {
    this.side = 0; // the indicator on: 1 left, -1 right, 0 none
    this.for = -1; // the turn it is on for
    this.turn = -1; // the turn whose stretch the auto is on
    this.turned = 0; // rad the auto has turned since that turn began (+ left)
    this.prevH = 0;
    this.steered = false;
    this.fired = false; // (once a turn: it never comes back on for the same one)
    this.onT = 0;
    this.doneT = -1; // s since the turn was made (-1: not yet)
    this.left = -1;
    this.right = -1;
  }

  /**
   * v: the Vehicle (track, proj.s, heading, speed, steerSmooth, crash,
   * frozen). hazard: it is parked, both sides flash.
   */
  update(dt, v, hazard = false) {
    this.phase += dt * FLASH_HZ;
    if (hazard) {
      this.side = 0;
      this.turn = -1;
      this.left = this.right = flashLevel(this.phase);
      return;
    }
    if (v.crash || v.frozen || !v.track) this.reset();
    else this._follow(dt, v);
    const lit = this.side ? flashLevel(this.phase) : 0;
    this.left = this.side > 0 ? lit : -1;
    this.right = this.side < 0 ? lit : -1;
  }

  _follow(dt, v) {
    const turns = turnsOf(v.track);
    const tr = v.track;
    const k = turns.at[tr.indexAt(v.proj.s)];
    const h = v.heading;
    if (k !== this.turn) {
      // onto another turn's stretch (or off it): its own count from here
      this.turn = k;
      this.steered = this.fired = false;
      if (k >= 0) this.turned = wrapAngle(h - turns.list[k].h0);
      if (this.side) {
        // the last turn's indicator winds down; straight into one the other way, it stops
        if (k >= 0 && turns.list[k].side !== this.side) this.side = 0;
        else if (this.doneT < 0) this.doneT = 0;
      }
    } else if (k >= 0) this.turned += wrapAngle(h - this.prevH);
    this.prevH = h;
    if (k >= 0) {
      const t = turns.list[k];
      if (-v.steerSmooth * t.side > SIGNAL.steer) this.steered = true;
      const made = (this.turned * t.side) / Math.abs(t.angle);
      if (!this.fired && this.steered && v.speed > SIGNAL.minSpeed && made >= SIGNAL.half && made < SIGNAL.made) this._on(t.side, k);
      if (this.side && this.for === k) {
        if (made >= SIGNAL.made && this.doneT < 0) this.doneT = 0;
        if (made < SIGNAL.quit) this.side = 0; // backed out of it
      }
    }
    if (!this.side) return;
    this.onT += dt;
    if (this.doneT >= 0) this.doneT += dt;
    if (this.doneT >= SIGNAL.tail && this.onT >= SIGNAL.minOn) this.side = 0;
  }

  _on(side, turn) {
    this.side = side;
    this.for = turn;
    this.fired = true;
    this.phase = 0; // (a flasher starts with a flash)
    this.onT = 0;
    this.doneT = -1;
  }
}
