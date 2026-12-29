import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAMP_SOFT } from '../world/materials.js';

/**
 * The nimbu-mirchi: a lemon and seven green chillies on a black thread, against the evil eye, hung at the
 * back of the Indian autos as on the real ones. It swings by itself: a thread of two links whose points
 * remember where they were (Verlet), pulled down by their weight and back by the air the auto drives
 * through, held to their lengths and off the bodywork. So it trails at speed, swings out in a bend,
 * slaps forward under the brakes, jumps when the auto lands. Two small instanced meshes for all of them, and only
 * those near enough to be seen.
 */
const AT = new THREE.Vector3(-0.45, 0.7, -1.475); // (on the back panel, beside the number plate)
const THREAD = 0.1, BUNCH = 0.17; // m: the bare thread, then the chillies and the lemon
const NEAR = 26, MAX = 8; // m from the camera; how many at once
const STEP = 1 / 120, G = 9.8, AIR = 1.5, WAKE = 0.78, LOSS = 0.8; // (1/s; the air behind an auto comes along at this share of its speed; 1/s lost in the thread)
const OFF = 0.022; // m it's kept off the panel

function parts() {
  const paint = (g, c) => {
    const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c);
    for (let i = 0; i < n; i++) k.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.deleteAttribute('uv');
    return g.index ? g.toNonIndexed() : g;
  };
  const M = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const thread = paint(new THREE.CylinderGeometry(0.0028, 0.0028, 1, 4).translate(0, -0.5, 0), '#17151a');
  const list = [paint(new THREE.CylinderGeometry(0.0028, 0.0028, BUNCH - 0.03, 4).translate(0, -(BUNCH - 0.03) / 2, 0), '#17151a')];
  for (let k = 0; k < 7; k++) {
    // (each threaded through its cap, its tip hanging out and down, turn about)
    const a = k * 2.4, len = 0.075 + (k % 3) * 0.009, g = new THREE.ConeGeometry(0.0095, len, 6).rotateX(Math.PI).translate(0, -len / 2, 0);
    list.push(paint(g.applyMatrix4(M(0, -0.012 - k * 0.0125, 0, 0, a, 0).multiply(M(0, 0, 0, 0, 0, 0.95 + (k % 2) * 0.25))), k === 4 ? '#b3261a' : k % 2 ? '#3f8f2a' : '#2f7a22'));
    list.push(paint(new THREE.SphereGeometry(0.0085, 5, 4).applyMatrix4(M(0, -0.012 - k * 0.0125, 0)), '#6d8f3a'));
  }
  list.push(paint(new THREE.SphereGeometry(0.031, 10, 8).applyMatrix4(M(0, -BUNCH + 0.03, 0, 0, 0, 0, 1, 1.22, 1)), '#f4d21f'));
  return { thread, bunch: mergeGeometries(list) };
}

const DOWN = new THREE.Vector3(0, -1, 0);
const _a = new THREE.Vector3(), _n = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _w = new THREE.Vector3();

/** The thread hung at `at` from a body moving at `vel`: `n` the way out of the panel behind it. One step of `h` s. */
export function swing(c, at, vel, n, h) {
  for (const [p, o] of [[c.p1, c.o1], [c.p2, c.o2]]) {
    _v.subVectors(p, o).divideScalar(h);
    _w.copy(vel).multiplyScalar(WAKE).sub(_v).multiplyScalar(AIR); // (the air's pull)
    _w.y -= G;
    // (what the thread itself soaks up, against the body it hangs from)
    _w.addScaledVector(_d.subVectors(vel, _v), LOSS);
    o.copy(p);
    p.addScaledVector(_v, h).addScaledVector(_w, h * h);
  }
  for (let k = 0; k < 5; k++) {
    // held to its lengths, from the nail down
    _d.subVectors(c.p1, at);
    c.p1.copy(at).addScaledVector(_d, THREAD / Math.max(_d.length(), 1e-5));
    _d.subVectors(c.p2, c.p1);
    const l = Math.max(_d.length(), 1e-5), e = (l - BUNCH) / l;
    c.p1.addScaledVector(_d, e * 0.3);
    c.p2.addScaledVector(_d, -e * 0.7);
    for (const p of [c.p1, c.p2]) {
      const off = _d.subVectors(p, at).dot(n);
      if (off < OFF) p.addScaledVector(n, OFF - off);
    }
  }
}

export class Charms {
  constructor(scene) {
    const { thread, bunch } = parts();
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_SOFT });
    this.meshes = [thread, bunch].map((g) => {
      const m = new THREE.InstancedMesh(g, mat, MAX);
      m.name = 'charms';
      m.count = 0;
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    });
    this.of = new WeakMap(); // vehicle -> its thread's points, now and a step ago
  }

  /** dt: the game's seconds. vehicles: whoever is about. */
  update(dt, vehicles, camera) {
    let n = 0;
    for (const v of vehicles) {
      const ch = v.model?.chassis;
      if (n >= MAX || !ch || v.police || v.boss || v.absent || v.livery?.kit || v.livery?.reward || !v.model.root.visible) continue;
      if (v.model.root.position.distanceTo(camera.position) > NEAR) continue;
      ch.updateWorldMatrix(true, false);
      const at = _a.copy(AT).applyMatrix4(ch.matrixWorld);
      _n.set(0, 0, -1).transformDirection(ch.matrixWorld);
      let c = this.of.get(v);
      if (!c) this.of.set(v, (c = { at: new THREE.Vector3(1e6, 0, 0), vel: new THREE.Vector3(), p1: new THREE.Vector3(), p2: new THREE.Vector3(), o1: new THREE.Vector3(), o2: new THREE.Vector3(), t: 0 }));
      if (c.at.distanceToSquared(at) > 16) {
        // (new, or put somewhere else: hanging straight)
        c.o1.copy(c.p1.copy(at).addScaledVector(DOWN, THREAD).addScaledVector(_n, OFF));
        c.o2.copy(c.p2.copy(c.p1).addScaledVector(DOWN, BUNCH));
        c.vel.set(0, 0, 0);
        c.t = 0;
      } else if (dt > 0) {
        _s.subVectors(at, c.at).divideScalar(dt); // (how the nail moves)
        c.vel.lerp(_s, Math.min(1, dt * 30));
        c.t += Math.min(dt, 0.1);
        const steps = Math.floor(c.t / STEP), from = _s.copy(c.at).clone();
        for (let k = 1; k <= steps; k++) swing(c, _v.lerpVectors(from, at, k / steps).clone(), c.vel, _n, STEP);
        c.t -= steps * STEP;
      }
      c.at.copy(at);
      // (drawn from the nail as it is this frame, whatever part of a step is left over)
      _d.subVectors(c.p1, at);
      const l1 = _d.length();
      this.meshes[0].setMatrixAt(n, _m.compose(at, _q.setFromUnitVectors(DOWN, _d.divideScalar(l1 || 1)), _s.set(1, l1, 1)));
      _d.subVectors(c.p2, c.p1).normalize();
      this.meshes[1].setMatrixAt(n, _m.compose(c.p1, _q.setFromUnitVectors(DOWN, _d), _s.set(1, 1, 1)));
      n++;
    }
    for (const m of this.meshes) {
      m.count = n;
      m.visible = n > 0;
      if (n) m.instanceMatrix.needsUpdate = true;
    }
  }
}
