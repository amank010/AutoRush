import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CornerGuide, guideHeat, guideOn, GUIDE } from './CornerGuide.js';
import { LightTrails, trailAt, TRAIL } from './LightTrails.js';
import { Track } from '../track/Track.js';
import { RacingData } from '../vehicles/AIDriver.js';
import { PHYS } from '../vehicles/Vehicle.js';
import { TRACKS } from '../track/layouts/index.js';

test('the corner guide is for new players and Easy, never the events; ?guides= forces it for tests', () => {
  assert.equal(guideOn(null, { races: 0 }), true);
  assert.equal(guideOn(null, { races: GUIDE.races }), false);
  assert.equal(guideOn(null, { races: 500, difficulty: 'easy' }), true);
  assert.equal(guideOn(null, { races: 500, difficulty: 'easy', online: true }), false);
  assert.equal(guideOn(null, { races: 1, event: true }), false);
  assert.equal(guideOn('on', { races: 500, event: true }), true);
  assert.equal(guideOn('off', { races: 0 }), false);
});

test('its colour says whether this speed will make the bend', () => {
  assert.equal(guideHeat(20, 25), 0);
  assert.equal(guideHeat(25, 25), 0);
  assert.equal(guideHeat(32, 25), 1);
  assert.ok(guideHeat(29, 25) > 0.3 && guideHeat(29, 25) < 0.8);
});

for (const id of ['cp', 'marinedrive']) {
  const layout = TRACKS.find((t) => t.id === id) || TRACKS[0];
  test(`arrows lie on the road into the bends of ${layout.id}, and none on its straights`, () => {
    const track = new Track(layout);
    const data = new RacingData(track);
    const g = new CornerGuide(new THREE.Scene());
    let shown = 0;
    let bare = 0;
    for (let s = 0; s < track.length; s += 40) {
      const i = track.indexAt(s);
      const v = { proj: { s, d: 0, index: i }, heading: Math.atan2(track.tx[i], track.tz[i]), speedAbs: 30 };
      g.k = 1;
      g.update(0.016, v, track, data, { on: true, top: PHYS.topSpeed });
      let seen = 0;
      for (let q = 0; q < g.max; q++) {
        const a = g.aux.array[q * 8 + 1];
        if (a < 0.01) continue;
        seen++;
        const p = g.pos.array.slice(q * 12, q * 12 + 12);
        assert.ok(p.every(Number.isFinite), 'a real place');
        const mid = track.project((p[0] + p[9]) / 2, (p[2] + p[11]) / 2, track.indexAt(s + 60), {});
        assert.ok(Math.abs(mid.d) < track.hwAt(mid.index), `on the road at ${s.toFixed(0)} m (${mid.d.toFixed(1)})`);
      }
      if (seen) shown++;
      else bare++;
    }
    assert.ok(shown > 3, `some bends (${shown})`);
    assert.ok(bare > 3, `some straights (${bare})`);
  });
}

test('light trails: none slowly or by day, two ribbons an auto at speed, along the way it came', () => {
  assert.equal(trailAt(TRAIL.from), 0);
  assert.equal(trailAt(TRAIL.full), 1);
  const t = new LightTrails(new THREE.Scene());
  const v = {};
  const at = (z, speed) => ({ of: v, x: 0, y: 1, z, h: 0, half: 0.43, tail: 0.3, speed, nitro: false });
  for (let z = 0; z < 40; z += 0.6) t.update([at(z, 36)], 1);
  assert.equal(t.mesh.visible, true);
  assert.equal(t.geo.drawRange.count, 2 * (TRAIL.points - 1) * 6);
  const P = t.pos.array;
  assert.ok(Math.abs(P[0]) > 0.4, 'at a lamp, not the middle');
  const tail = (TRAIL.points - 1) * 2 * 3;
  const len = P[2] - P[tail + 2];
  assert.ok(len > 7.5 && len < 9.5, `behind it, ${len.toFixed(1)} m long`);
  assert.equal(t.aux.array[(TRAIL.points - 1) * 6 + 1], 0, 'faded out at the end');
  t.update([at(40, 36)], 0);
  assert.equal(t.mesh.visible, false);
  t.update([at(40.5, 8)], 1);
  assert.equal(t.mesh.visible, false);
});

test('a trail bends the way the auto came: out to the side on a change of lane, round a corner, straight on a straight', () => {
  // how far from straight behind the lamp the trail is, `m` metres back along it (what the camera sees)
  const bend = (wayAt, m = 4) => {
    const t = new LightTrails(new THREE.Scene());
    const v = {};
    let last = wayAt(0);
    for (let s = 0; s <= 60; s += 0.5) {
      const p = wayAt(s);
      const h = s ? Math.atan2(p[0] - last[0], p[1] - last[1]) : 0;
      t.update([{ of: v, x: p[0], y: 1, z: p[1], h, half: 0, tail: 0, speed: 30 }], 1);
      last = p;
      t.h = h;
    }
    const P = t.pos.array;
    for (let q = 0; q < TRAIL.points; q++) {
      const dx = P[q * 6] - P[0];
      const dz = P[q * 6 + 2] - P[2];
      const back = -(dx * Math.sin(t.h) + dz * Math.cos(t.h));
      if (back >= m) return dx * Math.cos(t.h) - dz * Math.sin(t.h);
    }
    return NaN;
  };
  assert.ok(Math.abs(bend((s) => [0, s])) < 0.01, 'straight on a straight');
  // (3 m across the road in the last 20 m, the auto straight again at the end of it)
  const lane = (dir) => bend((s) => [dir * 1.5 * (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, (s - 40) / 20)))), s]);
  assert.ok(lane(1) < -0.45, `to one side (${lane(1).toFixed(2)} m)`);
  assert.ok(lane(-1) > 0.45, `and to the other (${lane(-1).toFixed(2)} m)`);
  const corner = bend((s) => [40 * (1 - Math.cos(s / 40)), 40 * Math.sin(s / 40)]);
  assert.ok(Math.abs(corner) > 0.8 && Math.abs(corner) < TRAIL.swayMost, `round a corner (${corner.toFixed(2)} m)`);
});

test('a rescue across the map starts a new trail instead of a line over the city', () => {
  const t = new LightTrails(new THREE.Scene());
  const v = {};
  for (let z = 0; z < 20; z += 1.2) t.update([{ of: v, x: 0, y: 1, z, h: 0, half: 0.43, tail: 0, speed: 36 }], 1);
  t.update([{ of: v, x: 300, y: 1, z: 0, h: 0, half: 0.43, tail: 0, speed: 36 }], 1);
  assert.equal(t.ways.get(v).length, 1);
  const n = TRAIL.points * 2;
  for (let q = 0; q < n; q++) assert.ok(t.aux.array[q * 3 + 1] < 1e-6 || t.pos.array[q * 3] > 299);
});
