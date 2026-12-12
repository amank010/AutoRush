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
import { AIDriver, RacingData } from './AIDriver.js';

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

test('a rival behind an auto sitting still drives round it (and never parks behind it)', () => {
  const track = new Track(TRACKS[1]);
  const data = new RacingData(track);
  // the player sits still on the grid, rivals behind it in line and off to one side
  for (const [gap, d] of [[7.5, 0], [4.5, 0], [3.2, 0.5], [7.5, -1.4], [3, 1.2]]) {
    const p = vehicle(track, LIVERIES[0], 200);
    p.place(200, 2.7);
    const v = vehicle(track, LIVERIES[1], 200);
    v.isPlayer = false;
    v.place(200 - gap, 2.7 + d);
    let rescues = 0;
    const rescue = v.rescue.bind(v);
    v.rescue = (...a) => {
      rescues++;
      return rescue(...a);
    };
    const ai = new AIDriver(v, track, data, mulberry32(gap * 10 + 7), 'normal');
    for (let i = 0; i < 12 * 120 && track.deltaS(v.proj.s, p.proj.s) > -3; i++) {
      if (i % 2 === 0) ai.update(1 / 60, [p, v], p);
      v.step(1 / 120);
      collideVehicles([p, v]);
    }
    assert.ok(track.deltaS(v.proj.s, p.proj.s) <= -3, `from ${gap} m back at ${d}: got past`);
    assert.equal(rescues, 0, `from ${gap} m back at ${d}: drove it, wasn't put back on the road`);
  }
});

test('gapTo: how far a point is from the outside of the body, 0 inside it', () => {
  const v = vehicle();
  v.renderPos.set(0, 0, 0);
  v.renderHeading = 0;
  const at = (x, y, z) => v.gapTo(new THREE.Vector3(x, y, z));
  assert.equal(at(0, 1, 0), 0);
  assert.ok(Math.abs(at(v.halfW + 2, 1, 0) - 2) < 1e-9, 'beside it');
  assert.ok(Math.abs(at(0, 1, v.circleOffset + v.radius + 3) - 3) < 1e-9, 'behind or ahead of it');
  assert.ok(Math.abs(at(0, v.bodyTop + 1, 0) - 1) < 1e-9, 'above its roof: a car passing under the camera is not inside it');
});

test('a hit knocks an auto about by where it lands (the user, 6 Dec): off its middle it slews, head on it goes one way or the other, hard it slides', async () => {
  const { knock, COLLIDE } = await import('./Vehicle.js');
  const body = () => ({ vx: 0, vz: 20, yawKick: 0, upset: 0, heading: 0 });
  // struck on its nose's right corner, pushed back (-z): the nose turns away from the blow
  const a = body();
  knock(a, -0.6, 1.2, 0, -1, 10);
  const b = body();
  knock(b, 0.6, 1.2, 0, -1, 10);
  assert.ok(Math.sign(a.yawKick) === -Math.sign(b.yawKick) && Math.abs(a.yawKick) > 1, `either corner its own way (${a.yawKick.toFixed(2)}, ${b.yawKick.toFixed(2)} rad/s)`);
  // dead square on the nose: never straight back, and not always the same way
  const ways = new Set();
  let least = Infinity;
  for (let i = 0; i < 40; i++) {
    const c = body();
    knock(c, 0, 1.2, 0, -1, 12);
    ways.add(Math.sign(c.yawKick));
    least = Math.min(least, Math.abs(c.yawKick));
  }
  assert.equal(ways.size, 2, 'square on, it goes off one way or the other');
  assert.ok(least > 0.5, `and always turns (${least.toFixed(2)} rad/s at least)`);
  // a tap doesn't loosen the tyres; a hard hit does; never past the limits
  const tap = body();
  knock(tap, 0.3, 1.2, 0, -1, 2);
  assert.equal(tap.upset, 0);
  const hard = body();
  knock(hard, 0.3, 1.2, 0, -1, 30);
  assert.ok(hard.upset > 0.5 && hard.upset <= COLLIDE.upsetMax);
  assert.ok(Math.abs(hard.yawKick) <= COLLIDE.maxKick);
  // what holds (a police box's unit, a friend's auto) isn't moved
  const held = { ...body(), fixed: true };
  knock(held, 0.6, 1.2, 0, -1, 10);
  assert.equal(held.yawKick, 0);
});

test('a rub never steers an auto round by itself; a rival alongside keeps off its side (the user, 10 Dec: "move left and right ... like drifting automatically")', async () => {
  const { knock, collideVehicles } = await import('./Vehicle.js');
  const { AIDriver } = await import('./AIDriver.js');
  // pressed on frame after frame: the rubs' kicks add up to no more than a little
  const leant = { vx: 0, vz: 25, yawKick: 0, upset: 0, heading: 0 };
  for (let i = 0; i < 120; i++) knock(leant, 0.6, 0.8, -1, 0, 1.5, 0.3, 0.1);
  assert.ok(Math.abs(leant.yawKick) <= 0.1 + 1e-9, `rubbed a second: ${leant.yawKick.toFixed(3)} rad/s`);
  // one slewing faster from a real hit isn't sped up by a rub, nor stopped dead
  const hit = { vx: 0, vz: 25, yawKick: 2, upset: 0, heading: 0 };
  knock(hit, 0.6, 0.8, -1, 0, 1.5, 0.3, 0.1);
  assert.ok(hit.yawKick <= 2 + 1e-9 && hit.yawKick > 1.5);
  // two autos side by side, one easing into the other at 1 m/s for a second: the player's nose hardly turns
  const mk = (x, vx) => ({ pos: new THREE.Vector3(x, 0, 0), vx, vz: 25, heading: 0, mass: 1, radius: 0.74, circleOffset: 0.62, halfW: 0.7, yawKick: 0, upset: 0, hitImpact: 0 });
  const me = mk(0, 0);
  const rival = mk(1.45, -1);
  let turned = 0;
  for (let i = 0; i < 60; i++) {
    rival.pos.x = me.pos.x + 1.4;
    rival.vx = -1;
    me.vx = 0;
    collideVehicles([me, rival]);
    turned += Math.abs(me.yawKick) / 60;
    me.yawKick *= Math.exp(-3.2 / 60);
  }
  assert.ok(turned < 0.105, `turned ${(turned * 57.3).toFixed(1)}° in a second of rubbing`);
  // the rival's line: on its own side of anyone level with it, room for both
  const tr = { deltaS: (a, b) => b - a };
  const self = { proj: { d: 0 }, halfW: 0.7, pos: { y: 0 } };
  const level = { proj: { s: 101, d: 1.6 }, halfW: 0.7, pos: { y: 0 } };
  const room = (others, d = 1.5, leaning = null) => AIDriver.prototype._sideRoom.call({ v: self, track: tr }, 100, d, [self, ...others], leaning);
  assert.ok(room([level]) <= 1.6 - 2 + 1e-9, `kept off its side: ${room([level])}`);
  assert.ok(room([{ ...level, proj: { s: 101, d: -1.6 } }], -1.5) >= -1.6 + 2 - 1e-9, 'either side');
  assert.equal(room([level], 1.5, level), 1.5, 'the one it means to bump: racecraft\'s');
  assert.equal(room([{ ...level, proj: { s: 112, d: 1.6 } }]), 1.5, 'one well ahead: the overtaking code\'s');
  assert.equal(room([{ ...level, proj: { s: 101, d: 5 } }]), 1.5, 'one well clear: nothing to do');
});

test("Dr. D's auto (twin pipes): the player's nitro boost is twice the normal one; a rival's isn't", () => {
  const drd = LIVERIES.find((l) => l.id === 'drd');
  assert.equal(drd.nitroBoost, 2);
  const gain = (livery, isPlayer) => {
    const v = new Vehicle({ track: new Track(TRACKS[1]), livery, model: {}, isPlayer });
    v.syncModel = () => {};
    v.place(100, 0);
    v.controls.throttle = 1;
    run(v, 3);
    const before = v.speed;
    v.controls.nitro = true;
    v.nitro = 1;
    run(v, 2.5);
    return v.speed - before;
  };
  const plain = gain({ ...drd, nitroBoost: undefined }, true);
  const twin = gain(drd, true);
  assert.ok(plain > 20, `a boost at all (${plain.toFixed(1)} m/s)`);
  assert.ok(twin > plain * 1.6 && twin < plain * 2.4, `about twice (${twin.toFixed(1)} vs ${plain.toFixed(1)} m/s)`);
  // (each boost's ignition is picked at random, vehicles/nitroIgnite.js: a little either way)
  const rival = gain(drd, false);
  assert.ok(Math.abs(rival - plain) < plain * 0.15, `a rival driving it: the normal boost (${rival.toFixed(1)} vs ${plain.toFixed(1)} m/s)`);
});
