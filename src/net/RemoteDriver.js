import * as THREE from 'three';
import { wrapAngle } from '../track/Track.js';

const MAX_AHEAD = 0.3; // s: never predict further than this past the last pose
const SNAP_DIST = 12; // m: further off than this (a rescue, a lag spike), jump
const FOLLOW = 9; // 1/s: how fast the drawn auto closes on the prediction
const STALE = 2.5; // s without a pose: they have gone quiet (back in the room, offline)
const MAX_SKEW = 10000; // ms: a pose stamped this far off the server clock is bogus
const MAP_LIMIT = 5000; // m: every track fits well inside this
const MAX_SPEED = 80; // m/s: nitro tops out near 50
const MAX_YAW_RATE = 12; // rad/s: a rescue (R) turns the auto instantly; clamp that
const clamp = THREE.MathUtils.clamp;

/** Fields of a pose on the wire, in order (see Game._sendPose). */
export const POSE = { t: 0, x: 1, y: 2, z: 3, heading: 4, vx: 5, vz: 6, speed: 7, yawRate: 8, steer: 9, slip: 10, flags: 11, progress: 12, laps: 13 };
export const FLAG = { throttle: 1, brake: 2, nitro: 4, drift: 8, air: 16 };

/**
 * Drives a friend's auto from the poses their browser streams (~20 a
 * second, 50–150 ms old by the time they arrive).
 *
 * Drawing each pose as it lands would show the auto where it *was*: 3 m
 * behind at racing speed, so anyone tucked in behind it would bump into a
 * ghost. Instead the auto is dead-reckoned to the present (last pose plus
 * its velocity times its age, on the synced server clock) and eased onto
 * that prediction, so a correction glides rather than jumps.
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
    this.pose = {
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
    };
    if (prev) this.longAccel = (this.pose.speed - prev.speed) / Math.max(0.02, (t - prev.t) / 1000);
    // in the air: how fast it is rising or falling (from the last two poses)
    this.pose.vy = prev && this.pose.flags & FLAG.air ? clamp((this.pose.y - prev.y) / Math.max(0.02, (t - prev.t) / 1000), -30, 30) : 0;
  }

  /** Per frame, before physics. now: server clock (ms). */
  update(dt, now) {
    const v = this.v;
    const p = this.pose;
    // gone, or tumbling after a takedown (every browser plays the same flip;
    // the poses take over again once the auto is back on its wheels)
    if (v.gone || v.crash) return;
    if (!p) {
      // not one usable pose yet (still loading, or sending nonsense): off the
      // road after a while, rather than a parked obstacle on the grid
      this.waitingSince ??= now;
      v.absent = now - this.waitingSince > STALE * 1000;
      return;
    }
    const rawAge = (now - p.t) / 1000;
    // a quiet auto is taken off the road rather than left as a parked obstacle
    v.absent = rawAge > STALE;
    if (v.absent) return;
    const age = THREE.MathUtils.clamp(rawAge, 0, MAX_AHEAD);
    const px = p.x + p.vx * age;
    const pz = p.z + p.vz * age;
    const ph = wrapAngle(p.heading + p.yawRate * age);
    const ex = px - v.pos.x;
    const ez = pz - v.pos.z;
    if (!this.placed || ex * ex + ez * ez > SNAP_DIST * SNAP_DIST) {
      v.pos.set(px, p.y, pz);
      v.heading = ph;
      this.track.project(px, pz, -1, v.proj, p.y); // y picks the deck at a crossing
      this.placed = true;
    } else {
      // move with the auto's own velocity (while the prediction is still
      // moving too), then close the remaining gap
      if (rawAge < MAX_AHEAD) {
        v.pos.x += p.vx * dt;
        v.pos.z += p.vz * dt;
        v.heading = wrapAngle(v.heading + p.yawRate * dt);
      }
      const k = 1 - Math.exp(-dt * FOLLOW);
      v.pos.x += (px - v.pos.x) * k;
      v.pos.z += (pz - v.pos.z) * k;
      v.heading = wrapAngle(v.heading + wrapAngle(ph - v.heading) * k);
      this.track.project(v.pos.x, v.pos.z, v.proj.index, v.proj);
    }
    // on the road, or flying over a crest (falling from where the pose had it)
    v.air = !!(p.flags & FLAG.air);
    v.pos.y = v.air ? Math.max(v.proj.y, p.y + p.vy * age - 4.9 * age * age) : v.proj.y;
    v.vy = v.air ? p.vy - 9.81 * age : 0;
    v.vx = p.vx;
    v.vz = p.vz;
    v.speed = p.speed;
    v.steerSmooth = p.steer;
    v.slip = p.slip;
    v.longAccel = this.longAccel;
    v.latAccel = THREE.MathUtils.lerp(v.latAccel, -p.yawRate * p.speed, 0.2);
    v.controls.throttle = p.flags & FLAG.throttle ? 1 : 0;
    v.controls.brake = p.flags & FLAG.brake ? 1 : 0;
    v.nitroActive = !!(p.flags & FLAG.nitro);
    // drifting: the slide angle is the gap between the nose and the way it's going
    v.driftAmt = p.flags & FLAG.drift ? 1 : 0;
    v.driftAngle = v.driftAmt && Math.abs(p.speed) > 3 ? wrapAngle(ph - Math.atan2(p.vx, p.vz)) : 0;
    v.progress = p.progress + Math.max(0, p.speed) * age;
    if (!v.finished) v.lapsDone = p.laps;
    v.snapRender();
  }
}
