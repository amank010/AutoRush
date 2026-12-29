import * as THREE from 'three';
import { makeCanvas } from '../world/textures.js';
import { RAMP_HARD } from '../world/materials.js';
import { ROUND_SPEED } from './arsenal.js';

/**
 * Gunfire you can see: muzzle flashes (a starburst facing the camera and a
 * tongue of flame out along the barrel) and tracers (a hot streak flying from
 * the muzzle to wherever the round goes, homing on the body it hits as that
 * moves). Everything is one batch of additive quads: one draw call however
 * many guns are going.
 */

const MAX_QUADS = 384;
const TRACER_SPEED = ROUND_SPEED; // m/s the streak flies at, with its round
const TRACER_LEN = 6; // m
const FLASH_LIFE = 0.05; // s
const IMPACT_LIFE = 0.11; // s a hit's flash on the metal lasts (the player's rounds: Combat._impact)
const MAX_IMPACTS = 24;
const SWEEP_LIFE = 0.17; // s a heavy blow's crescent takes to cross what it hit
const SWEEP_N = 9; // (its quads)
// in slow motion, the round itself: a bullet (drawn a few times its size: a few metres off, still a
// bullet), a hot tracer glow at its base, and the long thin trail it leaves
const SLOW_TRAIL = 2.6; // m
const SLUG_LEN = 0.16; // m, base to nose
const SLUG_R = 0.022; // m
const MAX_SLUGS = 128;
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

/**
 * A bullet: a flat base, the straight jacket, an ogive drawn to a point.
 * Along +y from its base (0) to its nose (SLUG_LEN).
 */
function slugGeometry() {
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.86, 0), new THREE.Vector2(1, 0.06), new THREE.Vector2(1, 0.45)];
  for (let i = 1; i <= 8; i++) {
    const s = i / 8;
    pts.push(new THREE.Vector2(1 - Math.pow(s, 1.8), 0.45 + 0.55 * s));
  }
  const g = new THREE.LatheGeometry(pts, 12);
  g.scale(SLUG_R, SLUG_LEN, SLUG_R);
  return g;
}

const Y = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _mx = new THREE.Matrix4();
const _sc = new THREE.Vector3();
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
const _g = new THREE.Vector3();

/** One batch of additive quads: its buffers, its mesh (one draw call), and how many quads it has this frame. */
function batch(scene, mat, order) {
  const n = MAX_QUADS;
  const b = { pos: new Float32Array(n * 12), uv: new Float32Array(n * 8), col: new Float32Array(n * 16), n: 0 };
  const idx = new Uint16Array(n * 6);
  for (let i = 0; i < n; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  const g = (b.geo = new THREE.BufferGeometry());
  b.posAttr = new THREE.BufferAttribute(b.pos, 3).setUsage(THREE.DynamicDrawUsage);
  b.uvAttr = new THREE.BufferAttribute(b.uv, 2).setUsage(THREE.DynamicDrawUsage);
  b.colAttr = new THREE.BufferAttribute(b.col, 4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', b.posAttr);
  g.setAttribute('uv', b.uvAttr);
  g.setAttribute('rgba', b.colAttr);
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setDrawRange(0, 0);
  b.mesh = new THREE.Mesh(g, mat);
  b.mesh.frustumCulled = false;
  b.mesh.renderOrder = order;
  scene.add(b.mesh);
  return b;
}

export class GunFx {
  constructor(scene) {
    const map = atlas();
    const material = (depthTest) =>
      new THREE.ShaderMaterial({
        uniforms: { map: { value: map } },
        vertexShader: vert,
        fragmentShader: frag,
        transparent: true,
        depthWrite: false,
        depthTest,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        forceSinglePass: true, // (additive: the order of the two sides can't matter; see Rain.js)
      });
    // everything, in the scene as it is (behind what's in front of it) …
    this.main = batch(scene, (this.mat = material(true)), 6);
    // … and the player's own muzzle flashes, over everything: the guns sit at the top corners
    // of the cab, and from the chase camera behind it the cab hid every flash (the user's
    // feedback: shooting didn't feel like anything)
    this.over = batch(scene, material(false), 8);
    this.b = this.main; // (the batch _quad draws into)
    this.geo = this.main.geo;
    this.mesh = this.main.mesh;
    // the rounds themselves, in slow motion: brass, in the autos' comic bands; drawn after the
    // fire and the glows (a round going into a burning wreck is still there to see)
    this.slugs = new THREE.InstancedMesh(
      slugGeometry(),
      new THREE.MeshToonMaterial({ color: 0xc8913f, emissive: 0x3a2208, gradientMap: RAMP_HARD, transparent: true }),
      MAX_SLUGS
    );
    this.slugs.count = 0;
    this.slugs.frustumCulled = false;
    this.slugs.renderOrder = 7;
    scene.add(this.slugs);
    this.flashes = [];
    this.tracers = [];
    this.impacts = [];
    this.sweeps = [];
    this.len = TRACER_LEN; // (in slow motion, the trail behind the bullet: setTimeScale)
    this.slow = 0; // 0: rounds are streaks; 1: slow motion, each a bullet with its trail
  }

  /**
   * Slow motion (k: game seconds to a real one; the rounds already fly on game
   * time): a round is seen for what it is, a bullet, its hot trail behind it.
   */
  setTimeScale(k) {
    const s = THREE.MathUtils.clamp(k, 0.02, 1);
    this.slow = THREE.MathUtils.clamp((0.9 - s) / 0.5, 0, 1);
    this.len = THREE.MathUtils.lerp(TRACER_LEN, SLOW_TRAIL, this.slow);
  }

  /** Quads drawn this frame (the scene's batch; the player's flashes over it: overN). */
  get n() {
    return this.main.n;
  }

  get overN() {
    return this.over.n;
  }

  /** The scene batch's corners, three numbers each, four a quad. */
  get pos() {
    return this.main.pos;
  }

  /**
   * A muzzle flash at `at`, the barrel pointing `dir` (unit). size: metres
   * across (a rifle's is smaller than the mounted guns'). mine: the player's
   * own guns: drawn over everything, with a glow round it (the cab would hide it).
   */
  flash(at, dir, size = 0.55, mine = false) {
    if (this.flashes.length > 48) this.flashes.shift();
    this.flashes.push({ at: at.clone(), dir: dir.clone(), size: size * (0.85 + Math.random() * 0.3), rot: Math.random() * Math.PI, t: 0, mine });
  }

  /**
   * A round striking metal at `at`: a white-hot starburst that pops out and
   * dies in a tenth of a second, over a soft glow. size: metres across (the
   * caller makes it bigger far off, so a hit down the road still reads);
   * heavy: off a police unit's armour plate (bluer, harder).
   */
  impact(at, size = 0.8, heavy = false) {
    if (this.impacts.length >= MAX_IMPACTS) this.impacts.shift();
    this.impacts.push({ at: at.clone(), size: size * (0.85 + Math.random() * 0.3), rot: Math.random() * Math.PI, heavy, t: 0 });
  }

  /**
   * A heavy blow at `at`, landing along `dir` (weapons/HitFeel.js): a crescent of light swept across it,
   * its hot edge leading. size: m from its middle to its rim; cold: off a police unit's plate (bluer).
   */
  sweep(at, dir, size = 1, cold = false) {
    if (this.sweeps.length > 5) this.sweeps.shift();
    this.sweeps.push({ at: at.clone(), dir: dir.clone(), size, cold, way: Math.random() < 0.5 ? 1 : -1, t: 0 });
  }

  /**
   * A tracer from `from` to `to`. target/local: the vehicle it hits and where
   * on it (its frame): the streak homes on that point as the vehicle moves.
   * onArrive(at): called when it gets there (the hit lands then); it may
   * return metres for the round to fly on past that point (clean through a
   * wreck's tin), as `through` does.
   */
  tracer(from, to, { target = null, local = null, onArrive = null, width = 0.07, color = 1, through = 0 } = {}) {
    if (this.tracers.length > 96) {
      const old = this.tracers.shift();
      if (!old.done) old.onArrive?.(old.to);
    }
    this.tracers.push({ from: from.clone(), to: to.clone(), target, local, onArrive, width, color, through, t: 0, done: false });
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
    for (const tr of this.tracers) if (!tr.done) tr.onArrive?.(tr.to);
    this.tracers.length = 0;
    this.flashes.length = 0;
    this.impacts.length = this.sweeps.length = 0;
    for (const b of [this.main, this.over]) {
      b.n = 0;
      b.geo.setDrawRange(0, 0);
    }
    this.slugs.count = 0;
  }

  update(dt, camera) {
    const cam = camera.position;
    this.main.n = 0;
    this.over.n = 0;
    this.b = this.main;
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
      this.b = f.mine ? this.over : this.main;
      // Seen from behind the gun (the chase camera's view of the player's own, or of a rival
      // ahead) the blast goes away from the lens: what shows is a glint at the muzzle, not the
      // star a gun shows side on, which drawn over the cab looked far too big (the user's
      // screenshot, 2026-12-04). behind: 0 side on or from ahead, 1 looking along the barrel.
      _d.subVectors(f.at, cam);
      const behind = THREE.MathUtils.smoothstep(_d.dot(f.dir) / Math.max(_d.length(), 1e-3), 0.2, 0.85);
      const s = f.size * (1 - 0.45 * behind);
      // (the player's own: a warm glow round the gun too, the light of it on the cab)
      if (f.mine) this._billboard(f.at, s * (2.4 - 0.6 * behind), f.rot, STAR, 0.8, 0.5, 0.22, k * (0.5 - 0.2 * behind));
      this._billboard(f.at, s * (0.7 + 0.3 * k), f.rot, STAR, 1.6, 1.25, 0.9, k * (1 - 0.3 * behind));
      _b.copy(f.at).addScaledVector(f.dir, f.size * 1.5);
      _a.copy(f.at).addScaledVector(f.dir, -f.size * 0.08);
      // (the tongue of flame: end on from behind, so narrower, or it reads as a second blob)
      this._ribbon(_a, _b, f.size * 0.42 * (1 - 0.5 * behind), STREAK, 1.7, 1.1, 0.55, k, cam);
    }
    this.b = this.main;
    // ---- hits: a starburst that pops out over a soft glow, and dies
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const h = this.impacts[i];
      h.t += dt;
      if (h.t > IMPACT_LIFE) {
        this.impacts.splice(i, 1);
        continue;
      }
      const u = h.t / IMPACT_LIFE;
      const k = 1 - u;
      const grow = 0.55 + 0.45 * Math.min(1, u * 4); // (out to full size in its first quarter)
      const [r, g, b] = h.heavy ? [1.25, 1.45, 1.9] : [1.9, 1.55, 1.05];
      // (a crisp star over a faint halo: a spark off the tin, not the whole auto lit up)
      this._billboard(h.at, h.size * 1.25 * grow, h.rot, STAR, r * 0.3, g * 0.3, b * 0.3, k * k);
      this._billboard(h.at, h.size * grow, h.rot + 0.7, STAR, r * 1.15, g * 1.15, b * 1.15, k);
    }
    // ---- heavy blows: a crescent, thick in its middle, drawn on from one end and gone from the other
    // (over everything, as the player's own flashes: the blow lands between two bodies, which would hide it)
    this.b = this.over;
    for (let i = this.sweeps.length - 1; i >= 0; i--) {
      const w = this.sweeps[i];
      w.t += dt;
      if (w.t > SWEEP_LIFE) {
        this.sweeps.splice(i, 1);
        continue;
      }
      const u = w.t / SWEEP_LIFE, head = Math.min(1, u * 2.1), tail = Math.max(0, u * 1.7 - 0.7), k = 1 - u * u;
      // (which way the blow went on the screen: the crescent bulges that way; straight ahead, upwards)
      const px = w.dir.dot(_r), py = w.dir.dot(_u) + 0.25, mid = Math.atan2(py, px), R = w.size * (1.05 + 0.45 * u), span = 2.7;
      const [r, g, b] = w.cold ? [1.5, 1.95, 2.8] : [2.8, 2.2, 1.35];
      const rim = (out, a, s) => out.copy(w.at).addScaledVector(_r, Math.cos(a) * s).addScaledVector(_u, Math.sin(a) * s);
      for (let q = 0; q < SWEEP_N; q++) {
        const a = tail + ((head - tail) * q) / SWEEP_N, c = tail + ((head - tail) * (q + 1)) / SWEEP_N;
        const ta = 0.58 * R * Math.sin(a * Math.PI), tc = 0.58 * R * Math.sin(c * Math.PI), aa = mid + (a - 0.5) * span * w.way, ac = mid + (c - 0.5) * span * w.way;
        rim(_p0, aa, R - ta);
        rim(_p1, ac, R - tc);
        rim(_p2, ac, R + tc * 0.35);
        rim(_p3, aa, R + ta * 0.35);
        const f = q / SWEEP_N;
        this._quad(_p0, _p1, _p2, _p3, [0.5 + 0.5 * f, 0, 0.5 + 0.5 * (f + 1 / SWEEP_N), 1], r, g, b, k);
      }
    }
    this.b = this.main;
    // ---- tracers
    const slow = this.slow;
    let slugs = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.t += dt;
      const end = this._end(tr);
      _d.subVectors(end, tr.from);
      const dist = _d.length();
      const flown = tr.t * TRACER_SPEED;
      if (!tr.done && flown >= dist) {
        tr.done = true;
        const more = tr.onArrive?.(end);
        if (more > tr.through) tr.through = more; // (it went clean through)
      }
      const reach = dist + tr.through;
      if (flown >= reach + this.len * 0.5) {
        this.tracers.splice(i, 1);
        continue;
      }
      _d.divideScalar(dist || 1);
      const at = Math.min(reach, flown);
      // in slow motion: the bullet, its nose where the round is (none once it's in what it hit)
      const base = slow > 0 && flown < reach ? at - SLUG_LEN * slow : at;
      if (slow > 0 && flown < reach && slugs < MAX_SLUGS) {
        _q.setFromUnitVectors(Y, _d);
        _mx.compose(_a.copy(tr.from).addScaledVector(_d, base), _q, _sc.setScalar(slow));
        this.slugs.setMatrixAt(slugs++, _mx);
      }
      // the trail behind it (a streak, at full speed): long, thin and hot in slow motion
      _b.copy(tr.from).addScaledVector(_d, base);
      _a.copy(tr.from).addScaledVector(_d, Math.max(0, base - this.len));
      const c = tr.color;
      _g.copy(_b); // (where its base is: _ribbon and _billboard have the rest)
      this._ribbon(_a, _b, tr.width * (1 - 0.45 * slow), STREAK, (1.8 - 0.2 * slow) * c, (1.25 - 0.35 * slow) * c, (0.6 - 0.25 * slow) * c, 1, cam);
      // (and the tracer burning at its base: a small hot glow, not a ball)
      if (slow > 0 && flown < reach) this._billboard(_g, 0.11 * slow, tr.t * 40, STAR, 1.7 * c, 0.85 * c, 0.35 * c, slow);
    }
    this.slugs.count = slugs;
    if (slugs) this.slugs.instanceMatrix.needsUpdate = true;
    for (const bt of [this.main, this.over]) {
      bt.geo.setDrawRange(0, bt.n * 6);
      if (!bt.n) continue;
      bt.posAttr.needsUpdate = true;
      bt.uvAttr.needsUpdate = true;
      bt.colAttr.needsUpdate = true;
    }
  }

  _quad(p0, p1, p2, p3, cell, r, g, b, a) {
    const bt = this.b;
    if (bt.n >= MAX_QUADS) return;
    const i = bt.n++;
    const P = bt.pos;
    const o = i * 12;
    P[o] = p0.x; P[o + 1] = p0.y; P[o + 2] = p0.z;
    P[o + 3] = p1.x; P[o + 4] = p1.y; P[o + 5] = p1.z;
    P[o + 6] = p2.x; P[o + 7] = p2.y; P[o + 8] = p2.z;
    P[o + 9] = p3.x; P[o + 10] = p3.y; P[o + 11] = p3.z;
    const U = bt.uv;
    const q = i * 8;
    const [u0, v0, u1, v1] = cell;
    U[q] = u0; U[q + 1] = v0;
    U[q + 2] = u1; U[q + 3] = v0;
    U[q + 4] = u1; U[q + 5] = v1;
    U[q + 6] = u0; U[q + 7] = v1;
    const C = bt.col;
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
