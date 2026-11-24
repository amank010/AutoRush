import test from 'node:test';
import assert from 'node:assert/strict';
import { lamps, TAIL, TAIL_GLOW, AMBER_FLASH, tailLevel, lightLamps } from './lamps.js';

const withLamps = (on, fn) => {
  const was = lamps.on;
  lamps.on = on;
  try {
    fn();
  } finally {
    lamps.on = was;
  }
};

test('tail lamps: the running light only from dusk; brake lights and flashers at any time', () => {
  withLamps(false, () => {
    assert.equal(tailLevel(-1, false), TAIL.dark, 'a clear morning: unlit');
    assert.equal(tailLevel(-1, true), TAIL.bright, 'braking');
    assert.equal(tailLevel(1, false), TAIL.bright, 'a flash');
    assert.equal(tailLevel(0, false), TAIL.dark, 'between flashes');
    // (fading up and down in between)
    assert.ok(tailLevel(0.5, false) > TAIL.dark && tailLevel(0.5, false) < TAIL.bright);
  });
  withLamps(true, () => {
    assert.equal(tailLevel(-1, false), TAIL.run, 'dusk, night, rain: the running light');
    assert.equal(tailLevel(-1, true), TAIL.bright);
    // a flasher goes right off between flashes, at night too: on, off, on
    assert.equal(tailLevel(0, false), TAIL.dark);
    // braking while it flashes: that side keeps flashing, so the turn still shows
    assert.equal(tailLevel(0, true), TAIL.dark);
    assert.equal(tailLevel(1, true), TAIL.bright);
  });
});

/** An auto's lamps as buildAuto hands them over (left is +X). */
function model() {
  const vec2 = () => ({ x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } });
  const glow = (x) => ({ position: { x }, material: { opacity: 0.55 }, visible: true });
  return { tailSide: { value: vec2() }, blink: { value: vec2() }, tailGlows: [glow(0.43), glow(-0.43)], headGlows: [{ visible: true }, { visible: true }] };
}

test('lightLamps: one side flashes, the other keeps its light; the headlamps go with the time of day', () => {
  withLamps(false, () => {
    const m = model();
    lightLamps(m, false, { left: -1, right: 1 }); // turning right, lit
    assert.deepEqual([m.tailSide.value.x, m.tailSide.value.y], [TAIL.dark, TAIL.bright]);
    assert.deepEqual([m.blink.value.x, m.blink.value.y], [0, AMBER_FLASH]);
    assert.equal(m.tailGlows[0].visible, false, 'no halo round an unlit lamp');
    assert.equal(m.tailGlows[1].material.opacity, TAIL_GLOW.bright);
    assert.ok(m.headGlows.every((g) => !g.visible), 'headlamps off by day');
    lightLamps(m, false, { left: -1, right: 0 }); // between flashes
    assert.deepEqual([m.tailSide.value.x, m.tailSide.value.y], [TAIL.dark, TAIL.dark]);
    assert.equal(m.blink.value.y, 0);
    assert.equal(m.tailGlows[1].visible, false);
  });
  withLamps(true, () => {
    const m = model();
    lightLamps(m, false, null);
    assert.deepEqual([m.tailSide.value.x, m.tailSide.value.y], [TAIL.run, TAIL.run]);
    assert.ok(m.tailGlows.every((g) => g.visible && g.material.opacity === TAIL_GLOW.run));
    assert.ok(m.headGlows.every((g) => g.visible), 'headlamps on at dusk');
    lightLamps(m, true, { left: 1, right: 1 }); // hazards, lit, braking
    assert.deepEqual([m.blink.value.x, m.blink.value.y], [AMBER_FLASH, AMBER_FLASH]);
  });
  // a model without lamps (the tests' bare autos) is left alone
  lightLamps({}, true, null);
});
