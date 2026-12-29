import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Charms, swing } from './Charm.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hung = (at) => ({ p1: V(at.x, at.y - 0.1, at.z - 0.022), o1: V(at.x, at.y - 0.1, at.z - 0.022), p2: V(at.x, at.y - 0.27, at.z - 0.022), o2: V(at.x, at.y - 0.27, at.z - 0.022) });
const BACK = V(0, 0, -1);

/** Drive the nail along +z by `speed(t)` for `secs`, and say how far behind it the lemon is, frame by frame. */
function drive(speed, secs, side = () => 0) {
  const at = V(0, 0.7, 0), c = hung(at), out = [], h = 1 / 120;
  for (let t = 0; t < secs; t += h) {
    const vel = V(side(t), 0, speed(t));
    at.addScaledVector(vel, h);
    swing(c, at, vel, BACK, h);
    out.push({ t, back: at.z - c.p2.z, x: c.p2.x - at.x, y: at.y - c.p2.y, l1: c.p1.distanceTo(at), l2: c.p2.distanceTo(c.p1) });
  }
  return out;
}

test('it hangs straight on an auto standing still, and trails behind one at speed', () => {
  const still = drive(() => 0, 2).at(-1), fast = drive(() => 35, 3).at(-1);
  assert.ok(still.back < 0.04 && still.y > 0.26, `still: ${still.back.toFixed(3)} m out, ${still.y.toFixed(3)} m down`);
  assert.ok(fast.back > 0.12 && fast.back < 0.26, `at speed: ${fast.back.toFixed(3)} m out`);
});

test('the thread keeps its length and never goes into the bodywork, whatever the auto does', () => {
  // (flat out, then the brakes on hard, weaving)
  const run = drive((t) => (t < 1.5 ? 30 * t : Math.max(0, 45 - 60 * (t - 1.5))), 3, (t) => 6 * Math.sin(t * 5));
  for (const f of run) {
    assert.ok(f.back > 0.012, `${f.back.toFixed(3)} m off the panel at ${f.t.toFixed(2)} s`);
    assert.ok(Math.abs(f.l1 - 0.1) < 0.03 && Math.abs(f.l2 - 0.17) < 0.03, `lengths ${f.l1.toFixed(3)}, ${f.l2.toFixed(3)} at ${f.t.toFixed(2)} s`);
  }
  assert.ok(Math.max(...run.map((f) => Math.abs(f.x))) > 0.03, 'it swings from side to side');
});

test('only Indian autos near the camera have one; one that jumps somewhere else hangs straight again', () => {
  const scene = new THREE.Scene(), ch = new Charms(scene), cam = { position: V(0, 2, -6) };
  const auto = (livery, z) => {
    const root = new THREE.Group(), chassis = new THREE.Group();
    root.add(chassis);
    root.position.set(0, 0, z);
    return { livery, model: { root, chassis } };
  };
  const mine = auto({ id: 'classic' }, 0), far = auto({ id: 'pink' }, 90), tuk = auto({ id: 'tuktuk', kit: 'tuktuk' }, 2);
  ch.update(1 / 60, [mine, far, tuk], cam);
  assert.equal(ch.meshes[0].count, 1);
  mine.model.root.position.x = 400;
  cam.position.x = 400;
  ch.update(1 / 60, [mine], cam);
  const c = ch.of.get(mine);
  assert.ok(Math.abs(c.p2.x - c.at.x) < 1e-6 && c.at.x > 399);
  ch.update(1 / 60, [], cam);
  assert.ok(!ch.meshes[0].visible);
});
