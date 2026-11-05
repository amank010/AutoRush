import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { CrashBody } from '../vehicles/CrashBody.js';
import { Crashes } from './Crashes.js';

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
