import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from './input.js';
import { Gamepads, PAD } from './gamepad.js';
import { Haptics } from './haptics.js';

class ElementStub extends EventTarget {
  constructor(tag = 'button') { super(); this.tag = tag; }
  closest(selector) {
    if (selector.includes('input') && this.tag === 'input') return this;
    if (selector.includes('button') && this.tag === 'button') return this;
    return null;
  }
}
function setup() {
  globalThis.window = new EventTarget();
  const buttons = new Map(['gasBtn', 'brakeBtn', 'nitroBtn', 'driftBtn', 'steerL', 'steerR'].map(id => [id, new ElementStub()]));
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false, body: { classList: { add() {}, remove() {} } }, getElementById: id => buttons.get(id),
  });
  globalThis.Element = ElementStub;
  globalThis.matchMedia = () => ({ matches: false });
  let pads = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => pads } });
  return { buttons, setPads: p => { pads = p; } };
}
function dispatch(target, type, fields = {}) {
  const e = new Event(type, { cancelable: true });
  for (const [k, v] of Object.entries(fields)) Object.defineProperty(e, k, { value: v });
  target.dispatchEvent(e);
  return e;
}
function pad(pressed = [], axes = [0, 0, 0, 0]) {
  return { connected: true, id: 'Test controller', axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })) };
}

test('keyboard and touch combine, cancel cleanly, and never stick after focus loss', () => {
  const { buttons } = setup();
  const input = new Input();
  dispatch(window, 'keydown', { code: 'ArrowUp' });
  dispatch(buttons.get('steerR'), 'pointerdown', { pointerId: 1 });
  assert.equal(input.throttle, 1);
  assert.equal(input.steer, 1);
  dispatch(buttons.get('steerR'), 'pointercancel', { pointerId: 1 });
  assert.equal(input.steer, 0);
  dispatch(buttons.get('gasBtn'), 'pointerdown', { pointerId: 2 });
  dispatch(window, 'blur');
  assert.equal(input.throttle, 0);
  dispatch(buttons.get('nitroBtn'), 'pointerdown', { pointerId: 3 });
  document.hidden = true;
  dispatch(document, 'visibilitychange');
  assert.equal(input.nitro, false);
});

test('a Shift whose release never comes (a screenshot) does not leave the auto drifting', () => {
  setup();
  const input = new Input();
  // drifting, as it should
  dispatch(window, 'keydown', { code: 'ShiftLeft', shiftKey: true, metaKey: false });
  dispatch(window, 'keydown', { code: 'ArrowLeft', shiftKey: true, metaKey: false });
  assert.equal(input.drift, true, 'Shift held: it drifts');
  dispatch(window, 'mousemove', { shiftKey: true });
  assert.equal(input.drift, true, 'and goes on while the mouse moves');
  // the system took the keyboard: Shift went up unheard; the next key comes without it
  dispatch(window, 'keydown', { code: 'ArrowRight', shiftKey: false, metaKey: false });
  assert.equal(input.drift, false, 'the next key without Shift ends it');
  assert.equal(input.right, true, 'and still steers');
  // or the mouse moves first
  dispatch(window, 'keydown', { code: 'ShiftRight', shiftKey: true, metaKey: false });
  assert.equal(input.drift, true);
  dispatch(window, 'mousemove', { shiftKey: false });
  assert.equal(input.drift, false, 'so does the mouse');
  // Cmd+Shift+4 itself: never a drift, and nothing held is left stuck
  dispatch(window, 'keydown', { code: 'ArrowUp', shiftKey: false, metaKey: false });
  dispatch(window, 'keydown', { code: 'MetaLeft', shiftKey: false, metaKey: true });
  dispatch(window, 'keydown', { code: 'ShiftLeft', shiftKey: true, metaKey: true });
  dispatch(window, 'keydown', { code: 'Digit4', shiftKey: true, metaKey: true });
  assert.equal(input.drift, false, 'a screenshot is not a drift');
  assert.equal(input.throttle, 0, 'and lets the pedal go (its release may never come)');
  dispatch(window, 'keyup', { code: 'MetaLeft', shiftKey: false, metaKey: false });
  dispatch(window, 'keydown', { code: 'ArrowUp', shiftKey: false, metaKey: false });
  assert.equal(input.throttle, 1, 'driving again after it');
});

test('typing and native button activation do not trigger game actions', () => {
  setup();
  const input = new Input();
  const actions = [];
  input.onAction = action => actions.push(action);
  dispatch(window, 'keydown', { code: 'KeyH', target: new ElementStub('input') });
  dispatch(window, 'keydown', { code: 'Enter', target: new ElementStub('button') });
  const space = dispatch(window, 'keydown', { code: 'Space', target: new ElementStub('button') });
  assert.deepEqual(actions, []);
  assert.equal(input.nitro, false);
  assert.equal(space.defaultPrevented, false);
  dispatch(window, 'keydown', { code: 'KeyH' });
  assert.deepEqual(actions, ['horn']);
});

test('standard controller buttons, analogue deadzone, menu repeats, and disconnect', () => {
  const { setPads } = setup();
  const g = new Gamepads();
  setPads([pad([PAD.RT, PAD.X, PAD.RIGHT], [0.1, 0, 0, 0])]);
  g.poll(1 / 60);
  assert.equal(g.throttle, 1);
  assert.equal(g.steer, 1);
  assert.equal(g.nav, 'right');
  assert.ok(g.pressed.has(PAD.X));
  g.poll(0.1);
  assert.equal(g.nav, null);
  assert.equal(g.pressed.size, 0);
  g.poll(0.4);
  assert.equal(g.nav, 'right');
  setPads([pad([], [0.1, 0, 0, 0])]);
  g.poll(0.1);
  assert.equal(g.steer, 0);
  setPads([]);
  g.poll(0.1);
  assert.equal(g.count, 0);
  assert.equal(g.busy, false);
});

test('controller permission loss clears previously held driving controls', () => {
  const { setPads } = setup();
  const g = new Gamepads();
  setPads([pad([PAD.RT, PAD.X])]);
  g.poll(0.1);
  navigator.getGamepads = () => { throw new Error('Permissions policy'); };
  g.poll(0.1);
  assert.equal(g.throttle, 0);
  assert.equal(g.count, 0);
  assert.equal(g.busy, false);
});

test('haptics scales pulses, stops motors, and tolerates unsupported devices', () => {
  const effects = [];
  let resets = 0;
  const h = new Haptics({ count: 1, list: [{ vibrationActuator: {
    playEffect: (type, values) => { effects.push({ type, ...values }); return Promise.resolve(); },
    reset: () => { resets++; return Promise.resolve(); },
  } }] });
  h.scale = 0.5;
  h.pulse(1, 0.4, 200);
  assert.equal(effects[0].strongMagnitude, 0.5);
  assert.equal(effects[0].weakMagnitude, 0.2);
  h.stop();
  assert.equal(resets, 1);
  h.scale = 0;
  h.pulse(1, 1, 500);
  assert.equal(effects.length, 1);
  assert.doesNotThrow(() => new Haptics({ count: 1, list: [{}] }).pulse(1, 1, 100));
});

test('looking back: B held, the right stick pulled back or clicked, and no button on the screen', () => {
  const { setPads } = setup();
  const input = new Input();
  assert.equal(input.lookBack, false);
  dispatch(window, 'keydown', { code: 'KeyB', target: new ElementStub('div') });
  assert.equal(input.lookBack, true);
  dispatch(window, 'keyup', { code: 'KeyB' });
  assert.equal(input.lookBack, false);
  // the controller only looks back while driving (in a menu that stick scrolls)
  setPads([pad([], [0, 0, 0, 0.9])]);
  input.poll(1 / 60, false);
  assert.equal(input.lookBack, false);
  input.poll(1 / 60, true);
  assert.equal(input.lookBack, true);
  setPads([pad([PAD.R3])]);
  input.poll(1 / 60, true);
  assert.equal(input.lookBack, true);
  setPads([pad()]);
  input.poll(1 / 60, true);
  assert.equal(input.lookBack, false);
});
