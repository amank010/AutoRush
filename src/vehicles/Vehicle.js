import * as THREE from 'three';
import { wrapAngle } from '../track/Track.js';
import { COM } from './CrashBody.js';

// Arcade tuning (metres, seconds). Autos top out ~115 km/h, ~165 with nitro.
export const PHYS = {
  topSpeed: 32,
  nitroTop: 46,
  accel: 10.5,
  nitroAccel: 19,
  brake: 24,
  reverseTop: 9,
  reverseAccel: 8,
  coast: 2.4,
  maxYaw: 1.9,
  grip: 18,
  nitroDrain: 0.24,
  halfWidth: 0.7,
  radius: 0.74, // collision circles (two per vehicle)
  circleOffset: 0.62,
  surfaceGrip: 1, // 1 dry, lower on wet roads (set by the game when it rains)
  wetGrip: 0.88,
};

const tmpV = new THREE.Vector3();

export class Vehicle {
  constructor({ track, model, livery, name, isPlayer = false }) {
    this.track = track;
    this.model = model;
    this.livery = livery;
    this.name = name;
    this.isPlayer = isPlayer;
    this.stats = livery.stats;
    this.pos = new THREE.Vector3();
    this.vx = 0;
    this.vz = 0;
    this.heading = 0;
    this.controls = { throttle: 0, brake: 0, steer: 0, nitro: false };
    this.steerSmooth = 0;
    this.skill = 1; // AI speed multiplier (1 for the player)
    this.gripMul = 1;
    this.proj = { index: 0, s: 0, d: 0, y: 0 };
    // Physics runs at a fixed 120 Hz but the screen refreshes at 60, 90, 120,
    // 144 Hz… Drawing the raw physics pose makes the auto judder against the
    // smoothly moving camera (a frame with no physics step, then one with two).
    // So everything visual uses a pose blended between the last two steps.
    this.renderPos = new THREE.Vector3();
    this.renderHeading = 0;
    this.prevPos = new THREE.Vector3();
    this.prevHeading = 0;
    this.reset();
  }

  /** Blend the drawn pose between the previous and current physics step (alpha 0..1). */
  interpolate(alpha) {
    if (this.crash) {
      this.crash.interpolate(alpha);
      this.renderPos.set(this.crash.renderPos.x, this.crash.renderPos.y - COM.y, this.crash.renderPos.z);
      this.renderHeading = this.heading;
      return;
    }
    this.renderPos.lerpVectors(this.prevPos, this.pos, alpha);
    this.renderHeading = wrapAngle(this.prevHeading + wrapAngle(this.heading - this.prevHeading) * alpha);
  }

  /** After a teleport: draw exactly the physics pose, with nothing to blend from. */
  snapRender() {
    if (this.crash) this.crash.interpolate(1);
    this.prevPos.copy(this.pos);
    this.prevHeading = this.heading;
    this.renderPos.copy(this.pos);
    this.renderHeading = this.heading;
  }

  reset() {
    this.vx = 0;
    this.vz = 0;
    this.nitro = 0;
    this.nitroActive = false;
    this.progress = 0;
    this.lapsDone = 0;
    this.finished = false;
    this.finishTime = 0;
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = Infinity;
    this.speed = 0; // signed forward speed
    this.slip = 0;
    this.drift = 0;
    this.latAccel = 0;
    this.longAccel = 0;
    this.wheelSpin = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.pitch = 0;
    this.wallTimer = 0;
    this.wallImpact = 0;
    this.hitImpact = 0;
    this.wrongWay = 0;
    this.visualSteer = 0;
    this.frozen = false;
    this.endCrash();
    // online only: left the race / not heard from lately / out of time
    this.gone = false;
    this.absent = false;
    this.dnf = false;
  }

  /** Place on the track at arc length s, lateral d, facing along the track. */
  place(s, d) {
    const fr = this.track.frameAt(s);
    this.pos.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
    this.heading = fr.heading;
    this.vx = this.vz = 0;
    this.track.project(this.pos.x, this.pos.z, -1, this.proj, fr.y);
    this.progress = this.track.deltaS(0, this.proj.s);
    this.snapRender();
    this.syncModel(0);
  }

  get speedAbs() {
    return Math.hypot(this.vx, this.vz);
  }

  /** Fixed-step physics update. */
  step(dt) {
    const P = PHYS;
    const st = this.stats;
    const c = this.controls;
    const tr = this.track;
    this.prevPos.copy(this.pos);
    this.prevHeading = this.heading;

    // ---- steering smoothing (keyboard -> analogue feel)
    const target = c.steer;
    const rate = Math.abs(target) > Math.abs(this.steerSmooth) ? 4.2 : 7.0;
    this.steerSmooth += THREE.MathUtils.clamp(target - this.steerSmooth, -rate * dt, rate * dt);

    const h = this.heading;
    let fx = Math.sin(h);
    let fz = Math.cos(h);
    let rx = -Math.cos(h);
    let rz = Math.sin(h);
    let vf = this.vx * fx + this.vz * fz;
    let vl = this.vx * rx + this.vz * rz;

    // ---- nitro
    const nitroOn = !this.frozen && c.nitro && this.nitro > 0.005;
    this.nitroActive = nitroOn;
    if (nitroOn) this.nitro = Math.max(0, this.nitro - P.nitroDrain * dt);

    // ---- longitudinal
    const vmax = (nitroOn ? P.nitroTop : P.topSpeed) * st.topSpeed * this.skill;
    const accel = (nitroOn ? P.nitroAccel : P.accel) * st.accel * (0.92 + 0.08 * this.skill);
    let a = 0;
    const throttle = this.frozen ? 0 : c.throttle;
    const brake = this.frozen ? 0 : c.brake;
    if ((throttle > 0 || nitroOn) && vf > -0.5) {
      const ratio = Math.max(0, vf) / vmax;
      a += accel * Math.max(throttle, nitroOn ? 1 : 0) * Math.max(0, 1 - Math.pow(ratio, 1.7));
    }
    if (brake > 0) {
      if (vf > 0.4) a -= P.brake * brake;
      else if (vf > -P.reverseTop) a -= P.reverseAccel * brake;
    }
    if (throttle === 0 && brake === 0 && !nitroOn) a -= Math.sign(vf) * P.coast;
    if (vf > vmax) a -= (vf - vmax) * 0.9; // bleed off after nitro
    if (throttle > 0 && vf < -0.5) a += P.brake * 0.8; // throttle while rolling back = brake
    // slope: gravity along the road
    a -= 9.81 * 0.5 * tr.slope[this.proj.index] * Math.sign(fx * tr.tx[this.proj.index] + fz * tr.tz[this.proj.index]);

    let vfNew = vf + a * dt;
    if (throttle === 0 && brake === 0 && vf !== 0 && Math.sign(vfNew) !== Math.sign(vf)) vfNew = 0;

    // ---- steering: grip-limited yaw (understeer when too fast)
    const absV = Math.abs(vfNew);
    const handling = st.handling * this.gripMul;
    const steerYaw = this.steerSmooth * P.maxYaw * handling * Math.min(1, absV / 4.5) / (1 + Math.pow(absV / 26, 2) * 0.85);
    const gripLimit = (P.grip * P.surfaceGrip * handling) / Math.max(absV, 1);
    const yaw = THREE.MathUtils.clamp(steerYaw, -gripLimit, gripLimit);
    this.slip = Math.max(0, Math.abs(steerYaw) - Math.abs(yaw)) * Math.sign(steerYaw);
    // scrub speed while sliding
    if (Math.abs(this.slip) > 0.02) vfNew -= Math.sign(vfNew) * Math.min(Math.abs(vfNew), Math.abs(this.slip) * absV * 0.9 * dt);
    const dir = vfNew >= 0 ? 1 : -1;
    const newH = h - yaw * dir * dt;
    this.heading = wrapAngle(newH);

    // ---- lateral grip on residual sideways velocity (after bumps)
    const maxDv = P.grip * P.surfaceGrip * 0.9 * dt;
    vl -= THREE.MathUtils.clamp(vl, -maxDv, maxDv);

    // recompose in the new heading frame (velocity follows the nose)
    fx = Math.sin(this.heading);
    fz = Math.cos(this.heading);
    rx = -Math.cos(this.heading);
    rz = Math.sin(this.heading);
    this.longAccel = (vfNew - vf) / dt;
    // centripetal acceleration along the auto's right vector (+ while turning right)
    this.latAccel = THREE.MathUtils.lerp(this.latAccel, yaw * dir * vfNew, 0.2);
    this.vx = fx * vfNew + rx * vl;
    this.vz = fz * vfNew + rz * vl;
    this.speed = vfNew;

    // ---- integrate
    const prevS = this.proj.s;
    this.pos.x += this.vx * dt;
    this.pos.z += this.vz * dt;

    // ---- stay on the track: walls at the kerbs / parapets
    tr.project(this.pos.x, this.pos.z, this.proj.index, this.proj);
    const limit = tr.halfWidth - P.halfWidth;
    const d = this.proj.d;
    if (Math.abs(d) > limit) {
      const fr = tr.frameAt(this.proj.s, _fr);
      const side = Math.sign(d);
      const nx = fr.rx * side;
      const nz = fr.rz * side;
      const pen = Math.abs(d) - limit;
      this.pos.x -= nx * pen;
      this.pos.z -= nz * pen;
      const vn = this.vx * nx + this.vz * nz;
      if (vn > 0) {
        this.vx -= nx * vn * 1.3;
        this.vz -= nz * vn * 1.3;
        this.wallImpact = Math.max(this.wallImpact, vn);
      }
      // scraping friction
      const fric = Math.min(1, (1.6 + vn * 0.35) * dt);
      this.vx *= 1 - fric;
      this.vz *= 1 - fric;
      // steer the nose back along the wall
      const along = Math.sign(Math.sin(this.heading) * fr.tx + Math.cos(this.heading) * fr.tz) || 1;
      const wallHeading = along > 0 ? fr.heading : wrapAngle(fr.heading + Math.PI);
      this.heading = wrapAngle(this.heading + wrapAngle(wallHeading - this.heading) * Math.min(1, 4 * dt));
      this.wallTimer = 0.12;
      this.proj.d = side * limit;
    }
    this.wallTimer = Math.max(0, this.wallTimer - dt);
    this.pos.y = this.proj.y;

    // ---- progress along the lap
    this.progress += tr.deltaS(prevS, this.proj.s);

    // ---- wrong-way detection
    const fwdDot = Math.sin(this.heading) * tr.tx[this.proj.index] + Math.cos(this.heading) * tr.tz[this.proj.index];
    if (fwdDot < -0.35 && Math.abs(vfNew) > 3) this.wrongWay += dt;
    else this.wrongWay = Math.max(0, this.wrongWay - dt * 2);
  }

  /**
   * Flipped by a hit (see CrashBody): the body tumbles until it rights
   * itself, and nothing else drives the auto meanwhile.
   */
  startCrash(body) {
    this.crash = body;
    this.nitroActive = false;
    this.controls.throttle = this.controls.brake = this.controls.steer = 0;
    this.controls.nitro = false;
  }

  /** Back on its wheels (or the race was reset): ordinary driving again. */
  endCrash() {
    const body = this.crash;
    this.crash = null;
    const blob = this.model.blob;
    if (blob && !blob.matrixAutoUpdate) blob.matrixAutoUpdate = true;
    if (!body) return;
    this.vx = this.vz = 0;
    this.speed = 0;
    this.steerSmooth = 0;
    this.roll = this.rollVel = this.pitch = 0;
    this.wrongWay = 0;
    this.snapRender();
  }

  /** Put the vehicle back on the racing line (R key / stuck). */
  rescue() {
    if (this.crash) return; // still tumbling: it gets up by itself
    const s = this.proj.s;
    const fr = this.track.frameAt(s);
    const d = THREE.MathUtils.clamp(this.proj.d, -3, 3);
    this.pos.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
    this.heading = fr.heading;
    this.vx = this.vz = 0;
    this.track.project(this.pos.x, this.pos.z, this.proj.index, this.proj);
    this.snapRender();
  }

  /** Visual update: pose, wheels, lean, lights. */
  syncModel(dt) {
    if (this.crash) return this._syncCrash(dt);
    const m = this.model;
    const tr = this.track;
    const i = this.proj.index;
    // visual slide angle when the tyres are past their grip
    this.drift = THREE.MathUtils.lerp(this.drift, THREE.MathUtils.clamp(-this.slip * 0.55, -0.4, 0.4), 1 - Math.exp(-dt * 6));
    m.root.position.copy(this.renderPos);
    // road bumps (the old-town road is rougher)
    const rough = tr.zones[tr.zoneIndex[i]].style === 'bazaar' ? 0.018 : 0.008;
    const t = performance.now() * 0.001;
    const spd = Math.abs(this.speed);
    m.root.position.y += Math.sin(t * 23 + this.renderPos.x) * Math.sin(t * 17 + this.renderPos.z) * rough * Math.min(1, spd / 10);
    // pitch from road slope + acceleration squat
    const h = this.renderHeading;
    const fwd = Math.sin(h) * tr.tx[i] + Math.cos(h) * tr.tz[i];
    const slopePitch = Math.atan(tr.slope[i] * fwd);
    const squat = THREE.MathUtils.clamp(-this.longAccel * 0.004, -0.05, 0.05);
    this.pitch = THREE.MathUtils.lerp(this.pitch, squat, 1 - Math.exp(-dt * 6));
    m.root.rotation.set(-(slopePitch + this.pitch), h + this.drift, 0, 'YXZ');

    // body lean: autos lean out in corners, and can lift a wheel when pushed
    let targetRoll = THREE.MathUtils.clamp(-this.latAccel * 0.0055, -0.1, 0.1);
    const excess = Math.abs(this.latAccel) - 13;
    if (excess > 0) targetRoll += -Math.sign(this.latAccel) * Math.min(0.2, excess * 0.04);
    // spring-damper
    const k = 60;
    const damp = 9;
    this.rollVel += ((targetRoll - this.roll) * k - this.rollVel * damp) * dt;
    this.roll += this.rollVel * dt;
    const side = this.roll < 0 ? 1 : -1;
    m.pivot.position.x = side * 0.62;
    m.chassis.position.x = -side * 0.62;
    m.pivot.rotation.z = this.roll;

    // wheels + steering
    this.wheelSpin += (this.speed * dt) / 0.23;
    for (const w of m.rearWheels) w.rotation.x = this.wheelSpin;
    m.frontWheel.rotation.x = this.wheelSpin;
    this.visualSteer = THREE.MathUtils.lerp(this.visualSteer, -this.steerSmooth * 0.5, 1 - Math.exp(-dt * 12));
    m.front.rotation.y = this.visualSteer;
    m.handle.rotation.y = this.visualSteer * 0.9;

    // lights
    const braking = this.controls.brake > 0 && this.speed > 0.5;
    m.tailMat.color.setRGB(1, 0.08, 0.05).multiplyScalar(braking ? 5 : 1.6);
    for (const g of m.tailGlows) g.material.opacity = braking ? 1 : 0.5;
  }

  /** The tumbling body's pose; its shadow stays flat on the road below. */
  _syncCrash(dt) {
    const m = this.model;
    const c = this.crash;
    c.renderOrigin(m.root.position);
    m.root.quaternion.copy(c.renderQ);
    m.pivot.rotation.z = 0;
    m.pivot.position.x = 0;
    m.chassis.position.x = 0;
    // free wheels keep spinning down; the front fork flops about
    this.wheelSpin += c.grounded ? 0 : dt * 14;
    for (const w of m.rearWheels) w.rotation.x = this.wheelSpin;
    m.frontWheel.rotation.x = this.wheelSpin * 1.1;
    this.visualSteer = Math.sin(c.t * 11) * 0.45 * Math.max(0, 1 - c.t / 3);
    m.front.rotation.y = this.visualSteer;
    m.handle.rotation.y = this.visualSteer * 0.9;
    m.tailMat.color.setRGB(1, 0.08, 0.05).multiplyScalar(1.6);
    const blob = m.blob;
    if (blob) {
      const rp = c.renderPos;
      const gy = c.groundY(rp.x, rp.z);
      const lift = Math.max(0, rp.y - COM.y - gy);
      const k = Math.max(0.35, 1 - lift * 0.25);
      m.root.updateMatrix();
      _crashM.compose(_crashP.set(rp.x, gy + 0.03, rp.z), _crashQ.setFromEuler(_crashE.set(-Math.PI / 2, 0, -this.heading, 'YXZ')), _crashS.set(k, k, 1));
      blob.matrix.copy(m.root.matrix).invert().multiply(_crashM);
      blob.matrixAutoUpdate = false;
    }
  }

  /** World position of a point given in the model's local frame. */
  localToWorld(local, out) {
    return out.copy(local).applyMatrix4(this.model.root.matrixWorld);
  }
}

const _fr = {};
const _crashM = new THREE.Matrix4();
const _crashP = new THREE.Vector3();
const _crashQ = new THREE.Quaternion();
const _crashE = new THREE.Euler();
const _crashS = new THREE.Vector3();

/**
 * Circle-based collisions between vehicles (two circles each). In an online
 * race a friend's auto (`remote`) is only ever moved by their own browser,
 * so here it is an immovable body and the local auto takes the whole push.
 * So is a tumbling wreck (`crash`): its flight is the same in every browser,
 * so nothing bumping into it may change it.
 */
export function collideVehicles(vehicles, onHit) {
  const P = PHYS;
  const n = vehicles.length;
  for (let a = 0; a < n; a++) {
    const A = vehicles[a];
    if (A.absent) continue;
    const fixedA = A.remote || !!A.crash;
    for (let b = a + 1; b < n; b++) {
      const B = vehicles[b];
      const fixedB = B.remote || !!B.crash;
      if (B.absent || (fixedA && fixedB)) continue;
      if (Math.abs(A.pos.y - B.pos.y) > 2) continue;
      const wa = fixedA ? 0 : fixedB ? 1 : 0.5; // share of the push
      const wb = fixedB ? 0 : fixedA ? 1 : 0.5;
      const dx0 = B.pos.x - A.pos.x;
      const dz0 = B.pos.z - A.pos.z;
      if (dx0 * dx0 + dz0 * dz0 > 16) continue;
      for (const ca of [-1, 1]) {
        for (const cbb of [-1, 1]) {
          const ax = A.pos.x + Math.sin(A.heading) * P.circleOffset * ca;
          const az = A.pos.z + Math.cos(A.heading) * P.circleOffset * ca;
          const bx = B.pos.x + Math.sin(B.heading) * P.circleOffset * cbb;
          const bz = B.pos.z + Math.cos(B.heading) * P.circleOffset * cbb;
          let dx = bx - ax;
          let dz = bz - az;
          const d2 = dx * dx + dz * dz;
          const minD = P.radius * 2;
          if (d2 >= minD * minD || d2 < 1e-6) continue;
          const d = Math.sqrt(d2);
          dx /= d;
          dz /= d;
          const pen = minD - d;
          A.pos.x -= dx * pen * wa;
          A.pos.z -= dz * pen * wa;
          B.pos.x += dx * pen * wb;
          B.pos.z += dz * pen * wb;
          const rv = (B.vx - A.vx) * dx + (B.vz - A.vz) * dz;
          if (rv < 0) {
            // restitution-ish, equal mass: each auto takes its own half of
            // the impulse (a remote one gets its half in its own browser)
            const j = -rv * 0.6;
            // a little spin for drama
            const spin = THREE.MathUtils.clamp(-rv * 0.012, 0, 0.06);
            if (wa) {
              A.vx -= dx * j;
              A.vz -= dz * j;
              A.heading = wrapAngle(A.heading + spin * ca * cbb);
            }
            if (wb) {
              B.vx += dx * j;
              B.vz += dz * j;
              B.heading = wrapAngle(B.heading - spin * ca * cbb);
            }
            A.hitImpact = Math.max(A.hitImpact, -rv);
            B.hitImpact = Math.max(B.hitImpact, -rv);
            onHit?.(A, B, -rv, tmpV.set((ax + bx) / 2, A.pos.y + 0.6, (az + bz) / 2));
          }
        }
      }
    }
  }
}
