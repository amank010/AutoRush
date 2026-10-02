/**
 * Controller rumble through the Gamepad API's "dual-rumble" effect: a heavy,
 * low motor (strong) and a light, buzzy one (weak), each 0..1. Chrome and Edge
 * drive Xbox, DualShock 4 and DualSense pads this way. Firefox only has the
 * older hapticActuators (a single motor), and some browsers have neither,
 * in which case nothing happens.
 *
 * pulse() is a one-shot (a hit, a crash). hold() is a level that lasts while
 * it is set every frame (nitro, grinding along a wall): an effect plays for a
 * fixed time, so it is re-sent before it runs out. A new effect replaces the
 * one playing, so a pulse merges with the one still running (never cutting a
 * crash short for a scratch), and holds wait until pulses are over.
 */
const HOLD_EVERY = 90; // ms between re-sends of a held level
const HOLD_FOR = 180; // ms each re-send lasts: overlapping, so a slow frame leaves no gap

export class Haptics {
  /** pads: Input's Gamepads. */
  constructor(pads) {
    this.pads = pads;
    this.scale = 1; // the player's setting: 0 off, 0.5 light, 1 full
    this.pulseEnd = 0;
    this.pulseStrong = 0;
    this.pulseWeak = 0;
    this.held = { strong: 0, weak: 0 };
    this.sent = { strong: 0, weak: 0, at: 0 };
    this.holding = false;
  }

  /** Whether a connected pad can rumble in this browser. */
  get supported() {
    return this.pads.list.some((p) => p.vibrationActuator || p.hapticActuators?.length);
  }

  /** One-shot: strong / weak motor 0..1 for ms milliseconds. */
  pulse(strong, weak, ms) {
    if (!this.scale || !this.pads.count) return;
    const now = performance.now();
    // never weaker than a held level (a tick during nitro)
    strong = Math.max(strong, this.held.strong);
    weak = Math.max(weak, this.held.weak);
    // merge with a pulse still playing, so the bigger of the two wins
    if (now < this.pulseEnd) {
      strong = Math.max(strong, this.pulseStrong);
      weak = Math.max(weak, this.pulseWeak);
      ms = Math.max(ms, this.pulseEnd - now);
    }
    this.pulseStrong = strong;
    this.pulseWeak = weak;
    this.pulseEnd = now + ms;
    this._play(strong, weak, ms);
  }

  /** A level that lasts as long as it is set every frame (0, 0 to let go). */
  hold(strong, weak) {
    this.held.strong = strong;
    this.held.weak = weak;
  }

  /** Once a frame: keep the held level going. */
  update() {
    if (!this.scale || !this.pads.count) return;
    const now = performance.now();
    if (now < this.pulseEnd) return; // a hit is playing: let it finish
    const { strong, weak } = this.held;
    const s = this.sent;
    if (strong < 0.01 && weak < 0.01) {
      if (this.holding) this.stop(); // let go now, not when the last re-send runs out
      return;
    }
    const changed = Math.abs(strong - s.strong) > 0.08 || Math.abs(weak - s.weak) > 0.08;
    if (!changed && this.holding && now - s.at < HOLD_EVERY) return;
    this._play(strong, weak, HOLD_FOR);
    s.strong = strong;
    s.weak = weak;
    s.at = now;
    this.holding = true;
  }

  /** Silence every pad now (pause, menus, a hidden tab). */
  stop() {
    this.held.strong = this.held.weak = 0;
    this.holding = false;
    this.pulseEnd = 0;
    for (const p of this.pads.list) {
      try {
        p.vibrationActuator?.reset?.()?.catch?.(() => {});
      } catch {
        /* not supported: nothing is playing anyway */
      }
    }
  }

  _play(strong, weak, ms) {
    const k = this.scale;
    const s = Math.min(1, strong * k);
    const w = Math.min(1, weak * k);
    const duration = Math.round(ms);
    for (const p of this.pads.list) {
      try {
        if (p.vibrationActuator) {
          p.vibrationActuator.playEffect('dual-rumble', { startDelay: 0, duration, strongMagnitude: s, weakMagnitude: w }).catch(() => {});
        } else if (p.hapticActuators?.length) {
          p.hapticActuators[0].pulse(Math.max(s, w), duration).catch?.(() => {});
        }
      } catch {
        /* a pad that can't rumble */
      }
    }
  }
}
