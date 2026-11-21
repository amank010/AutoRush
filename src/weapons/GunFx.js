import * as THREE from 'three';
import { makeCanvas } from '../world/textures.js';

/**
 * Gunfire you can see: muzzle flashes (a starburst facing the camera and a
 * tongue of flame out along the barrel) and tracers (a hot streak flying from
 * the muzzle to wherever the round goes, homing on the body it hits as that
 * moves). Everything is one batch of additive quads: one draw call however
 * many guns are going.
 */

const MAX_QUADS = 384;
const TRACER_SPEED = 330; // m/s the streak flies at (a real round is faster: this reads on screen)
const TRACER_LEN = 6; // m
const FLASH_LIFE = 0.05; // s
// atlas cells: [u0, v0, u1, v1]
const STAR = [0, 0, 0.5, 1];
const STREAK = [0.5, 0, 1, 1];

/** The flash and streak textures, painted at load. */
function atlas() {
  const c = makeCanvas(256, 128);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);
  // a starburst: a hot core, a soft halo, and uneven spikes
  const cx = 64;
  const cy = 64;
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, 62);
  halo.addColorStop(0, 'rgba(255,255,240,1)');
  halo.addColorStop(0.18, 'rgba(255,236,150,0.95)');
  halo.addColorStop(0.45, 'rgba(255,150,40,0.45)');
  halo.addColorStop(1, 'rgba(255,90,10,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 128, 128);
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + (k % 2) * 0.2;
    const len = k % 3 === 0 ? 60 : k % 3 === 1 ? 44 : 34;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(255,250,210,0.95)');
    g.addColorStop(0.5, 'rgba(255,170,60,0.55)');
    g.addColorStop(1, 'rgba(255,110,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over';
  // a streak: bright along its middle, fading to its edges; fading toward its tail (u 0)
  const img = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    const across = 1 - Math.abs(y - 63.5) / 64;
    const core = Math.pow(across, 3.2);
    for (let x = 0; x < 128; x++) {
      const along = x / 127;
      const a = core * Math.min(1, along * 1.6) * (0.35 + 0.65 * along);
      const i = (y * 128 + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = Math.round(200 + 55 * core);
      img.data[i + 2] = Math.round(110 + 145 * core * core);
      img.data[i + 3] = Math.round(255 * Math.min(1, a));
    }
  }
  ctx.putImageData(img, 128, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

const vert = /* glsl */ `
  attribute vec4 rgba;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vUv = uv;
    vColor = rgba;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const frag = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 t = texture2D(map, vUv);
    float a = t.a * vColor.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(t.rgb * vColor.rgb * a, 1.0);
  }
`;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _p3 = new THREE.Vector3();

export class GunFx {
  constructor(scene) {
    const n = MAX_QUADS;
    this.pos = new Float32Array(n * 12);
    this.uv = new Float32Array(n * 8);
    this.col = new Float32Array(n * 16);
    const idx = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    const g = (this.geo = new THREE.BufferGeometry());
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.uvAttr = new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('uv', this.uvAttr);
    g.setAttribute('rgba', this.colAttr);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: atlas() } },
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      forceSinglePass: true, // (additive: the order of the two sides can't matter; see Rain.js)
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    scene.add(this.mesh);
    this.flashes = [];
    this.tracers = [];
    this.n = 0;
  }

  /**
   * A muzzle flash at `at`, the barrel pointing `dir` (unit). size: metres
   * across (a rifle's is smaller than the mounted guns').
   */
  flash(at, dir, size = 0.55) {
    if (this.flashes.length > 48) this.flashes.shift();
    this.flashes.push({ at: at.clone(), dir: dir.clone(), size: size * (0.85 + Math.random() * 0.3), rot: Math.random() * Math.PI, t: 0 });
  }

  /**
   * A tracer from `from` to `to`. target/local: the vehicle it hits and where
   * on it (its frame): the streak homes on that point as the vehicle moves.
   * onArrive(at): called when it gets there (the hit lands then).
   */
  tracer(from, to, { target = null, local = null, onArrive = null, width = 0.07, color = 1 } = {}) {
    if (this.tracers.length > 96) {
      const old = this.tracers.shift();
      old.onArrive?.(old.to);
    }
    this.tracers.push({ from: from.clone(), to: to.clone(), target, local, onArrive, width, color, t: 0, done: false });
  }

  /** Where a tracer's target point is now (it rides on the body it hits). */
  _end(tr) {
    if (!tr.target) return tr.to;
    const v = tr.target;
    const p = v.renderPos || v.pos;
    const h = v.renderHeading ?? v.heading;
    const c = Math.cos(h);
    const s = Math.sin(h);
    return tr.to.set(p.x + tr.local.x * c + tr.local.z * s, p.y + tr.local.y, p.z - tr.local.x * s + tr.local.z * c);
  }

  clear() {
    for (const tr of this.tracers) tr.onArrive?.(tr.to);
    this.tracers.length = 0;
    this.flashes.length = 0;
    this.geo.setDrawRange(0, 0);
  }

  update(dt, camera) {
    const cam = camera.position;
    this.n = 0;
    _r.setFromMatrixColumn(camera.matrixWorld, 0);
    _u.setFromMatrixColumn(camera.matrixWorld, 1);
    // ---- flashes: a starburst at the muzzle and a tongue of flame out ahead
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      if (f.t > FLASH_LIFE) {
        this.flashes.splice(i, 1);
        continue;
      }
      const k = 1 - f.t / FLASH_LIFE;
      this._billboard(f.at, f.size * (0.7 + 0.3 * k), f.rot, STAR, 1.6, 1.25, 0.9, k);
      _b.copy(f.at).addScaledVector(f.dir, f.size * 1.5);
      _a.copy(f.at).addScaledVector(f.dir, -f.size * 0.08);
      this._ribbon(_a, _b, f.size * 0.42, STREAK, 1.7, 1.1, 0.55, k, cam);
    }
    // ---- tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.t += dt;
      const end = this._end(tr);
      _d.subVectors(end, tr.from);
      const dist = _d.length();
      const flown = tr.t * TRACER_SPEED;
      if (flown >= dist + TRACER_LEN * 0.5) {
        if (!tr.done) tr.onArrive?.(end);
        this.tracers.splice(i, 1);
        continue;
      }
      if (!tr.done && flown >= dist) {
        tr.done = true;
        tr.onArrive?.(end);
      }
      _d.divideScalar(dist || 1);
      _b.copy(tr.from).addScaledVector(_d, Math.min(dist, flown));
      _a.copy(tr.from).addScaledVector(_d, Math.max(0, Math.min(dist, flown) - TRACER_LEN));
      const c = tr.color;
      this._ribbon(_a, _b, tr.width, STREAK, 1.8 * c, 1.25 * c, 0.6 * c, 1, cam);
    }
    this.geo.setDrawRange(0, this.n * 6);
    if (this.n) {
      this.posAttr.needsUpdate = true;
      this.uvAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
    }
  }

  _quad(p0, p1, p2, p3, cell, r, g, b, a) {
    if (this.n >= MAX_QUADS) return;
    const i = this.n++;
    const P = this.pos;
    const o = i * 12;
    P[o] = p0.x; P[o + 1] = p0.y; P[o + 2] = p0.z;
    P[o + 3] = p1.x; P[o + 4] = p1.y; P[o + 5] = p1.z;
    P[o + 6] = p2.x; P[o + 7] = p2.y; P[o + 8] = p2.z;
    P[o + 9] = p3.x; P[o + 10] = p3.y; P[o + 11] = p3.z;
    const U = this.uv;
    const q = i * 8;
    const [u0, v0, u1, v1] = cell;
    U[q] = u0; U[q + 1] = v0;
    U[q + 2] = u1; U[q + 3] = v0;
    U[q + 4] = u1; U[q + 5] = v1;
    U[q + 6] = u0; U[q + 7] = v1;
    const C = this.col;
    for (let k = 0; k < 4; k++) {
      const c = i * 16 + k * 4;
      C[c] = r; C[c + 1] = g; C[c + 2] = b; C[c + 3] = a;
    }
  }

  /** A square facing the camera, turned by rot. */
  _billboard(at, size, rot, cell, r, g, b, a) {
    const h = size / 2;
    const cs = Math.cos(rot) * h;
    const sn = Math.sin(rot) * h;
    const ax = _s.copy(_r).multiplyScalar(cs).addScaledVector(_u, sn);
    const ay = _m.copy(_u).multiplyScalar(cs).addScaledVector(_r, -sn);
    _p0.copy(at).sub(ax).sub(ay);
    _p1.copy(at).add(ax).sub(ay);
    _p2.copy(at).add(ax).add(ay);
    _p3.copy(at).sub(ax).add(ay);
    this._quad(_p0, _p1, _p2, _p3, cell, r, g, b, a);
  }

  /** A strip from a (its tail, u 0) to b (its head, u 1), turned to face the camera about its own line. */
  _ribbon(a, b, width, cell, r, g, bl, al, cam) {
    const dir = _d.subVectors(b, a);
    const mid = _m.addVectors(a, b).multiplyScalar(0.5);
    const side = _s.subVectors(cam, mid).cross(dir);
    const len = side.length();
    if (len < 1e-6) return;
    side.multiplyScalar(width / 2 / len);
    _p0.copy(a).sub(side);
    _p1.copy(b).sub(side);
    _p2.copy(b).add(side);
    _p3.copy(a).add(side);
    // (u runs along the strip: the cell's u0 at the tail, u1 at the head)
    this._quad(_p0, _p1, _p2, _p3, cell, r, g, bl, al);
  }
}
