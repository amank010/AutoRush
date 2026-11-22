import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { CrashBody } from '../vehicles/CrashBody.js';
import { Crashes } from './Crashes.js';
import { RacingData } from '../vehicles/AIDriver.js';

/** Just enough of a Game for a crash to start (its effects go nowhere). */
function fakeGame(net = null) {
  const track = new Track(TRACKS[1]);
  const v = new Vehicle({ track, livery: LIVERIES[0], model: {}, isPlayer: true });
  v.syncModel = () => {};
  v.place(300, 0);
  const sink = new Proxy({}, { get: () => () => {} });
  const sent = [];
  const game = {
    scene: new THREE.Scene(),
    post: { params: { vignette: 0, saturation: 1, contrast: 1, warm: 0, flash: 0, flashColor: new THREE.Color(), aberration: 0 } },
    particles: sink, audio: sink, haptics: sink, hud: sink,
    chase: { addShake() {}, look: new THREE.Vector3() },
    camera: new THREE.PerspectiveCamera(),
    rewards: { scratch() {} },
    state: 'race', width: 800, height: 450, track, player: v, vehicles: [v], laps: 3,
    net: net && { id: 'race-7', byPid: new Map([['p1', v]]) },
    mp: net && { me: 'p1', supports: (f) => net.features.includes(f), crash: (pid, d) => sent.push([pid, d]), serverNow: () => 5000 },
  };
  return { game, v, sent, crashes: new Crashes(game) };
}

const slamInto = (v, speed = 26) => {
  v.slam = speed;
  v.slamN.set(-Math.sin(v.heading), -Math.cos(v.heading)); // a face right ahead, looking back
};

test('nose first into something solid, the auto goes over and is filmed from behind', () => {
  const { v, crashes } = fakeGame();
  slamInto(v);
  crashes.slam(v);
  assert.ok(v.crash, 'tumbling');
  assert.equal(v.slam, 0);
  assert.ok(crashes.crashCam, 'the camera watches it go over');
  // the body is thrown back off the face and up, and pitches over its nose
  const f = new THREE.Vector3(Math.sin(v.heading), 0, Math.cos(v.heading));
  assert.ok(v.crash.vel.dot(f) < -2 && v.crash.vel.y > 2);
  for (let i = 0; i < 120 * 8 && !v.crash.done; i++) v.crash.step(1 / 120);
  assert.equal(v.crash.done, true, 'and it is back on its wheels');
});

test('online, only a server that passes wrecks on hears of one; with an older one it just bounces', () => {
  const ok = fakeGame({ features: ['crash', 'wreck'] });
  slamInto(ok.v);
  ok.crashes.slam(ok.v);
  assert.ok(ok.v.crash);
  assert.equal(ok.sent.length, 1);
  assert.equal(ok.sent[0][0], 'p1', 'our own auto');
  assert.equal(ok.sent[0][1].length, 15);
  assert.ok(CrashBody.unpack(ok.sent[0][1].slice(1, 14)), 'a flip every browser can replay');

  const old = fakeGame({ features: ['crash'] });
  slamInto(old.v);
  old.crashes.slam(old.v);
  assert.equal(old.v.crash, null);
  assert.equal(old.sent.length, 0);
});

test('a friend’s wreck plays where their nose met it; a flip they were given, at the bumper that was hit', () => {
  const wreck = () => {
    const { v, crashes, sent } = fakeGame({ features: ['crash', 'wreck'] });
    slamInto(v);
    crashes.slam(v);
    return sent[0][1];
  };
  const seen = (by) => {
    const { game, v, crashes } = fakeGame({ features: ['crash', 'wreck'] });
    v.isPlayer = false;
    const me = new Vehicle({ track: game.track, livery: LIVERIES[1], model: {}, isPlayer: true });
    me.syncModel = () => {};
    me.place(340, 0);
    game.player = me;
    game.net.byPid.set('me', me);
    const sparks = [];
    crashes.debris.burst = (track, i, at) => sparks.push(at.clone());
    crashes.onNet('p1', by, wreck());
    assert.ok(v.crash, 'it goes over on this screen too');
    return { at: sparks[0], v };
  };
  const nose = seen('p1');
  const f = new THREE.Vector3(Math.sin(nose.v.heading), 0, Math.cos(nose.v.heading));
  assert.ok(nose.at.clone().sub(nose.v.pos).dot(f) > 1, 'its own wreck: at the nose');
  const hit = seen('me');
  assert.ok(hit.at.clone().sub(hit.v.pos).dot(f) < -1, 'rammed from behind: at the tail');
});

test('no wreck for a friend’s auto, a finished one, or after the race', () => {
  for (const setup of [(v) => (v.remote = true), (v) => (v.finished = true), (v, g) => (g.state = 'finished')]) {
    const { game, v, crashes } = fakeGame();
    setup(v, game);
    slamInto(v);
    crashes.slam(v);
    assert.equal(v.crash, null);
  }
});

// ---- the first takedown's cut scene (needs a little of the page)
function cineGame() {
  const el = () => ({ classList: { add() {}, remove() {} }, textContent: '', offsetWidth: 0 });
  globalThis.document ??= { body: el(), getElementById: () => el() };
  const g = fakeGame();
  const { game, v } = g;
  game.racing = new RacingData(game.track);
  game.rewards = { scratch() {}, takedown() {} };
  v.model.root = { visible: true };
  // a rival 6 m ahead, going the same way
  const rival = new Vehicle({ track: game.track, livery: LIVERIES[1], model: {} });
  rival.syncModel = () => {};
  rival.place(306, 0);
  game.vehicles.push(rival);
  return { ...g, rival };
}

/** Wall-clock seconds the cut scene lasts at `fps` (the game's clock stops at 1/15 s a frame). */
function sceneLength(fps) {
  const { game, v, rival, crashes } = cineGame();
  game.frameTime = 1 / 60; // (smooth right up to the hit)
  crashes.takedown(rival, v, 12);
  assert.ok(crashes.cine, 'the first takedown gets the cut scene');
  const raw = 1 / fps;
  const dt = Math.min(raw, 1 / 15);
  let wall = 0;
  while (crashes.cine && wall < 120) {
    game.rawDt = raw;
    crashes.update(dt * crashes.timeScale, dt);
    wall += raw;
  }
  return wall;
}

test('the cut scene keeps to the clock on the wall, so a slow laptop is not stuck in it', () => {
  const smooth = sceneLength(60);
  const slow = sceneLength(4);
  assert.ok(smooth > 5 && smooth < 9, `${smooth.toFixed(1)} s at 60 fps`);
  // at 4 fps the game's clock runs at a quarter of the wall's: on it the scene took ~28 s
  assert.ok(Math.abs(slow - smooth) < 1, `${slow.toFixed(1)} s at 4 fps against ${smooth.toFixed(1)} s at 60`);
});

test('a game already crawling gets the crash alone, without the slow-motion scene', () => {
  const { game, v, rival, crashes } = cineGame();
  game.frameTime = 1 / 8;
  crashes.takedown(rival, v, 12);
  assert.ok(rival.crash, 'it still goes over');
  assert.equal(crashes.cine, null);
  assert.equal(crashes.timeScale, 1);
  assert.equal(crashes.cineUsed, false, 'the scene is kept for a takedown when it runs smoothly');
});

test('online, flipping a friend brings the police after you, as flipping a rival does', () => {
  const { game, v, crashes, sent } = fakeGame({ features: ['crash', 'wreck', 'police'] });
  const friend = new Vehicle({ track: game.track, livery: LIVERIES[1], model: {}, isPlayer: true });
  friend.syncModel = () => {};
  friend.place(306, 0);
  game.net.byPid.set('p2', friend);
  game.vehicles.push(friend);
  const told = [];
  game.police = { takedown: () => told.push('takedown') };
  game.rewards.takedown = () => told.push('reward');
  crashes.takedown(friend, v, 12);
  assert.ok(friend.crash, 'over it goes');
  assert.equal(sent[0][0], 'p2', 'the whole room plays it');
  assert.deepEqual(told, ['reward', 'takedown']);
});

test('online, a police unit flipping the player goes out to the room as their own wreck; an older server, no flip', () => {
  const jeep = (v) => ({ heading: v.heading, pos: v.pos.clone(), vx: v.vx, vz: v.vz });
  const ok = fakeGame({ features: ['crash', 'wreck', 'police'] });
  assert.equal(ok.crashes.flipBy(ok.v, jeep(ok.v), 13), true);
  assert.ok(ok.v.crash);
  assert.equal(ok.sent.length, 1);
  assert.equal(ok.sent[0][0], 'p1', 'the victim is the sender: every browser replays it');
  assert.ok(CrashBody.unpack(ok.sent[0][1].slice(1, 14)));
  assert.ok(ok.crashes.crashCam, 'and the player watches it go over');
  const old = fakeGame({ features: ['crash'] });
  assert.equal(old.crashes.flipBy(old.v, jeep(old.v), 13), false);
  assert.equal(old.v.crash, null);
  assert.equal(old.sent.length, 0);
});

test('after the takedown scene the picture keeps this time of day’s grade, not the one the game started with', () => {
  const { game, v, rival, crashes } = cineGame();
  game.frameTime = 1 / 60;
  const pp = game.post.params;
  Object.assign(pp, { vignette: 0.16, saturation: 1.04, contrast: 1.1, warm: 0.02 }); // (the race's time of day, set after the game started)
  crashes.takedown(rival, v, 12);
  assert.ok(crashes.cine);
  for (let wall = 0; crashes.cine && wall < 20; wall += 1 / 60) crashes.update(crashes.timeScale / 60, 1 / 60);
  assert.deepEqual({ vignette: pp.vignette, saturation: pp.saturation, contrast: pp.contrast, warm: pp.warm }, { vignette: 0.16, saturation: 1.04, contrast: 1.1, warm: 0.02 });
});
