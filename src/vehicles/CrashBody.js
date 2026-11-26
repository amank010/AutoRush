import * as THREE from 'three';
import { surfaceAt } from '../world/corridor.js';

/**
 * A flipped auto: a rigid body that tumbles, bounces and slides on the road
 * until it comes to rest, then rights itself (the driver and passengers heave
 * it back onto its wheels) and hands back to the normal driving physics.
 *
 * Online, every browser in the room runs this for the same crash, so it is
 * deterministic: fixed steps, and only + − × ÷ and sqrt inside step() (no
 * trig, whose last bits differ between browsers). The starting state is sent
 * as raw numbers (CrashBody.pack), not as angles to recompute.
 *
 * Body frame = the auto model's frame: +x left, +y up, +z forward, origin on
 * the road under the auto.
 */

export const COM = new THREE.Vector3(0, 0.75, -0.15); // centre of mass (engine at the back)
// inverse inertia of a 1.55 × 1.81 × 2.79 m box of unit mass, about the COM
const INV_I = [1 / 0.92, 1 / 0.85, 1 / 0.47];
const G = 9.81;
const MU = 1.05; // metal and glass on asphalt (panels dig in and crumple)
const ANG_DAMP = 0.35; // 1/s, air drag on the spin
const REST_SPEED = 1.2;
const REST_SPIN = 1.6;
const REST_HOLD = 0.8; // s lying still before it is pushed back up
const RIGHT_TIME = 1.0; // s to roll back onto the wheels
const MAX_TUMBLE = 3.6; // s: no crash tumbles longer than this before it settles
const WALL_GAP = 0.85; // m between the COM and the kerb wall
const SCRAPE_DECEL = 7; // m/s² while body panels drag on the road

// hull points (model space) that can touch the road
const HULL = [
  [0.52, 0.0, -1.05], [-0.52, 0.0, -1.05], [0, 0.0, 1.05], // tyres
  [0.7, 0.18, -1.45], [-0.7, 0.18, -1.45], [0.45, 0.2, 1.25], [-0.45, 0.2, 1.25], // floor
  [0.74, 1.8, -1.2], [-0.74, 1.8, -1.2], [0.66, 1.8, 0.75], [-0.66, 1.8, 0.75], // roof
  [0.78, 0.95, -1.4], [-0.78, 0.95, -1.4], [0.72, 0.95, 0.9], [-0.72, 0.95, 0.9], // belt line
  [0, 0.95, 1.31], [0, 1.5, 1.05], [0.5, 1.6, -1.48], [-0.5, 1.6, -1.48], // nose, back
].map(([x, y, z]) => new THREE.Vector3(x - COM.x, y - COM.y, z - COM.z));
const WHEELS = 3; // the first HULL points are the tyres

const _r = new THREE.Vector3();
const _fr = {};

/** Rotation matrix (row-major 3×3) of a unit quaternion. */
function rot(q, m) {
  const { x, y, z, w } = q;
  m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - z * w); m[2] = 2 * (x * z + y * w);
  m[3] = 2 * (x * y + z * w); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z - x * w);
  m[6] = 2 * (x * z - y * w); m[7] = 2 * (y * z + x * w); m[8] = 1 - 2 * (x * x + y * y);
  return m;
}

export class CrashBody {
  /**
   * init: { pos (COM, world), q, vel, w (world, rad/s) } — see pack/unpack.
   * The vehicle's own driving state is left alone until the crash is over.
   */
  constructor(vehicle, init) {
    this.v = vehicle;
    this.track = vehicle.track;
    this.pos = init.pos.clone();
    this.q = init.q.clone().normalize();
    this.vel = init.vel.clone();
    this.w = init.w.clone();
    this.prevPos = this.pos.clone();
    this.prevQ = this.q.clone();
    this.renderPos = this.pos.clone();
    this.renderQ = this.q.clone();
    this.R = new Array(9).fill(0);
    this.proj = { ...vehicle.proj };
    this.phase = 'tumble'; // tumble → rest → right → done
    this.hold = false; // true: it stays where it came to rest (a wreck burning out, see weapons/Combat.js)
    this.t = 0;
    this.still = 0;
    this.restT = 0;
    // what the effects read after each step
    this.impact = 0; // hardest landing this step (m/s)
    this.impactAt = new THREE.Vector3();
    this.scrape = 0; // speed of body panels sliding on the road (m/s)
    this.scrapeAt = new THREE.Vector3();
    this.grounded = false;
    this.wall = 0;
    // the same, kept over every step since the effects last looked (resetFx)
    this.fxImpact = 0;
    this.fxImpactAt = new THREE.Vector3();
    this.fxScrape = 0;
    this.fxScrapeAt = new THREE.Vector3();
    this.fxWall = 0;
    this.track.project(this.pos.x, this.pos.z, this.proj.index, this.proj);
  }

  /** The starting state as numbers for the network (full double precision). */
  static pack(init) {
    const { pos, q, vel, w } = init;
    return [pos.x, pos.y, pos.z, q.x, q.y, q.z, q.w, vel.x, vel.y, vel.z, w.x, w.y, w.z];
  }

  static unpack(d) {
    if (!Array.isArray(d) || d.length < 13 || !d.slice(0, 13).every((x) => typeof x === 'number' && Number.isFinite(x))) return null;
    const clamp = THREE.MathUtils.clamp;
    const q = new THREE.Quaternion(d[3], d[4], d[5], d[6]);
    if (q.lengthSq() < 0.5) return null;
    return {
      pos: new THREE.Vector3(d[0], d[1], d[2]),
      q: q.normalize(),
      vel: new THREE.Vector3(clamp(d[7], -80, 80), clamp(d[8], -20, 20), clamp(d[9], -80, 80)),
      w: new THREE.Vector3(clamp(d[10], -15, 15), clamp(d[11], -15, 15), clamp(d[12], -15, 15)),
    };
  }

  /**
   * How a rear-end shunt launches the auto in front: shoved forward, the
   * light front wheel lifted, and the narrow three-wheeler rolled over.
   * victim/striker: Vehicles; closing: closing speed (m/s); rnd: 0..1 source.
   */
  static launch(victim, striker, closing, rnd) {
    const h = victim.heading;
    const f = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    const r = new THREE.Vector3(-Math.cos(h), 0, Math.sin(h));
    const up = new THREE.Vector3(0, 1, 0);
    const sf = new THREE.Vector3(Math.sin(striker.heading), 0, Math.cos(striker.heading));
    const k = THREE.MathUtils.clamp((closing - 6) / 12, 0, 1); // 0 = just enough, 1 = flat out on nitro
    const q = new THREE.Quaternion().setFromAxisAngle(up, h);
    const pos = new THREE.Vector3(victim.pos.x, victim.pos.y, victim.pos.z).add(COM.clone().applyQuaternion(q));
    const side = rnd() < 0.5 ? -1 : 1;
    const vel = new THREE.Vector3(victim.vx, 0, victim.vz)
      .multiplyScalar(0.65)
      .addScaledVector(sf, closing * 0.35)
      .addScaledVector(r, side * (0.8 + rnd() * 1.4))
      .add(new THREE.Vector3(0, 3.4 + k * 2.2 + rnd() * 0.9, 0));
    const w = new THREE.Vector3()
      .addScaledVector(r, 1.6 + rnd() * 1.6 + k * 1.2) // nose up
      .addScaledVector(f, side * (3.8 + rnd() * 1.8 + k * 1.5)) // roll over
      .addScaledVector(up, (rnd() - 0.5) * 2.4); // slew round
    return { pos, q, vel, w };
  }

  /**
   * Nose first into something solid (a metro pier, a tree, a bollard) at
   * `speed` m/s: thrown back off it with the tail kicked up over the nose,
   * rolling. (nx, nz): the face it hit, pointing back out at the auto.
   */
  static slam(victim, speed, nx, nz, rnd) {
    const h = victim.heading;
    const f = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    const r = new THREE.Vector3(-Math.cos(h), 0, Math.sin(h));
    const up = new THREE.Vector3(0, 1, 0);
    const k = THREE.MathUtils.clamp((speed - 20) / 14, 0, 1);
    const q = new THREE.Quaternion().setFromAxisAngle(up, h);
    const pos = new THREE.Vector3(victim.pos.x, victim.pos.y, victim.pos.z).add(COM.clone().applyQuaternion(q));
    const side = rnd() < 0.5 ? -1 : 1;
    const vel = new THREE.Vector3(nx, 0, nz)
      .multiplyScalar(3 + speed * 0.12)
      .addScaledVector(r, side * (0.6 + rnd()))
      .add(new THREE.Vector3(0, 3 + k * 2.2 + rnd() * 0.8, 0));
    const w = new THREE.Vector3()
      .addScaledVector(r, -(2.6 + k * 2.4 + rnd())) // tail over the nose
      .addScaledVector(f, side * (1.4 + rnd() * 1.6 + k)) // rolling
      .addScaledVector(up, (rnd() - 0.5) * 2.6); // slewing round
    return { pos, q, vel, w };
  }

  get done() {
    return this.phase === 'done';
  }

  /** Point the vehicle's driving state (circles, laps, AI, HUD) at the body. */
  _syncVehicle() {
    const v = this.v;
    const R = this.R;
    // nose direction flattened onto the road; straight up/down keeps the last heading
    const fx = R[2];
    const fz = R[8];
    if (fx * fx + fz * fz > 0.04) v.heading = Math.atan2(fx, fz);
    v.pos.set(this.pos.x, this.pos.y - COM.y, this.pos.z);
    v.vx = this.vel.x;
    v.vz = this.vel.z;
    v.speed = this.vel.x * Math.sin(v.heading) + this.vel.z * Math.cos(v.heading);
    v.slip = 0;
    v.latAccel = v.longAccel = 0;
    const prevS = v.proj.s;
    Object.assign(v.proj, this.proj);
    v.progress += this.track.deltaS(prevS, this.proj.s);
  }

  /**
   * Ground height under (x, z), from the track frame at the COM: the road,
   * or up on a kerb, the footpath, the median (corridor.js).
   */
  _ground(x, z, fr) {
    const d = (x - fr.x) * fr.rx + (z - fr.z) * fr.rz;
    return fr.y + fr.slope * ((x - fr.x) * fr.tx + (z - fr.z) * fr.tz) + surfaceAt(this.track, this.proj.index, d);
  }

  _frame() {
    // the road frame at the COM's track position, without trig (deterministic)
    const tr = this.track;
    const N = tr.N;
    const f = tr.wrapS(this.proj.s) / tr.ds;
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const t = f - Math.floor(f);
    const fr = _fr;
    fr.x = tr.x[i0] + (tr.x[i1] - tr.x[i0]) * t;
    fr.y = tr.y[i0] + (tr.y[i1] - tr.y[i0]) * t;
    fr.z = tr.z[i0] + (tr.z[i1] - tr.z[i0]) * t;
    let tx = tr.tx[i0] + (tr.tx[i1] - tr.tx[i0]) * t;
    let tz = tr.tz[i0] + (tr.tz[i1] - tr.tz[i0]) * t;
    const len = Math.sqrt(tx * tx + tz * tz) || 1;
    fr.tx = tx /= len;
    fr.tz = tz /= len;
    fr.rx = -tz;
    fr.rz = tx;
    fr.slope = tr.slope[i0] + (tr.slope[i1] - tr.slope[i0]) * t;
    const nl = Math.sqrt(1 + fr.slope * fr.slope);
    fr.nx = (-fr.slope * tx) / nl;
    fr.ny = 1 / nl;
    fr.nz = (-fr.slope * tz) / nl;
    return fr;
  }

  /** One fixed physics step. */
  step(dt) {
    this.prevPos.copy(this.pos);
    this.prevQ.copy(this.q);
    this.impact = 0;
    this.scrape = 0;
    this.wall = 0;
    this.t += dt;
    if (this.phase === 'right') this._right(dt);
    else if (this.phase !== 'done') this._tumble(dt);
    if (this.impact > this.fxImpact) {
      this.fxImpact = this.impact;
      this.fxImpactAt.copy(this.impactAt);
    }
    if (this.scrape > this.fxScrape) {
      this.fxScrape = this.scrape;
      this.fxScrapeAt.copy(this.scrapeAt);
    }
    this.fxWall = Math.max(this.fxWall, this.wall);
  }

  resetFx() {
    this.fxImpact = this.fxScrape = this.fxWall = 0;
  }

  _tumble(dt) {

    const vel = this.vel;
    const w = this.w;
    vel.y -= G * dt;
    this.pos.addScaledVector(vel, dt);
    // q += ½ (0, w) q dt
    const q = this.q;
    const { x, y, z, w: qw } = q;
    const h = 0.5 * dt;
    q.set(
      x + h * (w.x * qw + w.y * z - w.z * y),
      y + h * (w.y * qw + w.z * x - w.x * z),
      z + h * (w.z * qw + w.x * y - w.y * x),
      qw - h * (w.x * x + w.y * y + w.z * z)
    );
    const ql = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
    q.set(q.x / ql, q.y / ql, q.z / ql, q.w / ql);
    w.multiplyScalar(1 - ANG_DAMP * dt);
    const R = rot(q, this.R);

    this.track.project(this.pos.x, this.pos.z, this.proj.index, this.proj);
    const fr = this._frame();

    // ---- road contacts: sequential impulses at every hull point below the road
    const vyIn = vel.y;
    let maxPen = 0;
    let grounded = false;
    let wheelsDown = 0;
    let panels = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < HULL.length; k++) {
        const c = HULL[k];
        const rx = R[0] * c.x + R[1] * c.y + R[2] * c.z;
        const ry = R[3] * c.x + R[4] * c.y + R[5] * c.z;
        const rz = R[6] * c.x + R[7] * c.y + R[8] * c.z;
        const px = this.pos.x + rx;
        const py = this.pos.y + ry;
        const pz = this.pos.z + rz;
        const pen = (this._ground(px, pz, fr) - py) * fr.ny;
        if (pen <= 0) continue;
        if (pass === 0) {
          grounded = true;
          if (k < WHEELS) wheelsDown++;
          else panels++;
          if (pen > maxPen) maxPen = pen;
        }
        const nx = fr.nx;
        const ny = fr.ny;
        const nz = fr.nz;
        // velocity of the point: v + w × r
        let vx = vel.x + (w.y * rz - w.z * ry);
        let vy = vel.y + (w.z * rx - w.x * rz);
        let vz = vel.z + (w.x * ry - w.y * rx);
        const vn = vx * nx + vy * ny + vz * nz;
        if (vn >= 0) continue;
        const jn = -(1 + (vn < -3 ? 0.18 : 0)) * vn / this._effMass(rx, ry, rz, nx, ny, nz, R);
        this._applyImpulse(rx, ry, rz, nx * jn, ny * jn, nz * jn, R);
        if (pass === 0 && -vn > this.impact) {
          this.impact = -vn;
          this.impactAt.set(px, py, pz);
        }
        // Coulomb friction against the sliding direction
        vx = vel.x + (w.y * rz - w.z * ry);
        vy = vel.y + (w.z * rx - w.x * rz);
        vz = vel.z + (w.x * ry - w.y * rx);
        const vn2 = vx * nx + vy * ny + vz * nz;
        let tx = vx - nx * vn2;
        let ty = vy - ny * vn2;
        let tz = vz - nz * vn2;
        const vt = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (vt > 1e-4) {
          tx /= vt;
          ty /= vt;
          tz /= vt;
          // tyres roll along the auto, so only body panels scrape
          const mu = k < WHEELS ? MU * 0.35 : MU;
          const jt = Math.min(vt / this._effMass(rx, ry, rz, tx, ty, tz, R), mu * jn);
          this._applyImpulse(rx, ry, rz, -tx * jt, -ty * jt, -tz * jt, R);
          if (k >= WHEELS && pass === 0 && vt > this.scrape) {
            this.scrape = vt;
            this.scrapeAt.set(px, py, pz);
          }
        }
      }
    }
    if (maxPen > 0) this.pos.set(this.pos.x + fr.nx * maxPen * 0.8, this.pos.y + fr.ny * maxPen * 0.8, this.pos.z + fr.nz * maxPen * 0.8);
    this.grounded = grounded;
    // on the ground a tumbling body loses spin fast
    if (grounded) w.multiplyScalar(1 - 2.4 * dt);
    // a roll touches the road only for an instant per corner, too briefly for
    // point friction to slow it: scraping panels brake the whole body at ~0.7 g
    if (panels) {
      const sp = Math.sqrt(vel.x * vel.x + vel.z * vel.z);
      if (sp > 1e-3) {
        const k = Math.max(0, sp - SCRAPE_DECEL * dt) / sp;
        vel.x *= k;
        vel.z *= k;
      }
    }
    // A rigid box turns spin into bounce, so it would hop down the road like
    // a die. Metal crumples instead: a landing keeps little of its rebound,
    // and every hard one costs speed and spin.
    if (grounded && vyIn < 0 && vel.y > 0) vel.y = Math.min(vel.y, 1.2 - vyIn * 0.22);
    if (this.impact > 3) {
      const k = Math.max(0.55, 1 - this.impact * 0.05);
      vel.x *= k;
      vel.z *= k;
      w.multiplyScalar(k);
    }

    // ---- the corridor's walls (the COM only: good enough for a body this narrow)
    const tr = this.track;
    const d = this.proj.d;
    const lim = (tr.wallL ? (d < 0 ? tr.wallL : tr.wallR)[this.proj.index] : tr.hwAt(this.proj.index)) - WALL_GAP;
    if (Math.abs(d) > lim) {
      const side = d > 0 ? 1 : -1;
      const nx = fr.rx * side;
      const nz = fr.rz * side;
      const pen = Math.abs(d) - lim;
      this.pos.x -= nx * pen;
      this.pos.z -= nz * pen;
      this.proj.d = side * lim;
      const vn = vel.x * nx + vel.z * nz;
      if (vn > 0) {
        vel.x -= nx * vn * 1.35;
        vel.z -= nz * vn * 1.35;
        w.y -= side * vn * 0.25;
        this.wall = vn;
      }
    }

    // ---- settle
    const speed = vel.length();
    const spin = w.length();
    if (grounded && speed < REST_SPEED && spin < REST_SPIN) this.still += dt;
    else this.still = 0;
    if (this.phase === 'tumble' && (this.still > 0.3 || this.t > MAX_TUMBLE)) this.phase = 'rest';
    if (this.phase === 'rest') {
      this.restT += dt;
      // lying still: bleed off what is left so it doesn't creep
      vel.multiplyScalar(1 - Math.min(1, 3 * dt));
      w.multiplyScalar(1 - Math.min(1, 3 * dt));
      // (held: shot to pieces, it lies burning until Combat lets it be patched up)
      if (!this.hold && this.restT > (wheelsDown === WHEELS ? 0.35 : REST_HOLD)) this._startRighting(fr);
    }
    this._syncVehicle();
  }

  _effMass(rx, ry, rz, nx, ny, nz, R) {
    // 1/m + n · ((I⁻¹ (r × n)) × r), I⁻¹ in world space = R diag(INV_I) Rᵀ
    const cx = ry * nz - rz * ny;
    const cy = rz * nx - rx * nz;
    const cz = rx * ny - ry * nx;
    const ix = this._invI(cx, cy, cz, R, _r);
    const ax = ix.y * rz - ix.z * ry;
    const ay = ix.z * rx - ix.x * rz;
    const az = ix.x * ry - ix.y * rx;
    return 1 + nx * ax + ny * ay + nz * az;
  }

  _invI(x, y, z, R, out) {
    // to body space (Rᵀ v), scale, back to world (R v')
    const bx = (R[0] * x + R[3] * y + R[6] * z) * INV_I[0];
    const by = (R[1] * x + R[4] * y + R[7] * z) * INV_I[1];
    const bz = (R[2] * x + R[5] * y + R[8] * z) * INV_I[2];
    return out.set(R[0] * bx + R[1] * by + R[2] * bz, R[3] * bx + R[4] * by + R[5] * bz, R[6] * bx + R[7] * by + R[8] * bz);
  }

  _applyImpulse(rx, ry, rz, jx, jy, jz, R) {
    this.vel.x += jx;
    this.vel.y += jy;
    this.vel.z += jz;
    const dw = this._invI(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx, R, _r);
    this.w.add(dw);
  }

  /** Lying still: on its wheels again, facing down the track. */
  _startRighting(fr) {
    this.phase = 'right';
    this.rightT = 0;
    this.fromQ = this.q.clone();
    this.fromPos = this.pos.clone();
    // face the way the race goes (unless it is already facing roughly that way)
    const yaw = Math.atan2(fr.tx, fr.tz);
    this.toQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    // back inside the lanes, clear of the kerb
    const lim = this.track.hwAt(this.proj.index) - 1.4;
    const d = THREE.MathUtils.clamp(this.proj.d, -lim, lim);
    const gx = fr.x + fr.rx * d;
    const gz = fr.z + fr.rz * d;
    this.toPos = new THREE.Vector3(gx, this._ground(gx, gz, fr), gz).add(COM.clone().applyQuaternion(this.toQ));
    this.vel.set(0, 0, 0);
    this.w.set(0, 0, 0);
  }

  _right(dt) {
    this.rightT += dt;
    const t = Math.min(1, this.rightT / RIGHT_TIME);
    const e = t * t * t * (t * (t * 6 - 15) + 10);
    this.q.slerpQuaternions(this.fromQ, this.toQ, e);
    this.pos.lerpVectors(this.fromPos, this.toPos, e);
    this.pos.y += Math.sin(Math.PI * e) * 0.45; // heaved up, then dropped onto the wheels
    rot(this.q, this.R);
    this.track.project(this.pos.x, this.pos.z, this.proj.index, this.proj);
    this.grounded = t > 0.9;
    this._syncVehicle();
    if (t >= 1) {
      this.phase = 'done';
      this.impact = 1.5; // the bump of landing on its wheels
      this.impactAt.copy(this.pos).sub(new THREE.Vector3(0, COM.y, 0));
    }
  }

  /** Run ahead `seconds` (a crash heard about over the network a little late). */
  advance(seconds, dt) {
    const n = Math.min(600, Math.max(0, Math.round(seconds / dt)));
    for (let i = 0; i < n && !this.done; i++) this.step(dt);
    this.prevPos.copy(this.pos);
    this.prevQ.copy(this.q);
  }

  /** Blend the drawn pose between the last two steps (alpha 0..1). */
  interpolate(alpha) {
    this.renderPos.lerpVectors(this.prevPos, this.pos, alpha);
    this.renderQ.slerpQuaternions(this.prevQ, this.q, alpha);
  }

  /** World position of the model's origin for the drawn pose. */
  renderOrigin(out) {
    return out.copy(COM).applyQuaternion(this.renderQ).negate().add(this.renderPos);
  }

  /** Ground height under the drawn body (for its shadow). */
  groundY(x, z) {
    this.track.project(x, z, this.proj.index, _proj);
    return _proj.y + surfaceAt(this.track, _proj.index, _proj.d);
  }
}

const _proj = { index: 0, s: 0, d: 0, y: 0 };
