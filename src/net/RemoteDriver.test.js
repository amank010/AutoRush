import test from 'node:test';
import assert from 'node:assert/strict';
import { RemoteDriver, FLAG } from './RemoteDriver.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { Track, wrapAngle } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { LIVERIES } from '../vehicles/liveries.js';

function setup() {
  const track = new Track(TRACKS[0]);
  const v = new Vehicle({ track, livery: LIVERIES[0], model: {} });
  v.syncModel = () => {};
  v.place(100, 0);
  const d = [1000, v.pos.x, v.pos.y, v.pos.z, v.heading, 0, 20, 20, 0, 0, 0, FLAG.throttle | FLAG.nitro, 100, 0];
  return { v, driver: new RemoteDriver(v, track), d, track };
}

test('remote poses reject malformed, stale, out-of-map and nonfinite data', () => {
  const { driver, d } = setup();
  for (const invalid of [null, [], d.map(() => NaN), [...d.slice(0, 1), 1e9, ...d.slice(2)]]) driver.push(invalid, 1000);
  assert.equal(driver.pose, null);
  driver.push(d, 1000);
  const pose = driver.pose;
  driver.push(d, 1000);
  driver.push([900, ...d.slice(1)], 1000);
  driver.push([1e9, ...d.slice(1)], 1000);
  assert.equal(driver.pose, pose);
});

test('remote racers predict briefly, disappear when stale and reappear on fresh data', () => {
  const { driver, v, d } = setup();
  driver.push(d, 1000);
  driver.update(1 / 60, 1100);
  assert.equal(v.absent, false);
  assert.equal(v.nitroActive, true);
  assert.equal(v.progress, 102);
  driver.update(1 / 60, 4000);
  assert.equal(v.absent, true);
  driver.push([4001, ...d.slice(1)], 4001);
  driver.update(1 / 60, 4010);
  assert.equal(v.absent, false);
  assert.ok(Number.isFinite(v.pos.x + v.pos.y + v.pos.z));
});

// A friend racing the centre line at 22 m/s (through a bend that takes all
// the grip at that), streaming a pose every 50 ms the way Game._sendPose
// does (its turn rate over the last 50 ms), and what this browser draws of
// it at 60 fps when each pose lands `late(t)` ms after it was sent, in
// order, as over TCP.
function watch(late, seconds = 7) {
  const { v, driver, track } = setup();
  const speed = 22;
  const at = (t) => {
    const f = track.frameAt(100 + speed * t);
    return { x: f.x, y: f.y, z: f.z, h: f.heading, vx: f.tx * speed, vz: f.tz * speed };
  };
  const poses = [];
  let landed = 0;
  for (let t = 0; t <= seconds * 1000; t += 50) {
    landed = Math.max(landed, t + late(t));
    const p = at(t / 1000);
    const turn = wrapAngle(p.h - at(Math.max(0, t - 50) / 1000).h) / 0.05;
    poses.push({ landed, d: [t, p.x, p.y, p.z, p.h, p.vx, p.vz, speed, turn, 0, 0, FLAG.throttle, 100 + speed * (t / 1000), 0] });
  }
  const frames = [];
  let i = 0;
  for (let T = 0; T <= seconds * 1000; T += 1000 / 60) {
    while (i < poses.length && poses[i].landed <= T) driver.push(poses[i++].d, T);
    driver.update(1 / 60, T);
    frames.push({ T, x: v.pos.x, z: v.pos.z, truth: at(T / 1000) });
  }
  return frames;
}

/** Each frame from `from` ms: how far the drawn auto moved against how far the real one did, and how far apart they were. */
function judge(frames, from = 1500) {
  let slowest = Infinity;
  let fastest = 0;
  let worstOff = 0;
  for (let k = 1; k < frames.length; k++) {
    const a = frames[k - 1];
    const b = frames[k];
    if (b.T < from) continue;
    const moved = Math.hypot(b.x - a.x, b.z - a.z) / Math.hypot(b.truth.x - a.truth.x, b.truth.z - a.truth.z);
    slowest = Math.min(slowest, moved);
    fastest = Math.max(fastest, moved);
    worstOff = Math.max(worstOff, Math.hypot(b.x - b.truth.x, b.z - b.truth.z));
  }
  return { slowest, fastest, worstOff };
}

test('a friend on a far-away server (poses ~0.3 s old) is drawn moving smoothly, where they really are', () => {
  // 290 ms each pose, give or take 25 (a server across the world, from India)
  const r = judge(watch((t) => 290 + 25 * Math.sin(t * 0.37)));
  assert.ok(r.slowest > 0.85 && r.fastest < 1.15, `drawn pace ${r.slowest.toFixed(2)}–${r.fastest.toFixed(2)} of the real one (stop and go)`);
  assert.ok(r.worstOff < 0.6, `${r.worstOff.toFixed(2)} m from where the auto really is`);
});

test('a lost packet (TCP holds the rest back) neither stops the auto nor teleports it', () => {
  // the pose sent at 2.0 s is resent 0.35 s later, and everything behind it waits
  const r = judge(watch((t) => 290 + (t === 2000 ? 350 : 0)));
  assert.ok(r.slowest > 0.75 && r.fastest < 1.3, `drawn pace ${r.slowest.toFixed(2)}–${r.fastest.toFixed(2)} of the real one`);
  assert.ok(r.worstOff < 1.5, `${r.worstOff.toFixed(2)} m from where the auto really is`);
});

test('a rescue jumps the auto the way its driver saw it, even with the next pose in the same frame', () => {
  const { v, driver, d } = setup();
  const pose = (t, x, z, h, vz) => [t, x, d[2], z, h, 0, vz, vz, 0, 0, 0, FLAG.throttle, 100, 0];
  for (let t = 1000; t <= 2000; t += 50) {
    driver.push(pose(t, d[1], d[3] + 20 * ((t - 1000) / 1000), d[4], 20), t + 300);
    driver.update(0.05, t + 300);
  }
  // put back on the road: 2.5 m across, turned to face along it, stopped
  driver.push(pose(2050, d[1] + 2.5, d[3] + 21, d[4] + 0.8, 0), 2350);
  driver.push(pose(2100, d[1] + 2.5, d[3] + 21, d[4] + 0.8, 0), 2350);
  driver.update(0.05, 2350);
  assert.ok(Math.hypot(v.pos.x - (d[1] + 2.5), v.pos.z - (d[3] + 21)) < 0.3, 'drawn where it was put');
  assert.ok(Math.abs(wrapAngle(v.heading - (d[4] + 0.8))) < 0.05, 'facing the way it was put');
});

test('back on its wheels after a flip, poses sent during the flip do not drag the auto about', () => {
  const { v, driver, d } = setup();
  driver.push(d, 1000);
  driver.update(1 / 60, 1000);
  v.crash = {}; // (flipping: CrashBody drives it, the same in every browser)
  driver.update(1 / 60, 1500);
  v.crash = null;
  driver.update(1 / 60, 3000);
  const x = v.pos.x;
  const z = v.pos.z;
  // a pose from mid-flip lands late: tumbling 6 m away
  driver.push([2900, d[1] + 6, d[2], d[3], d[4] + 2, 5, 5, 7, 6, 0, 0, 0, 100, 0], 3010);
  driver.update(1 / 60, 3016);
  assert.equal(v.pos.x, x);
  assert.equal(v.pos.z, z);
  // then one from after it: driving off from where it stood up
  driver.push([3020, x, d[2], z, d[4], 0, 2, 2, 0, 0, 0, FLAG.throttle, 100, 0], 3030);
  driver.update(1 / 60, 3033);
  assert.ok(Math.hypot(v.pos.x - x, v.pos.z - z) < 0.2);
  assert.ok(v.pos.z > z);
});
