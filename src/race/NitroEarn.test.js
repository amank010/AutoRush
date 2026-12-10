import test from 'node:test';
import assert from 'node:assert/strict';
import { NitroEarn, EARN, bodyGap } from './NitroEarn.js';

// a stand-in vehicle: heading 0 faces +z
const car = (x, z, { vz = 25, heading = 0 } = {}) => ({
  pos: { x, y: 0, z }, vx: 0, vz, heading, circleOffset: 0.62, radius: 0.74, nitro: 0,
  get speedAbs() { return Math.hypot(this.vx, this.vz); }, driftAmt: 0, driftAngle: 0, air: false, airTime: 0, draft: 0, lapsDone: 0,
});
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('a near miss: past another within a metre, never touching, at speed; a second soon after pays more', () => {
  const p = car(0, 0);
  const r = car(2.2, 10, { vz: 15 }); // a slower rival ahead, a lane over
  const gains = [];
  const e = new NitroEarn({ onGain: (k, l, a) => gains.push([k, l, +a.toFixed(3)]) });
  e.reset([p, r], { player: p });
  near(bodyGap(p, car(2.2, 0)), 2.2 - 1.48, 1e-9);
  const traffic = [p, r];
  for (let t = 0; t < 2.5; t += 0.05) {
    p.pos.z += p.vz * 0.05;
    r.pos.z += r.vz * 0.05;
    e.update(0.05, { traffic, standings: null });
  }
  assert.deepEqual(gains, [['miss', 'NEAR MISS', EARN.miss]]);
  near(p.nitro, EARN.miss);
  assert.equal(r.nitro, 0, 'the rival, under 60 km/h: none for it');
  // another, within 3 s
  const r2 = car(-2.2, p.pos.z + 10, { vz: 15 });
  e.reset([p, r2], { player: p });
  Object.assign(e.st.get(p), { lastMiss: -1, missN: 1 }); // (as if the first was a second ago)
  for (let t = 0; t < 2.5; t += 0.05) {
    p.pos.z += p.vz * 0.05;
    r2.pos.z += r2.vz * 0.05;
    e.update(0.05, { traffic: [p, r2], standings: null });
  }
  assert.equal(gains.at(-1)[1], 'NEAR MISS ×2');
  near(gains.at(-1)[2], EARN.chain);
});

test('no near miss: touching, too wide, too slow, or side by side', () => {
  const run = (rx, { pv = 25, rv = 15, touch = false } = {}) => {
    const p = car(0, 0, { vz: pv });
    const r = car(rx, 10, { vz: rv });
    const e = new NitroEarn();
    e.reset([p], { player: p });
    for (let t = 0; t < 3; t += 0.05) {
      p.pos.z += p.vz * 0.05;
      r.pos.z += r.vz * 0.05;
      if (touch && Math.abs(r.pos.z - p.pos.z) < 1) r.pos.x = 1.48; // (rubbed as it went by)
      e.update(0.05, { traffic: [p, r], standings: null });
    }
    return p.nitro;
  };
  assert.ok(run(2.2) > 0, 'the control: a near miss');
  assert.equal(run(2.2, { touch: true }), 0, 'touched');
  assert.equal(run(3.2), 0, 'more than a metre between them');
  assert.equal(run(2.2, { pv: 14, rv: 5 }), 0, 'under 60 km/h');
  assert.equal(run(2.2, { pv: 25, rv: 24 }), 0, 'hardly going past');
});

test('drift, air, slipstream, overtakes and takedowns fill it; Easy rivals at half rate', () => {
  const p = car(0, 0);
  const r = car(5, 0);
  const gains = [];
  const e = new NitroEarn({ onGain: (k, l, a) => gains.push([k, +a.toFixed(3)]) });
  e.reset([p, r], { player: p, difficulty: 'easy' });
  // drifting 120 m at 20 m/s: 0.2% a metre, +5% at 100 m
  for (const v of [p, r]) Object.assign(v, { driftAmt: 1, driftAngle: 0.4, vz: 20 });
  for (let t = 0; t < 6; t += 0.05) e.update(0.05, { traffic: [], standings: null });
  for (const v of [p, r]) v.driftAmt = 0;
  e.update(0.05, { traffic: [], standings: null });
  near(p.nitro, 120 * EARN.driftPerM + EARN.mega, 0.01);
  near(r.nitro, (120 * EARN.driftPerM + EARN.mega) / 2, 0.01);
  assert.equal(gains.at(-1)[0], 'drift');
  // a second in the air (the first quarter pays nothing)
  p.nitro = 0;
  p.air = true;
  for (let t = 0; t < 1; t += 0.05) {
    p.airTime = t + 0.05;
    e.update(0.05, { traffic: [], standings: null });
  }
  p.air = false;
  e.update(0.05, { traffic: [], standings: null });
  near(p.nitro, EARN.airPerS * 0.75, 0.01);
  // two seconds in full slipstream
  p.nitro = 0;
  p.draft = 1;
  for (let t = 0; t < 2; t += 0.05) e.update(0.05, { traffic: [], standings: null });
  p.draft = 0;
  e.update(0.05, { traffic: [], standings: null });
  near(p.nitro, 2 * EARN.slipPerS, 0.005);
  // overtakes: a place gained once a lap
  p.nitro = 0;
  e.update(0.05, { traffic: [], standings: [r, p] });
  e.update(0.05, { traffic: [], standings: [p, r] });
  near(p.nitro, EARN.overtake);
  e.update(0.05, { traffic: [], standings: [r, p] });
  e.update(0.05, { traffic: [], standings: [p, r] });
  near(p.nitro, EARN.overtake, 1e-9, 'passed back and again: nothing');
  p.lapsDone = 1;
  e.update(0.05, { traffic: [], standings: [r, p] });
  e.update(0.05, { traffic: [], standings: [p, r] });
  near(p.nitro, 2 * EARN.overtake);
  // a takedown; a full tank stays full
  p.nitro = 0.9;
  e.takedown(p);
  assert.equal(p.nitro, 1);
  e.takedown(p);
  assert.equal(p.nitro, 1);
});

test('the player near a pole: a short spell close by pays; hugging a wall or touching does not', () => {
  const run = (spell, touched = false) => {
    const p = car(0, 0);
    const e = new NitroEarn();
    e.reset([p], { player: p });
    let t = 0;
    const solids = { near: () => (t < spell ? (touched ? 2 : 1) : 0) };
    for (; t < spell + 0.2; t += 0.05) e.update(0.05, { traffic: [], standings: null, solids });
    return p.nitro;
  };
  near(run(0.3), EARN.miss);
  assert.equal(run(3), 0, 'along a wall');
  assert.equal(run(0.3, true), 0, 'touched it');
});
