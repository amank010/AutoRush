import * as THREE from 'three';
import { wrapAngle } from '../track/Track.js';

/**
 * The views behind the auto (Settings → Camera, or C / Y to cycle). Low was
 * the only chase view until players said the auto hid the road: from 2 m up
 * its roof covers the first 70 m ahead. Normal sits higher and aims further
 * down the road, so the road shows from a few metres in front of the auto.
 */
export const CAMERA_MODES = [
  // (the user, 9 Dec 2026: "low cam and normal cam both look similar", and Normal not zoomed
  // in enough: Low is down at the auto's waist, Normal closer in on a longer lens. Then, the
  // same evening: "lift/tilt the camera so I could see the road": Normal up above the roof,
  // tilted down at the road 13 m on, the auto low in the frame and the road over it)
  { name: 'Low', dist: 4.6, height: 1.55, lookH: 1.25, lookAhead: 7, fov: 60 },
  { name: 'Normal', dist: 4.5, height: 2.9, lookH: 0.9, lookAhead: 13, fov: 57 },
  { name: 'High', dist: 7.2, height: 3.6, lookH: 1.1, lookAhead: 11, fov: 60 },
  { name: 'Roof', dist: 2.3, height: 2.7, lookH: 1.9, lookAhead: 14, fov: 68, roof: true },
];
export const CAMERA_DEFAULT = 1;
const MODES = CAMERA_MODES;

// with something right on our bumper the camera rises and backs off, so it
// sees over it to our auto (and the thing on our bumper stays in the picture)
const TAIL_UP = 1.0;
const TAIL_BACK = 1.7;

const MIN_ASPECT = 1.3; // narrower screens keep this aspect's horizontal view...
const MAX_WIDEN = 1.3; // ...up to here: past it the road warps and the auto shrinks to nothing

// A phone is a small screen, and the auto is what it's for: at a laptop's framing
// it comes out a hundred-odd pixels wide. Closer in and a little zoomed.
const PHONE = 500; // CSS px on the short side
// The landing shot (the user, 9 Dec 2026, replacing the J1 jump shot: "when i jump from a
// height, the camera should follow me as usual, but when i hit the ground it should go down
// too till ground level view smoothly like a hit happened, and then goes back to normal").
// In the air the camera follows as ever; down on the road after a real drop (Game._landShot
// says which) it sinks to the road behind the auto, LAND_LOW up, looking up at it, holds
// LAND_HOLD s and rises back: quick down (LAND_IN per s), slow up (LAND_OUT).
const JUMP_BACK = 4.5; // m behind the auto
const JUMP_LOW = 0.5; // m above the road under it
const JUMP_IN = 10; // 1/s: down in about a quarter of a second
// the back view (B): up a little more and aimed further down the road behind, so the road
// the chasers come along shows over the auto (the user, 9 Dec 2026)
const LANE_CAM = 0.2; // m past a shortcut's asphalt the camera may go (over its drain, short of the awnings)
const BACK_UP = 0.45;
const BACK_AHEAD = 1.5;
const JUMP_OUT = 2.6; // and back up in about a second
const LAND_HOLD = 0.22; // s at the bottom
const PHONE_DIST = 0.9; // (0.82 until Normal came in closer, 9 Dec 2026: a phone's auto still a little bigger than it was)
const PHONE_ZOOM = 1 / 1.14;
const PHONE_TILT = 1.15; // m the aim drops on a phone held upright: the auto rises clear of the thumb buttons

// Jumps. In the air the camera's height follows the auto's loosely
// (AIR_FOLLOW per s, not the usual 9 or more), so the auto is seen to lift
// off a crest and drop away under it; the camera no further than AIR_UP above
// where it would be, AIR_DOWN below. Coming down, the
// camera's mount gives: it drops (LAND_DIP0 m/s, and LAND_DIP more per m/s of
// the landing, to LAND_DIP_MAX: ~8 cm off a hop, ~27 cm off a flyover's deck),
// nods down (LAND_NOD rad per m) and rocks, and springs back.
const AIR_FOLLOW = 3.5;
const AIR_UP = 1.4;
const AIR_DOWN = 0.8;
const LAND_DIP0 = 0.8;
const LAND_DIP = 0.45;
const LAND_DIP_MAX = 5.8;
const LAND_NOD = 0.12;
const SHAKE_MAX = 1; // (addShake: how far a knock can build)
const SHAKE_PILE = 0.15; // of a second knock while one is still felt that adds to it
const SHAKE_M = 0.2; // m the camera wobbles at the most (it was 0.35 x 1.2²: half a metre, boxed in)
const DIP_W = 11; // rad/s and damping of the camera's drop and spring back
const DIP_Z = 0.45;
const ROCK_W = 9; // (and of the rock)
const ROCK_Z = 0.4;
const KICK_MAX = 4; // degrees: the most the player's own shots punch the view in (punch)
const KICK_BACK = 16; // 1/s: how fast it springs back (half gone in 0.04 s)
// A wiggle (the user, 2026-12-06: "a little bit of camera shake, little wiggle on hit, or
// nitro boost"): the view turned a little about its own axes, pitch, yaw and roll, on a
// quick spring that rings out in a third of a second; never a buzz that goes on. WIG_W
// rad/s (~4.5 Hz) and damping; WIG_KICK rad/s per unit of wiggle (~1.3° at the most);
// WIG_MAX the most it builds to.
const WIG_W = 28;
const WIG_Z = 0.28;
const WIG_KICK = 0.65;
const WIG_MAX = 1.4;
// Nitro's hit (surge): the view punched out by SURGE_FOV degrees, springing in at SURGE_IN
// per s and fading at SURGE_OUT; at most SURGE_MAX.
const SURGE_FOV = 7;
const SURGE_IN = 22;
const SURGE_OUT = 2.6;
const SURGE_MAX = 11;
// Sliding (the user's drift clip: a car knocked round at speed slides on sideways, and the
// camera stays on the way it is going, so the car is seen turning under it, side on): past
// SLIDE_FROM rad between the nose and the way the auto is going (and SLIDE_FULL for all of
// it), the camera keeps SLIDE_FOLLOW of the way of travel and comes round at SLIDE_RATE
// rather than its usual rate. A held drift has its own (the drift's half angle).
const SLIDE_FROM = 0.25;
const SLIDE_FULL = 0.7;
const SLIDE_FOLLOW = 0.85;
const SLIDE_RATE = 2.4;
const SLIDE_MIN = 5; // m/s
const SLIDE_BACK = 12; // m/s going backwards past which it's a spin, not reversing (reverse tops out at 9)
// The camera follows by easing to its spot, so on the move it trails speed / rate behind it
// (3 m at 100 km/h: the auto half the size it is standing still). LAG_COMP of that is made
// up, so the view is near the same close in at speed as on the grid (the user, 9 Dec 2026).
const LAG_COMP = 0.5;
// The camera moves to where it would be with a frame a thousand times a second (follow): it used
// to go a share of the way to where the auto was at each frame's END, which put it a little nearer
// or further with every frame a little longer or shorter than the last, and at 95-110 frames of a
// 120 Hz screen the auto twitched in the picture (the user, 29 Dec: "auto is shaking a little bit",
// "dont feel smooth/stable"). LEAD: what that old way ran ahead at 60 frames a second, kept, so
// the auto is the size it was.
const LEAD = 1 / 120; // s

/**
 * Following something that moves from t0 to t1 over dt s, easing at `rate` a second: from x to
 * where that puts us, exactly, however long the frame (x' = rate (target - x)).
 */
export function follow(x, t0, t1, rate, dt) {
  if (!(dt > 0)) return x;
  const lag = (t1 - t0) / (dt * rate);
  return t1 - lag + (x - t0 + lag) * Math.exp(-dt * rate);
}

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.mode = CAMERA_DEFAULT;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.yaw = 0;
    this.shake = 0;
    this.kick = 0; // degrees: the view punched in by the player's own shot (punch), springing straight back
    this.fov = 62;
    this.setScreen(1600, 900);
    this.roll = 0;
    this.tail = 0; // 0..1: how close something is on our bumper (eased: setTail)
    this.lookBack = false; // held: look out of the back, the camera in front of the auto
    this._wasBack = false;
    this.posT = new THREE.Vector3(); // (where pos and look were headed last frame, and the yaw: follow)
    this.lookT = new THREE.Vector3();
    this.yawT = 0;
    this._t = new THREE.Vector3();
    this._j = new THREE.Vector3(); // (the jump shot's spot)
    this.jumpOn = false;
    this.jumpK = 0;
    this.jumpAmp = 1;
    this.jumpHold = 0;
    this.airK = 0; // 0..1: how far the height is following loosely (in the air, and just after)
    this.dip = 0; // m (and m/s): the camera's drop on a landing, springing back
    this.dipV = 0;
    this.rock = 0; // rad (and rad/s): its rock
    this.rockV = 0;
    this.wig = [0, 0, 0]; // rad: the wiggle, about the view's own pitch, yaw and roll (wiggle)
    this.wigV = [0, 0, 0];
    this.surge = 0; // degrees the view is punched out by nitro's hit (surge), and where it's headed
    this.surgeT = 0;
    this.slideK = 0; // 0..1: how far the camera is keeping to the way of travel in a slide
    this.initialized = false;
  }

  /** The screen we draw for, in CSS px. */
  setScreen(w, h) {
    const aspect = w / h;
    const phone = Math.min(w, h) < PHONE;
    this.pull = phone ? PHONE_DIST : 1;
    this.tilt = phone && aspect < MIN_ASPECT ? PHONE_TILT : 0;
    this.widen = aspect < MIN_ASPECT ? Math.min(MIN_ASPECT / aspect, MAX_WIDEN) : phone ? PHONE_ZOOM : 1;
  }

  /** What a field of view chosen for a 16:9 screen comes to on this one (vertical degrees). */
  screenFov(fov) {
    const t = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * this.widen;
    return THREE.MathUtils.radToDeg(2 * Math.atan(t));
  }

  cycle() {
    this.mode = (this.mode + 1) % MODES.length;
    return MODES[this.mode].name;
  }

  /** Riding on the auto's own roof? (right over it: Game._nearPlane) */
  get roof() {
    return !!MODES[this.mode].roof;
  }

  /** One of CAMERA_MODES by index (a saved setting: out of range means the default). */
  setMode(i) {
    this.mode = Number.isInteger(i) && i >= 0 && i < MODES.length ? i : CAMERA_DEFAULT;
  }

  /**
   * Carried into another world with what it follows (a Doomsday portal's crossing, Game._riftSwap:
   * M the move from this world's portal to the next one's entry, dYaw its turn): the same shot,
   * mid-move, nothing reset.
   */
  carry(M, dYaw) {
    this.pos.applyMatrix4(M);
    this.look.applyMatrix4(M);
    this.posT.applyMatrix4(M);
    this.lookT.applyMatrix4(M);
    this.yaw += dYaw;
    this.yawT += dYaw;
    const dy = M.elements[13];
    if (this.jumpFloor != null) this.jumpFloor += dy;
  }

  snap(vehicle) {
    this.initialized = false;
    this.tail = 0;
    this.shake = 0; // (a new race starts still, whatever the last one ended in)
    this.kick = 0;
    this.airK = this.dip = this.dipV = this.rock = this.rockV = 0;
    this.wig = [0, 0, 0];
    this.wigV = [0, 0, 0];
    this.surge = this.surgeT = this.slideK = 0;
    this.lookBack = this._wasBack = false;
    this.jumpOn = false;
    this.jumpK = 0;
    this.jumpAmp = 1;
    this.jumpHold = 0;
    this.update(0, vehicle, 0, false);
  }

  /** How close the nearest vehicle is on our bumper (0 none .. 1 touching). dt: wall clock. */
  setTail(k, dt) {
    this.tail += (k - this.tail) * (1 - Math.exp(-dt * (k > this.tail ? 3.5 : 1.5)));
  }

  /**
   * A knock felt through the camera. Hits at the same moment don't pile up (the user,
   * 2026-12-06: boxed in by the police, every jeep's shove added to the last and the
   * view shook wildly): the hardest sets it, the others add only a little (SHAKE_PILE).
   */
  addShake(amount) {
    if (!(amount > 0)) return;
    const hi = Math.max(this.shake, amount);
    const lo = Math.min(this.shake, amount);
    this.shake = Math.min(SHAKE_MAX, hi + lo * SHAKE_PILE);
  }

  /**
   * The player's own shot going off (weapons/Combat._kick): the view punches in
   * by `deg` degrees and springs back within a tenth of a second or so, with a
   * flick of roll: the gun's kick, felt through the camera.
   */
  punch(deg) {
    this.kick = Math.min(KICK_MAX, this.kick + deg);
    this.rockV += (Math.random() < 0.5 ? -1 : 1) * 0.012 * deg;
  }

  /**
   * A wiggle: the view knocked a little round its own axes and ringing out in a third of
   * a second (k 0..1: a tap to a hard hit). side: -1 struck from the left, 1 the right, 0
   * not known: the roll leans away from it. up: how much of it is a nod (nitro's shove).
   */
  wiggle(k, side = 0, up = 0) {
    if (!(k > 0)) return;
    const r = () => (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.4);
    const kick = Math.min(1, k) * WIG_KICK;
    this.wigV[0] += kick * (up ? up : r() * 0.7);
    this.wigV[1] += kick * r() * 0.6;
    this.wigV[2] += kick * (side ? -side : r());
    for (let i = 0; i < 3; i++) this.wigV[i] = THREE.MathUtils.clamp(this.wigV[i], -WIG_MAX, WIG_MAX);
  }

  /** Nitro's full hit (nitroIgnite.js): the view punched out wide, springing back in, with a nod. k: how big. */
  hitSurge(k = 1) {
    this.surgeT = Math.min(SURGE_MAX, this.surgeT + SURGE_FOV * k);
    this.wiggle(0.55 * k, 0, -0.8);
  }

  /** Down on the road after a drop (Game._landShot): sunk to the road behind the auto, k of the way (0..1), and back. */
  landShot(k = 1) {
    this.jumpOn = true;
    this.jumpAmp = Math.max(0.3, Math.min(1, k));
    this.jumpHold = LAND_HOLD;
  }

  /** Off at once (a crash, a cut to another shot): it rises back from wherever it got to. */
  landShotOff() {
    this.jumpOn = false;
    this.jumpHold = 0;
    if (!this.jumpK) this.jumpFloor = null;
  }

  /** Our auto back on the road after a jump, imp m/s into it: the camera drops with it, nods and rocks. */
  land(imp) {
    this.dipV -= Math.min(LAND_DIP_MAX, LAND_DIP0 + imp * LAND_DIP);
    const k = Math.min(1, imp / 8);
    this.rockV += (Math.random() < 0.5 ? -1 : 1) * (0.04 + 0.22 * k);
  }

  update(dt, vehicle, speedRatio, boosting) {
    const m = MODES[this.mode];
    const cam = this.camera;
    // follow the drawn (interpolated) pose, not the raw physics one, or the
    // auto and the camera step out of phase and the auto judders on screen
    const p = vehicle.renderPos;
    let h = vehicle.renderHeading + vehicle.drift * 0.5;
    // (sliding, knocked round or spun off a wall: the camera keeps to the way of travel, SLIDE_*)
    const vx = vehicle.vx || 0;
    const vz = vehicle.vz || 0;
    const travel = Math.atan2(vx, vz);
    let slide = 0;
    const moving = Math.hypot(vx, vz);
    if (!m.roof && !this.lookBack && !vehicle.crash && moving > SLIDE_MIN) {
      const beta = Math.abs(wrapAngle(travel - vehicle.renderHeading));
      slide = THREE.MathUtils.smoothstep(beta, SLIDE_FROM, SLIDE_FULL) * (1 - Math.min(1, (vehicle.driftAmt || 0) * 1.5));
      // (going backwards slower than a spin goes: reversing, and the camera stays behind the nose)
      if (beta > Math.PI / 2 && moving < SLIDE_BACK) slide = 0;
    }
    this.slideK += (slide - this.slideK) * (1 - Math.exp(-dt * (slide > this.slideK ? 6 : 1.8)));
    if (this.slideK < 0.002) this.slideK = 0;
    if (this.slideK) h = wrapAngle(h + wrapAngle(travel - h) * this.slideK * SLIDE_FOLLOW);
    if (!this.initialized) {
      this.yaw = h;
    } else {
      const turned = wrapAngle(h - this.yawT);
      const behind = wrapAngle(this.yaw - this.yawT);
      this.yaw = wrapAngle(this.yawT + follow(behind, 0, turned, m.roof ? 14 : THREE.MathUtils.lerp(5.5, SLIDE_RATE, this.slideK), dt));
    }
    this.yawT = h;
    // looking back: the same view from in front of the auto, facing the other way
    const flip = this.lookBack ? -1 : 1;
    const cut = this.lookBack !== this._wasBack;
    this._wasBack = this.lookBack;
    const back = this._t.set(-Math.sin(this.yaw) * flip, 0, -Math.cos(this.yaw) * flip);
    const boostPull = boosting ? 0.6 : 0;
    const tail = m.roof || this.lookBack ? 0 : this.tail;
    const dist = (m.roof ? m.dist : m.dist * this.pull) + speedRatio * 0.45 + boostPull + tail * TAIL_BACK;
    const desired = new THREE.Vector3(p.x + back.x * dist, p.y + m.height + (this.lookBack && !m.roof ? BACK_UP : 0) - Math.min(speedRatio, 1.5) * 0.25 + tail * TAIL_UP, p.z + back.z * dist);
    // the landing shot: down to the road behind the auto, a moment, and back up
    if (this.jumpOn) {
      this.jumpHold -= dt;
      if (this.jumpHold <= 0 && (this.jumpK >= this.jumpAmp * 0.92 || this.jumpHold < -0.6)) this.jumpOn = false;
    }
    const jumpWant = this.jumpOn && !this.lookBack && !m.roof && !vehicle.crash ? this.jumpAmp : 0;
    this.jumpK = (this.jumpK || 0) + (jumpWant - (this.jumpK || 0)) * (1 - Math.exp(-dt * (jumpWant ? JUMP_IN : JUMP_OUT)));
    if (this.jumpK < 0.002) {
      this.jumpK = 0;
      if (!this.jumpOn) this.jumpFloor = null;
    }
    const jk = this.jumpK ? THREE.MathUtils.smoothstep(this.jumpK, 0, 1) : 0;
    const ground = Math.max(vehicle.groundY ?? p.y, this.jumpFloor ?? -Infinity); // (Game: the road under the camera's spot too)
    if (jk) desired.lerp(this._j.set(p.x + back.x * JUMP_BACK, ground + JUMP_LOW, p.z + back.z * JUMP_BACK), jk);
    // (off the ground: the height follows loosely, and eases back after the landing;
    // a camera on the roof goes up and down with it)
    const flying = vehicle.air && !vehicle.crash && !m.roof;
    this.airK += ((flying ? 1 : 0) - this.airK) * (1 - Math.exp(-dt * (flying ? 6 : 3)));
    if (this.airK < 0.002) this.airK = 0;
    if (!this.initialized || cut) {
      this.pos.copy(desired);
      this.posT.copy(desired);
      this.airK = 0;
    } else {
      // (it keeps up as well at nitro's top speed as it did at 165 km/h: the
      // auto no further ahead of it, however fast)
      const rate = (m.roof ? 30 : 9) * Math.max(1, Math.abs(vehicle.speed) / 46);
      const y = this.pos.y;
      const lead = LEAD + (!m.roof && !this.lookBack ? LAG_COMP / rate : 0);
      desired.x += vx * lead;
      desired.z += vz * lead;
      const from = this.posT;
      this.pos.x = follow(this.pos.x, from.x, desired.x, rate, dt);
      this.pos.z = follow(this.pos.z, from.z, desired.z, rate, dt);
      this.pos.y = follow(y, from.y, desired.y, this.airK ? THREE.MathUtils.lerp(rate, AIR_FOLLOW, this.airK) : rate, dt);
      if (this.airK) this.pos.y = THREE.MathUtils.clamp(this.pos.y, desired.y - AIR_DOWN, desired.y + AIR_UP);
      from.copy(desired);
      // never sink below the road the auto is on (the jump shot: the road under it)
      this.pos.y = Math.max(this.pos.y, jk ? THREE.MathUtils.lerp(p.y + 1.0, ground + JUMP_LOW * 0.7, jk) : p.y + 1.0);
    }
    // on a shortcut's lane, the auto up on its verge against the house fronts: the camera stays
    // over the lane, out of the shops' awnings and the houses (Shortcut.fitVerge)
    const sc = vehicle.sc;
    if (sc && !m.roof) {
      const pr = sc.project(this.pos.x, this.pos.z, (this._lp ||= {}), vehicle.scProj?.index ?? -1);
      const over = Math.abs(pr.d) - (sc.halfWidth + LANE_CAM);
      if (over > 0) {
        const side = Math.sign(pr.d);
        this.pos.x += sc.tz[pr.index] * side * over;
        this.pos.z -= sc.tx[pr.index] * side * over;
      }
    }
    const lookYaw = this.slideK ? wrapAngle(vehicle.renderHeading + wrapAngle(travel - vehicle.renderHeading) * this.slideK) : vehicle.renderHeading;
    const fx = Math.sin(lookYaw) * flip;
    const fz = Math.cos(lookYaw) * flip;
    const ahead = m.lookAhead * (this.lookBack && !m.roof ? BACK_AHEAD : 1);
    const lookTarget = new THREE.Vector3(p.x + fx * ahead, p.y + m.lookH - (m.roof ? 0 : this.tilt), p.z + fz * ahead);
    if (jk) lookTarget.lerp(this._j.set(p.x + fx * 2, p.y + 0.7, p.z + fz * 2), jk); // (up at the auto)
    lookTarget.x += vx * LEAD;
    lookTarget.z += vz * LEAD;
    if (!this.initialized || cut) this.look.copy(lookTarget);
    else for (const a of ['x', 'y', 'z']) this.look[a] = follow(this.look[a], this.lookT[a], lookTarget[a], 12, dt);
    this.lookT.copy(lookTarget);
    this.initialized = true;

    // a landing: the drop and the rock, each a spring back to nothing
    if (dt > 0) {
      const n = Math.ceil(dt / (1 / 120));
      const s = dt / n;
      for (let i = 0; i < n; i++) {
        this.dipV += (-DIP_W * DIP_W * this.dip - 2 * DIP_Z * DIP_W * this.dipV) * s;
        this.dip += this.dipV * s;
        this.rockV += (-ROCK_W * ROCK_W * this.rock - 2 * ROCK_Z * ROCK_W * this.rockV) * s;
        this.rock += this.rockV * s;
        for (let j = 0; j < 3; j++) {
          this.wigV[j] += (-WIG_W * WIG_W * this.wig[j] - 2 * WIG_Z * WIG_W * this.wigV[j]) * s;
          this.wig[j] += this.wigV[j] * s;
        }
      }
      for (let j = 0; j < 3; j++) if (Math.abs(this.wig[j]) + Math.abs(this.wigV[j]) < 1e-5) this.wig[j] = this.wigV[j] = 0;
      this.surge += (this.surgeT - this.surge) * (1 - Math.exp(-dt * SURGE_IN));
      this.surgeT *= Math.exp(-dt * SURGE_OUT);
      if (this.surgeT < 0.01 && this.surge < 0.01) this.surge = this.surgeT = 0;
      if (Math.abs(this.dip) + Math.abs(this.dipV) < 1e-4) this.dip = this.dipV = 0;
      if (Math.abs(this.rock) + Math.abs(this.rockV) < 1e-4) this.rock = this.rockV = 0;
    }

    // shake: only for a knock (a hit, a landing, a blast), never for speed or nitro (the user,
    // 2026-12-06: the 6 Dec buzz near top speed shook the view; speed reads from the FOV and
    // the speed lines). A gentler wobble than before, at most SHAKE_M m.
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const sh = this.shake * this.shake * SHAKE_M;
    const t = performance.now() * 0.001;
    cam.position.set(
      this.pos.x + Math.sin(t * 23) * sh,
      Math.max(jk ? THREE.MathUtils.lerp(p.y + 0.6, ground + 0.3, jk) : p.y + 0.6, this.pos.y + this.dip) + Math.sin(t * 29 + 1.3) * sh,
      this.pos.z + Math.cos(t * 19) * sh
    );
    cam.lookAt(this.look);
    if (this.dip) cam.rotateX(this.dip * LAND_NOD);
    // lean into turns
    const targetRoll = -vehicle.steerSmooth * 0.06 * flip * Math.min(1, speedRatio * 1.5);
    this.roll += (targetRoll - this.roll) * (1 - Math.exp(-dt * 4));
    cam.rotateZ(this.roll + this.rock);
    if (this.wig[0] || this.wig[1] || this.wig[2]) {
      cam.rotateX(this.wig[0]);
      cam.rotateY(this.wig[1]);
      cam.rotateZ(this.wig[2]);
    }

    // speed FOV. On a portrait screen the vertical FOV opens up so the view
    // stays wide (screenFov).
    // (wider still near the top speed, and in a slipstream: the user's pick, 2026-12-06)
    const targetFov = this.screenFov(m.fov + Math.min(speedRatio, 1.5) * 6 + Math.max(0, Math.min(speedRatio, 1.5) - 0.7) * 7 + (vehicle.draft || 0) * 4 + (boosting ? 8 : 0));
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-dt * 4));
    // (the player's own shot: the view punched in, straight back out)
    this.kick *= Math.exp(-dt * KICK_BACK);
    if (this.kick < 0.01) this.kick = 0;
    const fov = this.fov - this.kick + this.surge;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
}
