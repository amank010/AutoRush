import { Gamepads, PAD } from './gamepad.js';
import { Tilt } from './touchDrive.js';

/**
 * Keyboard, touch and controller input. Continuous controls are exposed as a
 * state object; one-shot actions (horn, camera, pause…) are delivered via
 * onAction, and a controller working the menus via onPadMenu.
 */
export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { gas: false, brake: false, nitro: false, drift: false, left: false, right: false, fire: false, rear: false };
    this.actions = [];
    this.onAction = null;
    this.onPadMenu = null; // ('up' | 'down' | 'left' | 'right' | 'select' | 'back' | 'start' | 'prev' | 'next')
    this.onPadScroll = null; // (amount): right stick, in screens per second
    this.enabled = true;
    this.pads = new Gamepads();
    this.driving = false; // set by poll(): controllers drive rather than work the menus
    // Settings → Touch (core/touchDrive.js): 'arrows' (◀ ▶, GAS, BRAKE), 'auto' (◀ ▶, auto-gas)
    // or 'tilt' (the phone's lean, auto-gas); only on a touch screen
    this.drive = 'arrows';
    this.tilt = new Tilt();
    // the controller focus ring only shows while a controller is in use
    const notPad = () => document.body.classList.remove('pad-nav');
    window.addEventListener('pointerdown', notPad, true);
    window.addEventListener('mousemove', notPad, true);
    window.addEventListener('keydown', notPad, true);

    const map = {
      ArrowUp: 'up', KeyW: 'up',
      ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      Space: 'nitro', KeyN: 'nitro',
      ShiftLeft: 'drift', ShiftRight: 'drift',
      KeyB: 'back',
      KeyF: 'fire',
    };
    // (T and V only do something in an online room: chat, and the voice chat mic; Q is the next song)
    const actions = { KeyH: 'horn', KeyC: 'camera', KeyP: 'pause', Escape: 'pause', KeyM: 'mute', KeyR: 'reset', Enter: 'enter', KeyT: 'chat', KeyV: 'mic', KeyQ: 'song' };
    // in a portal's iframe these would scroll the page around the game
    const scrollKeys = new Set(['PageUp', 'PageDown', 'Home', 'End']);

    // typing a name or a room PIN must not drive the auto (or honk, pause…)
    const typing = (e) => e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]');
    // A key let go while the system has the keyboard (a Mac's Cmd+Shift+4 screenshot, Win+Shift+S)
    // is never reported here, so Shift stayed down and the auto drifted by itself from then on (the
    // user, 2026-12-26). Every event that says Shift is up lets the drift go; with Cmd or the
    // Windows key down nothing is a driving key, and whatever was held is let go.
    const SHIFTS = new Set(['ShiftLeft', 'ShiftRight']), SYSTEM = new Set(['MetaLeft', 'MetaRight', 'OSLeft', 'OSRight']);
    const shiftUp = (e) => {
      if (e.shiftKey === false && !(e.type === 'keydown' && SHIFTS.has(e.code))) this.keys.delete('drift');
    };
    for (const type of ['pointerdown', 'pointermove', 'mousemove', 'wheel', 'focus']) window.addEventListener(type, shiftUp, { capture: true, passive: true });
    window.addEventListener('keydown', (e) => {
      shiftUp(e);
      if (SYSTEM.has(e.code) || e.metaKey) {
        this.keys.clear();
        return;
      }
      if (typing(e)) return;
      // Let focused controls activate natively. Enter on "Next auto" must
      // select that button, not start a race; Space must not become nitro.
      if (['Enter', 'Space'].includes(e.code) && e.target instanceof Element && e.target.closest('button, a[href], summary, [role="button"]')) return;
      if (scrollKeys.has(e.code)) e.preventDefault();
      if (map[e.code]) {
        this.keys.add(map[e.code]);
        e.preventDefault();
      }
      if (actions[e.code] && !e.repeat) {
        this.onAction?.(actions[e.code]);
        if (e.code !== 'Escape') e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (map[e.code]) this.keys.delete(map[e.code]);
      shiftUp(e);
      if (SYSTEM.has(e.code)) this.keys.clear(); // (what was let go while it was down was never reported)
    });
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });

    // on-screen buttons (touch or mouse)
    const bind = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const on = (e) => {
        e.preventDefault();
        this.touch[key] = true;
        el.setPointerCapture?.(e.pointerId);
      };
      const off = (e) => {
        e.preventDefault();
        this.touch[key] = false;
      };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('lostpointercapture', off);
    };
    bind('gasBtn', 'gas');
    bind('brakeBtn', 'brake');
    bind('nitroBtn', 'nitro');
    bind('driftBtn', 'drift');
    bind('fireBtn', 'fire');
    bind('rearBtn', 'rear');
    bind('steerL', 'left');
    bind('steerR', 'right');
    if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  }

  /** A touch screen, driven without GAS: Game works the pedals (core/touchDrive.js: AutoGas). */
  get autoGas() {
    return this.drive !== 'arrows' && document.body.classList.contains('touch') && !this.keys.size && !this.pads.count;
  }

  /** Tilt steering: on a touch screen set to Tilt, with the sensor reading. */
  get tilting() {
    return this.drive === 'tilt' && this.tilt.listening && this.tilt.state === 'yes' && document.body.classList.contains('touch');
  }

  /** A tab switch or menu must never leave a virtual pedal held down. */
  clear() {
    this.keys.clear();
    for (const key of Object.keys(this.touch)) this.touch[key] = false;
  }

  /**
   * Read the controllers, once a frame. driving: a race is on and not paused,
   * so controllers steer and their buttons are race actions; otherwise they
   * work the menus.
   */
  poll(dt, driving) {
    const g = this.pads;
    g.poll(dt);
    this.driving = driving;
    if (!g.count) return;
    const hit = (b) => g.pressed.has(b);
    if (driving) {
      // (LB fires: the horn is on the left stick's click, and D-pad up)
      if (hit(PAD.L3) || hit(PAD.UP)) this.onAction?.('horn');
      if (hit(PAD.DOWN)) this.onAction?.('song'); // (the next song)
      if (hit(PAD.Y)) this.onAction?.('camera');
      if (hit(PAD.VIEW)) this.onAction?.('reset');
      if (hit(PAD.MENU)) this.onAction?.('pause');
      return;
    }
    const menu = (cmd) => this.onPadMenu?.(cmd);
    if (g.scroll) this.onPadScroll?.(g.scroll * dt);
    if (g.nav) menu(g.nav);
    if (hit(PAD.A)) menu('select');
    if (hit(PAD.B)) menu('back');
    if (hit(PAD.MENU)) menu('start');
    if (hit(PAD.LB)) menu('prev');
    if (hit(PAD.RB)) menu('next');
  }

  /** Controller values, only while driving (A in a menu is not the throttle). */
  get _pad() {
    return this.driving ? this.pads : IDLE_PAD;
  }

  get throttle() {
    return Math.max(this.keys.has('up') || this.touch.gas ? 1 : 0, this._pad.throttle);
  }
  get brake() {
    return Math.max(this.keys.has('down') || this.touch.brake ? 1 : 0, this._pad.brake);
  }
  get left() {
    return this.keys.has('left') || this.touch.left;
  }
  get right() {
    return this.keys.has('right') || this.touch.right;
  }
  get nitro() {
    return this.keys.has('nitro') || this.touch.nitro || this._pad.held.has(PAD.X);
  }
  /** Held: the guns fire (F, LB / L1, FIRE). */
  get fire() {
    return this.keys.has('fire') || this.touch.fire || this._pad.held.has(PAD.LB);
  }
  /** Held: the rear lets go and the auto slides (Shift, RB / R1, DRIFT). */
  get drift() {
    return this.keys.has('drift') || this.touch.drift || this._pad.held.has(PAD.RB);
  }
  /** Held: look out of the back, at what is chasing you (B, the controller's right stick, REAR on a touch screen). */
  get lookBack() {
    return this.keys.has('back') || this.touch.rear || this._pad.held.has(PAD.R3) || this._pad.lookY > 0.6;
  }
  /** Steering target: -1 (left) .. +1 (right); a controller's stick is analogue. */
  get steer() {
    return (this.right ? 1 : 0) - (this.left ? 1 : 0) || this._pad.steer || (this.tilting ? this.tilt.steer : 0);
  }
}

const IDLE_PAD = { throttle: 0, brake: 0, steer: 0, lookY: 0, held: new Set() };
