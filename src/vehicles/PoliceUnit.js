import * as THREE from 'three';
import { Vehicle } from './Vehicle.js';
import { wrapAngle } from '../track/Track.js';
import { flashLights } from './policeLights.js';
import { lamps, TAIL } from './lamps.js';

/**
 * What each kind of police vehicle is like. A jeep is heavy (it shoves an
 * auto about), quick on a straight and clumsy in a corner; a bike is light,
 * nimble, and goes down when it is hit hard.
 * size: half width, collision circles (as an auto's two), roof height; stats:
 * as a livery's (multiplying PHYS: both have far more engine than a
 * three-wheeler); spinAt: m/s of a hit that spins it out.
 */
export const UNITS = {
  jeep: { halfW: 0.92, radius: 0.88, circleOffset: 1.22, top: 2.3, mass: 2.2, stats: { topSpeed: 1.25, accel: 1.3, handling: 0.9 }, spinAt: 13 },
  bike: { halfW: 0.42, radius: 0.44, circleOffset: 0.55, top: 1.75, mass: 0.7, stats: { topSpeed: 1.3, accel: 1.55, handling: 1.12 }, spinAt: 7.5 },
};

/**
 * A police jeep or bike: an ordinary vehicle on the road (the autos'
 * physics), drawn its own way. It can be spun out by a hard hit, and runs
 * its lights and siren while it is chasing.
 */
export class PoliceUnit extends Vehicle {
  constructor({ track, model, seed = 0 }) {
    const type = UNITS[model.kind];
    super({ track, model, livery: { id: `police-${model.kind}`, name: 'Police', body: '#f2f0ea', stats: type.stats }, name: 'Police' });
    this.kind = model.kind;
    this.type = type;
    this.halfW = type.halfW;
    this.radius = type.radius;
    this.circleOffset = type.circleOffset;
    this.bodyTop = type.top;
    this.mass = type.mass;
    this.police = true;
    this.guns = model.guns || null; // (the pair on its sides: weapons/gunModels.js mountGuns)
    this.planted = true; // (no jumps: a jeep or a bike at speed stays on the road over a crest)
    this.seed = seed;
    this.siren = false; // lights and siren going
    this.inUse = false;
    this.mode = 'idle';
    this.spinT = 0; // s left of a spin-out
    this.spinRate = 0;
    this.tip = 0; // a bike lying over (0 upright .. 1 down)
    this.tipSide = 1;
    this.lean = 0;
    this._stuntsOff();
    model.root.visible = false;
  }

  _stuntsOff() {
    // a bike's wheelie and stoppie: what the driver wants, 0..1 (the model eases to it)
    this.wantWheelie = this.wantStoppie = 0;
    this.wheelieK = this.stoppieK = 0;
    this.driftMax = null;
  }

  reset() {
    super.reset();
    this.spinT = 0;
    this.spinRate = 0;
    this.tip = 0;
    this.lean = 0;
    this.fixed = false;
    this.parked = false;
    this._stuntsOff();
  }

  /**
   * Its engine and tyres as far above an auto's as the auto it's after is above
   * a stock one: upgrades must not leave the police behind. (Top speed follows the
   * player's through Police.update.) Stock: as UNITS has it.
   */
  tuneTo(stats) {
    const t = this.type.stats;
    this.stats = { topSpeed: t.topSpeed, accel: t.accel * (stats?.accel ?? 1), handling: t.handling * (stats?.handling ?? 1) };
  }

  /** Knocked into a spin by a hit (m/s); a bike goes down. */
  spinOut(imp, dir = Math.random() < 0.5 ? -1 : 1) {
    if (this.spinT > 0) return false;
    this.spinT = this.kind === 'bike' ? 2.6 : 1.6 + Math.min(1, imp / 20);
    this.spinRate = dir * (this.kind === 'bike' ? 3.5 : 2.4 + imp * 0.08);
    this.tipSide = dir;
    return true;
  }

  step(dt) {
    if (this.spinT > 0) {
      // nobody at the wheel: it slews round and slides to a stop
      this.spinT -= dt;
      const c = this.controls;
      c.throttle = 0;
      c.steer = 0;
      c.brake = 0.45;
      c.nitro = c.drift = false;
      super.step(dt);
      this.heading = wrapAngle(this.heading + this.spinRate * dt);
      this.spinRate *= Math.exp(-1.6 * dt);
      return;
    }
    super.step(dt);
  }

  /** Visual update: pose, springs or lean, wheels, lights. t: seconds; night: 0..1. */
  syncModel(dt, t = 0, night = 0) {
    const m = this.model;
    if (!m.root.visible && !this.inUse) return;
    const tr = this.track;
    const i = this.proj.index;
    m.root.position.copy(this.renderPos);
    const h = this.renderHeading;
    const fwd = Math.sin(h) * tr.tx[i] + Math.cos(h) * tr.tz[i];
    const slopePitch = this.air ? Math.atan2(this.vy, Math.max(6, Math.abs(this.speed))) * 0.75 : Math.atan(tr.slope[i] * fwd);
    this.bodyPitch = THREE.MathUtils.lerp(this.bodyPitch, slopePitch, 1 - Math.exp(-dt * (this.air ? 2.5 : 16)));
    this.suspVel += (-this.susp * 140 - this.suspVel * 13) * dt;
    this.susp = THREE.MathUtils.clamp(this.susp + this.suspVel * dt, -0.16, 0.08);
    this.stepLag *= Math.exp(-dt * 16);
    m.root.position.y += this.susp * 0.6 + this.stepLag;
    m.root.rotation.set(-this.bodyPitch, h, 0, 'YXZ');
    // a bike lies over when it goes down, and gets back up after
    this.tip += ((this.spinT > 0.4 && this.kind === 'bike' ? 1 : 0) - this.tip) * Math.min(1, dt * (this.spinT > 0 ? 6 : 2.5));
    if (this.kind === 'bike') {
      // leans into the corner, the way a rider does (knee down, in a slide)
      const lim = 0.6 + 0.4 * this.driftAmt;
      const want = THREE.MathUtils.clamp(this.latAccel * 0.05 + this.driftAngle * 0.5, -lim, lim) * (1 - this.tip);
      this.lean += (want - this.lean) * Math.min(1, dt * 8);
      m.body.rotation.z = this.lean + this.tipSide * 1.32 * this.tip;
    } else {
      // the jeep's body rolls out of the corner and squats under braking
      const roll = THREE.MathUtils.clamp(-this.latAccel * 0.004, -0.07, 0.07);
      this.lean += (roll - this.lean) * Math.min(1, dt * 7);
      m.body.rotation.z = this.lean;
      this.pitch = THREE.MathUtils.lerp(this.pitch, THREE.MathUtils.clamp(-this.longAccel * 0.003, -0.04, 0.04), 1 - Math.exp(-dt * 6));
      m.body.rotation.x = -this.pitch;
    }
    this.wheelSpin += (this.speed * dt) / m.wheelR;
    for (const w of m.wheels) w.rotation.x = this.wheelSpin;
    this.visualSteer = THREE.MathUtils.lerp(this.visualSteer, -this.steerSmooth * 0.5, 1 - Math.exp(-dt * 12));
    for (const s of m.steer) s.rotation.y = this.visualSteer;
    this._stuntPose(dt);
    if (m.tailMat) {
      // (the running lights only from dusk, as an auto's: lamps.js)
      const braking = this.controls.brake > 0 && this.speed > 0.5;
      m.tailMat.color.setRGB(1, 0.08, 0.05).multiplyScalar(braking ? TAIL.bright : lamps.on ? TAIL.run : TAIL.dark);
      if (m.tailGlows.length) m.tailGlows[0].material.opacity = braking ? 0.9 : lamps.on ? 0.3 : 0; // (they share one material)
    }
    if (m.headGlows?.length) m.headGlows[0].material.opacity = lamps.on ? 0.55 : 0; // (so do these)
    flashLights(m, this.siren, t + this.seed * 0.37, night);
  }

  /** A bike's wheelie and stoppie: it turns about one axle. */
  _stuntPose(dt) {
    const m = this.model;
    if (!m.rig) return;
    const ease = 1 - Math.exp(-dt * 7);
    this.wheelieK += (this.wantWheelie - this.wheelieK) * ease;
    this.stoppieK += (this.wantStoppie - this.stoppieK) * ease;
    const up = this.wheelieK > this.stoppieK;
    const z = up ? -0.69 : 0.69;
    m.rig.position.set(0, 0, z);
    m.inner.position.set(0, 0, -z);
    m.rig.rotation.set(up ? -0.5 * this.wheelieK : 0.3 * this.stoppieK, 0, 0);
  }
}

