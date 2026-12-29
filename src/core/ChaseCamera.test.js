import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ChaseCamera, follow } from './ChaseCamera.js';

const onScreen = (w, h) => {
  const c = new ChaseCamera({});
  c.setScreen(w, h);
  return c;
};
// how big a metre comes out, one metre from the lens
const pxPerMetre = (w, h, fov) => {
  const c = onScreen(w, h);
  return h / (2 * Math.tan((c.screenFov(fov) * Math.PI) / 360));
};

test('a laptop keeps its framing', () => {
  const c = onScreen(1280, 720);
  assert.equal(c.pull, 1);
  assert.equal(c.tilt, 0);
  assert.ok(Math.abs(c.screenFov(62) - 62) < 1e-9);
});

test('tablets are not phones: same distance, and no zoom either way up beyond what the aspect asks', () => {
  assert.equal(onScreen(820, 1180).pull, 1);
  assert.equal(onScreen(1180, 820).pull, 1);
  assert.ok(Math.abs(onScreen(1180, 820).screenFov(62) - 62) < 1e-9);
});

test('a portrait phone opens up, but not so far that the auto shrinks: it still has the kick of speed and nitro', () => {
  const c = onScreen(360, 800);
  assert.ok(c.pull < 1);
  const rest = c.screenFov(62);
  const fast = c.screenFov(68);
  const boost = c.screenFov(76);
  assert.ok(rest > 62 && rest < fast && fast < boost);
  assert.ok(boost < 96, `${boost} past where it warps`);
  assert.ok(c.tilt > 0, 'aimed lower, to lift the auto clear of the thumb buttons');
  // the same on a tall phone and a short one: the cap decides, not the shape
  assert.ok(Math.abs(onScreen(412, 915).screenFov(62) - rest) < 1e-9);
});

test('a landscape phone zooms in a little, and shows the auto bigger than it would at a laptop framing', () => {
  const c = onScreen(844, 390);
  assert.ok(c.pull < 1);
  assert.equal(c.tilt, 0);
  assert.ok(c.screenFov(62) < 62);
  assert.ok(pxPerMetre(844, 390, 62) > 390 / (2 * Math.tan((62 * Math.PI) / 360)));
});

test('every phone shape, either way up, gets a field of view that makes sense', () => {
  for (const [w, h] of [[320, 568], [360, 640], [390, 844], [430, 932], [568, 320], [640, 360], [844, 390], [932, 430]]) {
    const c = onScreen(w, h);
    const f = c.screenFov(62);
    assert.ok(Number.isFinite(f) && f > 40 && f < 90, `${w}x${h}: ${f}`);
  }
});

// ---- jumps: an auto driving along +z at 30 m/s (as much of one as the camera reads)
const driving = () => ({ renderPos: new THREE.Vector3(), renderHeading: 0, drift: 0, speed: 30, air: false, crash: null, steerSmooth: 0 });
const chase = (v) => {
  const c = new ChaseCamera(new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 1000));
  c.snap(v);
  return c;
};
/** Frames at 60 fps; fly(v, t) moves the auto. Returns the camera's height above the auto, frame by frame. */
function film(c, v, frames, fly = () => {}) {
  const ys = [];
  for (let i = 0; i < frames; i++) {
    v.renderPos.z += 0.5;
    fly(v, i / 60);
    c.update(1 / 60, v, 1, false);
    ys.push(c.camera.position.y - v.renderPos.y);
  }
  return ys;
}

test('coming down off a jump, the camera drops with the auto, nods and rocks, and springs back', () => {
  const lows = [1.5, 4, 11.6, 20].map((imp) => {
    const v = driving();
    const c = chase(v);
    c.land(imp);
    let low = 0;
    let rock = 0;
    film(c, v, 12, () => {
      low = Math.min(low, c.dip);
      rock = Math.max(rock, Math.abs(c.rock));
    });
    assert.ok(rock > 0.003, `${imp} m/s: it rocks`);
    film(c, v, 120);
    assert.ok(Math.abs(c.dip) < 0.002 && Math.abs(c.rock) < 0.002, `${imp} m/s: back up`);
    return low;
  });
  assert.ok(lows[0] < -0.04, `a hop: ${lows[0]}`);
  assert.ok(lows[0] > lows[1] && lows[1] > lows[2], 'harder, deeper');
  assert.ok(lows[3] > -0.32 && Math.abs(lows[3] - lows[2]) < 0.03, `however hard, never more than a hand: ${lows[3]}`);
});

test('in the air the camera height lags the auto (it rises off the crest, drops away under it), and catches up after', () => {
  const v = driving();
  const c = chase(v);
  const rest = film(c, v, 30).at(-1);
  // up 2 m and back down over a second
  v.air = true;
  const ys = film(c, v, 60, (v, t) => (v.renderPos.y = 2 * Math.sin(Math.PI * t)));
  assert.ok(Math.min(...ys.slice(0, 30)) < rest - 0.3, 'rising, the auto climbs up the picture');
  assert.ok(Math.max(...ys.slice(30)) > rest + 0.3, 'falling, it drops away under the camera');
  assert.ok(Math.max(...ys) <= rest + 1.45 && Math.min(...ys) >= rest - 0.85, 'never far off');
  v.air = false;
  v.renderPos.y = 0;
  const after = film(c, v, 90);
  assert.ok(Math.abs(after.at(-1) - rest) < 0.02, 'back where it rides');
  // on the ground nothing of that (up a ramp it keeps its usual place behind), and a
  // camera on the roof never lags at all
  const w = driving();
  const g = chase(w);
  const flat = film(g, w, 30).at(-1);
  const ramp = film(g, w, 60, (w, t) => (w.renderPos.y = t));
  assert.equal(g.airK, 0);
  assert.ok(Math.abs(ramp.at(-1) - flat) < 0.2, `up a ramp: ${ramp.at(-1)} vs ${flat}`);
  const r = driving();
  const roof = chase(r);
  roof.setMode(3);
  r.air = true;
  film(roof, r, 20, (r, t) => (r.renderPos.y = 3 * t));
  assert.equal(roof.airK, 0);
});

test('a new race starts with the camera still, whatever the last landing left it doing', () => {
  const v = driving();
  const c = chase(v);
  c.land(9);
  v.air = true;
  film(c, v, 5);
  c.snap(v);
  assert.equal(c.dip, 0);
  assert.equal(c.dipV, 0);
  assert.equal(c.rock, 0);
  assert.equal(c.airK, 0);
});

test('flat out and on nitro the view is steady (no buzz); a knock shakes it, and a crowd of knocks no more than the hardest', () => {
  // flat out on nitro, nothing hit: frame to frame the camera moves only as the auto does
  // (the wobble runs on the wall clock: a fake one, a frame a step)
  const now = performance.now;
  let clock = 0;
  performance.now = () => clock;
  const v = driving();
  const c = chase(v);
  let pos = null;
  let worst = 0;
  for (let i = 0; i < 240; i++) {
    clock += 1000 / 60;
    v.renderPos.z += 0.75;
    c.update(1 / 60, v, 1.45, true);
    const p = c.camera.position.clone().sub(v.renderPos);
    if (pos && i > 120) worst = Math.max(worst, p.distanceTo(pos));
    pos = p;
  }
  assert.ok(worst < 1e-4, `the view keeps still against the auto at top speed: ${worst}`);
  performance.now = now;
  // boxed in: five police shoves at once shake it no more than the hardest of them, and a little
  const one = chase(driving());
  one.addShake(0.6);
  const five = chase(driving());
  for (const k of [0.6, 0.5, 0.6, 0.4, 0.55]) five.addShake(k);
  assert.ok(five.shake <= 0.6 * 1.6 && five.shake < 1, `piled up: ${five.shake}`);
  assert.ok(five.shake >= one.shake);
  // a shove every frame for a second (wedged between jeeps) never builds past the top
  const wedged = chase(driving());
  for (let i = 0; i < 60; i++) {
    wedged.addShake(0.45);
    wedged.update(1 / 60, driving(), 0.1, false);
  }
  assert.ok(wedged.shake <= 1, `wedged: ${wedged.shake}`);
  // and how far the camera moves for the biggest knock: a fifth of a metre at most
  const big = chase(driving());
  big.addShake(5);
  assert.ok(big.shake ** 2 * 0.2 <= 0.2 + 1e-9);
});

test('a hit wiggles the view a little (the user, 6 Dec), and it rings out in well under half a second', () => {
  const v = driving();
  const c = chase(v);
  film(c, v, 10);
  c.wiggle(1, 1);
  let most = 0;
  let roll = 0;
  film(c, v, 12, () => {
    most = Math.max(most, ...c.wig.map(Math.abs));
    roll = Math.min(roll, c.wig[2]);
  });
  assert.ok(most > 0.008, `felt: ${(most * 57.3).toFixed(2)}°`);
  assert.ok(most < 0.035, `but little: ${(most * 57.3).toFixed(2)}°`);
  assert.ok(roll < 0, 'struck on the right, the view leans away from it');
  film(c, v, 24);
  assert.ok(Math.max(...c.wig.map(Math.abs)) < 0.002, 'gone by 0.6 s');
  // a pile of them at once never builds past its cap
  for (let i = 0; i < 20; i++) c.wiggle(1);
  assert.ok(c.wigV.every((w) => Math.abs(w) <= 1.4 + 1e-9));
  // nothing of it on a new race
  c.snap(v);
  assert.deepEqual(c.wig, [0, 0, 0]);
});

test('nitro’s hit punches the view out wide and lets it back in, with a nod', () => {
  const v = driving();
  const c = chase(v);
  film(c, v, 240); // (settled at its speed's view first)
  const rest = c.camera.fov;
  c.hitSurge(1);
  let widest = 0;
  film(c, v, 20, () => (widest = Math.max(widest, c.camera.fov - rest)));
  assert.ok(widest > 4 && widest < 12, `punched out ${widest.toFixed(1)}°`);
  film(c, v, 150);
  assert.ok(Math.abs(c.camera.fov - rest) < 0.3, 'back in after a couple of seconds');
});

test('knocked round and sliding on sideways, the camera keeps to the way the auto is going (the drift clip)', () => {
  // an auto going along +z at 25 m/s with its nose slewed 80° round
  const slid = () => ({ ...driving(), vx: 0, vz: 25, renderHeading: 1.4, driftAmt: 0 });
  const v = slid();
  const c = chase(v);
  c.snap({ ...v, renderHeading: 0 });
  film(c, v, 40, (v) => (v.vz = 25));
  assert.ok(c.slideK > 0.8, `following the slide (${c.slideK.toFixed(2)})`);
  assert.ok(Math.abs(c.yaw) < 0.5, `still looking down the road it slides along (yaw ${c.yaw.toFixed(2)})`);
  // the same auto driving straight with its nose that way: the camera goes round behind it
  const w = { ...driving(), vx: Math.sin(1.4) * 25, vz: Math.cos(1.4) * 25, renderHeading: 1.4 };
  const d = chase(w);
  d.snap({ ...w, renderHeading: 0 });
  film(d, w, 60);
  assert.equal(d.slideK, 0);
  assert.ok(Math.abs(d.yaw - 1.4) < 0.1, 'behind it');
  // a held drift has its own: not this
  const h = { ...slid(), driftAmt: 1 };
  const e = chase(h);
  film(e, h, 30);
  assert.equal(e.slideK, 0);
  // reversing (nose one way, going the other, slowly): the camera stays behind the nose
  const r = { ...driving(), vx: 0, vz: -8, renderHeading: 0 };
  const g = chase(r);
  film(g, r, 40, (r) => (r.renderPos.z -= 1));
  assert.equal(g.slideK, 0);
  assert.ok(Math.abs(g.yaw) < 0.05);
  // no velocity known (a test's dummy, a friend's auto between poses): as it always was
  const n = driving();
  const f = chase(n);
  film(f, n, 10);
  assert.equal(f.slideK, 0);
});

test('following: the same place however the time is cut into frames', () => {
  const T = (t) => 30 * t;
  const go = (cuts) => {
    let x = 0, t = 0;
    for (const dt of cuts) {
      x = follow(x, T(t), T(t + dt), 9, dt);
      t += dt;
    }
    return x;
  };
  const fine = go(Array(1200).fill(1 / 1200));
  for (const cuts of [[1], Array(60).fill(1 / 60), [0.1, 0.02, 0.38, 0.5]]) assert.ok(Math.abs(go(cuts) - fine) < 1e-9);
  assert.equal(follow(3, 0, 9, 9, 0), 3, 'no time, no move');
});

test('frames missed here and there on a 120 Hz screen: the auto keeps its place in the picture (the user, 29 Dec: "auto is shaking a little bit")', () => {
  // the auto's size on the screen, by how far it is; at 40 m/s, turning a little
  const film = (pattern) => {
    const v = driving();
    v.vz = 40;
    v.speed = 40;
    const c = chase(v), d = [];
    let t = 0;
    for (let i = 0; i < 600; i++) {
      const dt = pattern[i % pattern.length];
      t += dt;
      v.renderPos.z = 40 * t;
      c.update(dt, v, 1, false);
      if (i > 300) d.push(c.camera.position.distanceTo(v.renderPos));
    }
    return Math.max(...d) - Math.min(...d);
  };
  assert.ok(film([1 / 120]) < 1e-3);
  assert.ok(film([1 / 120, 1 / 120, 2 / 120, 1 / 120, 2 / 120]) < 2e-3, 'no nearer or further with a longer frame (it was 12 cm)');
});
