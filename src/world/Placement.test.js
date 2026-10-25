import test from 'node:test';
import assert from 'node:assert/strict';
import { Occupancy } from './occupancy.js';
import { Clearance } from './clearance.js';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';

test('buildings reserve their rotated footprints and stay outside occupied roads', () => {
  const occ = new Occupancy(-100, -100, 100, 100, 1);
  occ.markRect(0, 0, 20, 10, Math.PI / 4, 2);
  assert.equal(occ.rectFree(0, 0, 2, 2, 0), false);
  assert.equal(occ.rectFree(30, 30, 10, 10, 0), true);
  assert.equal(occ.rectFree(200, 0, 2, 2, 0), false);
  occ.markPoint(0, 0, 1);
  assert.equal(occ.get(0, 0), 2);
});

test('overhead structures block tall props but allow lamps standing on the deck', () => {
  const clear = new Clearance(-100, -100, 100, 100, 1);
  clear.markRect(0, 0, 20, 20, 0, 5, 8);
  assert.equal(clear.blocked(0, 0, 0, 4), false);
  assert.equal(clear.blocked(0, 0, 0, 7), true);
  assert.equal(clear.blocked(0, 0, 8, 16), false);
  assert.equal(clear.blocked(50, 50, 0, 20), false);
});

for (const layout of TRACKS) {
  test(`${layout.id}: road occupancy reserves the full driving corridor`, () => {
    const t = new Track(layout);
    const occ = new Occupancy();
    occ.markTrackBand(t, 0, t.length, -t.halfWidth, t.halfWidth);
    for (let s = 0; s < t.length; s += 20) {
      const f = t.frameAt(s);
      assert.notEqual(occ.get(f.x, f.z), 0);
      assert.equal(occ.rectFree(f.x, f.z, 4, 4, f.heading), false);
    }
  });
}
