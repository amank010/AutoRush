import * as THREE from 'three';
import { wrapAngle } from '../track/Track.js';
import { surfaceAt } from '../world/corridor.js';

// (poses arrive about 0.3 s old from a server across the world, later when a
// packet is lost and TCP holds back the ones behind it: the prediction has
// to run on well past that, or the auto stops and lunges with every pose)
const AHEAD = 1; // s: predict at full pace this far past the last pose…
const COAST = 0.75; // s: … then slow to a stop over about this long (the poses have dried up)
const BEHIND = 0.25; // s: a pose stamped ahead of our clock is wound back at most this far
const MAX_ACCEL = 10; // m/s²: speeding up or slowing down as between the last two poses…
const SPURT = 0.5; // s: … for at most this long
const MAX_TURN = 3.5; // rad/s: the fastest an auto turns (a drift's swing)
const MAX_ARC = 1; // rad: never predict more turning than this
const ROAD_FROM = 0.4; // s: from this far ahead, ease over to following the road…
const ROAD_FULL = 1; // s: … all the way by here (a driver doesn't hold a turn for long; the road does)
const ROAD_EDGE = 3; // m: (only for an auto at most this far beyond the race road's edge)
const SIDE_FOR = 0.3; // s: drifting across the road this long, then holding its line
const SETTLE = 0.3; // s: how fast the drawn auto works off a gap to the prediction
const TURN_SETTLE = 0.15; // s: … and to its heading
const CLOCK_SLEW = 0.5; // s: how smoothly the moment drawn follows the server clock
const SNAP_DIST = 12; // m: further off than this (a long blackout), jump
const JUMP = 3; // m: a pose this much further than the last one could have gone…
const JUMP_TURN = 0.5; // rad: … or turned this much more: put back on the road (a rescue)
const KNOCK = 12; // m/s: speed lost beyond what brakes can do between two poses: stopped dead
const STALE = 2.5; // s without a pose: they have gone quiet (back in the room, offline)
const MAX_SKEW = 10000; // ms: a pose stamped this far off the server clock is bogus
const MAP_LIMIT = 5000; // m: every track fits well inside this
const MAX_SPEED = 120; // m/s: nitro tops out near 64, a fully tuned auto's near 80
const MAX_YAW_RATE = 12; // rad/s: a rescue (R) turns the auto instantly; clamp that
const clamp = THREE.MathUtils.clamp;

/** Fields of a pose on the wire, in order (see Game._sendPose). */
export const POSE = { t: 0, x: 1, y: 2, z: 3, heading: 4, vx: 5, vz: 6, speed: 7, yawRate: 8, steer: 9, slip: 10, flags: 11, progress: 12, laps: 13 };
export const FLAG = { throttle: 1, brake: 2, nitro: 4, drift: 8, air: 16 };

/** Seconds of motion to predict from a pose `age` seconds old. */
function lead(age) {
  if (age <= AHEAD) return Math.max(-BEHIND, age);
  return AHEAD + COAST * (1 - Math.exp((AHEAD - age) / COAST));
}

/**
 * Where pose p puts the auto `t` seconds on, into `out` ({ x, z, h, vx, vz }):
 * along the arc it was turning on, speeding up or slowing down as it was.
 */
function arc(p, t, out) {
  let w = p.turn;
  if (Math.abs(w * t) > MAX_ARC) w = (Math.sign(w) * MAX_ARC) / Math.abs(t);
  const th = w * t;
  let c, s;
  if (Math.abs(th) < 1e-4) {
    c = t;
    s = 0.5 * w * t * t;
  } else {
    c = Math.sin(th) / w;
    s = (1 - Math.cos(th)) / w;
  }
  let grow = 1; // (distance covered, against keeping its speed)
  let pace = 1; // (speed then, against now)
  if (p.acc && p.sp > 0.5 && Math.abs(t) > 1e-6) {
    const ta = clamp(t, -SPURT, SPURT);
    const dist = p.sp * t + p.acc * ta * (t - ta / 2); // (braking to a stop, not into reverse)
    grow = (t > 0 ? Math.max(0, dist) : Math.min(0, dist)) / (p.sp * t);
    pace = Math.max(0, p.sp + p.acc * ta) / p.sp;
  }
  out.x = p.x + (p.vx * c + p.vz * s) * grow;
  out.z = p.z + (p.vz * c - p.vx * s) * grow;
  out.h = p.heading + th;
  const cs = Math.cos(th) * pace;
  const sn = Math.sin(th) * pace;
  out.vx = p.vx * cs + p.vz * sn;
  out.vz = p.vz * cs - p.vx * sn;
  out.grow = grow;
  out.pace = pace;
  return out;
}

/** … and further on, along the race road (as far from its centre line, at the same angle to it). */
function predict(p, t, track, out) {
  arc(p, t, out);
  const r = p.road;
  if (!r || t <= ROAD_FROM) return out;
  const u = Math.min(1, (t - ROAD_FROM) / (ROAD_FULL - ROAD_FROM));
  const k = u * u * (3 - 2 * u);
  const fr = track.frameAt(r.s + r.along * t * out.grow, FR);
  const d = r.d + r.side * Math.min(t, SIDE_FOR);
  out.x += (fr.x + fr.rx * d - out.x) * k;
  out.z += (fr.z + fr.rz * d - out.z) * k;
  out.h += wrapAngle(fr.heading + r.angle - out.h) * k;
  out.vx += (fr.tx * r.along * out.pace - out.vx) * k;
  out.vz += (fr.tz * r.along * out.pace - out.vz) * k;
  return out;
}

const P = {};
const Q = {};
const FR = {};
const RP = {};

/** Inside the race road's walls (on it, or up on its footpath), as Vehicle keeps an auto. */
function onRoad(track, proj, halfW) {
  const d = proj.d;
  const wall = track.wallL ? (d < 0 ? track.wallL : track.wallR)[proj.index] : track.hwAt(proj.index);
  return Math.abs(d) <= wall - halfW;
}

/**
 * Drives a friend's auto from the poses their browser streams (~20 a
 * second, 0.05–0.4 s old by the time they arrive, depending on how far
 * away the server is, and now and then several at once).
 *
 * Drawing each pose as it lands would show the auto where it *was*: metres
 * behind at racing speed, so anyone tucked in behind it would bump into a
 * ghost. Instead the auto is dead-reckoned to the present on the synced
 * server clock (along the arc it was turning on and, over a longer gap,
 * along the road). The drawn auto moves with that prediction and eases off
 * any gap to it, so a late pose, or a bunch of them, glides rather than
 * jumps. Only a real jump (a rescue, a hard knock) or a long blackout
 * snaps it.
 *
 * An auto whose poses stop (its driver went back to the room, or lost the
 * connection) is marked `absent`: hidden, and no longer something to hit.
 */
export class RemoteDriver {
  constructor(vehicle, track) {
    this.v = vehicle;
    this.track = track;
    this.pose = null;
    this.longAccel = 0;
    this.clock = null; // the moment drawn (server clock, ms)
    this.jumped = false; // a pose jumped (until it is drawn: a later one may land in the same frame)
    this.upAt = null; // when it got back on its wheels after a flip
    this.poseProj = {}; // (where the latest pose is on the race road)
  }

  /**
   * A pose from the network (array, see POSE), `now` the server clock (ms).
   * Late or repeated ones are ignored, and so is anything a real browser
   * could not have sent: the server relays other players' numbers untouched,
   * so a broken or hostile client must not be able to wreck this one.
   */
  push(d, now) {
    if (!Array.isArray(d) || d.length <= POSE.flags) return;
    for (let i = 0; i < Math.min(d.length, POSE.laps + 1); i++) if (typeof d[i] !== 'number' || !Number.isFinite(d[i])) return;
    const t = d[POSE.t];
    if (now != null && Math.abs(t - now) > MAX_SKEW) return;
    if (Math.abs(d[POSE.x]) > MAP_LIMIT || Math.abs(d[POSE.z]) > MAP_LIMIT || Math.abs(d[POSE.y]) > 200) return;
    if (this.pose && t <= this.pose.t) return;
    const prev = this.pose;
    const p = (this.pose = {
      t,
      x: d[POSE.x],
      y: d[POSE.y],
      z: d[POSE.z],
      heading: wrapAngle(d[POSE.heading]),
      vx: clamp(d[POSE.vx], -MAX_SPEED, MAX_SPEED),
      vz: clamp(d[POSE.vz], -MAX_SPEED, MAX_SPEED),
      speed: clamp(d[POSE.speed], -MAX_SPEED, MAX_SPEED),
      yawRate: clamp(d[POSE.yawRate], -MAX_YAW_RATE, MAX_YAW_RATE),
      steer: clamp(d[POSE.steer], -1, 1),
      slip: clamp(d[POSE.slip], -3, 3),
      flags: d[POSE.flags] | 0,
      progress: clamp(d[POSE.progress] ?? 0, -1e6, 1e6),
      laps: clamp(d[POSE.laps] | 0, 0, 99),
    });
    p.turn = clamp(p.yawRate, -MAX_TURN, MAX_TURN);
    p.sp = Math.hypot(p.vx, p.vz);
    p.acc = 0;
    if (prev) {
      const gap = Math.max(0.02, (t - prev.t) / 1000);
      this.longAccel = (p.speed - prev.speed) / gap;
      p.acc = clamp((p.sp - prev.sp) / gap, -MAX_ACCEL, MAX_ACCEL);
      // nowhere near where the last pose was going, or stopped dead: put
      // back on the road (R) or into something hard. It jumped in its
      // driver's browser, so it jumps here too
      if (gap < 1) {
        arc(prev, gap, Q);
        const off = Math.hypot(p.x - Q.x, p.z - Q.z);
        const turned = Math.abs(wrapAngle(p.heading - Q.h));
        if (off > JUMP + 10 * gap || turned > JUMP_TURN + 2 * gap || prev.sp - p.sp > KNOCK + 30 * gap) {
          this.jumped = true;
          p.turn = p.acc = this.longAccel = 0; // (worked out across the jump)
        }
      }
    }
    // in the air: how fast it is rising or falling (from the last two poses)
    p.vy = prev && p.flags & FLAG.air ? clamp((p.y - prev.y) / Math.max(0.02, (t - prev.t) / 1000), -30, 30) : 0;
    // where it is on the race road (looked for near where it is drawn: the
    // right deck at a crossing), to follow the road over a longer gap
    const tr = this.track;
    const pr = tr.project(p.x, p.z, this.placed ? this.v.proj.index : -1, this.poseProj, p.y);
    if (!this.sc && Math.abs(pr.d) <= tr.hwAt(pr.index) + ROAD_EDGE) {
      const fr = tr.frameAt(pr.s, FR);
      p.road = { s: pr.s, d: pr.d, along: p.vx * fr.tx + p.vz * fr.tz, side: p.vx * fr.rx + p.vz * fr.rz, angle: wrapAngle(p.heading - fr.heading) };
    }
  }

  /** Per frame, before physics. now: server clock (ms). */
  update(dt, now) {
    const v = this.v;
    const p = this.pose;
    if (v.gone) return;
    // tumbling after a takedown (every browser plays the same flip; the
    // poses take over again once the auto is back on its wheels)
    if (v.crash) {
      this.flipping = true;
      return;
    }
    if (this.flipping) {
      // up where every browser has it: the poses sent during the flip, still
      // on their way, mustn't drag it about
      this.flipping = false;
      this.upAt = now;
      this.jumped = false;
      this.clock = null;
    }
    if (!p) {
      // not one usable pose yet (still loading, or sending nonsense): off the
      // road after a while, rather than a parked obstacle on the grid
      this.waitingSince ??= now;
      v.absent = now - this.waitingSince > STALE * 1000;
      return;
    }
    // a quiet auto is taken off the road rather than left as a parked obstacle
    v.absent = (now - p.t) / 1000 > STALE;
    if (v.absent) {
      this.placed = false; // (hidden: it comes back where it is, without gliding over)
      this.clock = null;
      return;
    }
    if (this.upAt != null) {
      if (p.t < this.upAt) return;
      this.upAt = null;
    }
    // the moment drawn: the server clock, moved on evenly frame by frame
    // (it is read at an uneven point in each frame, and steps when a
    // quicker ping comes back)
    const before = this.clock;
    const ms = dt * 1000;
    if (before == null || Math.abs(now - before - ms) > 250) this.clock = now;
    else this.clock = before + ms + (now - before - ms) * Math.min(1, dt / CLOCK_SLEW);
    const age = (this.clock - p.t) / 1000;
    const ahead = lead(age);
    predict(p, ahead, this.track, P);
    let snap = !this.placed || this.jumped;
    this.jumped = false;
    if (!snap) {
      // where this same pose had the auto a frame ago: the drawn auto moves
      // on with the prediction and works off its gap to it, so a new pose
      // (late, early, a bunch at once) never shows as a jump
      predict(p, lead(before == null ? age - dt : (before - p.t) / 1000), this.track, Q);
      const ex = v.pos.x - Q.x;
      const ez = v.pos.z - Q.z;
      if (ex * ex + ez * ez > SNAP_DIST * SNAP_DIST) snap = true;
      else {
        const k = Math.exp(-dt / SETTLE);
        v.pos.x = P.x + ex * k;
        v.pos.z = P.z + ez * k;
        v.heading = wrapAngle(P.h + wrapAngle(v.heading - Q.h) * Math.exp(-dt / TURN_SETTLE));
        this.track.project(v.pos.x, v.pos.z, v.proj.index, v.proj);
      }
    }
    if (snap) {
      v.pos.set(P.x, p.y, P.z);
      v.heading = wrapAngle(P.h);
      // (y picks the deck at a crossing; the heading, the way on a road raced both ways)
      this.track.project(P.x, P.z, -1, v.proj, p.y, Math.sin(P.h), Math.cos(P.h));
      this.placed = true;
    }
    // on the ground (the road, or up on the footpath; a shortcut's lane, at
    // street level), or flying over a crest (falling from where the pose had it)
    const lane = this._lane(snap);
    // (and never through the race road's walls)
    const wall = lane ? 0 : this._inside();
    v.air = !!(p.flags & FLAG.air);
    const ground = lane ? lane.groundAt(this.scProj.d) : v.proj.y + surfaceAt(this.track, v.proj.index, v.proj.d);
    v.groundY = ground;
    v.pos.y = v.air ? Math.max(ground, p.y + p.vy * ahead - 4.9 * ahead * ahead) : ground;
    v.vy = v.air ? p.vy - 9.81 * ahead : 0;
    // (slowing to a stop with the prediction once the poses have dried up)
    const fade = age > AHEAD ? Math.exp((AHEAD - age) / COAST) : 1;
    v.vx = P.vx * fade;
    v.vz = P.vz * fade;
    if (wall) {
      // (up against a wall: not still going into it)
      const fr = this.track.frameAt(v.proj.s, FR);
      const vn = (v.vx * fr.rx + v.vz * fr.rz) * wall;
      if (vn > 0) {
        v.vx -= fr.rx * wall * vn;
        v.vz -= fr.rz * wall * vn;
      }
    }
    v.speed = p.speed * fade;
    v.steerSmooth = p.steer;
    v.slip = p.slip;
    v.longAccel = this.longAccel;
    v.latAccel = THREE.MathUtils.lerp(v.latAccel, -p.yawRate * p.speed, 0.2);
    v.controls.throttle = p.flags & FLAG.throttle ? 1 : 0;
    v.controls.brake = p.flags & FLAG.brake ? 1 : 0;
    v.nitroActive = !!(p.flags & FLAG.nitro);
    // drifting: the slide angle is the gap between the nose and the way it's going
    v.driftAmt = p.flags & FLAG.drift ? 1 : 0;
    v.driftAngle = v.driftAmt && Math.abs(p.speed) > 3 ? wrapAngle(P.h - Math.atan2(P.vx, P.vz)) : 0;
    v.progress = p.progress + Math.max(0, p.speed) * ahead;
    if (!v.finished) v.lapsDone = p.laps;
    v.snapRender();
  }

  /**
   * Keeps the drawn auto inside the race road's walls, as its driver's own
   * browser keeps it (Vehicle.step: the back of the footpath, a closed
   * median's kerb, a flyover's parapets; further out where a shortcut opens
   * off the road). Only the prediction can carry it through one: on along
   * the arc it was on, into a wall it has in fact just hit, while the pose
   * saying so is still on its way. Returns the side it was stopped on (-1
   * left, 1 right), or 0.
   */
  _inside() {
    const v = this.v;
    const tr = this.track;
    if (!tr.wallL) return 0;
    const d = v.proj.d;
    const i = v.proj.index;
    const side = d < 0 ? -1 : 1;
    const open = (side < 0 ? tr.openL : tr.openR)?.[i] || 0;
    const edge = Math.max((side < 0 ? tr.wallL : tr.wallR)[i] - v.halfW, open - v.halfW);
    if (Math.abs(d) <= edge) return 0;
    const fr = tr.frameAt(v.proj.s, FR);
    const pen = Math.abs(d) - edge;
    v.pos.x -= fr.rx * side * pen;
    v.pos.z -= fr.rz * side * pen;
    v.proj.d = side * edge;
    return side;
  }

  /**
   * The shortcut lane under the drawn auto, if it is on one, decided the way
   * Vehicle._shortcut decides it for the player driving it: into a lane
   * through one of its openings (anywhere along it when the auto is first
   * put down), out again near either end once it is back on the road. In a
   * lane the auto is at street level and, to everyone's eyes, off the road
   * beside the stretch the lane skips (Vehicle._laneWalls). The nearest bit
   * of race road can be a flyover a long way off: its height would lift the
   * auto into the air.
   */
  _lane(fresh) {
    const v = this.v;
    const tr = this.track;
    const list = tr.shortcuts;
    if (!list?.length) return (this.sc = null);
    const sp = (this.scProj ||= { index: -1, u: 0, d: 0, past: false });
    if (fresh) this.sc = null;
    let sc = this.sc;
    if (sc) {
      sc.project(v.pos.x, v.pos.z, sp, sp.index);
      if (sp.past || sp.u < sc.mouthIn || sp.u > sc.mouthOut) {
        // near an end: back on the race road there? (looked for at the
        // lane's end: the nearest road could be anywhere)
        tr.project(v.pos.x, v.pos.z, tr.indexAt(sc.lapS(tr, sp.u)), RP);
        if (sp.past || onRoad(tr, RP, v.halfW)) {
          Object.assign(v.proj, RP);
          return (this.sc = null);
        }
      }
    } else {
      if (onRoad(tr, v.proj, v.halfW)) return null;
      for (const c of list) {
        c.project(v.pos.x, v.pos.z, sp, -1);
        if (!sp.past && Math.abs(sp.d) < (fresh ? c.halfWidth + c.verge : c.halfWidth) + 1 && (fresh || sp.u < c.mouthIn + 6 || sp.u > c.mouthOut - 6)) {
          sc = this.sc = c;
          break;
        }
      }
      if (!sc) return null;
    }
    const s = sc.lapS(tr, sp.u);
    v.proj.s = s;
    v.proj.index = tr.indexAt(s);
    v.proj.d = (sp.u < sc.length / 2 ? sc.side0 : sc.side1) * (tr.halfWidth + 6);
    v.proj.y = 0;
    return sc;
  }
}
