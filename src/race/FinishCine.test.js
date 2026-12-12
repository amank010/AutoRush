import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track, wrapAngle } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { Vehicle, collideVehicles } from '../vehicles/Vehicle.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { FINISH, HERO, FinishCine, planFinish, planHero, planD, planYaw, pickSide, solidFrom } from './FinishCine.js';

const sink = new Proxy({}, { get: () => () => {} });

test('the run out: braking in, past the camera close, sliding sideways to a stop by the far kerb', () => {
  for (const speed of [8, 20, 32, 60]) {
    for (const side of [-1, 1]) {
      const hw = 7;
      const pl = planFinish({ s0: 100, d0: 1, speed, hw, side, r: 0.5 });
      assert.ok(pl.sFlick > pl.s0 && pl.sStop > pl.sFlick && pl.sCam < pl.sFlick, `${speed}: in order`);
      assert.ok(pl.brake <= FINISH.brake + 1e-9, `${speed}: never harder on the brakes than ${FINISH.brake} (${pl.brake.toFixed(1)})`);
      assert.ok(pl.vF <= Math.max(6, speed) && pl.vF <= FINISH.flick[1]);
      // the camera on one side, the stop by the other kerb; everything on the road
      assert.equal(Math.sign(pl.dCam), -side);
      assert.equal(Math.sign(pl.dStop - pl.dPass), side, 'over towards its kerb');
      // (fast enough to slide that far: by the kerb; slow, only as far over as a short slide gets)
      if (speed >= 20) assert.equal(Math.sign(pl.dStop), side);
      assert.ok(Math.abs(pl.dStop - pl.dPass) <= (pl.sStop - pl.sFlick) * FINISH.reach + 1e-9, 'never across faster than it slides');
      for (const d of [pl.dCam, pl.dPass, pl.dStop]) assert.ok(Math.abs(d) < hw, `${d} on the road`);
      assert.ok(Math.abs(Math.abs(pl.dPass - pl.dCam) - FINISH.pass) < 1e-9, 'past the lens close');
      // where it is across the road, all the way: from where it was, smoothly, to its stop
      assert.ok(Math.abs(planD(pl, pl.s0) - pl.d0) < 1e-9);
      assert.ok(Math.abs(planD(pl, pl.sCam) - pl.dPass) < 1e-9, 'on its line by the camera');
      assert.ok(Math.abs(planD(pl, pl.sStop) - pl.dStop) < 1e-9);
      let last = planD(pl, pl.s0);
      for (let s = pl.s0; s <= pl.sStop + 5; s += 0.25) {
        const d = planD(pl, s);
        assert.ok(Math.abs(d - last) < 0.25, `no jump at ${s.toFixed(1)}`);
        last = d;
      }
      // the nose comes round quick at the flick, then settles, side on
      assert.equal(planYaw(pl, 0), 0);
      assert.ok(planYaw(pl, 0.3) > pl.yaw * 0.5);
      assert.ok(Math.abs(planYaw(pl, 1) - pl.yaw) < 1e-9);
      if (speed >= 20) assert.ok(pl.yaw > 1.3 && pl.yaw < 1.9, 'side on to the camera');
    }
  }
  // a finish grid: the slide ends on its place there, only a twitch round
  const grid = planFinish({ s0: 0, d0: 0, speed: 30, hw: 7, side: 1, stop: { ahead: 70, d: 2.7 } });
  assert.ok(Math.abs(grid.sStop - 70) < 1e-6, `stops on its place (${grid.sStop})`);
  assert.equal(grid.dStop, 2.7);
  assert.ok(grid.yaw <= FINISH.gridYaw);
  // which kerb: the camera outside any bend ahead, else on the side the auto's already on
  assert.equal(pickSide(-0.5, 0), 1, 'a bend to the right: the camera on the left');
  assert.equal(pickSide(0.5, 0), -1);
  assert.equal(pickSide(0, 3), -1, 'on the right already: the camera there, the stop on the left');
  assert.equal(pickSide(0, -3), 1);
});

/** Enough of a Game to finish a race in: a real track, the player's auto over the line. */
function finishing(speed, s = 400, d = 1, id = TRACKS[0].id) {
  const track = new Track(TRACKS.find((t) => t.id === id));
  const p = new Vehicle({ track, livery: LIVERIES[0], model: {}, isPlayer: true });
  p.syncModel = () => {};
  p.place(s, d);
  const fr = track.frameAt(s);
  p.vx = Math.sin(fr.heading) * speed;
  p.vz = Math.cos(fr.heading) * speed;
  p.speed = speed;
  p.finished = true;
  const classes = new Set();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  const game = {
    track,
    player: p,
    laps: 3,
    camera,
    hud: { root: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } } },
    audio: sink,
    particles: sink,
    haptics: sink,
    post: { params: { flash: 0, flashColor: new THREE.Color() } },
    crashes: {},
    chase: { screenFov: (f) => f },
  };
  return { game, p, track, classes, cine: new FinishCine(game) };
}

test('over the line the auto is taken off the player and drives itself to a stop, side on, by the kerb', () => {
  for (const speed of [12, 30, 55]) {
    const { game, p, track, classes, cine } = finishing(speed);
    assert.ok(cine.start(), 'it takes the auto');
    assert.ok(cine.holds(p) && p.scripted && p.fixed, 'no physics step; solid, and nothing moves it');
    assert.ok(classes.has('finish-cine'), 'the HUD stood down');
    const pl = cine.plan;
    let slid = false;
    let maxStep = 0;
    let t = 0;
    for (; t < FINISH.most + 1 && !cine.ready; t += 1 / 60) {
      const was = p.pos.clone();
      cine.drive(1 / 60);
      cine.camera(1 / 60);
      maxStep = Math.max(maxStep, was.distanceTo(p.pos));
      if (cine.sliding) slid = true;
      // never off the road
      assert.ok(Math.abs(p.proj.d) < track.hwAt(p.proj.index) - 0.5, `on the road (${p.proj.d.toFixed(2)})`);
    }
    assert.ok(cine.ready && t < FINISH.most, `${speed}: stopped and held in ${t.toFixed(1)} s`);
    assert.ok(slid, 'it slid');
    assert.ok(maxStep < (Math.max(speed, 6) / 60) * 1.6 + 0.05, `${speed}: no jumps (${maxStep.toFixed(2)} m a frame)`);
    assert.equal(pl.phase, 'stopped');
    assert.ok(p.hold && p.hazard, 'handbrake on, flashers on');
    assert.equal(Math.sign(p.proj.d), pl.side, 'by the kerb on its side');
    // side on: its nose well round from the road
    const road = track.frameAt(track.wrapS(pl.s)).heading;
    const round = Math.abs(wrapAngle(p.heading - road));
    assert.ok(round > (speed >= 20 ? 1.2 : 0.6), `${speed}: turned ${round.toFixed(2)} rad`);
    // the camera: by the road, low, looking at the auto from metres away
    const cam = game.camera;
    assert.ok(cam.position.y - p.pos.y < 2.2, 'low down');
    const to = new THREE.Vector3().subVectors(p.pos, cam.position);
    const dist = to.length();
    assert.ok(dist > 5 && dist < 60, `${dist.toFixed(1)} m off`);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    assert.ok(fwd.dot(to.normalize()) > 0.97, 'the auto in the middle of the picture');
    // a new race: the player's again
    cine.end();
    assert.ok(!p.scripted && !p.fixed && !p.hold && !cine.active && !classes.has('finish-cine'));
  }
});

test('the finish waits for an auto in the air or tumbling, and leaves a shortcut lane alone', () => {
  const { p, cine } = finishing(30);
  p.air = true;
  assert.equal(cine.start(), false);
  p.air = false;
  p.sc = {};
  assert.equal(cine.start(), false);
  p.sc = null;
  assert.equal(cine.start(), true);
});

test('stopped at the end it is solid (the user saw autos drive through it): a rival runs into it and stops against it, it stays put', () => {
  const { p, track, cine } = finishing(30);
  cine.start();
  for (let t = 0; t < FINISH.most && !cine.ready; t += 1 / 60) cine.drive(1 / 60);
  const at = p.pos.clone();
  // a rival coming straight at it along the road, at 20 m/s
  const o = new Vehicle({ track, livery: LIVERIES[1], model: {} });
  o.syncModel = () => {};
  o.place(track.wrapS(p.proj.s - 12), p.proj.d);
  const fr = track.frameAt(track.wrapS(p.proj.s - 12));
  o.vx = Math.sin(fr.heading) * 20;
  o.vz = Math.cos(fr.heading) * 20;
  let hits = 0;
  let through = false;
  for (let i = 0; i < 240; i++) {
    o.controls.throttle = 1;
    o.step(1 / 120);
    collideVehicles([p, o], () => hits++);
    cine.drive(1 / 120);
    // (its middle never inside the parked auto's body)
    if (o.pos.distanceTo(p.pos) < 0.9) through = true;
  }
  assert.ok(hits > 0, 'they met');
  assert.equal(through, false, 'not through it');
  assert.ok(p.pos.distanceTo(at) < 1e-6, 'it stays where it stopped');
});

test('the hero shot (the Doomsday fight won): in from far off, straight or drifting, to a stop on the road', () => {
  for (const drift of [true, false]) {
    for (const speed of [0, 12, 22, 40]) {
      const pl = planHero({ s0: 100, d0: 2, speed, hw: 7, side: 1, drift, r: 0.5 });
      assert.ok(pl.v0 >= HERO.speed[0] && pl.v0 <= HERO.speed[1], `${speed}: comes in at speed, never a crawl (${pl.v0})`);
      assert.ok(pl.sBrake > pl.s0 && pl.sStop > pl.sBrake, 'at speed a while, then braking to its stop');
      if (drift) assert.ok(pl.yaw >= HERO.yaw[0] && pl.yaw <= HERO.yaw[1] && pl.sFlick < pl.sStop, 'a short drift');
      else assert.ok(pl.yaw === 0 && pl.vF === 0, 'straight in on the brakes');
      for (const d of [pl.d0, pl.dPass, pl.dStop]) assert.ok(Math.abs(d) < 7 - 1.5, `${d} on the road`);
    }
  }
  // round something lying in the road (his wreck)
  const pl = planHero({ s0: 0, d0: 0, speed: 22, hw: 7, side: 1, drift: false, avoid: { d: 0.5 } });
  assert.ok(Math.abs(pl.dPass - 0.5) >= 4.2 - 1e-9 && Math.abs(pl.dStop - 0.5) >= 4.2 - 1e-9, 'the other side of it');
});

test('the finish never drives out over a gap in the road (the Collision): plain, or the hero shot', () => {
  const probe = new Track(TRACKS.find((t) => t.id === 'rift'));
  assert.ok(probe.voids.length, 'the Collision has its gaps');
  const gap = probe.voids[0];
  // (from just short of one: the run in starts past it)
  const s1 = solidFrom(probe, gap.s0 - 12, 60);
  assert.ok(s1 > gap.s1, `past the gap (${s1.toFixed(0)} > ${gap.s1.toFixed(0)})`);
  for (const hero of [false, true]) {
    for (const drift of hero ? [0.1, 0.9] : [0.5]) {
      const { game, p, track, cine } = finishing(0, gap.s0 - 12, 1, 'rift');
      // (held still through the throne's shot, its speed kept: ThroneCine)
      p.heldSpeed = 24;
      p.frozen = true;
      game.boss = null;
      const rnd = Math.random;
      Math.random = () => drift;
      try {
        assert.ok(cine.start({ hero }), 'it takes the auto');
      } finally {
        Math.random = rnd;
      }
      assert.ok(!p.frozen && !p.heldSpeed, 'the held speed used up');
      const pl = cine.plan;
      assert.ok(pl.v0 >= 18, `at speed, not a crawl (${pl.v0})`);
      let t = 0;
      let slow = 1;
      let first = null;
      for (; t < FINISH.most + 1 && !cine.ready; t += 1 / 60) {
        cine.drive((1 / 60) * cine.rate);
        cine.camera(1 / 60);
        slow = Math.min(slow, cine.rate);
        assert.ok(!track.void[p.proj.index], `${hero ? 'hero' : 'plain'}: never over the gap (s ${p.proj.s.toFixed(1)})`);
        assert.ok(Math.abs(p.proj.d) < track.hwAt(p.proj.index) - 0.5, 'on the road');
        assert.ok(Number.isFinite(p.heading) && Number.isFinite(game.camera.position.x), 'no NaN');
        if (!first) first = { cam: game.camera.position.clone(), to: p.pos.clone(), y: track.frameAt(track.wrapS(p.proj.s)).y };
      }
      assert.ok(cine.ready && t < FINISH.most, `stopped and held in ${t.toFixed(1)} s`);
      if (!hero) continue;
      // the hero shot's camera: from the ground far off ...
      assert.ok(first.cam.distanceTo(first.to) > 35, `starts far off (${first.cam.distanceTo(first.to).toFixed(0)} m)`);
      const roadY = (pos) => {
        const pr = { index: 0 };
        track.project(pos.x, pos.z, p.proj.index, pr, p.pos.y);
        return track.frameAt(track.wrapS(pr.s)).y;
      };
      assert.ok(first.cam.y - roadY(first.cam) < 0.4, 'on the ground');
      // ... to a few metres off its nose, a little to one side, up a little
      const cam = game.camera;
      const to = new THREE.Vector3().subVectors(cam.position, p.pos);
      const dist = Math.hypot(to.x, to.z);
      assert.ok(dist > 5 && dist < 9, `close, not a full close up (${dist.toFixed(1)} m)`);
      assert.ok(cam.position.y - p.pos.y > 1, 'up off the ground by the end');
      const off = Math.abs(wrapAngle(Math.atan2(to.x, to.z) - p.heading));
      assert.ok(off > 0.25 && off < 0.95, `its front and a little of its side (${off.toFixed(2)} rad off its nose)`);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      const at = new THREE.Vector3().subVectors(p.pos, cam.position).normalize();
      assert.ok(fwd.dot(at) > 0.97, 'the auto in the middle of the picture');
      assert.ok(slow < 0.7, 'slow motion at its moment');
      cine.end();
      assert.equal(cine.rate, 1);
    }
  }
});
