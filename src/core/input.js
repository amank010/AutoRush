/**
 * Keyboard + touch input. Continuous controls are exposed as a state object;
 * one-shot actions (horn, camera, pause…) are delivered via onAction.
 */
export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { gas: false, brake: false, nitro: false, left: false, right: false };
    this.actions = [];
    this.onAction = null;
    this.enabled = true;

    const map = {
      ArrowUp: 'up', KeyW: 'up',
      ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      Space: 'nitro', ShiftLeft: 'nitro', ShiftRight: 'nitro', KeyN: 'nitro',
    };
    const actions = { KeyH: 'horn', KeyC: 'camera', KeyP: 'pause', Escape: 'pause', KeyM: 'mute', KeyR: 'reset', Enter: 'enter' };
    // in a portal's iframe these would scroll the page around the game
    const scrollKeys = new Set(['PageUp', 'PageDown', 'Home', 'End']);

    // typing a name or a room PIN must not drive the auto (or honk, pause…)
    const typing = (e) => e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]');
    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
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
    });
    window.addEventListener('blur', () => this.keys.clear());

    // on-screen buttons (touch or mouse)
    const bind = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const on = (e) => {
        e.preventDefault();
        this.touch[key] = true;
      };
      const off = (e) => {
        e.preventDefault();
        this.touch[key] = false;
      };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    bind('gasBtn', 'gas');
    bind('brakeBtn', 'brake');
    bind('nitroBtn', 'nitro');
    bind('steerL', 'left');
    bind('steerR', 'right');
    if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  }

  get throttle() {
    return this.keys.has('up') || this.touch.gas ? 1 : 0;
  }
  get brake() {
    return this.keys.has('down') || this.touch.brake ? 1 : 0;
  }
  get left() {
    return this.keys.has('left') || this.touch.left;
  }
  get right() {
    return this.keys.has('right') || this.touch.right;
  }
  get nitro() {
    return this.keys.has('nitro') || this.touch.nitro;
  }
  /** Raw steering target: -1 (left) .. +1 (right). */
  get steer() {
    return (this.right ? 1 : 0) - (this.left ? 1 : 0);
  }
}
