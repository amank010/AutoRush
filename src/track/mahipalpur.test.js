import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Track } from './Track.js';
import { MAHIPALPUR } from './layouts/mahipalpur.js';
import { Vehicle } from '../vehicles/Vehicle.js';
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
