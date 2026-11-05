/**
 * Game controllers through the Gamepad API: Xbox, PlayStation (DualShock 4,
 * DualSense), Switch Pro and most others, which browsers present in the
 * "standard" layout below. Browsers only reveal a controller once one of its
 * buttons has been pressed on the page.
 *
 * poll() runs once a frame and merges every connected pad into analogue
 * driving values, the set of buttons held, the buttons pressed since the
 * last poll, and a menu direction that repeats while the D-pad or stick is
 * held, like a key.
 */

/** Button indices of the standard layout (Xbox names; PlayStation in comments). */
export const PAD = {
  A: 0, // ✕
  B: 1, // ○
  X: 2, // □
  Y: 3, // △
  LB: 4, // L1
  RB: 5, // R1
  LT: 6, // L2
  RT: 7, // R2
  VIEW: 8, // Create / Share
  MENU: 9, // Options
  L3: 10,
  R3: 11,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
};

const DEAD = 0.18; // stick deadzone (worn sticks rest a little off centre)
const NAV = 0.55; // stick deflection that counts as a menu move
const REPEAT_DELAY = 0.38; // s before a held direction repeats
const REPEAT_EVERY = 0.13;
const trigger = (v) => (v < 0.06 ? 0 : v);

export class Gamepads {
  constructor() {
    this.supported = typeof navigator.getGamepads === 'function';
    this.held = new Set(); // button indices down now, on any pad
    this.pressed = new Set(); // went down since the last poll
    this.steer = 0; // -1 (left) .. +1 (right)
    this.throttle = 0; // 0..1
    this.brake = 0; // 0..1
    this.nav = null; // 'up' | 'down' | 'left' | 'right' this poll (with key-repeat)
    this.scroll = 0; // right stick, up/down: -1..1 (scrolls a long menu)
    this.lookY = 0; // the same stick while driving: pulled back (+) looks behind
    this.count = 0; // pads connected
    this.list = []; // the connected Gamepad objects, as of the last poll (for rumble)
    this.name = ''; // the first one's id, for the settings screen
    this.onChange = null; // (gamepad, connected) => void
    this._dir = null;
    this._repeat = 0;
    window.addEventListener('gamepadconnected', (e) => this.onChange?.(e.gamepad, true));
    window.addEventListener('gamepaddisconnected', (e) => this.onChange?.(e.gamepad, false));
  }

  /** dt: seconds since the last poll (for key-repeat). */
  poll(dt) {
    this.pressed.clear();
    this.nav = null;
    if (!this.supported) return;
    let pads;
    try {
      pads = navigator.getGamepads();
    } catch {
      // A portal's permissions policy can change after a pad was polled.
      // Treat loss of access like a disconnect, clearing every held value.
      pads = [];
    }
    const held = new Set();
    let sx = 0;
    let sy = 0;
    let rt = 0;
    let lt = 0;
    let ry = 0;
    let count = 0;
    let name = '';
    const list = [];
    for (const p of pads) {
      if (!p?.connected) continue;
      count++;
      list.push(p);
      name ||= p.id;
      p.buttons.forEach((b, i) => {
        if (b.pressed) held.add(i);
      });
      const x = p.axes[0] ?? 0;
      const y = p.axes[1] ?? 0;
      if (Math.abs(x) > Math.abs(sx)) sx = x;
      if (Math.abs(y) > Math.abs(sy)) sy = y;
      if (Math.abs(p.axes[3] ?? 0) > Math.abs(ry)) ry = p.axes[3];
      rt = Math.max(rt, p.buttons[PAD.RT]?.value ?? 0);
      lt = Math.max(lt, p.buttons[PAD.LT]?.value ?? 0);
    }
    this.count = count;
    this.name = name;
    this.list = list;
    for (const i of held) if (!this.held.has(i)) this.pressed.add(i);
    this.held = held;

    // driving: the D-pad steers full lock; the stick has a deadzone and a
    // gentle curve, so small corrections stay small
    const ax = Math.abs(sx);
    const stick = ax < DEAD ? 0 : Math.sign(sx) * ((ax - DEAD) / (1 - DEAD)) ** 1.4;
    const dpad = (held.has(PAD.RIGHT) ? 1 : 0) - (held.has(PAD.LEFT) ? 1 : 0);
    this.steer = dpad || stick;
    this.throttle = Math.max(trigger(rt), held.has(PAD.A) ? 1 : 0);
    this.brake = Math.max(trigger(lt), held.has(PAD.B) ? 1 : 0);
    this.scroll = Math.abs(ry) < DEAD ? 0 : ry;
    this.lookY = this.scroll;

    // menus: one move per press, repeating while held
    const dir =
      held.has(PAD.UP) || sy < -NAV ? 'up'
      : held.has(PAD.DOWN) || sy > NAV ? 'down'
      : held.has(PAD.LEFT) || sx < -NAV ? 'left'
      : held.has(PAD.RIGHT) || sx > NAV ? 'right'
      : null;
    if (dir !== this._dir) {
      this._dir = dir;
      this._repeat = REPEAT_DELAY;
      this.nav = dir;
    } else if (dir && (this._repeat -= dt) <= 0) {
      this._repeat = REPEAT_EVERY;
      this.nav = dir;
    }
  }

  /** Any button, stick or trigger in use this poll. */
  get busy() {
    return this.held.size > 0 || this.nav !== null || this.steer !== 0 || this.throttle > 0 || this.brake > 0;
  }
}
