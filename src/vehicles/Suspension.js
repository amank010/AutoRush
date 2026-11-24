/**
 * An auto's body on its springs: what the eye sees of its weight. The physics
 * (Vehicle.step) moves the auto as one point on the road; this is drawn on
 * top of it. A half-car: the body heaves and pitches on two springs, the
 * front wheel's and the rear pair's, each with a bump stop at the end of its
 * travel, then the tyres squash, then the frame is on the road. The wheels
 * stay on the road while the body sinks onto them (or hang under it, the
 * springs let right out, when it's off the ground).
 *
 * Numbers are an auto's: two metres between the axles, the engine over the
 * back axle (so most of the weight is on the rear pair), soft springs and
 * softer dampers (it bounces). Frame of reference: the model's (+z forward,
 * origin on the road midway between the axles), deflections in metres, up +.
 *
 * Plain arithmetic, run once a frame per auto from Vehicle.syncModel; it
 * steps itself in small slices, so it behaves the same at any frame rate.
 */
const G = 9.81;

export const SPRING = {
  zf: 1.047, // m: front axle, ahead of the origin
  zr: -1.047, // m: rear axle, behind it
  front: 0.35, // share of the weight on the front wheel
  yc: 0.55, // m: centre of mass, above the road
  rg: 0.78, // m: the body's radius of gyration in pitch
  hz: 2.0, // the body's bounce on its springs (Hz)
  zetaC: 0.3, // damping as a spring is squeezed...
  zetaR: 0.5, // ...and as it springs back (more: an auto settles, it doesn't pogo)
  bumpF: 0.07, // m: travel left before the front's bump stop, sitting at rest
  bumpR: 0.065, // m: (the rear's)
  stop: 22, // the bump stops' rate, times the springs'
  tyre: 0.03, // m: the tyres squash this much more, then the frame is on the road
  e: 0.35, // what a frame that bottoms out bounces back with
  rebound: 2.6, // m/s: and at most this (off a big drop a wheel skips off the road for a moment)
  skip: 0.03, // m: on the road (the physics has it there), a wheel lifts off it this far at most
  // bottomed out, an end stays down for a moment, the rubber stops and the
  // tyres taking the blow (s: this, plus this much per m/s it hit at, to the most)
  dwell: 0.012,
  dwellPer: 0.004,
  dwellMax: 0.06,
  drive: 0.0025, // rad per m/s²: the body squats under the throttle, dives on the brakes...
  driveMax: 0.03, // ...this far (rad) at most
};

const SLICE = 1 / 240; // s: the longest step the sums take

export class Suspension {
  constructor(spec = SPRING) {
    const S = (this.S = spec);
    const w = 2 * Math.PI * S.hz;
    const zc = S.zr + S.front * (S.zf - S.zr); // (the centre of mass, along the auto)
    this.zc = zc;
    this.sag = G / (w * w); // m: how far the springs are squeezed at rest (= how far a wheel drops when it's lifted)
    this.rg2 = S.rg * S.rg;
    // the two ends: lever arm from the centre of mass, weight share, spring and damping per unit of the auto's mass
    const end = (z, share, bump) => ({
      arm: z - zc,
      W: share * G,
      K: share * w * w,
      Cc: share * 2 * S.zetaC * w,
      Cr: share * 2 * S.zetaR * w,
      bump,
      lim: -(bump + S.tyre), // the frame on the road
      M: 1 / (1 + (z - zc) ** 2 / (S.rg * S.rg)), // its share of a knock: how much of the body it moves
      x: 0, // deflection now (+: the body's higher than at rest)
      w: 0, // the wheel's offset under the body, drawn
      q: 0, // the tyre squashed (m)
      hold: 0, // s left bottomed out
      kick: 0, // m/s it bounces back with after that
    });
    this.f = end(S.zf, S.front, S.bumpF);
    this.r = end(S.zr, 1 - S.front, S.bumpR);
    this.ends = [this.f, this.r];
    this.events = [];
    this.reset();
  }

  /** At rest on the road. */
  reset() {
    this.h = this.hv = 0; // heave of the centre of mass (m, m/s)
    this.th = this.tv = 0; // pitch (rad, + nose up) and its rate
    for (const c of this.ends) c.x = c.w = c.q = c.hold = c.kick = 0;
    this.events.length = 0;
  }

  /** The body jolted up or down (m/s): a kerb. */
  kick(dv) {
    this.hv += dv;
  }

  /**
   * Back on the road after a jump. imp: how fast it was coming down onto it
   * (m/s, across the road); dPitch: the body's pitch less the road's (rad,
   * nose up +): nose down, the front wheel takes it first and the rear slams
   * down after.
   */
  touchdown(imp, dPitch = 0) {
    this.hv -= Math.max(0, imp);
    this.th += Math.max(-0.12, Math.min(0.12, dPitch));
  }

  /**
   * dt: s. air: the auto's off the ground (the physics says so). roadAy: the
   * road under it pushing it up (m/s²: a dip at speed squeezes the springs, a
   * crest lets them out). accel: along the auto (m/s²: + speeding up).
   */
  update(dt, air, roadAy = 0, accel = 0) {
    const f = this.f;
    const r = this.r;
    if (dt <= 0) return this._wheels();
    if (air) {
      // flying: nothing pushes the body about on its springs, and the
      // wheels drop to the end of their travel
      const k = Math.exp(-dt * 8);
      this.h *= k;
      this.hv *= k;
      this.th *= k;
      this.tv *= k;
      const kw = 1 - Math.exp(-dt * 22);
      for (const c of this.ends) {
        c.x = this.h + c.arm * this.th;
        c.w += (-this.sag - c.w) * kw;
        c.q = c.hold = c.kick = 0;
      }
      return;
    }
    const S = this.S;
    const lean = Math.max(-S.driveMax, Math.min(S.driveMax, accel * S.drive)); // (the pitch the throttle or brakes hold it at)
    const sag = this.sag;
    const n = Math.ceil(dt / SLICE);
    const hs = dt / n;
    for (let s = 0; s < n; s++) {
      let Fh = -roadAy;
      let Ft = 0;
      let loaded = false;
      for (const c of this.ends) {
        const x = this.h + c.arm * this.th;
        const xv = this.hv + c.arm * this.tv;
        let F;
        if (x >= sag) F = -c.W; // the wheel's off the road: the spring's let right out
        else {
          loaded = true;
          F = -c.K * x - (xv < 0 ? c.Cc : c.Cr) * xv;
          if (x < -c.bump) F -= S.stop * c.K * (x + c.bump) + c.Cc * 2 * xv; // on its bump stop
        }
        Fh += F;
        Ft += c.arm * F;
      }
      // the throttle and the brakes tip the body (on its wheels, not flying)
      if (loaded) Ft += (f.K * f.arm * f.arm + r.K * r.arm * r.arm) * lean;
      this.hv += Fh * hs;
      this.tv += (Ft / this.rg2) * hs;
      this.h += this.hv * hs;
      this.th += this.tv * hs;
      // the frame meets the road: it stops dead there for a moment, then
      // bounces off a little
      for (const c of this.ends) {
        const x = this.h + c.arm * this.th;
        if (c.hold > 0) {
          c.hold -= hs;
          this._pin(c, c.lim - x);
          if (c.hold <= 0) this._push(c, c.kick);
          continue;
        }
        if (x >= c.lim) continue;
        const xv = this.hv + c.arm * this.tv;
        if (xv >= 0) {
          this._pin(c, c.lim - x, false);
          continue;
        }
        this._event('bottom', c === f ? 'front' : 'rear', -xv);
        c.kick = Math.min(S.rebound, -S.e * xv);
        c.hold = Math.min(S.dwellMax, S.dwell + S.dwellPer * -xv);
        this._pin(c, c.lim - x);
      }
      // the springs let right out and the body still going up (over a crest
      // taken just too slowly to fly): the wheels come with it a little, but
      // the auto's on the road, so no further
      for (const c of this.ends) {
        const over = this.h + c.arm * this.th - (sag + S.skip);
        if (over <= 0) continue;
        this._pin(c, -over, false);
        const xv = this.hv + c.arm * this.tv;
        if (xv > 0) this._push(c, -xv);
      }
    }
    // (never anything wild, whatever it was handed)
    if (!(Math.abs(this.h) < 1 && Math.abs(this.th) < 0.6)) this.reset();
    this._wheels();
  }

  /**
   * Move the body so end c moves `pen` m (up +), lifting and turning it the
   * way a knock at that end would; and, still: that end stops moving up or down.
   */
  _pin(c, pen, still = true) {
    this.h += pen * c.M;
    this.th += (pen * c.M * c.arm) / this.rg2;
    if (still) this._push(c, -(this.hv + c.arm * this.tv));
  }

  /** A knock at end c that changes how fast that end moves by dv (m/s, up +). */
  _push(c, dv) {
    const J = dv * c.M;
    this.hv += J;
    this.tv += (J * c.arm) / this.rg2;
  }

  /** Where each wheel is drawn: on the road under its end of the body, or hanging off it. */
  _wheels() {
    const sag = this.sag;
    for (const c of this.ends) {
      const x = (c.x = this.h + c.arm * this.th);
      if (x >= sag) {
        c.w = -sag;
        c.q = 0;
      } else if (x >= -c.bump) {
        c.w = -x;
        c.q = 0;
      } else {
        c.w = c.bump;
        c.q = Math.min(this.S.tyre, -(x + c.bump));
      }
    }
  }

  /** The whole auto is off the ground, bouncing (m above where it'd sit). */
  get hop() {
    return Math.max(0, Math.min(this.f.x, this.r.x) - this.sag);
  }

  _event(kind, end, speed) {
    if (this.events.length < 8) this.events.push({ kind, end, speed });
  }

  /** What happened since last asked: { kind: 'bottom', end: 'front' | 'rear', speed (m/s) }. */
  drain() {
    if (!this.events.length) return NONE;
    const list = this.events.slice();
    this.events.length = 0;
    return list;
  }
}

const NONE = [];
