import test from 'node:test';
import assert from 'node:assert/strict';
import { IGNITIONS, IGNITE, LIFT, pickIgnition, ignitionGate, ignitionEvents, liftPops } from './nitroIgnite.js';
import { PHYS } from './Vehicle.js';

test('nitro lights its own way each burn (the user, 6 Dec): sometimes bit by bit, sometimes full and clean', () => {
  const sum = Object.values(IGNITIONS).reduce((a, I) => a + I.weight, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, `weights add up (${sum})`);
  const seen = new Set();
  for (let i = 0; i < 400; i++) seen.add(pickIgnition(i / 400));
  assert.deepEqual([...seen].sort(), Object.keys(IGNITIONS).sort(), 'every kind comes up');
  assert.ok(IGNITIONS.clean.hiss && !IGNITIONS.clean.pops.length, 'a clean one: a hiss, then the hit');
  for (const [name, I] of Object.entries(IGNITIONS)) {
    assert.ok(I.kick > 0 && I.kick < 0.6, `${name}: its hit comes quick (${I.kick} s)`);
    for (const p of I.pops) assert.ok(p < I.kick, `${name}: pops before the hit`);
    assert.equal(ignitionGate(name, I.kick), 1, `${name}: full from the hit on`);
    assert.equal(ignitionGate(name, 5), 1);
  }
  assert.ok(IGNITIONS.staged.pops.length >= 3 && IGNITIONS.crackle.pops.length > IGNITIONS.staged.pops.length);
  // pops are shoves: full thrust for a moment, a share between them
  assert.equal(ignitionGate('staged', IGNITIONS.staged.pops[1] + 0.01), IGNITE.pop);
  assert.equal(ignitionGate('staged', IGNITIONS.staged.pops[1] + IGNITE.popLen + 0.01), IGNITE.base);
  assert.equal(ignitionGate('clean', 0.05), IGNITE.base, 'the hiss: only a share');
  assert.equal(ignitionGate('nonsense', 0), 1);
});

test('a frame at a time, each pop and the hit go off once, in order, at any frame rate', () => {
  for (const name of Object.keys(IGNITIONS)) {
    for (const fps of [30, 60, 144]) {
      const out = [];
      let t = 0;
      let seen = -1;
      for (let f = 0; f < fps; f++) {
        t += 1 / fps;
        out.push(...ignitionEvents(name, seen, t));
        seen = t;
      }
      const I = IGNITIONS[name];
      assert.equal(out.filter((e) => e.kind === 'pop').length, I.pops.length, `${name} @${fps}`);
      assert.equal(out.filter((e) => e.kind === 'kick').length, 1, `${name} @${fps}: one hit`);
      assert.equal(out.at(-1).kind, 'kick', 'the hit last');
      for (let i = 1; i < out.length; i++) assert.ok(out[i].at >= out[i - 1].at);
    }
  }
});

test('every kind gives the same nitro in the end: before its hit the shove and the drain are the same share', () => {
  // (a whole tank, burnt flat out: the speed it adds over what the throttle alone would, by kind)
  const extra = (name) => {
    let tank = 1;
    let dv = 0;
    let t = 0;
    const dt = 1 / 120;
    while (tank > 0.005) {
      const g = ignitionGate(name, t);
      dv += (PHYS.nitroAccel - PHYS.accel) * g * dt;
      tank -= PHYS.nitroDrain * g * dt;
      t += dt;
    }
    return dv;
  };
  const clean = extra('clean');
  for (const name of Object.keys(IGNITIONS)) assert.ok(Math.abs(extra(name) - clean) < 0.2, `${name}: ${extra(name).toFixed(2)} vs ${clean.toFixed(2)} m/s`);
});

test('off the throttle at speed it cracks and spits, sometimes; slow, never', () => {
  assert.deepEqual(liftPops(LIFT.from - 0.05, 0, 0.5), []);
  assert.deepEqual(liftPops(0.9, LIFT.odds + 0.01, 0.5), [], 'not every time');
  for (const r2 of [0, 0.3, 0.6, 0.99]) {
    const at = liftPops(0.9, 0, r2);
    assert.ok(at.length >= 1 && at.length <= LIFT.most);
    for (let i = 1; i < at.length; i++) {
      const gap = at[i] - at[i - 1];
      assert.ok(gap >= LIFT.gap[0] - 1e-9 && gap <= LIFT.gap[1] + 1e-9, `gap ${gap}`);
    }
  }
});
