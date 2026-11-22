import * as THREE from 'three';
import { wrapAngle } from '../track/Track.js';

/**
 * The views behind the auto (Settings → Camera, or C / Y to cycle). Low was
 * the only chase view until players said the auto hid the road: from 2 m up
 * its roof covers the first 70 m ahead. Normal sits higher and aims further
 * down the road, so the road shows from a few metres in front of the auto.
 */
export const CAMERA_MODES = [
  { name: 'Low', dist: 4.9, height: 2.05, lookH: 1.3, lookAhead: 4.5, fov: 62 },
  { name: 'Normal', dist: 5.5, height: 2.75, lookH: 1.2, lookAhead: 9, fov: 62 },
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
const PHONE_DIST = 0.82;
const PHONE_ZOOM = 1 / 1.14;
const PHONE_TILT = 1.15; // m the aim drops on a phone held upright: the auto rises clear of the thumb buttons

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.mode = CAMERA_DEFAULT;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.yaw = 0;
    this.shake = 0;
    this.fov = 62;
    this.setScreen(1600, 900);
    this.roll = 0;
    this.tail = 0; // 0..1: how close something is on our bumper (eased: setTail)
    this.lookBack = false; // held: look out of the back, the camera in front of the auto
    this._wasBack = false;
    this._t = new THREE.Vector3();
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

  /** One of CAMERA_MODES by index (a saved setting: out of range means the default). */
  setMode(i) {
    this.mode = Number.isInteger(i) && i >= 0 && i < MODES.length ? i : CAMERA_DEFAULT;
  }

  snap(vehicle) {
    this.initialized = false;
    this.tail = 0;
    this.shake = 0; // (a new race starts still, whatever the last one ended in)
    this.lookBack = this._wasBack = false;
    this.update(0, vehicle, 0, false);
  }

  /** How close the nearest vehicle is on our bumper (0 none .. 1 touching). dt: wall clock. */
  setTail(k, dt) {
    this.tail += (k - this.tail) * (1 - Math.exp(-dt * (k > this.tail ? 3.5 : 1.5)));
  }

  addShake(amount) {
    this.shake = Math.min(1.2, this.shake + amount);
  }

  update(dt, vehicle, speedRatio, boosting) {
    const m = MODES[this.mode];
    const cam = this.camera;
    // follow the drawn (interpolated) pose, not the raw physics one, or the
    // auto and the camera step out of phase and the auto judders on screen
    const p = vehicle.renderPos;
    const h = vehicle.renderHeading + vehicle.drift * 0.5;
    if (!this.initialized) {
      this.yaw = h;
    } else {
      this.yaw += wrapAngle(h - this.yaw) * (1 - Math.exp(-dt * (m.roof ? 14 : 5.5)));
    }
    // looking back: the same view from in front of the auto, facing the other way
    const flip = this.lookBack ? -1 : 1;
    const cut = this.lookBack !== this._wasBack;
    this._wasBack = this.lookBack;
    const back = this._t.set(-Math.sin(this.yaw) * flip, 0, -Math.cos(this.yaw) * flip);
    const boostPull = boosting ? 0.6 : 0;
    const tail = m.roof || this.lookBack ? 0 : this.tail;
    const dist = (m.roof ? m.dist : m.dist * this.pull) + speedRatio * 0.45 + boostPull + tail * TAIL_BACK;
    const desired = new THREE.Vector3(p.x + back.x * dist, p.y + m.height - Math.min(speedRatio, 1.5) * 0.25 + tail * TAIL_UP, p.z + back.z * dist);
    if (!this.initialized || cut) this.pos.copy(desired);
    else {
      // (it keeps up as well at nitro's top speed as it did at 165 km/h: the
      // auto no further ahead of it, however fast)
      const k = 1 - Math.exp(-dt * (m.roof ? 30 : 9) * Math.max(1, Math.abs(vehicle.speed) / 46));
      this.pos.lerp(desired, k);
      // never sink below the road the auto is on
      this.pos.y = Math.max(this.pos.y, p.y + 1.0);
    }
    const fx = Math.sin(vehicle.renderHeading) * flip;
    const fz = Math.cos(vehicle.renderHeading) * flip;
    const lookTarget = new THREE.Vector3(p.x + fx * m.lookAhead, p.y + m.lookH - (m.roof ? 0 : this.tilt), p.z + fz * m.lookAhead);
    if (!this.initialized || cut) this.look.copy(lookTarget);
    else this.look.lerp(lookTarget, 1 - Math.exp(-dt * 12));
    this.initialized = true;

    // shake
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const sh = this.shake * this.shake * 0.35 + (boosting ? 0.03 : 0) + speedRatio * speedRatio * 0.01;
    const t = performance.now() * 0.001;
    cam.position.set(
      this.pos.x + Math.sin(t * 47) * sh,
      this.pos.y + Math.sin(t * 59 + 1.3) * sh,
      this.pos.z + Math.cos(t * 43) * sh
    );
    cam.lookAt(this.look);
    // lean into turns
    const targetRoll = -vehicle.steerSmooth * 0.06 * flip * Math.min(1, speedRatio * 1.5);
    this.roll += (targetRoll - this.roll) * (1 - Math.exp(-dt * 4));
    cam.rotateZ(this.roll);

    // speed FOV. On a portrait screen the vertical FOV opens up so the view
    // stays wide (screenFov).
    const targetFov = this.screenFov(m.fov + Math.min(speedRatio, 1.5) * 6 + (boosting ? 8 : 0));
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-dt * 4));
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }
}
