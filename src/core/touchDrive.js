/**
 * Driving a touch screen without a GAS button (Settings → Touch: Auto-gas and
 * Tilt): the phone's lean as the steering, and the gas that works itself.
 */

const DEG = 180 / Math.PI;
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

/** Settings → Touch → Tilt: Low / Mid / High, the lean (degrees) that is full lock. */
export const TILT_FULL = { 1: 30, 2: 22, 3: 15 };
const DEAD = 1.5; // degrees either side of level that steer nothing

/**
 * The phone's roll as a steering wheel, in degrees (+ right), from a
 * deviceorientation event's beta and gamma and the screen's rotation
 * (screen.orientation.angle: 0 upright, 90 / -90 or 270 on its side): the
 * angle of "down" across the screen from the screen's own bottom edge. Held
 * flat it says little (gravity runs through the screen), so `weight` says how
 * much of gravity lies across it, 0..1.
 */
export function rollFrom(beta, gamma, screenAngle = 0) {
  const b = beta / DEG;
  const g = gamma / DEG;
  // "down" in the phone's own axes (x right, y up the portrait screen)
  const dx = Math.sin(g) * Math.cos(b);
  const dy = -Math.sin(b);
  // into the screen's axes, as it is turned
  const t = screenAngle / DEG;
  const sx = dx * Math.cos(t) - dy * Math.sin(t);
  const sy = dx * Math.sin(t) + dy * Math.cos(t);
  return { roll: Math.atan2(sx, -sy) * DEG, weight: Math.hypot(sx, sy) };
}

/** The steering, -1..1, for a roll (degrees) against the calibrated level `zero`. */
export function tiltSteer(roll, zero = 0, full = TILT_FULL[2]) {
  const a = wrap(roll - zero);
  const m = Math.max(0, Math.abs(a) - DEAD) / Math.max(1, full - DEAD);
  return Math.sign(a) * Math.min(1, m);
}

/**
 * The tilt sensor. start() listens; `steer` is the lean as steering,
 * smoothed. `state`: 'unknown' until the first readings, then 'yes'; with
 * none for a moment, 'ask' where the browser wants permission first (iPhones:
 * ask(), from a tap) or else 'no' (no sensor, or a frame that keeps it from
 * the game).
 */
export class Tilt {
  constructor(win = globalThis.window) {
    this.win = win;
    this.zero = 0;
    this.full = TILT_FULL[2];
    this.roll = 0; // the last roll read, degrees
    this.steer = 0;
    this.listening = false;
    const DOE = win?.DeviceOrientationEvent;
    this.canAsk = typeof DOE?.requestPermission === 'function';
    this.state = DOE ? 'unknown' : 'no';
    this._on = (e) => this._read(e);
  }

  /** Whether Tilt can be offered at all (not where no readings ever come). */
  get possible() {
    return this.state !== 'no';
  }

  /** Listen for readings (for a moment, first, to see whether any come). */
  start() {
    if (this.listening || this.state === 'no') return;
    this.listening = true;
    this.win.addEventListener('deviceorientation', this._on);
    if (this.state === 'unknown') this._probe();
  }

  _probe() {
    clearTimeout(this._probeT);
    this._probeT = setTimeout(() => {
      if (this.state !== 'unknown') return;
      this.state = this.canAsk ? 'ask' : 'no';
      this.onState?.(this.state);
    }, 1500);
  }

  stop() {
    this.listening = false;
    clearTimeout(this._probeT);
    this.win?.removeEventListener('deviceorientation', this._on);
    this.steer = 0;
  }

  /** Permission for the sensor where the browser wants it, from a tap. Resolves whether readings may come. */
  async ask() {
    if (this.state === 'yes' || !this.canAsk) return this.possible;
    try {
      const r = await this.win.DeviceOrientationEvent.requestPermission();
      this.state = r === 'granted' ? 'unknown' : 'no';
    } catch {
      this.state = 'no';
    }
    this.onState?.(this.state);
    if (this.state === 'unknown') {
      this.stop();
      this.start();
    }
    return this.possible;
  }

  /** Calibrate: the way the phone is held now is level. */
  calibrate() {
    this.zero = this.roll;
    return this.zero;
  }

  _read(e) {
    if (e.beta == null || e.gamma == null) return; // (a computer's one empty event)
    if (this.state !== 'yes') {
      this.state = 'yes';
      clearTimeout(this._probeT);
      this.onState?.(this.state);
    }
    const scr = this.win.screen?.orientation?.angle ?? this.win.orientation ?? 0;
    const { roll, weight } = rollFrom(e.beta, e.gamma, scr);
    if (weight < 0.25) return; // (lying flat: no lean to read)
    this.roll = roll;
    const target = tiltSteer(roll, this.zero, this.full);
    this.steer += (target - this.steer) * 0.5; // (a little smoothing: the sensor shivers)
  }
}

/**
 * The gas that works itself (Auto-gas and Tilt): on unless DRIFT is held with
 * no steering (then it's the brake, and held at a standstill, reverse), and an
 * auto that sits pressed against something for a second backs off by itself.
 */
export const STUCK_AFTER = 1.1; // s nearly still on the gas
export const BACK_FOR = 1; // s backing off
const STILL = 1.2; // m/s
const STRAIGHT = 0.25; // |steer| under this with DRIFT held: the brake

export class AutoGas {
  constructor() {
    this.reset();
  }

  reset() {
    this.stuck = 0;
    this.back = 0;
  }

  /** drift: DRIFT held; steer: -1..1; speed: m/s. Returns the pedals and whether to drift. */
  step(dt, { drift, steer, speed }) {
    if (this.back > 0) {
      this.back -= dt;
      return { throttle: 0, brake: 1, drift: false };
    }
    if (drift && Math.abs(steer) < STRAIGHT) {
      this.stuck = 0;
      return { throttle: 0, brake: 1, drift: false };
    }
    if (Math.abs(speed) < STILL) {
      this.stuck += dt;
      if (this.stuck > STUCK_AFTER) {
        this.stuck = 0;
        this.back = BACK_FOR;
      }
    } else this.stuck = 0;
    return { throttle: 1, brake: 0, drift };
  }
}
