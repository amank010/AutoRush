import * as THREE from 'three';
import { wrapAngle } from '../track/Track.js';

const MODES = [
  { name: 'Chase', dist: 4.9, height: 2.05, lookH: 1.3, lookAhead: 4.5, fov: 62 },
  { name: 'Far', dist: 7.6, height: 3.0, lookH: 1.2, lookAhead: 6, fov: 60 },
  { name: 'Roof', dist: 2.3, height: 2.7, lookH: 1.9, lookAhead: 14, fov: 68 },
];

const MIN_ASPECT = 1.3; // narrower screens keep this aspect's horizontal view
const MAX_FOV = 96;

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.mode = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.yaw = 0;
    this.shake = 0;
    this.fov = 62;
    this.aspect = 16 / 9;
    this.roll = 0;
    this._t = new THREE.Vector3();
    this.initialized = false;
  }

  cycle() {
    this.mode = (this.mode + 1) % MODES.length;
    return MODES[this.mode].name;
  }

  snap(vehicle) {
    this.initialized = false;
    this.update(0, vehicle, 0, false);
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
      this.yaw += wrapAngle(h - this.yaw) * (1 - Math.exp(-dt * (this.mode === 2 ? 14 : 5.5)));
    }
    const back = this._t.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const boostPull = boosting ? 0.6 : 0;
    const dist = m.dist + speedRatio * 0.45 + boostPull;
    const desired = new THREE.Vector3(p.x + back.x * dist, p.y + m.height - speedRatio * 0.25, p.z + back.z * dist);
    if (!this.initialized) this.pos.copy(desired);
    else {
      const k = 1 - Math.exp(-dt * (this.mode === 2 ? 30 : 9));
      this.pos.lerp(desired, k);
      // never sink below the road the auto is on
      this.pos.y = Math.max(this.pos.y, p.y + 1.0);
    }
    const fx = Math.sin(vehicle.renderHeading);
    const fz = Math.cos(vehicle.renderHeading);
    const lookTarget = new THREE.Vector3(p.x + fx * m.lookAhead, p.y + m.lookH, p.z + fz * m.lookAhead);
    if (!this.initialized) this.look.copy(lookTarget);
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
    const targetRoll = -vehicle.steerSmooth * 0.035 * Math.min(1, speedRatio * 1.5);
    this.roll += (targetRoll - this.roll) * (1 - Math.exp(-dt * 4));
    cam.rotateZ(this.roll);

    // speed FOV. On a portrait screen the vertical FOV opens up so the view
    // stays as wide as on a landscape one (up to a limit before it warps).
    let targetFov = m.fov + speedRatio * 6 + (boosting ? 8 : 0);
    if (this.aspect < MIN_ASPECT) {
      const t = Math.tan(THREE.MathUtils.degToRad(targetFov / 2)) * (MIN_ASPECT / this.aspect);
      targetFov = Math.min(MAX_FOV, THREE.MathUtils.radToDeg(2 * Math.atan(t)));
    }
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-dt * 4));
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }
}
