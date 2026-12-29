import * as THREE from 'three';
import { plainRange } from '../core/packGeometry.js';
import { surfaceAt } from '../world/corridor.js';
import { RAMP_SOFT } from '../world/materials.js';

const G = 9.81;
const STEP = 1 / 120;
const MU = 0.55; // friction on the ground
const ANG_DAMP = 0.4;

/**
 * Props knocked down by an auto (world/solids.js decides what breaks). The
 * prop's own triangles are folded away in the city's merged meshes and a
 * copy of them falls in their place as one rigid box: a lamp post keels
 * over from its foot, a bin tumbles off down the road. Pieces bounce and
 * slide to rest, lie there a while, then sink away. An auto running into
 * a fallen piece kicks it along. Phones keep fewer about, for less time.
 */
export class Wreckage {
  /** lampOff: what a fallen lamp's glass is drawn with (it has gone out). */
  constructor(scene, { lite = false, lampOff = null } = {}) {
    this.scene = scene;
    this.max = lite ? 10 : 24;
    this.life = lite ? 5 : 9; // s lying still before a piece sinks away
    this.items = [];
    this.events = []; // { x, y, z, mat, imp }: a piece landing hard (for its sound)
    this.lampOff = lampOff || new THREE.MeshToonMaterial({ color: 0x8c8a84, gradientMap: RAMP_SOFT });
    this._fr = {};
  }

  /**
   * Drop a copy of breakable `br` (just knocked down by an auto moving at
   * (vx, vz), hitting it at `speed` m/s). Returns the piece, or null if the
   * prop left nothing to copy.
   */
  spawn(br, vx, vz, speed, track) {
    const c = Math.cos(br.ry || 0);
    const s = Math.sin(br.ry || 0);
    const group = new THREE.Group();
    const bb = new THREE.Box3();
    const parts = [];
    for (const r of br.ranges) {
      const mesh = r.b.mesh;
      if (!mesh || !r.saved || r.b.key === 'pool') continue; // (a lamp's pool of light just goes out)
      const src = mesh.geometry;
      const n = r.v1 - r.v0;
      const pos = new Float32Array(n * 3);
      const nor = new Float32Array(n * 3);
      const sn = plainRange(src.attributes.normal, r.v0, r.v1);
      for (let k = 0; k < n; k++) {
        // into the prop's own frame: its foot at the origin, unturned
        const dx = r.saved[k * 3] - br.x;
        const dy = r.saved[k * 3 + 1] - br.y;
        const dz = r.saved[k * 3 + 2] - br.z;
        pos[k * 3] = dx * c - dz * s;
        pos[k * 3 + 1] = dy;
        pos[k * 3 + 2] = dx * s + dz * c;
        const ax = sn[k * 3];
        const az = sn[k * 3 + 2];
        nor[k * 3] = ax * c - az * s;
        nor[k * 3 + 1] = sn[k * 3 + 1];
        nor[k * 3 + 2] = ax * s + az * c;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      if (src.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(src.attributes.uv.array.slice(r.v0 * 2, r.v1 * 2), 2));
      if (src.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(plainRange(src.attributes.color, r.v0, r.v1), 3));
      const idx = src.index.array.slice(r.i0, r.i1);
      for (let k = 0; k < idx.length; k++) idx[k] -= r.v0;
      g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
      g.computeBoundingBox();
      bb.union(g.boundingBox);
      const m = new THREE.Mesh(g, r.b.key === 'lamp' ? this.lampOff : mesh.material);
      m.castShadow = r.b.key === 'plain' || r.b.key === 'metal';
      m.receiveShadow = true;
      parts.push(m);
    }
    if (!parts.length || bb.isEmpty()) return null;
    const com = bb.getCenter(new THREE.Vector3());
    const half = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5).max(_min);
    for (const m of parts) {
      m.position.copy(com).negate();
      group.add(m);
    }
    this.scene.add(group);
    // the start: standing exactly where the prop stood
    const q = new THREE.Quaternion().setFromAxisAngle(_up, br.ry || 0);
    const pos = new THREE.Vector3(br.x + com.x * c + com.z * s, br.y + com.y, br.z - com.x * s + com.z * c);
    // shoved along the way the auto was going: light things fly, a heavy
    // post is kicked at its foot and keels over the way it was hit
    const sp = Math.hypot(vx, vz) || 1;
    const dx = vx / sp;
    const dz = vz / sp;
    const r = Math.random;
    const k = THREE.MathUtils.clamp(1.25 - br.mass * 2.2, 0.35, 1.2);
    const light = 1 - Math.min(1, br.mass * 2.5); // (a cone flies; a bus shelter just topples)
    const vel = new THREE.Vector3(dx * speed * k + (r() - 0.5) * 1.5, 0.6 + light * 2.6 + r() * 0.6, dz * speed * k + (r() - 0.5) * 1.5);
    const tall = half.y * 2;
    const spin = Math.min(12, (speed * 0.55 * (1.1 - br.mass)) / Math.max(0.8, tall * 0.6));
    const w = new THREE.Vector3(dz * spin, (r() - 0.5) * 3, -dx * spin);
    const inv = [half.y * half.y + half.z * half.z, half.x * half.x + half.z * half.z, half.x * half.x + half.y * half.y].map((v) => 3 / Math.max(v, 0.02));
    // points that can touch the ground: the corners, and along a long side
    const pts = [];
    const fracs = [half.x, half.y, half.z].map((h) => {
      const n = h > 1.2 ? Math.ceil(h / 1.2) : 1;
      return Array.from({ length: n * 2 + 1 }, (_, k) => k / n - 1).filter((f) => n > 1 || f !== 0);
    });
    for (const fx of fracs[0]) {
      for (const fy of fracs[1]) {
        for (const fz of fracs[2]) {
          // the surface of the box only
          if (Math.abs(fx) !== 1 && Math.abs(fy) !== 1 && Math.abs(fz) !== 1) continue;
          pts.push(new THREE.Vector3(fx * half.x, fy * half.y, fz * half.z));
        }
      }
    }
    const item = { br, group, pos, q, vel, w, inv, pts, half, R: new Array(9).fill(0), idx: -1, still: 0, rest: false, t: 0, restT: 0, out: 0, thud: 0 };
    track.project(pos.x, pos.z, -1, _proj);
    item.idx = _proj.index;
    item.lane = track.laneGround?.(pos.x, pos.z) != null; // (knocked down on a shortcut's lane or verge)
    this.items.push(item);
    this._sync(item);
    // too many lying about: the oldest one goes now
    while (this.items.length > this.max) {
      let oldest = 0;
      for (let i = 1; i < this.items.length; i++) if (this.items[i].t > this.items[oldest].t) oldest = i;
      this._remove(oldest);
    }
    return item;
  }

  /** dt: game time. vehicles: autos that can kick the pieces along. */
  update(dt, track, vehicles) {
    if (dt <= 0) return;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      it.t += dt;
      if (it.rest) {
        it.restT += dt;
        if (it.restT > this.life) {
          it.out += dt / 0.6;
          if (it.out >= 1) {
            this._remove(i--);
            continue;
          }
          it.group.scale.setScalar(1 - it.out * it.out);
          it.group.position.y -= dt * 0.3;
          continue;
        }
        if (!this._kick(it, vehicles)) continue;
      } else this._kick(it, vehicles);
      const n = Math.min(8, Math.ceil(dt / STEP));
      for (let k = 0; k < n; k++) this._step(it, dt / n, track);
      this._sync(it);
    }
  }

  /** An auto running into a fallen piece knocks it along; true if one did. */
  _kick(it, vehicles) {
    const reach = Math.min(1.4, Math.max(it.half.x, it.half.y, it.half.z)) + 0.8;
    let kicked = false;
    for (const v of vehicles) {
      if (v.absent) continue;
      const dx = it.pos.x - v.pos.x;
      const dz = it.pos.z - v.pos.z;
      if (dx * dx + dz * dz > reach * reach || Math.abs(it.pos.y - v.pos.y - 0.5) > 1.6) continue;
      const vx = v.vx - it.vel.x;
      const vz = v.vz - it.vel.z;
      const closing = (vx * dx + vz * dz) / (Math.hypot(dx, dz) || 1);
      if (closing < 1.5) continue;
      const r = Math.random;
      it.vel.x += vx * 0.7;
      it.vel.z += vz * 0.7;
      it.vel.y = Math.max(it.vel.y, 1 + closing * 0.08);
      it.w.set(it.w.x + (r() - 0.5) * 6, it.w.y + (r() - 0.5) * 4, it.w.z + (r() - 0.5) * 6);
      it.rest = false;
      it.still = 0;
      it.restT = Math.min(it.restT, this.life * 0.5);
      if (closing > 4) this.events.push({ x: it.pos.x, y: it.pos.y, z: it.pos.z, mat: it.br.mat, imp: Math.min(8, closing * 0.5) });
      kicked = true;
    }
    return kicked;
  }

  _step(it, dt, track) {
    const vel = it.vel;
    const w = it.w;
    vel.y -= G * dt;
    it.pos.addScaledVector(vel, dt);
    const q = it.q;
    const { x, y, z, w: qw } = q;
    const h = 0.5 * dt;
    q.set(x + h * (w.x * qw + w.y * z - w.z * y), y + h * (w.y * qw + w.z * x - w.x * z), z + h * (w.z * qw + w.x * y - w.y * x), qw - h * (w.x * x + w.y * y + w.z * z)).normalize();
    w.multiplyScalar(1 - ANG_DAMP * dt);
    const R = rot(q, it.R);
    track.project(it.pos.x, it.pos.z, it.idx, _proj);
    it.idx = _proj.index;
    const fr = track.frameAt(_proj.s, this._fr);
    let grounded = false;
    let hardest = 0;
    let maxPen = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (const p of it.pts) {
        const rx = R[0] * p.x + R[1] * p.y + R[2] * p.z;
        const ry = R[3] * p.x + R[4] * p.y + R[5] * p.z;
        const rz = R[6] * p.x + R[7] * p.y + R[8] * p.z;
        const px = it.pos.x + rx;
        const pz = it.pos.z + rz;
        const d = (px - fr.x) * fr.rx + (pz - fr.z) * fr.rz;
        // (on a shortcut's lane: its own ground, whatever the race road nearby is doing)
        const gy = (it.lane ? track.laneGround?.(px, pz) : null) ?? fr.y + surfaceAt(track, it.idx, d);
        const pen = gy - (it.pos.y + ry);
        if (pen <= 0) continue;
        if (pass === 0) {
          grounded = true;
          maxPen = Math.max(maxPen, pen);
        }
        // the point's velocity: v + w × r
        let vx = vel.x + (w.y * rz - w.z * ry);
        let vy = vel.y + (w.z * rx - w.x * rz);
        let vz = vel.z + (w.x * ry - w.y * rx);
        if (vy >= 0) continue;
        if (pass === 0) hardest = Math.max(hardest, -vy);
        const jn = (-(1 + (vy < -3 ? 0.25 : 0)) * vy) / effMass(it, rx, ry, rz, 0, 1, 0);
        impulse(it, rx, ry, rz, 0, jn, 0);
        vx = vel.x + (w.y * rz - w.z * ry);
        vz = vel.z + (w.x * ry - w.y * rx);
        const vt = Math.hypot(vx, vz);
        if (vt > 1e-4) {
          const tx = vx / vt;
          const tz = vz / vt;
          const jt = Math.min(vt / effMass(it, rx, ry, rz, tx, 0, tz), MU * jn);
          impulse(it, rx, ry, rz, -tx * jt, 0, -tz * jt);
        }
      }
    }
    if (maxPen > 0) it.pos.y += maxPen * 0.8;
    if (grounded) w.multiplyScalar(1 - 2 * dt);
    it.thud = Math.max(0, it.thud - dt);
    if (hardest > 2.2 && it.thud <= 0) {
      it.thud = 0.18;
      this.events.push({ x: it.pos.x, y: it.pos.y, z: it.pos.z, mat: it.br.mat, imp: hardest });
    }
    const speed = vel.length();
    if (grounded && speed < 0.35 && w.length() < 0.6) it.still += dt;
    else it.still = 0;
    if (it.still > 0.4 || it.t > 12) {
      it.rest = true;
      vel.set(0, 0, 0);
      w.set(0, 0, 0);
    }
  }

  _sync(it) {
    it.group.position.copy(it.pos);
    it.group.quaternion.copy(it.q);
  }

  _remove(i) {
    const it = this.items[i];
    this.scene.remove(it.group);
    it.group.traverse((o) => o.geometry?.dispose());
    this.items.splice(i, 1);
  }

  /** New race: nothing lying about. */
  clear() {
    while (this.items.length) this._remove(this.items.length - 1);
    this.events.length = 0;
  }

  drain() {
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }
}

function effMass(it, rx, ry, rz, nx, ny, nz) {
  const cx = ry * nz - rz * ny;
  const cy = rz * nx - rx * nz;
  const cz = rx * ny - ry * nx;
  const ix = invI(it, cx, cy, cz);
  const ax = ix.y * rz - ix.z * ry;
  const ay = ix.z * rx - ix.x * rz;
  const az = ix.x * ry - ix.y * rx;
  return 1 + nx * ax + ny * ay + nz * az;
}

function invI(it, x, y, z) {
  const R = it.R;
  const bx = (R[0] * x + R[3] * y + R[6] * z) * it.inv[0];
  const by = (R[1] * x + R[4] * y + R[7] * z) * it.inv[1];
  const bz = (R[2] * x + R[5] * y + R[8] * z) * it.inv[2];
  return _r.set(R[0] * bx + R[1] * by + R[2] * bz, R[3] * bx + R[4] * by + R[5] * bz, R[6] * bx + R[7] * by + R[8] * bz);
}

function impulse(it, rx, ry, rz, jx, jy, jz) {
  it.vel.x += jx;
  it.vel.y += jy;
  it.vel.z += jz;
  it.w.add(invI(it, ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx));
}

/** Rotation matrix (row-major 3×3) of a unit quaternion. */
function rot(q, m) {
  const { x, y, z, w } = q;
  m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - z * w); m[2] = 2 * (x * z + y * w);
  m[3] = 2 * (x * y + z * w); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z - x * w);
  m[6] = 2 * (x * z - y * w); m[7] = 2 * (y * z + x * w); m[8] = 1 - 2 * (x * x + y * y);
  return m;
}

const _up = new THREE.Vector3(0, 1, 0);
const _min = new THREE.Vector3(0.06, 0.06, 0.06);
const _r = new THREE.Vector3();
const _proj = { index: 0, s: 0, d: 0, y: 0 };
