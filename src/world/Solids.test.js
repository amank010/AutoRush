import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { LIVERIES } from '../vehicles/liveries.js';
import { buildCorridor } from './corridor.js';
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
