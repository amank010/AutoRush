import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from './Track.js';
import { MAHIPALPUR } from './layouts/mahipalpur.js';
import { Vehicle, PHYS } from '../vehicles/Vehicle.js';
import { GALI } from './Shortcut.js';
import { buildRoad } from './roadMesh.js';

function player(track) {
  const v = new Vehicle({
    track, model: {}, isPlayer: true,
    livery: { stats: { topSpeed: 1, accel: 1, handling: 1 } },
  });
  // Exercise real projection, shortcut transitions and physics progress;
  // omit only the visual model while following a deterministic route.
  v.syncModel = () => {};
  v.place(-25.5, 2.7); // the player's normal sixth-place grid slot
  return v;
}

function visit(v, x, y, z) {
  v.pos.set(x, y, z);
  v.vx = v.vz = 0;
  v.step(1 / 120);
}

function road(v, from, to, check = () => {}) {
  const sample = (s) => {
    const f = v.track.frameAt(s);
    visit(v, f.x, f.y, f.z);
    check();
  };
  for (let s = from; s < to; s += 1) sample(s);
  sample(to);
}

test('Mahipalpur shortcut rejoins before the finish, with room for the grid', () => {
  const track = new Track(MAHIPALPUR);
  const sc = track.shortcuts[0];
  const approach = track.length - sc.sOut;
  assert.ok(approach > 50 && approach < 75, `finish is ${approach} m after the rejoin`);
  assert.ok(sc.sIn < sc.sOut, 'the finish seam must not lie inside the shortcut');
  // Both the 8-auto solo grid and the longer online grid remain after the exit.
  assert.ok(approach > 6 + 3 * 8 + 2.5);
});

test('shortcut never completes a lap until the auto crosses the main-road finish', () => {
  const track = new Track(MAHIPALPUR);
  const v = player(track);
  const sc = track.shortcuts[0];
  road(v, -25, 0.25);
  assert.ok(v.progress < 1, 'leaving the grid must not complete a lap');

  // Repeat to catch premature finishes on later laps as well as a one-lap race.
  for (let lap = 1; lap <= 3; lap++) {
    const unfinished = () => assert.ok(v.progress < lap * track.length, `lap ${lap} finished before the line`);
    road(v, 0.25, sc.sIn, unfinished);
    let entered = false;
    for (let i = 0; i < sc.N; i++) {
      visit(v, sc.x[i], 0, sc.z[i]);
      entered ||= v.sc === sc;
      unfinished();
    }
    assert.ok(entered, 'the test must actually drive through the shortcut');
    assert.equal(v.sc, null, 'the auto must rejoin the main road');
    road(v, sc.sOut, track.length - 0.25, unfinished);
    road(v, track.length - 0.25, track.length + 0.25);
    assert.ok(v.progress >= lap * track.length, `lap ${lap} must finish at the line`);
    assert.ok(v.progress < lap * track.length + 1);
  }
});

test('regular road route still completes one lap at each finish crossing', () => {
  const track = new Track(MAHIPALPUR);
  const v = player(track);
  road(v, -25, 0.25);
  for (let lap = 1; lap <= 3; lap++) {
    road(v, 0.25, track.length - 0.25, () => assert.ok(v.progress < lap * track.length));
    road(v, track.length - 0.25, track.length + 0.25);
    assert.ok(v.progress >= lap * track.length);
    assert.ok(v.progress < lap * track.length + 1);
    assert.equal(v.sc, null);
  }
});

test('visible checker strip is placed at the same finish crossing', () => {
  const track = new Track(MAHIPALPUR);
  const material = new THREE.MeshBasicMaterial();
  const mats = Object.fromEntries(['road', 'roadOld', 'curb', 'paver', 'grass', 'plain', 'checker', 'emissiveVC', 'stud'].map((key) => [key, material]));
  const roadMesh = buildRoad(track, mats);
  const checkers = [];
  roadMesh.traverse((mesh) => { if (mesh.isMesh && mesh.name === 'checker') checkers.push(mesh); });
  assert.ok(checkers.length > 0);
  roadMesh.updateMatrixWorld(true);
  for (const mesh of checkers) {
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const projected = track.project(p.x, p.z, -1, {}, p.y);
      assert.ok(Math.abs(track.deltaS(0, projected.s)) < 3.1, 'checker strip must cover the finish seam');
    }
  }
  roadMesh.traverse((mesh) => mesh.geometry?.dispose());
  material.dispose();
});

test('the gali\'s verge opens up past its ends, never in a step, and is lower than a footpath', () => {
  const track = new Track(MAHIPALPUR);
  const sc = track.shortcuts[0];
  const hw = sc.halfWidth;
  const mid = Math.round(sc.N / 2);
  assert.equal(sc.wallAt(mid, 1), hw, 'only the asphalt until the world fits the verge');
  sc.fitVerge(() => hw + 10); // (clear of the race road all along)
  for (const side of [-1, 1]) {
    assert.ok(Math.abs(sc.wallAt(mid, side) - (hw + GALI.front)) < 1e-4, 'out to the house fronts in the middle');
    assert.ok(Math.abs(sc.wallAt(Math.floor(sc.uIn / sc.ds), side) - hw) < 1e-4, 'only the asphalt where it crosses the race road\'s kerb');
    assert.ok(Math.abs(sc.wallAt(Math.ceil(sc.uOut / sc.ds), side) - hw) < 1e-4);
    for (let k = 1; k < sc.N; k++) assert.ok(Math.abs(sc.wallAt(k, side) - sc.wallAt(k - 1, side)) <= 0.5 * sc.ds + 1e-4, `a step in the verge at ${k}`);
  }
  // cut back where the race road's kerb is near
  sc.fitVerge((k) => (k === mid ? hw + 0.5 : hw + 10));
  assert.ok(Math.abs(sc.wallAt(mid, 1) - (hw + 0.5)) < 1e-4);
  assert.equal(sc.groundAt(0), 0);
  assert.equal(sc.groundAt(-(hw + 0.2)), GALI.drainY);
  assert.equal(sc.groundAt(hw + 1.2), GALI.paveY);
  assert.ok(GALI.paveY < 0.22, 'lower than the race road\'s footpath');
});

test('in the gali an auto rides up onto the paving as far as the house fronts, no further', () => {
  const track = new Track(MAHIPALPUR);
  const sc = track.shortcuts[0];
  const hw = sc.halfWidth;
  sc.fitVerge(() => hw + sc.verge);
  const v = player(track);
  const mid = Math.round(sc.N / 2);
  for (let i = 0; i <= mid; i++) visit(v, sc.x[i], 0, sc.z[i]);
  assert.equal(v.sc, sc, 'on the lane');
  for (const side of [-1, 1]) {
    const out = side * (hw + 5);
    visit(v, sc.x[mid] - sc.tz[mid] * out, 0, sc.z[mid] + sc.tx[mid] * out);
    const p = sc.project(v.pos.x, v.pos.z, {}, mid);
    assert.equal(v.sc, sc, 'still on the lane');
    assert.ok(Math.abs(p.d - side * (hw + GALI.front - PHYS.halfWidth)) < 0.05, `stopped at the house fronts, not ${p.d.toFixed(2)}`);
    assert.equal(v.pos.y, GALI.paveY, 'up on the paving');
    visit(v, sc.x[mid], 0, sc.z[mid]);
    assert.equal(v.pos.y, 0, 'back down on the asphalt');
  }
});
