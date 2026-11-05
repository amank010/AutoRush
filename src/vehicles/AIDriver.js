import * as THREE from 'three';
import { PHYS } from './Vehicle.js';
import { Lanes, LanePlan, CROSS_SPEED } from './lanes.js';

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
    this.lanes = new Lanes(track); // (and the far carriageways, once the corridor is built)
  }
}

const FAR_SHARE = 0.4; // of a field that goes down the far side of a two-way road (more: the bold ones)
const FAR_PACE = 0.05; // (see baseSkill)

const tmp = new THREE.Vector3();

export class AIDriver {
  constructor(vehicle, track, data, rnd, difficulty = 'normal') {
    this.v = vehicle;
    this.track = track;
    this.data = data;
    this.rnd = rnd;
    const diff = { easy: 0.86, normal: 0.95, hard: 1.03 }[difficulty] ?? 0.95;
    // (going over a median costs time: a little more pace the more two-way road a lap has, so the
    // far side is a choice of line, not a handicap that hands the race to the player)
    this.baseSkill = diff * (0.97 + rnd() * 0.06) * (vehicle.isPlayer ? 1 : 1 + FAR_PACE * data.lanes.share);
    this.cornerSkill = { easy: 0.86, normal: 0.94, hard: 1.0 }[difficulty] * (0.96 + rnd() * 0.06);
    this.aggression = 0.3 + rnd() * 0.7;
    this.plan = new LanePlan(data.lanes, rnd);
    this.laneTimer = 2 + rnd() * 4;
    this.run = -1; // the stretch of two-way road it is on
    this.sideTimer = 0; // s until it thinks again about which side of that road to race
    this.goal = null; // the nitro canister it is going for
    this.seekT = rnd(); // s until it next looks for one
    this.edgeCheck = 0; // s until it next looks along its line for something solid
    this.dodge = 0; // s left steering clear of it
    this.nitroTimer = 0;
    this.hornCooldown = 3 + rnd() * 5;
    this.stuckTime = 0;
    this.backUp = 0; // s left reversing away from something it has nosed up against
    this.goSide = 0; // which way round that something it is going
    this.difficulty = difficulty;
    vehicle.skill = this.baseSkill;
    vehicle.gripMul = this.cornerSkill;
  }

  /**
   * Low on nitro, it looks out for a canister down the road: on its own side, or
   * over on the far carriageway of a two-way road (further off: going over takes
   * a while). One driver to a canister, or the field all makes for the same one.
   */
  _seekNitro(dt, s, pickups) {
    this.seekT -= dt;
    if (this.seekT > 0) return;
    this.seekT = 0.3;
    if (this.goal && (!this.goal.active || this.track.deltaS(s, this.goal.s) < 0)) this.goal = null;
    const v = this.v;
    if (this.goal || !pickups || v.isPlayer || v.nitro > 0.8) return;
    // (not every driver is always on the lookout)
    if (this.rnd() > 0.3 + 0.7 * this.aggression) {
      this.seekT = 1.5;
      return;
    }
    const tr = this.track;
    const L = this.data.lanes;
    const plan = this.plan;
    let best = null;
    let bestCost = Infinity;
    for (const it of pickups.items) {
      if (!it.active || (it.claim && it.claim !== this && it.claim.goal === it)) continue;
      const gap = tr.deltaS(s, it.s);
      const far = L.isFar(tr.indexAt(it.s), it.d);
      const over = far !== plan.onFar;
      if (gap < 8 || gap > (over ? 180 : 70)) continue;
      // (over on the other side only with road left to get there, and not straight back again)
      if (over && (gap < 60 || plan.since < 6 || L.left(tr.indexAt(s)) < gap + 80)) continue;
      const cost = gap + Math.abs(it.d - v.proj.d) * (over ? 1.1 : 3);
      if (cost < bestCost) {
        bestCost = cost;
        best = it;
      }
    }
    if (best) {
      this.goal = best;
      best.claim = this;
    }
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

  update(dt, vehicles, player, onHorn, pickups = null) {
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
      this.backUp = 0;
      return;
    }
    if (v.sc) return this._followLane(v.sc, c); // (the player's auto, finished in a shortcut)
    const s = v.proj.s;
    const speed = Math.max(0, v.speed);
    // nosed up against something: back off a little, wheels turned to swing the nose out
    if (this.backUp > 0) {
      this.backUp -= dt;
      c.throttle = 0;
      c.brake = 1;
      c.steer = -this.goSide;
      c.nitro = false;
      return;
    }

    // ---- which side of a two-way road, and which lane: the field spreads out
    // across the whole road, the way real traffic does, each holding its lane
    // until there's a reason to change (not just the one racing line)
    const plan = this.plan;
    const run = data.lanes.runOf[tr.indexAt(s + 8)];
    this.sideTimer -= dt;
    if (run !== this.run || (run >= 0 && this.sideTimer <= 0)) {
      this.run = run;
      this.sideTimer = 9 + this.rnd() * 12;
      // (the player's autopilot keeps to the race road)
      plan.wantFar = run >= 0 && !v.isPlayer && this.rnd() < FAR_SHARE + 0.25 * this.aggression;
    }
    this._seekNitro(dt, s, pickups);
    const goal = this.goal;
    if (goal) plan.wantFar = data.lanes.isFar(tr.indexAt(goal.s), goal.d);
    // (over a median it follows its line closely: nothing cut across the way it checked)
    let look = plan.cross ? Math.max(8, speed * 0.33) : 7 + speed * 0.42;
    const iAhead = tr.indexAt(s + look);
    plan.others = vehicles;
    plan.update(dt, v, s, look);
    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTimer = 3 + this.rnd() * 5;
      if (!plan.cross) plan.pickLane(v, s, vehicles);
    }
    const c0 = plan.c0; // the carriageway it is on
    const chw = plan.chw;
    let dTarget = plan.cross ? plan.d : plan.d + data.line[iAhead] * (0.45 + 0.3 * this.aggression);
    // lined up on the canister it's going for, once on the right side of the road
    if (goal && !plan.cross && plan.onFar === plan.wantFar) {
      const gap = tr.deltaS(s, goal.s);
      if (gap < 60) dTarget = THREE.MathUtils.lerp(goal.d, dTarget, THREE.MathUtils.smoothstep(gap, 25, 60));
    }

    // ---- avoid / overtake traffic ahead (a tumbling wreck: swerve early and wide)
    let followSpeed = Infinity;
    let wall = null; // the nearest thing dead ahead that is (nearly) stopped
    // (a police roadblock coming up: its jeeps are one thing to get past, by the gap: below)
    const block = tr.blockade;
    const toBlock = block ? tr.deltaS(s, block.s) : Infinity;
    // (over on the other carriageway it just drives past)
    const threading = toBlock > -4 && toBlock < 70 && !plan.onFar;
    for (const o of vehicles) {
      const wreck = !!o.crash;
      if (o === v || o.absent || (threading && o.parked) || Math.abs(o.pos.y - v.pos.y) > (wreck ? 3 : 2)) continue;
      const gap = tr.deltaS(s, o.proj.s);
      if (gap <= (wreck ? -2.5 : 0) || gap > (wreck ? 32 : 18)) continue;
      const lat = o.proj.d - v.proj.d;
      if (Math.abs(lat) < (wreck ? 3.4 : 2.3)) {
        // pick the side with more room
        const oc = o.proj.d - c0;
        const goLeft = oc > 0.5 ? true : oc < -0.5 ? false : plan.lane < data.lanes.count / 2;
        if (!plan.cross) dTarget = o.proj.d + (goLeft ? -1 : 1) * (wreck ? 3.8 : 3.1);
        // only what it would really hit slows it: with room to get by (alongside, say)
        // it just drives on past, and never slows for it down to a standstill
        if (!wreck && gap < 7 && Math.abs(lat) < v.halfW + o.halfW + 0.15) {
          const creep = o.speedAbs < 3; // (stopped: keep rolling while the wheels turn it round)
          followSpeed = Math.min(followSpeed, Math.max(creep ? 3 : 0, Math.max(0, o.speed) + gap * 0.6));
          if (creep && (!wall || gap < wall.gap)) wall = { gap, side: goLeft ? 1 : -1 };
        }
        // boxed in behind a wreck: brake rather than plough into it
        if (wreck && gap < 9 && Math.abs(lat) < 1.9) followSpeed = Math.min(followSpeed, 9 + gap * 1.6);
      }
    }
    if (threading) {
      dTarget = block.d;
      followSpeed = Math.min(followSpeed, 15 + Math.max(0, toBlock) * 0.35);
    }
    // something solid standing out from the kerb on its line: keep off it
    this.edgeCheck -= dt;
    if (this.edgeCheck <= 0 && tr.solids && !plan.cross) {
      this.edgeCheck = 0.15;
      tr.pointAt(s + 5 + speed * 0.55, dTarget, tmp);
      if (!tr.solids.clearAt(tmp.x, tmp.z, tmp.y, 1.25)) this.dodge = 1.1;
    }
    if (this.dodge > 0) {
      this.dodge -= dt;
      if (!plan.cross) dTarget -= Math.sign(dTarget - c0 || 1) * 3;
    }
    // on its carriageway (midway across a median: wherever the planned way goes),
    // and clear of the barriers easing it back where the far side ends
    if (!plan.cross) dTarget = THREE.MathUtils.clamp(dTarget, c0 - chw + 1.3, c0 + chw - 1.3);
    if (threading) dTarget = block.d;
    if (tr.wallR) dTarget = Math.min(dTarget, tr.wallR[iAhead] - v.halfW - 0.6);
    // (right behind something stopped: turn in sharply, there's little road to do it in)
    if (wall) look = Math.min(look, 2.5 + wall.gap * 0.6);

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
    if (plan.cross) target = Math.min(target, CROSS_SPEED);
    // (the far carriageway is on the bend's inside or outside: tighter or wider than the race road)
    if (plan.onFar) target *= Math.sqrt(THREE.MathUtils.clamp(1 + tr.curv[iAhead] * v.proj.d, 0.45, 1.5));
    target = Math.min(target, followSpeed, PHYS.topSpeed * v.stats.topSpeed * v.skill * (v.nitroActive ? 1.45 : 1));
    c.throttle = speed < target - 0.3 ? 1 : 0;
    c.brake = speed > target + 1.2 ? THREE.MathUtils.clamp((speed - target) / 6, 0.25, 1) : 0;

    // ---- nitro on long straights
    this.nitroTimer -= dt;
    // (not over a median, which it takes steady)
    if (this.nitroTimer > 0 && !plan.cross) c.nitro = true;
    else {
      c.nitro = false;
      if (v.nitro > 0.3 && speed > 20 && !plan.cross) {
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
    // nose against something stopped: reverse off it and go round, as a driver would
    if (wall && this.stuckTime > 0.7 && !threading) {
      this.goSide = wall.side;
      this.backUp = 0.9;
      this.stuckTime = 0;
      return;
    }
    if (this.stuckTime > 2.5 || v.wrongWay > 1.5) {
      // (jammed at a police roadblock: out the far side of it, the race goes on)
      if (threading) v.rescue(toBlock + 7, block.d);
      else v.rescue();
      this.stuckTime = 0;
      v.wrongWay = 0;
    }
  }
}
