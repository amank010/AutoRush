import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { oneRoute, stopAtCrossing, straightStretch, STATION_WANDER } from './metroLine.js';

/** A straight line of points, from (x0, z0) by (dx, dz), n steps. */
const line = (x0, z0, dx, dz, n) => Array.from({ length: n + 1 }, (_, k) => [x0 + dx * k, z0 + dz * k]);

/** The little of a Path that straightStretch asks of it. */
function polyline(pts) {
  const cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  return {
    length: cum[cum.length - 1],
    at(u, out = new THREE.Vector3()) {
      let k = 1;
      while (k < pts.length - 1 && cum[k] < u) k++;
      const t = (u - cum[k - 1]) / (cum[k] - cum[k - 1]);
      return out.set(pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, 0, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t);
    },
  };
}

test('a line the map holds as runs doubling back over the same rails comes out as the longest run', () => {
  const out = line(0, 0, 10, 0, 40);
  const back = line(400, 0, -10, 0, 12).slice(1);
  const route = oneRoute([...out, ...back]);
  assert.equal(route.length, out.length);
  assert.deepEqual(route.at(-1), [400, 0]);
});

test('a line that comes back to where it has been stops there: the loop closes', () => {
  // along, up, back along, and down onto its own start
  const loop = [...line(0, 0, 10, 0, 20), ...line(200, 10, 0, 10, 10), ...line(190, 100, -10, 0, 9), ...line(100, 90, 0, -10, 8), ...line(100, 10, 0, -2, 40)];
  const route = oneRoute(loop);
  const last = route.at(-1);
  assert.ok(Math.abs(last[1]) <= 8, `stops at the rails it has passed, z ${last[1]}`);
  assert.ok(route.length < loop.length);
});

test('a viaduct running back across itself ends at the crossing, no stub left beyond it', () => {
  const pts = [];
  for (let k = 0; k <= 150; k++) pts.push(new THREE.Vector3(k * 2, 0, 0));
  for (let k = 1; k <= 50; k++) pts.push(new THREE.Vector3(300, 0, k * 2));
  for (let k = 1; k <= 75; k++) pts.push(new THREE.Vector3(300 - k * 2, 0, 100));
  for (let k = 1; k <= 90; k++) pts.push(new THREE.Vector3(150, 0, 100 - k * 2)); // down through z = 0 at x = 150, on past it
  const cut = stopAtCrossing(pts);
  const end = cut.at(-1);
  assert.ok(Math.abs(end.z) < 1.7 && end.x === 150, `ends on the line, at ${end.x}, ${end.z}`);
  assert.ok(cut.length < pts.length);
});

test('a line that never meets itself keeps all its length', () => {
  const pts = [];
  for (let k = 0; k <= 300; k++) pts.push(new THREE.Vector3(k * 2, 0, Math.sin(k / 30) * 40));
  assert.equal(stopAtCrossing(pts).length, pts.length);
});

test('a station moves along the line off a kink, onto a straight stretch, and lies along it', () => {
  // straight from 0 to 100 going +x, a sharp corner, straight on going +z for 300
  const path = polyline([[0, 0], [100, 0], [100, 300]]);
  const spot = straightStretch(path, 110);
  assert.ok(spot.wander <= STATION_WANDER, `wander ${spot.wander}`);
  assert.ok(Math.abs(spot.tz) > 0.999, `lies along the straight, heading ${spot.tx}, ${spot.tz}`);
  assert.ok(spot.u > 100 + 20, `clear of the corner at u ${spot.u}`);
  // where it is already straight it stays put
  assert.equal(straightStretch(path, 250).u, 250);
});
