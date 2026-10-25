import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { Vehicle, collideVehicles } from './Vehicle.js';
import { CrashBody } from './CrashBody.js';
import { Crashes } from '../race/Crashes.js';
import { LIVERIES } from './liveries.js';
import { mulberry32 } from '../world/textures.js';

function vehicle(track = new Track(TRACKS[1]), livery = LIVERIES[0], s = 100) {
  const v = new Vehicle({ track, livery, model: {}, isPlayer: true });
  v.syncModel = () => {};
  v.place(s, 0);
  return v;
}
function run(v, seconds) { for (let i = 0; i < seconds * 120; i++) v.step(1 / 120); }

test('all eight stock autos accelerate, brake, reverse and consume finite nitro', () => {
  for (const livery of LIVERIES) {
    const v = vehicle(undefined, livery);
    v.controls.throttle = 1;
    run(v, 2);
    assert.ok(v.speed > 10, livery.id);
    const speed = v.speed;
    v.controls.throttle = 0;
    v.controls.brake = 1;
    run(v, 0.3);
    assert.ok(v.speed < speed);
    run(v, 3);
    assert.ok(v.speed < 0, livery.id + ' reverse');
    v.place(100, 0);
    v.controls.brake = 0;
    v.controls.throttle = 1;
    v.controls.nitro = true;
    v.nitro = 0.2;
    run(v, 2);
    assert.ok(v.nitro >= 0 && v.nitro <= 0.005);
    assert.equal(v.nitroActive, false);
    assert.ok(Number.isFinite(v.progress + v.speed));
  }
});

test('vehicle impacts separate racers; other decks, absent racers and remotes are respected', () => {
  const a = vehicle();
  const b = vehicle(a.track);
  a.pos.set(0, 0, 0); b.pos.set(0.7, 0, 0);
  a.heading = b.heading = 0;
  a.vx = 10; b.vx = 0;
  let hits = 0;
  collideVehicles([a, b], () => hits++);
  assert.ok(b.pos.x - a.pos.x > 1);
  assert.ok(hits > 0);
  a.pos.set(0, 0, 0); b.pos.set(0.7, 6, 0);
  collideVehicles([a, b]);
  assert.equal(a.pos.x, 0);
  b.pos.y = 0; b.absent = true;
  collideVehicles([a, b]);
  assert.equal(a.pos.x, 0);
  b.absent = false; b.remote = true;
  const pose = b.pos.clone();
  collideVehicles([a, b]);
  assert.deepEqual(b.pos, pose);
});

test('manual rescue preserves completed progress and grounds the auto', () => {
  const v = vehicle();
  v.progress = v.track.length + v.proj.s;
  const before = v.progress;
  v.pos.y += 20;
  v.air = true;
  v.rescue();
  assert.ok(Math.abs(v.progress - before) < 1);
  assert.equal(v.air, false);
  assert.ok(Math.abs(v.pos.y - v.proj.y) < 0.1);
});

test('takedowns require a fast rear-end hit and reject side swipes and opposing traffic', () => {
  const p = vehicle(); const rival = vehicle(p.track);
  p.pos.set(0, 0, 0); p.heading = 0; p.speed = 25;
  rival.pos.set(0, 0, 2); rival.heading = 0;
  const rear = (closing) => Crashes.prototype._rearEnd(p, rival, closing);
  assert.equal(rear(10), true);
  assert.equal(rear(2), false);
  rival.pos.x = 3;
  assert.equal(rear(10), false);
  rival.pos.x = 0; rival.heading = Math.PI;
  assert.equal(rear(10), false);
});

test('crash state round-trips, is deterministic, and returns to an upright finite pose', () => {
  const a = vehicle(); const b = vehicle(a.track);
  a.vz = b.vz = 20;
  const init = CrashBody.launch(a, b, 15, mulberry32(7));
  const packed = CrashBody.pack(init);
  const restored = CrashBody.unpack(packed);
  assert.ok(restored);
  const x = new CrashBody(a, init);
  const y = new CrashBody(b, restored);
  for (let i = 0; i < 120 * 8; i++) {
    x.step(1 / 120); y.step(1 / 120);
    assert.ok(Number.isFinite(x.pos.x + x.pos.y + x.pos.z));
  }
  assert.equal(x.phase, 'done');
  assert.ok(x.pos.distanceTo(y.pos) < 1e-6);
  assert.ok(Math.abs(x.q.length() - 1) < 1e-6);
  assert.equal(CrashBody.unpack([1, 2]), null);
  assert.equal(CrashBody.unpack(Array(13).fill(NaN)), null);
  assert.equal(CrashBody.unpack(Array(13).fill(0)), null);
});
