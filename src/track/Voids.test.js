import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from './Track.js';
import { TRACKS } from './layouts/index.js';
import { Vehicle, VOID_DEEP } from '../vehicles/Vehicle.js';
import { LIVERIES } from '../vehicles/liveries.js';

// The Collision's gaps are real (the user, 11 Dec: "the last world is about destroyed road with
// gaps in between the road"): no road across them, too slow and an auto falls in.

const DT = 1 / 120;
const rift = () => new Track(TRACKS.find((t) => t.id === 'rift'));

/** An auto put `back` m before a gap's lip at `speed` m/s, throttle held, run for `secs`. */
function across(track, speed, { isPlayer = true, back = 8, secs = 2.5 } = {}) {
  const gap = track.voids[0];
  const v = new Vehicle({ track, livery: LIVERIES[0], model: { root: new THREE.Group() }, isPlayer });
  v.syncModel = () => {};
  const s = gap.s0 - back;
  v.place(s, 0);
  const f = track.frameAt(s, {});
  v.vx = Math.sin(f.heading) * speed;
  v.vz = Math.cos(f.heading) * speed;
  v.controls.throttle = 1;
  let fell = false;
  let flew = false;
  let lowest = Infinity;
  for (let t = 0; t < secs; t += DT) {
    v.step(DT);
    if (v.fallen) fell = true;
    if (v.air) flew = true;
    if (track.void[v.proj.index]) lowest = Math.min(lowest, v.pos.y - track.frameAt(v.proj.s, {}).y);
    if (fell && t > 1.2) break;
  }
  return { v, fell, flew, lowest, past: track.deltaS(gap.s1, v.proj.s) };
}

test('the Collision has its two gaps as voids, each between its kicker and the slab beyond', () => {
  const tr = rift();
  assert.equal(tr.voids.length, 2);
  for (const g of tr.voids) {
    const len = tr.deltaS(g.s0, g.s1);
    assert.ok(len > 15 && len < 22, `a gap ${len.toFixed(1)} m across`);
    assert.equal(tr.void[tr.indexAt(g.s0 + len / 2)], 1);
    assert.equal(tr.void[tr.indexAt(g.s0 - 3)], 0, 'road before it');
    assert.equal(tr.void[tr.indexAt(g.s1 + 3)], 0, 'road after it');
  }
  // (no other track has any)
  assert.equal(new Track(TRACKS.find((t) => t.id === 'doom')).void, null);
});

test('flat out off the lip, an auto flies the gap and lands on the far slab', () => {
  const r = across(rift(), 30);
  assert.ok(r.flew, 'off the lip into the air');
  assert.ok(!r.fell, 'not into it');
  assert.ok(r.past > 0 && !r.v.air, `down on the far side (${r.past.toFixed(1)} m past)`);
});

test('too slow, the player falls in, and falls on (Game._voidRescue puts them back)', () => {
  const r = across(rift(), 12);
  assert.ok(r.fell, 'into the gap');
  assert.ok(r.lowest < -VOID_DEEP, `well under the road (${r.lowest.toFixed(1)} m)`);
  assert.ok(r.v.air && r.v.vy < 0, 'still falling');
  // put back (as the rescue does): standing again
  r.v.place(r.v.track.voids[0].s1 + 5, 0);
  assert.ok(!r.v.fallen && !r.v.air);
});

test('a rival (Dr. D) never falls in: off the lip at clearing speed, whatever it came at', () => {
  const r = across(rift(), 12, { isPlayer: false });
  assert.ok(!r.fell, 'cleared it');
  assert.ok(r.past > 0, 'on the far side');
});
