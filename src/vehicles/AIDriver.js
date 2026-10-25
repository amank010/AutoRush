import * as THREE from 'three';
import { PHYS } from './Vehicle.js';

/**
 * Per-track data shared by all AI drivers: an ideal racing line (lateral
 * offset toward the inside of bends) and a speed profile that brakes in
 * time for every corner.
 */
export class RacingData {
  constructor(track) {
    const N = track.N;
    const ds = track.ds;
    // wide-smoothed curvature
    const curvS = new Float32Array(N);
    const W = 18;
    for (let i = 0; i < N; i++) {
      let acc = 0;
      for (let k = -W; k <= W; k++) acc += track.curv[(i + k + N) % N];
      curvS[i] = acc / (2 * W + 1);
    }
    // racing line: toward the inside (left bend -> negative d)
    const raw = new Float32Array(N);
    const lim = track.halfWidth - 2.4; // (4.6 on a standard 7 m half-width)
    for (let i = 0; i < N; i++) raw[i] = THREE.MathUtils.clamp(-curvS[(i + 8) % N] * 190, -lim, lim);
    this.line = new Float32Array(N);
    const W2 = 22;
    for (let i = 0; i < N; i++) {
      let acc = 0;
      for (let k = -W2; k <= W2; k++) acc += raw[(i + k + N) % N];
      this.line[i] = acc / (2 * W2 + 1);
    }
    // speed profile: corner limit, then braking pass backwards around the loop
    const grip = PHYS.grip * 0.92;
    const brake = PHYS.brake * 0.55;
    const v = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const k = Math.max(Math.abs(track.curv[i]), 1e-4);
      v[i] = Math.min(60, Math.sqrt(grip / k));
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = N - 1; i >= 0; i--) {
        const next = v[(i + 1) % N];
        v[i] = Math.min(v[i], Math.sqrt(next * next + 2 * brake * ds));
      }
    }
    this.speed = v;
    this.N = N;
  }
}

const tmp = new THREE.Vector3();

export class AIDriver {
  constructor(vehicle, track, data, rnd, difficulty = 'normal') {
    this.v = vehicle;
    this.track = track;
    this.data = data;
    this.rnd = rnd;
    const diff = { easy: 0.86, normal: 0.95, hard: 1.03 }[difficulty] ?? 0.95;
    this.baseSkill = diff * (0.97 + rnd() * 0.06);
    this.cornerSkill = { easy: 0.86, normal: 0.94, hard: 1.0 }[difficulty] * (0.96 + rnd() * 0.06);
    this.aggression = 0.3 + rnd() * 0.7;
    this.lanePref = (rnd() - 0.5) * 4;
    this.laneTimer = 2 + rnd() * 4;
    this.nitroTimer = 0;
    this.hornCooldown = 3 + rnd() * 5;
    this.stuckTime = 0;
    this.difficulty = difficulty;
    vehicle.skill = this.baseSkill;
    vehicle.gripMul = this.cornerSkill;
  }

  /** Along a shortcut's lane at a steady pace, back out onto the race road. */
  _followLane(sc, c) {
    const v = this.v;
    const sp = v.scProj;
    const k = Math.min(sc.N - 1, sp.index + 9);
    const want = Math.atan2(sc.x[k] - v.pos.x, sc.z[k] - v.pos.z);
    const ang = THREE.MathUtils.euclideanModulo(want - v.heading + Math.PI, Math.PI * 2) - Math.PI;
    c.steer = THREE.MathUtils.clamp(-ang * 2.4, -1, 1);
    c.throttle = v.speed < 11 ? 0.8 : 0;
    c.brake = v.speed > 14 ? 0.4 : 0;
    c.nitro = false;
  }

  update(dt, vehicles, player, onHorn) {
    const v = this.v;
    const tr = this.track;
    const data = this.data;
    const c = v.controls;
    if (v.frozen || v.crash) {
      c.throttle = 0;
      c.brake = 0;
      c.steer = 0;
      c.nitro = false;
      this.stuckTime = 0;
      this.nitroTimer = 0;
      return;
    }
    if (v.sc) return this._followLane(v.sc, c); // (the player's auto, finished in a shortcut)
    const s = v.proj.s;
    const speed = Math.max(0, v.speed);

    // ---- choose a lane
    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTimer = 2.5 + this.rnd() * 5;
      const spread = this.track.halfWidth - 3.8; // (3.2 on a standard road)
      this.lanePref = THREE.MathUtils.clamp(this.lanePref + (this.rnd() - 0.5) * 3, -spread, spread);
    }
    const look = 7 + speed * 0.42;
    const iAhead = tr.indexAt(s + look);
    let dTarget = data.line[iAhead] * (0.7 + 0.3 * this.aggression) + this.lanePref * 0.6;

    // ---- avoid / overtake traffic ahead (a tumbling wreck: swerve early and wide)
    let followSpeed = Infinity;
    for (const o of vehicles) {
      const wreck = !!o.crash;
      if (o === v || o.absent || Math.abs(o.pos.y - v.pos.y) > (wreck ? 3 : 2)) continue;
      const gap = tr.deltaS(s, o.proj.s);
      if (gap <= (wreck ? -2.5 : 0) || gap > (wreck ? 32 : 18)) continue;
      const lat = o.proj.d - v.proj.d;
      if (Math.abs(lat) < (wreck ? 3.4 : 2.3)) {
        // pick the side with more room
        const goLeft = o.proj.d > 0.5 ? true : o.proj.d < -0.5 ? false : this.lanePref < 0;
        dTarget = o.proj.d + (goLeft ? -1 : 1) * (wreck ? 3.8 : 3.1);
        if (!wreck && gap < 7) followSpeed = Math.min(followSpeed, Math.max(0, o.speed) + gap * 0.6);
        // boxed in behind a wreck: brake rather than plough into it
        if (wreck && gap < 9 && Math.abs(lat) < 1.9) followSpeed = Math.min(followSpeed, 9 + gap * 1.6);
      }
    }
    dTarget = THREE.MathUtils.clamp(dTarget, -tr.halfWidth + 1.3, tr.halfWidth - 1.3);

    // ---- steer toward a look-ahead point (pure pursuit)
    tr.pointAt(s + look, dTarget, tmp);
    const dx = tmp.x - v.pos.x;
    const dz = tmp.z - v.pos.z;
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const rx = -Math.cos(v.heading);
    const rz = Math.sin(v.heading);
    const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
    c.steer = THREE.MathUtils.clamp(ang * 2.6, -1, 1);

    // ---- rubber band: keep the pack together around the player
    if (player) {
      const gap = player.progress - v.progress; // + if AI behind the player
      const band = { easy: 0.05, normal: 0.07, hard: 0.09 }[this.difficulty] ?? 0.07;
      const adj = THREE.MathUtils.clamp(gap / 350, -1, 1) * band;
      v.skill = THREE.MathUtils.lerp(v.skill, this.baseSkill * (1 + adj), dt * 0.5);
    }

    // ---- speed control from the profile
    // corner speeds scale with the square root of available grip (wet roads)
    let target = data.speed[tr.indexAt(s + 4)] * this.cornerSkill * Math.sqrt(PHYS.surfaceGrip);
    target = Math.min(target, followSpeed, PHYS.topSpeed * v.stats.topSpeed * v.skill * (v.nitroActive ? 1.45 : 1));
    c.throttle = speed < target - 0.3 ? 1 : 0;
    c.brake = speed > target + 1.2 ? THREE.MathUtils.clamp((speed - target) / 6, 0.25, 1) : 0;

    // ---- nitro on long straights
    this.nitroTimer -= dt;
    if (this.nitroTimer > 0) c.nitro = true;
    else {
      c.nitro = false;
      if (v.nitro > 0.3 && speed > 20) {
        const straight = data.speed[tr.indexAt(s + 60)] > 38 && data.speed[tr.indexAt(s + 120)] > 36;
        if (straight && this.rnd() < dt * (0.4 + this.aggression)) this.nitroTimer = 1.2 + this.rnd() * 1.8;
      }
    }

    // ---- honk at the player when stuck behind them (very Delhi)
    this.hornCooldown -= dt;
    if (player && this.hornCooldown <= 0) {
      const gap = tr.deltaS(s, player.proj.s);
      if (gap > 0 && gap < 12 && Math.abs(player.proj.d - v.proj.d) < 2.5) {
        onHorn?.(v);
        this.hornCooldown = 4 + this.rnd() * 6;
      }
    }

    // ---- unstick after a crash
    if (speed < 1.5 && !v.frozen) this.stuckTime += dt;
    else this.stuckTime = 0;
    if (this.stuckTime > 2.5 || v.wrongWay > 1.5) {
      v.rescue();
      this.stuckTime = 0;
      v.wrongWay = 0;
    }
  }
}
