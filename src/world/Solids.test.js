import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { buildCorridor, openWall } from './corridor.js';
import { Solids } from './solids.js';

/** A track as the world would leave it: flags, corridor walls, an empty Solids. */
function world() {
  const tr = new Track(TRACKS.find((l) => l.id === 'nh48'));
  for (const k of ['elevated', 'sunk', 'divided', 'mouth']) tr[k] = new Uint8Array(tr.N);
  tr.divided.fill(1); // (a two-way road: the median and the far carriageway are in reach)
  tr.exD.fill(0);
  buildCorridor(tr);
  const solids = (tr.solids = new Solids(tr));
  return { tr, solids, cb: new ChunkedBuilder(200) };
}

function auto(tr, s, d, speed) {
  const v = new Vehicle({ track: tr, livery: LIVERIES[0], model: {}, isPlayer: true });
  v.syncModel = () => {};
  v.place(s, 0);
  const fr = tr.frameAt(s);
  v.pos.set(fr.x + fr.rx * d, 0, fr.z + fr.rz * d);
  tr.project(v.pos.x, v.pos.z, -1, v.proj);
  v._settle();
  v.vx = fr.tx * speed;
  v.vz = fr.tz * speed;
  return v;
}

const at = (tr, s, d) => {
  const fr = tr.frameAt(s);
  return [fr.x + fr.rx * d, fr.z + fr.rz * d, fr.heading];
};

test('boxes the builders place beside the road become solid; ones far off do not', () => {
  const { tr, solids, cb } = world();
  solids.beginCapture('metal');
  const [x, z, h] = at(tr, 300, tr.halfWidth + 2);
  cb.get(x, z, 'plain').box(x, 1, z, 0.5, 2, 0.5, h);
  const [fx, fz] = at(tr, 300, -(tr.halfWidth + 40));
  cb.get(fx, fz, 'plain').box(fx, 1, fz, 0.5, 2, 0.5, h);
  // (overhead: a sign gantry's beam is out of an auto's reach)
  cb.get(x, z, 'plain').box(x, 6, z, 4, 0.4, 0.4, h);
  solids.endCapture();
  assert.equal(solids.colliders.length, 1);
  assert.equal(solids.colliders[0].mat, 'metal');
});

test('an auto driving into a solid post stops against it, never through it', () => {
  const { tr, solids } = world();
  const [x, z] = at(tr, 400, tr.halfWidth + 2);
  solids.circle(x, z, 0.3, 0, 3, 'concrete');
  const v = auto(tr, 385, tr.halfWidth + 2, 22);
  v.controls.throttle = 1;
  const h0 = v.heading;
  let gap = Infinity;
  let slowest = Infinity;
  let turned = 0;
  let hitGround = null; // (where it was as it struck the post)
  for (let i = 0; i < 240; i++) {
    v.step(1 / 120);
    for (const ca of [-1, 1]) {
      const cx = v.pos.x + Math.sin(v.heading) * 0.62 * ca;
      const cz = v.pos.z + Math.cos(v.heading) * 0.62 * ca;
      gap = Math.min(gap, Math.hypot(cx - x, cz - z) - 0.74 - 0.3);
    }
    if (v.solidImpact > 0) {
      slowest = Math.min(slowest, v.speedAbs);
      hitGround ??= { ground: v.ground, y: v.pos.y };
    }
    turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(v.heading - h0), Math.cos(v.heading - h0))));
  }
  assert.ok(gap > -0.02, 'never inside it: ' + gap);
  assert.ok(slowest < 8, `stopped by it (down to ${slowest.toFixed(1)} m/s; foot down, it may drive off after)`);
  assert.ok(turned > 0.3, `and knocked round by it, never square (${turned.toFixed(2)} rad; the user, 6 Dec)`);
  assert.ok(v.solidImpact > 15, 'and it was a hard hit');
  assert.equal(v.solidMat, 'concrete');
  assert.equal(hitGround.ground, 'grass', 'up on the median');
  assert.ok(Math.abs(hitGround.y - 0.26) < 0.01);
});

test('a breakable holds against a nudge and folds away under a real hit, costing speed', () => {
  const { tr, solids, cb } = world();
  solids.beginCapture();
  const [x, z, h] = at(tr, 500, tr.halfWidth + 1.5);
  solids.begin({ kind: 'lamp', mat: 'metal', strength: 6.5, mass: 0.3, x, y: 0.22, z, ry: h, colors: [] });
  cb.get(x, z, 'plain').box(x, 4.7, z, 0.26, 9, 0.26, h);
  const br = solids.end();
  solids.endCapture();
  assert.ok(br && br.shapes.length === 1 && br.ranges.length === 1);
  cb.build(new THREE.Group(), { plain: new THREE.MeshBasicMaterial() });
  const pos = br.ranges[0].b.mesh.geometry.attributes.position;
  const before = Array.from(pos.array.slice(br.ranges[0].v0 * 3, br.ranges[0].v1 * 3));

  // a nudge: it stands
  const slow = auto(tr, 494.5, tr.halfWidth + 1.5, 3);
  for (let i = 0; i < 120; i++) slow.step(1 / 120);
  assert.equal(br.broken, false);
  assert.equal(solids.drain().length, 0);

  // flat out: it goes down, the auto ploughs on, slower
  const fast = auto(tr, 488, tr.halfWidth + 1.5, 25);
  let v0 = 0;
  for (let i = 0; i < 90 && !br.broken; i++) {
    v0 = fast.speedAbs;
    fast.step(1 / 120);
  }
  assert.equal(br.broken, true);
  assert.ok(fast.speedAbs < v0 - 4 && fast.speedAbs > v0 * 0.55, `slowed by its weight: ${v0} -> ${fast.speedAbs}`);
  const ev = solids.drain();
  assert.equal(ev.length, 1);
  assert.equal(ev[0].type, 'break');
  assert.equal(ev[0].br, br);
  // its triangles folded away in the merged mesh, and back for a new race
  const a = pos.array;
  const k = br.ranges[0].v0 * 3;
  assert.ok(a[k] === a[k + 3] && a[k + 1] === a[k + 4]);
  solids.reset();
  assert.equal(br.broken, false);
  assert.deepEqual(Array.from(a.slice(k, br.ranges[0].v1 * 3)), before);
});

test('autos this browser does not drive knock props down too, without being pushed', () => {
  const { tr, solids, cb } = world();
  solids.beginCapture();
  const [x, z, h] = at(tr, 600, tr.halfWidth + 1.5);
  solids.begin({ kind: 'bin', mat: 'plastic', strength: 2.2, mass: 0.07, x, y: 0.22, z, ry: h, colors: [] });
  cb.get(x, z, 'plain').box(x, 0.7, z, 1.2, 1, 0.5, h);
  const br = solids.end();
  solids.endCapture();
  const v = auto(tr, 600, tr.halfWidth + 1.5, 18);
  v.remote = true;
  const pos = v.pos.clone();
  solids.touch(v, 18);
  assert.equal(br.broken, true);
  assert.deepEqual(v.pos, pos);
});

test('nose first into something solid, flat out, the auto goes over; a glancing hit or a breakable never', () => {
  const { tr, solids, cb } = world();
  const [x, z] = at(tr, 400, tr.halfWidth + 2);
  solids.circle(x, z, 0.3, 0, 3, 'concrete');
  const head = auto(tr, 390, tr.halfWidth + 2, 26);
  let slam = 0;
  for (let i = 0; i < 120 && !slam; i++) {
    head.step(1 / 120);
    slam = head.slam;
  }
  assert.ok(slam >= 20, 'it slammed into it: ' + slam);
  assert.ok(head.slamN.x * Math.sin(head.heading) + head.slamN.y * Math.cos(head.heading) < -0.7, 'the face it hit looks back at it');
  // a glancing blow at the same speed
  const [x2, z2] = at(tr, 700, tr.halfWidth + 2);
  solids.circle(x2, z2, 0.3, 0, 3, 'concrete');
  const glance = auto(tr, 690, tr.halfWidth + 2 + 1.1, 26);
  for (let i = 0; i < 120; i++) glance.step(1 / 120);
  assert.equal(glance.slam, 0);
  // a lamp post just gives way
  solids.beginCapture();
  const [x3, z3, h3] = at(tr, 1000, tr.halfWidth + 2);
  solids.begin({ kind: 'lamp', mat: 'metal', strength: 6.5, mass: 0.3, x: x3, y: 0.22, z: z3, ry: h3, colors: [] });
  cb.get(x3, z3, 'plain').box(x3, 4.7, z3, 0.26, 9, 0.26, h3);
  const br = solids.end();
  solids.endCapture();
  const lamp = auto(tr, 990, tr.halfWidth + 2, 26);
  for (let i = 0; i < 120; i++) lamp.step(1 / 120);
  assert.equal(br.broken, true);
  assert.equal(lamp.slam, 0);
});

test('trees keep clear of poles: what stands tall and thin is noted, a wall or a low box is not', () => {
  const { solids, cb } = world();
  solids.beginCapture('pole');
  cb.get(40, 40, 'plain').box(40, 3.8, 40, 0.45, 7.6, 0.45, 0); // a gantry's leg
  cb.get(80, 40, 'plain').box(80, 0.5, 40, 0.8, 1, 0.8, 0); // a low block
  cb.get(120, 40, 'plain').box(120, 5, 40, 30, 10, 12, 0); // a building
  solids.endCapture();
  assert.ok(solids.poleNear(41, 40, 2.5), 'inside a crown 2.5 m across');
  assert.ok(!solids.poleNear(44, 40, 2.5), 'clear of it');
  assert.ok(!solids.poleNear(80, 40, 2.5));
  assert.ok(!solids.poleNear(120, 40, 2.5));
  // something noted by hand (a gantry's beam, a built-quietly prop), across the grid's cells
  solids.pole(160, 160, 1);
  assert.ok(solids.poleNear(157.5, 160, 2));
});

test('what stands beside the road can be named, for the sound of a scrape along the kerb', () => {
  const { tr, solids } = world();
  const [x, z] = at(tr, 300, tr.halfWidth + 2);
  solids.box(x, z, 1.25, 0.08, 0, 0, 1.3, 'barricade');
  assert.equal(solids.matNear(x + 1, z, 1.4), 'barricade');
  assert.equal(solids.matNear(x + 30, z, 1.4), null);
});

test('on a shortcut\'s verge what stands there is solid (the auto can reach it), far off it is not', () => {
  const tr = new Track(TRACKS.find((l) => l.id === 'mahipalpur'));
  for (const k of ['elevated', 'sunk', 'divided', 'mouth']) tr[k] = new Uint8Array(tr.N);
  buildCorridor(tr);
  const solids = new Solids(tr);
  const sc = tr.shortcuts[0];
  const mid = Math.round(sc.N / 2);
  const P = (d) => [sc.x[mid] - sc.tz[mid] * d, sc.z[mid] + sc.tx[mid] * d];
  const [px, pz] = P(sc.halfWidth + 0.85); // (a gali's electric pole)
  assert.ok(solids.offer(px, pz, 0.12, 0.12, 0, 0, 8, true, 'pole'), 'a pole on the paving');
  const [fx, fz] = P(sc.halfWidth + 30);
  assert.equal(solids.offer(fx, fz, 0.12, 0.12, 0, 0, 8, true, 'pole'), null, 'nothing out behind the houses');
  assert.equal(solids.offer(px, pz, 0.12, 0.12, 0, 5, 8, false, 'concrete'), null, 'nor over an auto\'s roof');
  assert.equal(tr.laneGround(px, pz) > 0.1, true, 'the paving under it');
  assert.equal(tr.laneGround(fx, fz), null);
});

/** An auto on `tr` near its left edge, `deg` degrees into it at `speed` m/s, foot down, wheel straight. */
function into(tr, deg, speed, s = 600, d = -(tr.halfWidth - 1.6)) {
  const v = auto(tr, s, d, 0);
  const fr = tr.frameAt(s);
  const a = (deg * Math.PI) / 180;
  const dx = fr.tx * Math.cos(a) - fr.rx * Math.sin(a);
  const dz = fr.tz * Math.cos(a) - fr.rz * Math.sin(a);
  v.heading = Math.atan2(dx, dz);
  v.vx = dx * speed;
  v.vz = dz * speed;
  v.speed = speed;
  v.controls.throttle = 1;
  return v;
}

/** The middle of the straightest stretch of `tr` (a straight box laid along a bend cuts into the road at its ends). */
function straightest(tr, half = 60) {
  let best = 0;
  let bestK = Infinity;
  for (let s = 100; s < tr.length - 200; s += 5) {
    let k = 0;
    for (let q = -half; q <= half; q += 2) k = Math.max(k, Math.abs(tr.curv[tr.indexAt(s + q)]));
    if (k < bestK) [best, bestK] = [s, k];
  }
  return best;
}

/** Steps v with the solids for `secs`: the most it was slewed at, its grip lost, the hardest it met anything. */
function hit(w, v, secs = 0.5) {
  const out = { kick: 0, upset: 0, met: 0 };
  for (let i = 0; i < secs * 120; i++) {
    v.step(1 / 120);
    out.kick = Math.max(out.kick, Math.abs(v.yawKick));
    out.upset = Math.max(out.upset, v.upset);
    out.met = Math.max(out.met, v.wallImpact, v.solidImpact);
    v.solidImpact = 0;
  }
  return out;
}

test('off a wall the auto slides along it and drives on, however hard it went in: no spin, no grip lost; a post or a kiosk still slews it (players\' emails, 10 and 15 Dec)', async () => {
  const { hitShare } = await import('../vehicles/Vehicle.js');
  // the gate for posts, small things and other autos: small or glancing gets none of the knock, hard and square all of it
  assert.equal(hitShare(4, 25), 0, 'a scrape');
  assert.equal(hitShare(25 * Math.sin(0.26), 25), 0, 'flat out, 15° into it');
  assert.equal(hitShare(15, 18), 1, 'hard, near square');
  assert.ok(hitShare(9, 15) > 0 && hitShare(9, 15) < hitShare(11, 15), 'in between, more for harder');

  // the road's wall: brushed on a turn (10°, 15° at 90 km/h), and hit (30° at 100, 50° at 110: these
  // slewed it ~70° and took half its grip for a second before 21 Dec)
  const w = world();
  const { tr } = w;
  for (const [deg, kmh] of [[10, 90], [15, 90], [30, 100], [50, 110]]) {
    const v = into(tr, deg, kmh / 3.6);
    const h = hit(w, v);
    assert.ok(h.met > 1, `${deg}°: it met the wall (${h.met.toFixed(1)} m/s into it)`);
    assert.equal(h.kick, 0, `${deg}° at ${kmh} km/h: no spin`);
    assert.equal(h.upset, 0, `${deg}° at ${kmh} km/h: grip all there`);
    if (deg <= 15) {
      const fr = tr.frameAt(v.proj.s);
      const off = Math.abs(Math.atan2(Math.sin(v.heading - fr.heading), Math.cos(v.heading - fr.heading)));
      assert.ok(off < 0.2, `${deg}°: turned along it, not off it (${((off * 180) / Math.PI).toFixed(1)}° off)`);
      assert.ok(v.speedAbs > 18, `${deg}°: and still going (${v.speedAbs.toFixed(1)} m/s)`);
    }
    // steer away: it turns away at once (off a hard hit, still nosed in, within a second: it turns
    // ~50° a second at the speed it's left with, all its grip there)
    const d0 = v.proj.d;
    v.controls.steer = d0 < 0 ? 1 : -1;
    for (let i = 0; i < (deg <= 15 ? 48 : 120); i++) v.step(1 / 120);
    v.controls.steer = 0;
    for (let i = 0; i < 24; i++) v.step(1 / 120);
    assert.ok(Math.abs(v.proj.d) < Math.abs(d0) - 0.5, `${deg}° at ${kmh} km/h: steered off the wall (${d0.toFixed(2)} → ${v.proj.d.toFixed(2)} m)`);
  }

  // a solid's long face along the road (a building's front, a wall's box), at the road's edge on a
  // straight: brushed at 12° and hit at 40°, as off the road's wall: no spin, and it drives on
  // (a scrub each frame it touched once ground an auto pressed along one nearly to a stop)
  for (const [deg, kmh] of [[12, 90], [40, 100]]) {
    const f = world();
    const s = straightest(f.tr);
    const [x, z, h] = at(f.tr, s, -(f.tr.halfWidth - 0.3));
    f.solids.box(x, z, 0.2, 30, h, 0, 2, 'concrete');
    const v = into(f.tr, deg, kmh / 3.6, s - 12 - 3.2 / Math.tan((deg * Math.PI) / 180), -(f.tr.halfWidth - 3.5));
    const r = hit(f, v, 1);
    assert.ok(r.met > 2, `${deg}°: it met the face (${r.met.toFixed(1)} m/s)`);
    assert.equal(r.kick, 0, `${deg}°: no spin off a wall's face`);
    assert.equal(r.upset, 0, `${deg}°: grip all there`);
    assert.ok(v.speedAbs > (kmh / 3.6) * 0.45, `${deg}°: still going a second on (${(v.speedAbs * 3.6).toFixed(0)} of ${kmh} km/h)`);
  }

  // a post, and a kiosk a metre across, struck off-centre at 70 km/h: still a crash that slews it round (the user, 6 Dec)
  for (const kind of ['post', 'kiosk']) {
    const k = world();
    const [x, z, h] = at(k.tr, 400, 0.5);
    if (kind === 'post') k.solids.circle(x, z, 0.3, 0, 3, 'concrete');
    else k.solids.box(x, z, 0.5, 0.5, h, 0, 2, 'concrete');
    const r = hit(k, into(k.tr, 0, 70 / 3.6, 385, 0), 1);
    assert.ok(r.kick > 1, `a ${kind} slews it (${r.kick.toFixed(2)} rad/s)`);
    assert.ok(r.upset > 0.3, `and its tyres break loose (${r.upset.toFixed(2)})`);
  }
});

test('a near miss counts only what stands inside the drivable width, never the posts along the edge (the user, 11 Dec)', () => {
  const { tr, solids } = world();
  const s = 500;
  const i = Math.round(s / tr.ds) % tr.N;
  const wall = openWall(tr, i, 1);
  // a post on the edge's own line, and a pillar out in the road
  const [ex, ez] = at(tr, s, wall);
  const edge = solids.circle(ex, ez, 0.25, 0, 3, 'metal');
  const [px, pz] = at(tr, s + 40, 2);
  const pillar = solids.circle(px, pz, 0.6, 0, 6, 'concrete');
  assert.equal(solids._atEdge(edge), true);
  assert.equal(solids._atEdge(pillar), false);
  // an auto riding along just inside the edge: close to the post, but no near miss off it
  const v = auto(tr, s, wall - 1.4, 30);
  assert.ok(solids.near(v, 1) > 0, 'the post is within a metre');
  assert.equal(solids.near(v, 1, true), 0, 'the edge is not counted');
  // beside the pillar it counts
  const w = auto(tr, s + 40, 2 - 0.6 - 0.74 - 0.5, 30);
  assert.ok(solids.near(w, 1, true) > 0);
});
