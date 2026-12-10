import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAMP_HARD, INSTANCED_DEPTH } from '../world/materials.js';
import { surfaceAt } from '../world/corridor.js';

/**
 * Bits of a wrecked auto: painted body panels (in the auto's own livery),
 * dark mechanical chunks and glinting glass. Each kind is one instanced mesh
 * (one draw call), cel-shaded like the autos and inked with the same
 * inverted-hull outline. Pieces bounce, skid to a stop on the road, lie
 * there a while, then shrink away.
 */

const KINDS = {
  panel: { max: 170, outline: 0.016, life: [7, 9] },
  chunk: { max: 130, outline: 0.014, life: [6, 8] },
  glass: { max: 150, outline: 0, life: [3.5, 5] },
};
const G = 9.81;
export const GLASS = new THREE.Color(0.85, 1.05, 1.25).multiplyScalar(1.5); // glints bloom a little
const CHUNK = ['#1d1d25', '#34343e', '#4a3b30', '#2a2a33', '#9aa0aa'].map((c) => new THREE.Color(c));

/** A jagged, slightly bent sliver of sheet metal about 0.2 m long. */
function panelGeometry() {
  const s = new THREE.Shape();
  const pts = [[0.01, 0.11], [0.05, 0.03], [0.035, -0.04], [0.045, -0.1], [-0.03, -0.07], [-0.05, 0.02], [-0.02, 0.06]];
  s.moveTo(...pts[0]);
  for (const p of pts.slice(1)) s.lineTo(...p);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false });
  g.translate(0, 0, -0.009);
  g.rotateX(-Math.PI / 2); // lie flat (thin along y)
  // a crease, so the shards catch the light in two tones
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + Math.abs(pos.getX(i)) * 0.35);
  g.computeVertexNormals();
  return g;
}

function hull(geom) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geom.attributes.position.clone());
  if (geom.index) g.setIndex(geom.index.clone());
  const m = mergeVertices(g, 1e-4);
  m.computeVertexNormals();
  return m;
}

/** The autos' ink outline, for instanced meshes. */
function outlineMaterial(thickness) {
  return new THREE.ShaderMaterial({
    uniforms: { thickness: { value: thickness }, color: { value: new THREE.Color('#140f1f') }, ...THREE.UniformsLib.fog },
    vertexShader: /* glsl */ `
      uniform float thickness;
      #include <fog_pars_vertex>
      void main() {
        vec4 local = vec4(position, 1.0);
        vec3 nrm = normal;
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
          nrm = mat3(instanceMatrix) * nrm;
        #endif
        vec4 mvPosition = modelViewMatrix * local;
        float t = thickness * clamp(-mvPosition.z / 7.0, 0.8, 3.0);
        mvPosition.xyz += normalize(normalMatrix * nrm) * t;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
      }
    `,
    side: THREE.BackSide,
    fog: true,
  });
}

class Kind {
  constructor(scene, name, geometry, material, spec) {
    const n = spec.max;
    this.max = n;
    this.count = 0;
    this.life = spec.life;
    this.mesh = new THREE.InstancedMesh(geometry, material, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false; // the pieces move every frame: no stale bounds
    this.mesh.castShadow = name !== 'glass';
    this.mesh.customDepthMaterial = INSTANCED_DEPTH;
    this.mesh.name = 'debris-' + name;
    scene.add(this.mesh);
    if (spec.outline) {
      this.ink = new THREE.InstancedMesh(hull(geometry), outlineMaterial(spec.outline), n);
      this.ink.instanceMatrix = this.mesh.instanceMatrix; // one buffer, both meshes
      this.ink.count = 0;
      this.ink.frustumCulled = false;
      scene.add(this.ink);
    }
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.q = new Float32Array(n * 4);
    this.w = new Float32Array(n * 3);
    this.s = new Float32Array(n * 3); // scale
    this.t = new Float32Array(n); // age
    this.end = new Float32Array(n);
    this.gy = new Float32Array(n); // road height under the piece (refreshed now and then)
    this.idx = new Int32Array(n); // track index hint
    this.rest = new Uint8Array(n);
    this.col = new Float32Array(n * 3);
    this.show(false);
  }

  spawn(x, y, z, vx, vy, vz, sx, sy, sz, color, gy, idx) {
    let i;
    if (this.count < this.max) i = this.count++;
    else {
      // full: recycle the oldest piece
      i = 0;
      for (let k = 1; k < this.count; k++) if (this.t[k] - this.end[k] > this.t[i] - this.end[i]) i = k;
    }
    const r = Math.random;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    _q.setFromEuler(_e.set(r() * 6.3, r() * 6.3, r() * 6.3));
    this.q.set([_q.x, _q.y, _q.z, _q.w], i * 4);
    this.w.set([(r() - 0.5) * 30, (r() - 0.5) * 30, (r() - 0.5) * 30], i * 3);
    this.s.set([sx, sy, sz], i * 3);
    this.t[i] = 0;
    this.end[i] = this.life[0] + r() * (this.life[1] - this.life[0]);
    this.gy[i] = gy;
    this.idx[i] = idx;
    this.rest[i] = 0;
    this.col.set([color.r, color.g, color.b], i * 3);
  }

  remove(i) {
    const n = --this.count;
    if (i === n) return;
    for (const [a, k] of [[this.p, 3], [this.v, 3], [this.q, 4], [this.w, 3], [this.s, 3], [this.col, 3]]) a.copyWithin(i * k, n * k, n * k + k);
    for (const a of [this.t, this.end, this.gy, this.idx, this.rest]) a[i] = a[n];
  }

  update(dt, track, frame, cam) {
    for (let i = 0; i < this.count; i++) {
      this.t[i] += dt;
      if (this.t[i] >= this.end[i]) {
        this.remove(i--);
        continue;
      }
      const k = i * 3;
      const P = this.p;
      const V = this.v;
      if (!this.rest[i]) {
        V[k + 1] -= G * dt;
        const drag = 1 - 0.25 * dt;
        V[k] *= drag;
        V[k + 2] *= drag;
        P[k] += V[k] * dt;
        P[k + 1] += V[k + 1] * dt;
        P[k + 2] += V[k + 2] * dt;
        // the ground under it, and the corridor's walls (refreshed every few frames)
        if ((frame + i) % 4 === 0) {
          track.project(P[k], P[k + 2], this.idx[i], _proj);
          this.idx[i] = _proj.index;
          // (on a shortcut's lane: its own ground, and no race road walls)
          const lane = track.laneGround?.(P[k], P[k + 2]) ?? null;
          this.gy[i] = lane ?? _proj.y + surfaceAt(track, _proj.index, _proj.d);
          const wall = track.wallL ? (_proj.d < 0 ? track.wallL : track.wallR)[_proj.index] : track.halfWidth;
          if (lane === null && Math.abs(_proj.d) > wall + 0.4) {
            track.frameAt(_proj.s, _fr);
            const side = Math.sign(_proj.d);
            const vn = (V[k] * _fr.rx + V[k + 2] * _fr.rz) * side;
            if (vn > 0) {
              V[k] -= _fr.rx * side * vn * 1.4;
              V[k + 2] -= _fr.rz * side * vn * 1.4;
            }
          }
        }
        const floor = this.gy[i] + 0.02 + this.s[k + 1] * 0.02;
        if (P[k + 1] < floor) {
          P[k + 1] = floor;
          if (V[k + 1] < -1.2) {
            V[k + 1] *= -0.32; // bounce
            V[k] *= 0.7;
            V[k + 2] *= 0.7;
            for (let j = 0; j < 3; j++) this.w[k + j] *= 0.6;
          } else {
            V[k + 1] = 0;
            const f = Math.max(0, 1 - 7 * dt); // skid
            V[k] *= f;
            V[k + 2] *= f;
            for (let j = 0; j < 3; j++) this.w[k + j] *= f;
            if (V[k] * V[k] + V[k + 2] * V[k + 2] < 0.04) this.rest[i] = 1;
          }
        }
        // spin
        const wx = this.w[k];
        const wy = this.w[k + 1];
        const wz = this.w[k + 2];
        const ang = Math.sqrt(wx * wx + wy * wy + wz * wz) * dt;
        if (ang > 1e-5) {
          _q.fromArray(this.q, i * 4);
          _dq.setFromAxisAngle(_a.set(wx, wy, wz).normalize(), ang);
          _q.premultiply(_dq).toArray(this.q, i * 4);
        }
      } else {
        // lying on the road: settle flat
        _q.fromArray(this.q, i * 4);
        _a.set(0, 1, 0).applyQuaternion(_q);
        if (_a.y < 0.995) {
          _dq.setFromUnitVectors(_a, _up);
          _dq.slerp(_id, 1 - Math.min(1, dt * 6));
          _q.premultiply(_dq).toArray(this.q, i * 4);
        }
      }
    }
    // upload
    const m = this.mesh;
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      const left = this.end[i] - this.t[i];
      let shrink = left < 0.6 ? left / 0.6 : Math.min(1, this.t[i] * 12);
      // a shard right in front of the lens would fill the screen
      const cx = this.p[k] - cam.x;
      const cy = this.p[k + 1] - cam.y;
      const cz = this.p[k + 2] - cam.z;
      const cd = cx * cx + cy * cy + cz * cz;
      if (cd < 2.25) shrink *= Math.max(0, (Math.sqrt(cd) - 0.6) / 0.9);
      _q.fromArray(this.q, i * 4);
      _s.set(this.s[k] * shrink, this.s[k + 1] * shrink, this.s[k + 2] * shrink);
      _m.compose(_p.set(this.p[k], this.p[k + 1], this.p[k + 2]), _q, _s);
      m.setMatrixAt(i, _m);
      m.setColorAt(i, _c.setRGB(this.col[k], this.col[k + 1], this.col[k + 2]));
    }
    m.count = this.count;
    if (this.ink) this.ink.count = this.count;
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
    this.show(this.count > 0);
  }

  /** Empty meshes stay out of the draw lists (no empty draw calls). */
  show(on) {
    this.mesh.visible = on;
    if (this.ink) this.ink.visible = on;
  }

  clear() {
    this.count = 0;
    this.mesh.count = 0;
    if (this.ink) this.ink.count = 0;
    this.show(false);
  }
}

export class Debris {
  constructor(scene) {
    const toon = (extra = {}) => new THREE.MeshToonMaterial({ gradientMap: RAMP_HARD, emissive: 0x0d0b14, ...extra });
    this.kinds = {
      panel: new Kind(scene, 'panel', panelGeometry(), toon({ side: THREE.DoubleSide }), KINDS.panel),
      chunk: new Kind(scene, 'chunk', new THREE.IcosahedronGeometry(0.06, 0), toon(), KINDS.chunk),
      glass: new Kind(scene, 'glass', new THREE.TetrahedronGeometry(0.035), new THREE.MeshBasicMaterial({ color: 0xffffff }), KINDS.glass),
    };
    this.frame = 0;
  }

  /**
   * A shower of pieces from `at`, flung along `dir` (unit, horizontal) on top
   * of `base` (the wrecked auto's velocity). colors: the livery's paint.
   * amount: 1 = a full crash, less for later bumps.
   */
  burst(track, idx, at, base, dir, colors, amount = 1) {
    const r = Math.random;
    track.project(at.x, at.z, idx, _proj);
    const gy = track.laneGround?.(at.x, at.z) ?? _proj.y + surfaceAt(track, _proj.index, _proj.d);
    const fling = (kind, n, spread, up, along) => {
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2;
        const sp = spread * (0.35 + r() * 0.65);
        const fwd = along * (0.3 + r());
        const vx = base.x * 0.55 + dir.x * fwd + Math.cos(a) * sp;
        const vz = base.z * 0.55 + dir.z * fwd + Math.sin(a) * sp;
        const vy = up * (0.35 + r() * 0.85);
        const x = at.x + (r() - 0.5) * 0.8;
        const y = at.y + (r() - 0.3) * 0.5;
        const z = at.z + (r() - 0.5) * 0.8;
        if (kind === 'panel') {
          const c = colors[Math.floor(r() * colors.length)];
          this.kinds.panel.spawn(x, y, z, vx, vy, vz, 0.7 + r() * 0.8, 1, 0.6 + r() * 1.1, c, gy, _proj.index);
        } else if (kind === 'chunk') {
          const s = 0.5 + r() * 1.0;
          this.kinds.chunk.spawn(x, y, z, vx, vy, vz, s, s * (0.6 + r() * 0.5), s, CHUNK[Math.floor(r() * CHUNK.length)], gy, _proj.index);
        } else {
          const s = 0.6 + r() * 1.2;
          this.kinds.glass.spawn(x, y, z, vx * 1.15, vy, vz * 1.15, s, s, s, GLASS, gy, _proj.index);
        }
      }
    };
    fling('panel', Math.round(30 * amount), 5.5, 7, 7);
    fling('chunk', Math.round(20 * amount), 4.5, 5, 5);
    fling('glass', Math.round(32 * amount), 7.5, 6, 8);
  }

  /**
   * Bits of a knocked-down prop: `n` pieces of one kind ('panel' plastic or
   * sheet metal, 'chunk' wood, stone, fruit, 'glass') from round `at`,
   * thrown along `vel` (m/s) and up, in the given colours. size scales them.
   */
  scatter(track, kind, at, vel, n, colors, { spread = 3, up = 4, size = 1, along = 0.8 } = {}) {
    const r = Math.random;
    const K = this.kinds[kind];
    track.project(at.x, at.z, -1, _proj);
    const gy = track.laneGround?.(at.x, at.z) ?? _proj.y + surfaceAt(track, _proj.index, _proj.d);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const sp = spread * (0.3 + r() * 0.7);
      const vx = vel.x * along * (0.4 + r() * 0.8) + Math.cos(a) * sp;
      const vz = vel.z * along * (0.4 + r() * 0.8) + Math.sin(a) * sp;
      const vy = up * (0.3 + r() * 0.9);
      const x = at.x + (r() - 0.5) * 0.6;
      const y = at.y + (r() - 0.3) * 0.5;
      const z = at.z + (r() - 0.5) * 0.6;
      const c = colors[Math.floor(r() * colors.length)];
      const s = size * (0.7 + r() * 0.7);
      if (kind === 'panel') K.spawn(x, y, z, vx, vy, vz, s, 1, s * (0.8 + r() * 0.6), c, gy, _proj.index);
      else K.spawn(x, y, z, vx, vy, vz, s, s * (0.7 + r() * 0.5), s, c, gy, _proj.index);
    }
  }

  /** cam: the camera's position (pieces about to hit the lens shrink away). */
  update(dt, track, cam) {
    if (dt <= 0) return;
    this.frame++;
    // fast pieces in a long frame: two half steps
    const n = dt > 1 / 50 ? 2 : 1;
    for (const k of Object.values(this.kinds)) for (let i = 0; i < n; i++) k.update(dt / n, track, this.frame + i, cam);
  }

  clear() {
    for (const k of Object.values(this.kinds)) k.clear();
  }

  /**
   * Run `compile` (the renderer's shader warm-up, which skips hidden
   * objects) with every debris mesh visible, so the first crash doesn't
   * stall the game compiling their shaders.
   */
  precompile(compile) {
    const kinds = Object.values(this.kinds);
    const was = kinds.map((k) => k.mesh.visible);
    kinds.forEach((k) => k.show(true));
    const out = compile();
    kinds.forEach((k, i) => k.show(was[i]));
    return out;
  }

  get active() {
    return Object.values(this.kinds).reduce((n, k) => n + k.count, 0);
  }
}

const _q = new THREE.Quaternion();
const _dq = new THREE.Quaternion();
const _id = new THREE.Quaternion();
const _e = new THREE.Euler();
const _a = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _c = new THREE.Color();
const _fr = {};
const _proj = { index: 0, s: 0, d: 0, y: 0 };
