import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Suspension, SPRING } from './Suspension.js';
import { Vehicle, LAND } from './Vehicle.js';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { LIVERIES } from './liveries.js';

/** Run the springs for `secs` at `fps`, calling look(s, t) every frame. */
function run(s, secs, fps = 60, look = () => {}, air = false, roadAy = 0, accel = 0) {
  const dt = 1 / fps;
  for (let t = 0; t < secs - 1e-9; t += dt) {
    s.update(dt, air, roadAy, accel);
    look(s, t);
  }
}

/** The most the body went down at either end, and how long it took to come to rest. */
function landing(imp, dPitch = 0, fps = 60) {
  const s = new Suspension();
  s.touchdown(imp, dPitch);
  let low = 0;
  let still = null;
  const events = [];
  run(s, 2, fps, (s, t) => {
    low = Math.min(low, s.f.x, s.r.x);
    for (const e of s.drain()) events.push({ ...e, t });
    if (still === null && t > 0.1 && Math.abs(s.h) < 0.004 && Math.abs(s.th) < 0.003 && Math.abs(s.hv) < 0.03) still = t;
  });
  return { s, low, still, events };
}

test('at rest an auto sits still on its springs, the wheels where the model has them', () => {
  const s = new Suspension();
  run(s, 2);
  assert.equal(s.h, 0);
  assert.equal(s.th, 0);
  for (const c of s.ends) assert.ok(Math.abs(c.w) < 1e-12);
});

test('a landing squashes the body down onto wheels that stay on the road, then it settles', () => {
  for (const imp of [1, 2, 3]) {
    const { s, low, still } = landing(imp);
    assert.ok(low < -0.04, `${imp} m/s: the body goes down (${low})`);
    assert.ok(still !== null && still < 1.2, `${imp} m/s: settled (${still})`);
    assert.ok(Math.abs(s.h) < 0.005);
  }
  // the wheel stays on the road: its offset under the body undoes the body's drop exactly
  const s = new Suspension();
  s.touchdown(1);
  run(s, 0.05);
  assert.ok(s.f.x < -0.02 && s.f.x > -s.f.bump, `front ${s.f.x}`);
  assert.ok(Math.abs(s.f.w + s.f.x) < 1e-9);
  // harder, deeper (to the frame's limit)
  assert.ok(landing(3).low < landing(1).low);
});

test('the springs look the same at any frame rate (a hard landing seen at 30 fps too)', () => {
  for (const imp of [2, 6, 11.6]) {
    const lows = [30, 60, 144].map((fps) => landing(imp, 0, fps).low);
    assert.ok(Math.max(...lows) - Math.min(...lows) < 0.02, `${imp} m/s: ${lows.map((l) => l.toFixed(3))}`);
  }
});

test('a hard landing bottoms the frame out, squashes the tyres, and a wheel skips a little', () => {
  const s = new Suspension();
  s.touchdown(11.6, -0.05); // NDLS flyover's end at 185 km/h
  let skip = 0;
  let squash = 0;
  let lowest = 0;
  const events = [];
  run(s, 1.5, 60, (s) => {
    for (const c of s.ends) {
      skip = Math.max(skip, c.x - s.sag);
      squash = Math.max(squash, c.q);
      lowest = Math.min(lowest, c.x - c.lim);
    }
    events.push(...s.drain());
  });
  const ends = new Set(events.filter((e) => e.kind === 'bottom' && e.speed > 3).map((e) => e.end));
  assert.deepEqual([...ends].sort(), ['front', 'rear']);
  assert.ok(squash > 0.02 && squash <= SPRING.tyre + 1e-9, `squash ${squash}`);
  assert.ok(lowest > -0.005, `never through the frame's limit (${lowest})`);
  assert.ok(skip > 0.005 && skip <= SPRING.skip + 1e-3, `skip ${skip}`);
  // a gentle landing never gets near the stops
  assert.equal(landing(1).events.length, 0);
});

test('nose down, the front wheel takes the landing first and the rear slams down after', () => {
  const { events } = landing(4, -0.09);
  const front = events.find((e) => e.end === 'front');
  const rear = events.find((e) => e.end === 'rear');
  assert.ok(front && rear);
  assert.ok(events.indexOf(front) < events.indexOf(rear));
});

test('in the air the wheels hang off the body and the body comes square', () => {
  const s = new Suspension();
  s.touchdown(2, 0.05);
  run(s, 0.1);
  run(s, 1, 60, () => {}, true);
  for (const c of s.ends) assert.ok(Math.abs(c.w + s.sag) < 1e-3, `hanging ${c.w}`);
  assert.ok(Math.abs(s.h) < 0.001 && Math.abs(s.th) < 0.001);
});

test('the throttle squats it, the brakes dive it; a dip at speed squeezes it, a crest lets it out', () => {
  const lean = (accel) => {
    const s = new Suspension();
    run(s, 1.5, 60, () => {}, false, 0, accel);
    return s;
  };
  const go = lean(10.5);
  const stop = lean(-24);
  assert.ok(go.th > 0.01 && go.th <= SPRING.driveMax + 1e-3, `squat ${go.th}`);
  assert.ok(stop.th < -0.01 && stop.th >= -SPRING.driveMax - 1e-3, `dive ${stop.th}`);
  // (and the wheels stay on the road both ways)
  for (const s of [go, stop]) for (const c of s.ends) assert.ok(c.x < s.sag);
  const dip = new Suspension();
  run(dip, 1, 60, () => {}, false, 18);
  assert.ok(dip.h < -0.05);
  const crest = new Suspension();
  run(crest, 1, 60, () => {}, false, -6);
  assert.ok(crest.h > 0.02);
  // just too slow to fly, the road dropping away at nearly 1 g: the wheels barely leave it
  const light = new Suspension();
  let lift = 0;
  run(light, 0.3, 60, (s) => (lift = Math.max(lift, s.f.x - s.sag, s.r.x - s.sag)), false, -9.7);
  assert.ok(lift <= SPRING.skip + 1e-3, `lift ${lift}`);
});

/** Off the NDLS flyover's deck, flat out: the jump the auto takes there. */
function flyoverJump(speed) {
  const track = new Track(TRACKS.find((t) => t.id === 'cp'));
  const v = new Vehicle({ track, livery: LIVERIES[0], model: {}, isPlayer: true });
  v.syncModel = () => {};
  v.place(1365, 0);
  v.vx = Math.sin(v.heading) * speed;
  v.vz = Math.cos(v.heading) * speed;
  let took = false;
  let before = 0;
  for (let i = 0; i < 120 * 5; i++) {
    if (!took) {
      const sp = Math.hypot(v.vx, v.vz);
      v.vx *= speed / sp;
      v.vz *= speed / sp;
    }
    before = v.speedAbs;
    v.step(1 / 120);
    if (v.air) took = true;
    else if (took) return { v, before, imp: v.landImpact };
  }
  return null;
}

test('down hard off a flyover the auto loses a little speed and grip for a moment; a hop costs nothing', () => {
  const hard = flyoverJump(51);
  assert.ok(hard, 'it flew');
  assert.ok(hard.imp > 8, `impact ${hard.imp}`);
  const kept = hard.v.speedAbs / hard.before;
  assert.ok(kept < 0.97 && kept >= 1 - LAND.scrubMax - 0.01, `kept ${kept}`);
  assert.ok(hard.v.upset > 0.3 && hard.v.upset <= LAND.upsetMax);
  assert.ok(hard.v.touchdown > 8, 'the springs hear of it');
  const v = new Vehicle({ track: hard.v.track, livery: LIVERIES[0], model: {}, isPlayer: true });
  v.syncModel = () => {};
  v.place(500, 0);
  v.vz = 30;
  v._landing(2);
  assert.equal(v.vz, 30);
  assert.equal(v.upset, 0);
});

/** Enough of an auto's model for syncModel: the parts it poses. */
function fakeAuto() {
  const wheel = (y, mirror = 1) => {
    const g = new THREE.Group();
    const spin = new THREE.Group();
    g.add(spin);
    g.position.y = y;
    g.scale.x = mirror;
    Object.assign(g.userData, { spin, baseY: y, radius: 0.23, mirror });
    return g;
  };
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(pivot);
  pivot.add(chassis);
  const front = new THREE.Group();
  front.position.set(0, 0.231, 1.047);
  front.userData.baseY = 0.231;
  const frontWheel = wheel(0);
  delete frontWheel.userData.baseY;
  front.add(frontWheel);
  const rearWheels = [wheel(0.233), wheel(0.233, -1)];
  chassis.add(front, ...rearWheels);
  return { root, pivot, chassis, front, frontWheel, rearWheels, handle: new THREE.Group(), tailMat: { color: new THREE.Color() }, tailGlows: [], blob: null };
}

test("a friend's auto coming down (as its poses say) lands on its springs; the wheels turn inside their hubs", () => {
  const track = new Track(TRACKS.find((t) => t.id === 'cp'));
  const v = new Vehicle({ track, livery: LIVERIES[0], model: fakeAuto(), isPlayer: false });
  v.remote = true;
  v.place(600, 0);
  v.vz = 20;
  v.speed = 20;
  // flying, falling at 5 m/s, then on the road (no physics step: RemoteDriver sets these)
  v.air = true;
  v.vy = -5;
  for (let i = 0; i < 20; i++) v.syncModel(1 / 60);
  const m = v.model;
  assert.ok(Math.abs(m.rearWheels[0].position.y - (0.233 - v.springs.sag)) < 0.02, 'the wheels drop in the air');
  v.air = false;
  v.vy = 0;
  for (let i = 0; i < 3; i++) v.syncModel(1 / 60);
  assert.ok(v.springs.h < -0.03, `the body went down (${v.springs.h})`);
  // the wheels are pushed up under it (still on the road), the fork with the front one
  assert.ok(m.rearWheels[0].position.y > 0.233 + 0.02);
  assert.ok(m.front.position.y > 0.231 + 0.02);
  // the spin is on the inner group; the hub keeps its mirror
  assert.notEqual(m.rearWheels[0].userData.spin.rotation.x, 0);
  assert.equal(m.rearWheels[0].rotation.x, 0);
  assert.ok(m.rearWheels[1].scale.x < 0);
  // and the body's back at rest after a while
  for (let i = 0; i < 90; i++) v.syncModel(1 / 60);
  assert.ok(Math.abs(v.springs.h) < 0.01);
  // a teleport puts it square on its wheels at once
  v.springs.touchdown(5);
  v.syncModel(1 / 60);
  v.place(700, 0);
  assert.equal(v.springs.h, 0);
});
