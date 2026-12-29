import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { surfaceAt, SURF, buildCorridor, openWall } from './corridor.js';

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-4, `${msg || ''} ${a} ≉ ${b}`);

/** A track with the flags buildRoad / findJunctions would give it, set by hand. */
function flatTrack(id = 'nh48') {
  const tr = new Track(TRACKS.find((l) => l.id === id));
  tr.exD.fill(0); // (no expressway beside it, unless a test says so)
  tr.elevated = new Uint8Array(tr.N);
  tr.sunk = new Uint8Array(tr.N);
  tr.divided = new Uint8Array(tr.N);
  tr.mouth = new Uint8Array(tr.N);
  return tr;
}

test('the ground across the road: kerb, footpath, median, a street mouth, a flyover', () => {
  const tr = flatTrack();
  const HW = tr.halfWidth;
  assert.equal(surfaceAt(tr, 10, 0), 0);
  assert.equal(surfaceAt(tr, 10, -HW + 0.1), 0);
  const kerb = surfaceAt(tr, 10, -(HW + 0.175));
  assert.equal(SURF.kind, 'kerb');
  assert.ok(kerb > 0.1 && kerb < 0.12, 'half way up the kerb');
  assert.equal(surfaceAt(tr, 10, HW + 2), 0.22);
  assert.equal(SURF.kind, 'walk');
  assert.equal(surfaceAt(tr, 10, HW + 6), -0.1);
  assert.equal(SURF.kind, 'off');
  // a planted median on the right of a divided road
  tr.divided.fill(1);
  assert.ok(Math.abs(surfaceAt(tr, 10, HW + 2) - 0.26) < 1e-9);
  assert.equal(SURF.kind, 'grass');
  assert.equal(surfaceAt(tr, 10, -(HW + 2)), 0.22, 'the left footpath is still a footpath');
  // a street's mouth on the left: asphalt all the way
  tr.mouth[10] = 1;
  assert.equal(surfaceAt(tr, 10, -(HW + 2)), 0);
  // a flyover: walled in (from either end of the stretch being up)
  tr.elevated[11] = 1;
  assert.equal(surfaceAt(tr, 10, -(HW + 2)), 0);
  near(openWall(tr, 10, -1), HW);
});

test('walls: the road’s edge, except that a two-way road opens on over the median to its far kerb', () => {
  const tr = flatTrack();
  const HW = tr.halfWidth;
  for (let i = 100; i < 160; i++) tr.elevated[i] = 1;
  for (let i = 300; i < 600; i++) tr.divided[i] = 1;
  const steps = buildCorridor(tr);
  // no roadside: both edges of a one-way-looking stretch are walls, right at the kerb
  near(tr.wallL[50], HW + 0.2);
  near(tr.wallR[50], HW + 0.2);
  // left is always the road's edge, right is the far carriageway's kerb
  near(tr.wallL[450], HW + 0.2);
  near(tr.wallR[450], HW + 0.35 + 3 + 0.35 + 2 * HW + 0.2, 'over the median to the far kerb');
  near(openWall(tr, 450, 1), tr.wallR[450]);
  // on a ramp, the parapets
  near(tr.wallL[130], HW);
  // it never jumps: it eases in and out, so nobody is teleported across a road
  for (let i = 290; i < 610; i++) assert.ok(Math.abs(tr.wallR[i + 1] - tr.wallR[i]) < 1.1, `sample ${i}`);
  assert.ok(tr.wallR[596] < HW + 1, 'nearly back at the road as the far carriageway ends');
  assert.ok(tr.wallR[540] > HW + 5, 'open well before that');
  assert.deepEqual(tr.twoWay, [{ i0: 300, n: 299 }]);
  assert.equal(steps.length, 0, 'no walls across the road');
  // a median too short to be a road: a traffic island
  const isle = flatTrack();
  for (let i = 300; i < 360; i++) isle.divided[i] = 1;
  buildCorridor(isle);
  near(isle.wallR[330], HW + 0.2);
  assert.deepEqual(isle.twoWay, []);
});

test('the far carriageway is road, with a kerb to bump over either side of the median', () => {
  const tr = flatTrack();
  tr.divided.fill(1);
  const HW = tr.halfWidth;
  const m = HW + 0.35;
  assert.ok(Math.abs(surfaceAt(tr, 10, m + 1.5) - 0.26) < 1e-9);
  assert.equal(SURF.kind, 'grass');
  const down = surfaceAt(tr, 10, m + 3 + 0.175);
  assert.equal(SURF.kind, 'kerb');
  assert.ok(down > 0.1 && down < 0.12, 'half way down the far side of the median');
  assert.equal(surfaceAt(tr, 10, m + 3 + 0.35 + HW), 0);
  assert.equal(SURF.kind, 'road');
});

test('an auto can cross a two-way road both ways, but never leave it, and is eased back as it ends', async () => {
  const { Vehicle, PHYS } = await import('../vehicles/Vehicle.js');
  const { LIVERIES } = await import('../vehicles/liveries.js');
  const tr = flatTrack();
  const HW = tr.halfWidth;
  for (let i = 300; i < 1000; i++) tr.divided[i] = 1;
  buildCorridor(tr);
  const v = new Vehicle({ track: tr, livery: LIVERIES[0], model: {}, isPlayer: true });
  v.syncModel = () => {};
  const go = (s, d, steer, secs) => {
    v.place(s, d);
    v.controls.steer = steer;
    v.controls.throttle = 1;
    let most = d;
    for (let i = 0; i < secs * 120; i++) {
      v.step(1 / 120);
      most = steer > 0 ? Math.max(most, v.proj.d) : Math.min(most, v.proj.d);
    }
    return most;
  };
  // (steer +1 is right, towards +d, as the player's stick)
  assert.ok(go(500, 0, 0.35, 3) > HW + 5, 'over the median to the far side');
  assert.ok(Math.abs(go(500, -2, -0.5, 3)) < HW + 0.2, 'and the left kerb stops it');
  assert.ok(go(100, 0, 0.5, 3) < HW + 0.2, 'where it is one road, so does the right one');
  // over on the far side as it ends: no teleport, it is steered back
  v.place(990 - 120, HW + 3.7 + HW);
  v.controls.steer = 0;
  v.controls.throttle = 1;
  v.vx = tr.tx[v.proj.index] * 20;
  v.vz = tr.tz[v.proj.index] * 20;
  let last = v.proj.d;
  let biggest = 0;
  for (let i = 0; i < 12 * 120 && v.proj.index < 1010; i++) {
    v.step(1 / 120);
    biggest = Math.max(biggest, Math.abs(v.proj.d - last));
    last = v.proj.d;
    assert.ok(Number.isFinite(v.pos.x));
  }
  assert.ok(biggest < 0.3, `never jumps sideways (${biggest.toFixed(2)} m in a step)`);
  assert.ok(Math.abs(v.proj.d) <= HW + 0.2, 'back on the race road');
  assert.ok(v.speedAbs > 15, `and still rolling (${v.speedAbs.toFixed(0)} m/s)`);
  void PHYS;
});

test('nobody standing about can be reached: the wall stops short of them', () => {
  const tr = flatTrack();
  const HW = tr.halfWidth;
  const fr = tr.frameAt(500);
  // someone on the median of a two-way road
  tr.divided.fill(1);
  const d = HW + 2;
  buildCorridor(tr, [[fr.x + fr.rx * d, fr.z + fr.rz * d]]);
  const i = tr.indexAt(500);
  assert.ok(tr.wallR[i] <= HW + 2 - 1.3 + 1e-6, 'well clear of them');
  assert.ok(tr.wallR[i] >= HW, 'never into the road');
  near(tr.wallL[i], HW + 0.2, 'the other side is untouched');
});

test('people up on a foot bridge do not shut the road under them', () => {
  const tr = flatTrack();
  const fr = tr.frameAt(500);
  tr.divided.fill(1);
  buildCorridor(tr);
  const open = tr.wallR[tr.indexAt(500)];
  const at = (d, y) => [fr.x + fr.rx * d, fr.z + fr.rz * d, y];
  // walking across, 6 m over both carriageways
  const steps = buildCorridor(tr, [at(2, 6.2), at(tr.halfWidth + 2, 6.2), at(tr.halfWidth + 8, 6.2)]);
  near(tr.wallR[tr.indexAt(500)], open, 'as wide as with nobody there');
  assert.ok(!steps.some((st) => Math.abs(st.s - 500) < 20), 'and no wall across it');
  // the same people down on the road's level do
  buildCorridor(tr, [at(tr.halfWidth + 2, 0.2)]);
  assert.ok(tr.wallR[tr.indexAt(500)] < open - 5);
});

test('NH-48: over the verge onto the expressway beside the service road, as far as its crash barrier', () => {
  const tr = new Track(TRACKS.find((l) => l.id === 'nh48'));
  for (const k of ['elevated', 'sunk', 'divided', 'mouth']) tr[k] = new Uint8Array(tr.N);
  const H = tr.layout.highway;
  const i = tr.exD.findIndex((d, k) => d > 0 && tr.exD[(k + 200) % tr.N] > 0 && tr.exD[(k + 400) % tr.N] > 0) + 200;
  const a = tr.exD[i];
  assert.ok(a > 25 && a < 45, `the expressway is ${a.toFixed(1)} m off`);
  const HW = tr.halfWidth;
  // our road, the kerb, the footpath, the green verge, the kerb, its lanes, its median
  assert.equal(surfaceAt(tr, i, HW - 1), 0);
  surfaceAt(tr, i, HW + 0.2);
  assert.equal(SURF.kind, 'kerb');
  const m2 = H.median / 2;
  const laneIn = m2 + 0.35;
  const laneOut = laneIn + H.carriageway;
  near(surfaceAt(tr, i, a - laneOut - 1.5), 0.26, 'verge');
  assert.equal(SURF.kind, 'grass');
  assert.equal(surfaceAt(tr, i, a - laneOut + 3), 0, 'its lane');
  assert.equal(SURF.kind, 'road');
  near(surfaceAt(tr, i, a - m2 + 0.2), 0.26, 'its median');
  // the walls: the left kerb, and the crash barrier on the right
  buildCorridor(tr);
  near(tr.wallL[i], HW + 0.2);
  assert.ok(Math.abs(tr.wallR[i] - (a - 0.32)) < 1e-3, 'stops at the barrier');
  // it never jumps: it eases in and out at the flyovers' ramps
  assert.ok(tr.twoWay.length >= 1);
  for (let k = 0; k < tr.N; k++) assert.ok(Math.abs(tr.wallR[(k + 1) % tr.N] - tr.wallR[k]) < 1.2, `sample ${k}`);
});
