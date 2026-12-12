import * as THREE from 'three';
import { wrapAngle } from '../track/Track.js';
import { COM } from './CrashBody.js';
import { Suspension } from './Suspension.js';
import { surfaceAt, SURF, GROUNDS } from '../world/corridor.js';
import { Indicators } from './indicators.js';
import { lightLamps } from './lamps.js';
import { pickIgnition, ignitionGate } from './nitroIgnite.js';
import { animateCape } from './drdKit.js';

// Arcade tuning (metres, seconds). Autos top out ~115 km/h, and nitro takes
// them on to ~230 (twice that, the buildings flying by; past any police unit):
// every auto's the same, the rivals' and the police's too
/** m under the line across a gap in the road (Track.void) past which an auto has fallen in. */
export const VOID_DEEP = 2.6;
/** m/s a rival leaves a gap's lip at, at least (it flies the Collision's gaps at 86 km/h and up). */
const VOID_CLEAR = 26;

export const PHYS = {
  topSpeed: 32,
  nitroTop: 64,
  accel: 10.5,
  nitroAccel: 30,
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
  // drift (held with Shift / B / the DRIFT button): the tyres let go
  driftMinSpeed: 8, // m/s: below this a drift can't start
  driftMaxAngle: 0.7, // rad: the slide angle full steering lock asks for (~40°)
  driftNose: 7, // 1/s: how fast the nose swings to that angle
  driftLatG: 22, // m/s²: how hard the sliding tyres can bend the path round
  driftCarveK: 4, // 1/s: (and how fast at small slide angles)
  driftRub: 0.4, // speed lost per second per unit of sideways slide
  gravity: 9.81,
};

/**
 * Knocked off balance (Vehicle.upset 1): steering and grip lose this much
 * (handling, and the sideways grip that stops a slide), recovering over
 * `time` s; a yawKick fades at kickFade per s.
 */
export const UPSET = { handling: 0.35, lateral: 0.62, time: 1.1, kickFade: 3.2 };

/**
 * Coming down hard off a jump (m/s, how fast it meets the road): the frame
 * bottoms out and the tyres skip, so some speed goes (scrub per m/s past
 * scrubFrom, to scrubMax), and for a moment they hold less (an upset, per
 * m/s past upsetFrom, to upsetMax). A hop off a crest costs nothing; a drop
 * off a flyover's deck, a few km/h and a twitch.
 */
export const LAND = { scrubFrom: 4, scrub: 0.01, scrubMax: 0.07, upsetFrom: 2.5, upset: 0.06, upsetMax: 0.45 };

/**
 * How a hit knocks an auto about (the user's call, 2026-12-06: off a block or a
 * wall it only ever bounced straight back, the same every time): the push goes
 * through the point it was struck at, so struck off its middle it slews round,
 * and a hard one breaks its tyres loose a moment, so it slides on sideways.
 * inertia: m² (what turning it costs against pushing it: (L² + W²) / 12 for an
 * auto's box); spin: how much of a real body's turn it takes (an arcade's share);
 * maxKick: rad/s it can be slewed at; upsetFrom / upset / upsetMax: m/s of the
 * hit past which its grip goes, per m/s, at most; vary: ± the share each hit
 * differs by; square: m from dead centre, at least, any hit lands (nothing strikes
 * a post or a wall square: it goes off one way or the other), to square[1].
 * hit / glance: which hits it is for (hitShare): m/s into what it met from hit[0],
 * all of it by hit[1]; and the share of its speed that went into it (sin of the
 * angle it met it at) from glance[0] (~20°), all of it by glance[1] (~45°).
 */
export const COLLIDE = {
  inertia: 0.65,
  spin: 0.42,
  maxKick: 4,
  upsetFrom: 3,
  upset: 0.075,
  upsetMax: 0.85,
  vary: 0.25,
  square: [0.12, 0.36],
  hit: [5, 12],
  glance: [0.35, 0.7],
};

/**
 * How much of a knock a hit gets, 0..1: vn m/s into what it met, going `speed` m/s
 * (a player's email, 2026-12-10: since the knock came in, every brush with a wall or
 * a post on a turn slewed the auto round and steering stopped answering). A scrape,
 * slow or glancing, slides along it as it did before the knock (nothing); a hard
 * hit, square on, gets all of it (the 2026-12-06 crashes stay).
 */
export function hitShare(vn, speed) {
  const C = COLLIDE;
  if (!(vn > C.hit[0])) return 0;
  const into = vn / Math.max(speed, vn);
  return THREE.MathUtils.smoothstep(vn, C.hit[0], C.hit[1]) * THREE.MathUtils.smoothstep(into, C.glance[0], C.glance[1]);
}

/**
 * A hit on `v`: a push of j m/s along (nx, nz), the way it's driven off, at the
 * point (rx, rz) from its middle. Turns it by where the push lands (COLLIDE), loosens
 * its tyres for a hard one, and scatters the push a little: no two hits alike.
 * k: how much of it it takes (hitShare; a vehicle hitting another: less still).
 */
export function knock(v, rx, rz, nx, nz, j, k = 1, cap = COLLIDE.maxKick) {
  if (!(j > 0) || !(k > 0) || v.fixed || v.remote) return;
  const C = COLLIDE;
  let lever = nx * rz - nz * rx;
  if (Math.abs(lever) < C.square[0]) lever = (Math.random() < 0.5 ? -1 : 1) * (C.square[0] + Math.random() * (C.square[1] - C.square[0]));
  const vary = 1 + (Math.random() * 2 - 1) * C.vary;
  const dw = ((j * lever) / C.inertia) * C.spin * k * vary;
  // (cap: the most this one may leave it slewing at; one already slewing faster, from a real hit, isn't sped up)
  const was = v.yawKick || 0;
  const lim = Math.min(C.maxKick, Math.max(cap, Math.abs(was)));
  v.yawKick = THREE.MathUtils.clamp(was + dw, -lim, lim);
  if (j > C.upsetFrom) v.upset = Math.max(v.upset || 0, Math.min(C.upsetMax, (j - C.upsetFrom) * C.upset * k));
  // (off along the surface a little, one way or the other)
  const sc = (Math.random() * 2 - 1) * C.vary * 0.3 * j * Math.min(1, k);
  v.vx += -nz * sc;
  v.vz += nx * sc;
}

/**
 * The slipstream, made more of than in life (the user's pick, 2026-12-06: as arcade
 * racers do, so a car behind can slingshot past on a straight): tucked in behind
 * another vehicle, within `reach` m and inside its wake (`width` m either side, a
 * little wider further back), both going faster than `min` m/s, an auto's top speed
 * rises by up to `top` and its pull by `accel`, building up at `rise` a second and
 * gone at `fall` once it pulls out.
 */
export const DRAFT = { reach: 24, near: 2.5, width: 1.5, top: 0.1, accel: 0.4, rise: 1.4, fall: 2.5, min: 13 };

/** Every vehicle's slipstream now (v.draft 0..1, see DRAFT): after the physics, once a frame. */
export function computeDrafts(vehicles, dt) {
  const D = DRAFT;
  for (const v of vehicles) {
    let want = 0;
    if (!v.absent && !v.crash && !v.air && !v.remote && v.speed > D.min) {
      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      for (const o of vehicles) {
        if (o === v || o.absent || o.crash || o.speed < D.min) continue;
        const dx = o.pos.x - v.pos.x;
        const dz = o.pos.z - v.pos.z;
        const along = dx * fx + dz * fz;
        if (along < D.near || along > D.reach || Math.abs(o.pos.y - v.pos.y) > 1.5) continue;
        if (Math.abs(dx * fz - dz * fx) > D.width + along * 0.02) continue;
        if (Math.sin(o.heading) * fx + Math.cos(o.heading) * fz < 0.9) continue; // (going the same way)
        want = Math.max(want, Math.pow(1 - (along - D.near) / (D.reach - D.near), 0.7));
      }
    }
    const d = v.draft || 0;
    v.draft = THREE.MathUtils.clamp(d + (want - d) * Math.min(1, (want > d ? D.rise : D.fall) * dt), 0, 1);
  }
}

const tmpV = new THREE.Vector3();
const KERB_MID = 0.11; // m: half a kerb's height
const WALL_SPIN = 0.45; // s after a hard hit on a wall that the nose isn't steered back along it (its spin shows)

export class Vehicle {
  constructor({ track, model, livery, name, isPlayer = false }) {
    this.track = track;
    this.model = model;
    this.livery = livery;
    this.name = name;
    this.isPlayer = isPlayer;
    this.stats = livery.stats;
    // size and weight (an auto's; a police jeep or bike sets its own)
    this.halfW = PHYS.halfWidth;
    this.radius = PHYS.radius;
    this.circleOffset = PHYS.circleOffset;
    this.bodyTop = 1.9; // m: its roof, above the ground
    this.driftMax = null; // rad: how far round it can slide, if not PHYS's
    this.planted = false; // stays on the road over any crest (a heavy police jeep)
    this.mass = 1;
    this.pos = new THREE.Vector3();
    this.vx = 0;
    this.vz = 0;
    this.heading = 0;
    this.controls = { throttle: 0, brake: 0, steer: 0, nitro: false, drift: false };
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
    // what it last ran into beside the road (world/solids.js)
    this.solidAt = new THREE.Vector3();
    this.solidSide = new THREE.Vector2();
    this.slamN = new THREE.Vector2(); // (the face it slammed into, facing out)
    this.springs = new Suspension(); // (drawn: the body on its springs, the wheels under it)
    // its flashers: an indicator through a real turn, the hazards while parked (`hazard`, the game sets it)
    this.signals = new Indicators();
    this.hazard = false;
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
    this.hold = false;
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
    this.driftAmt = 0; // 0..1: how far into a drift (the drift control eases in and out)
    this.driftAngle = 0; // signed angle between the nose and the direction of travel
    // off the ground: over a crest the road can fall away faster than gravity
    // pulls the auto down, and it flies for a moment
    this.air = false;
    this.airTime = 0; // s in the air (this jump, or the last one)
    this.vy = 0; // vertical speed (m/s)
    this.landImpact = 0; // m/s: how hard it came down this frame (read and cleared by the game)
    this.touchdown = 0; // m/s: the same, for the springs (read and cleared by syncModel)
    this.wasAir = false; // (drawn: in the air last frame)
    this.flightVy = 0; // (drawn: how fast it was rising or falling, last seen in the air)
    this.susp = 0; // body sag on its springs (visual; a police unit's: an auto's are `springs`)
    this.suspVel = 0; // (an auto's: a jolt waiting for its springs, m/s)
    this.springs?.reset();
    this.bodyPitch = 0;
    this.latAccel = 0;
    this.longAccel = 0;
    this.wheelSpin = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.pitch = 0;
    this.wallTimer = 0;
    this.wallImpact = 0;
    this.wallSpinT = 0; // s left of a hard hit's spin off a wall
    this.hitImpact = 0;
    this.solidImpact = 0; // m/s: hardest hit on something solid this frame (read and cleared by the game)
    this.solidMat = 'concrete';
    this.solidTimer = 0; // > 0 while pressed against something solid
    this.solidMatNow = null;
    this.slam = 0; // m/s: ran head-on into something solid hard enough to go over (read and cleared by the game)
    // knocked off balance by a hit (a rival's side bump, a police shove): 0..1, the tyres
    // hold less for a moment; and yawKick (rad/s), the nose slewed round by it
    this.upset = 0;
    this.yawKick = 0;
    // the ground under it: height above the road (kerb, footpath, median), what it is
    this.surf = 0;
    this.ground = 'road';
    this.groundY = 0;
    this.stepLag = 0; // (visual) the body catching up with a kerb it just went up or down
    this.kerbHit = 0; // 0..1: how hard it went over a kerb this frame (read and cleared by the game)
    this.wrongWay = 0;
    this.visualSteer = 0;
    this.frozen = false;
    this.signals?.reset();
    this.endCrash();
    // online only: left the race / not heard from lately / out of time
    this.gone = false;
    this.absent = false;
    this.dnf = false;
  }

  /** Back on the road surface, with nothing vertical going on (after a teleport). */
  _ground() {
    this.air = false;
    this.vy = 0;
    this.touchdown = 0;
    this.wasAir = false;
    this.suspVel = 0;
    this.springs?.reset();
  }

  /** Standing on whatever is under it now (after a teleport: no kerb to bump over). */
  _settle() {
    this.surf = surfaceAt(this.track, this.proj.index, this.proj.d);
    this.ground = SURF.kind;
    this.groundY = this.proj.y + this.surf;
    this.pos.y = this.groundY;
    this.stepLag = 0;
  }

  /** Place on the track at arc length s, lateral d, facing along the track. */
  place(s, d) {
    this.fallen = false;
    const fr = this.track.frameAt(s);
    this.pos.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
    this.heading = fr.heading;
    this.vx = this.vz = 0;
    this.upset = this.yawKick = 0;
    this._ground();
    this.sc = null;
    // (on the lap where it's put: a shuttle's way back runs over the same road)
    this.track.project(this.pos.x, this.pos.z, this.track.shuttle ? this.track.indexAt(s) : -1, this.proj, fr.y);
    this._settle();
    this.progress = this.track.deltaS(0, this.proj.s);
    this.snapRender();
    this.syncModel(0);
  }

  /**
   * Carried rigidly into another world (a Doomsday portal's crossing, Game._riftSwap: M the move
   * from this world's portal to the next one's entry, dYaw its turn about the vertical): where it
   * is and was, its heading and its velocity as they were against the portal, its springs as they
   * were; then found on `track`, the new road (the drawn pose can't jump: the camera is carried too).
   */
  carry(M, dYaw, track) {
    for (const p of [this.pos, this.prevPos, this.renderPos]) p.applyMatrix4(M);
    this.heading = wrapAngle(this.heading + dYaw);
    this.prevHeading = wrapAngle(this.prevHeading + dYaw);
    this.renderHeading = wrapAngle(this.renderHeading + dYaw);
    const c = Math.cos(dYaw);
    const sn = Math.sin(dYaw);
    const vx = this.vx;
    this.vx = vx * c + this.vz * sn;
    this.vz = -vx * sn + this.vz * c;
    const dy = M.elements[13];
    if (this.groundY !== undefined) this.groundY += dy;
    this.track = track;
    this.fallen = false;
    this.sc = null;
    track.project(this.pos.x, this.pos.z, -1, this.proj, this.pos.y);
    this.progress = track.deltaS(0, this.proj.s);
    this.syncModel(0);
  }

  get speedAbs() {
    return Math.hypot(this.vx, this.vz);
  }

  /** Metres from point c (the camera) to the outside of the body (0: inside it). */
  gapTo(c) {
    if (this.crash) return Math.max(0, this.crash.renderPos.distanceTo(c) - 1.6);
    const rp = this.renderPos;
    const dx = c.x - rp.x;
    const dz = c.z - rp.z;
    const sn = Math.sin(this.renderHeading);
    const cs = Math.cos(this.renderHeading);
    const ax = Math.max(0, Math.abs(dx * cs - dz * sn) - this.halfW);
    const az = Math.max(0, Math.abs(dx * sn + dz * cs) - this.circleOffset - this.radius);
    const ay = Math.max(0, c.y - rp.y - this.bodyTop);
    return Math.hypot(ax, ay, az);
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
    const vx0 = this.vx;
    const vz0 = this.vz;
    let vf = vx0 * fx + vz0 * fz;
    let vl = vx0 * rx + vz0 * rz;

    // ---- nitro (each burn lights its own way, nitroIgnite.js: clean, or in pops one by
    // one before the full hit; until the hit only a share of its shove, and of its drain)
    const nitroOn = !this.frozen && c.nitro && this.nitro > 0.005;
    if (nitroOn && !this.nitroActive) this.ign = { name: pickIgnition(), t: 0 };
    this.nitroActive = nitroOn;
    const gate = nitroOn && this.ign ? ignitionGate(this.ign.name, this.ign.t) : 1;
    if (nitroOn) {
      this.nitro = Math.max(0, this.nitro - P.nitroDrain * gate * dt);
      if (this.ign) this.ign.t += dt;
    }

    // ---- longitudinal (paving stones and grass are slower than asphalt)
    const G = GROUNDS[this.ground] || GROUNDS.road;
    // (in another's slipstream: quicker, DRAFT)
    const draft = this.draft || 0;
    // (Dr. D's auto, twin pipes: twice the boost, the player's own: livery.nitroBoost; the user, 12 Dec)
    const nb = this.isPlayer ? this.livery?.nitroBoost || 1 : 1;
    const vmax = (nitroOn ? P.topSpeed + (P.nitroTop - P.topSpeed) * nb : P.topSpeed) * st.topSpeed * this.skill * G.speed * (1 + DRAFT.top * draft);
    const accel = (nitroOn ? P.accel + (P.nitroAccel - P.accel) * gate * nb : P.accel) * st.accel * (0.92 + 0.08 * this.skill) * (1 + DRAFT.accel * draft);
    let a = 0;
    // (in the air the wheels have nothing to push on)
    const throttle = this.frozen || this.air ? 0 : c.throttle;
    const brake = this.frozen || this.air ? 0 : c.brake;
    if ((throttle > 0 || (nitroOn && !this.air)) && vf > -0.5) {
      const ratio = Math.max(0, vf) / vmax;
      a += accel * Math.max(throttle, nitroOn ? 1 : 0) * Math.max(0, 1 - Math.pow(ratio, 1.7));
    }
    if (brake > 0) {
      if (vf > 0.4) a -= P.brake * brake;
      else if (vf > -P.reverseTop) a -= P.reverseAccel * brake;
    }
    if (throttle === 0 && brake === 0 && !nitroOn && !this.air) a -= Math.sign(vf) * P.coast;
    if (G.drag && !this.air) a -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, G.drag);
    if (vf > vmax) a -= (vf - vmax) * 0.9; // bleed off after nitro
    if (throttle > 0 && vf < -0.5) a += P.brake * 0.8; // throttle while rolling back = brake
    // slope: gravity along the road
    if (!this.air) a -= 9.81 * 0.5 * tr.slope[this.proj.index] * Math.sign(fx * tr.tx[this.proj.index] + fz * tr.tz[this.proj.index]);

    let vfNew = vf + a * dt;
    if (throttle === 0 && brake === 0 && vf !== 0 && Math.sign(vfNew) !== Math.sign(vf)) vfNew = 0;
    // parked (hold: set by AIDriver._park on the finish grid): the handbrake on,
    // it stops where it is and stays, neither rolling down the slope nor backing
    // off (the brake at a standstill is reverse: that rocked it 0-1 km/h)
    if (this.hold && !this.air) {
      const stop = P.brake * dt;
      vfNew = Math.abs(vf) <= stop ? 0 : vf - Math.sign(vf) * stop;
    }

    // ---- drift: held at speed, the rear lets go (eases in fast, grips back slower)
    const absV = Math.abs(vfNew);
    const driftHeld = !this.frozen && c.drift && vfNew > P.driftMinSpeed;
    this.driftAmt += ((driftHeld ? 1 : 0) - this.driftAmt) * Math.min(1, (driftHeld ? 7 : 4) * dt);
    if (this.driftAmt < 0.003) this.driftAmt = 0;
    const D = this.driftAmt;

    // ---- steering: grip-limited yaw (understeer when too fast); sliding,
    // the nose can swing round past what the tyres would hold
    const U = this.upset;
    const handling = st.handling * this.gripMul * (this.air ? 0.12 : 1) * G.grip * (1 - UPSET.handling * U);
    const steerYaw = (this.steerSmooth * P.maxYaw * handling * Math.min(1, absV / 4.5)) / (1 + Math.pow(absV / 26, 2) * 0.85);
    const gripLimit = (P.grip * P.surfaceGrip * handling) / Math.max(absV, 1);
    const yaw = THREE.MathUtils.clamp(steerYaw, -gripLimit, gripLimit);
    this.slip = Math.max(0, Math.abs(steerYaw) - Math.abs(yaw)) * Math.sign(steerYaw);
    // scrub speed while sliding (a held drift keeps more of it)
    if (Math.abs(this.slip) > 0.02) vfNew -= Math.sign(vfNew) * Math.min(Math.abs(vfNew), Math.abs(this.slip) * absV * 0.9 * dt);
    const dir = vfNew >= 0 ? 1 : -1;
    const newH = h - yaw * dir * dt;
    this.heading = wrapAngle(newH);

    // ---- lateral grip on residual sideways velocity (after bumps; sliding: little)
    const maxDv = P.grip * P.surfaceGrip * 0.9 * dt * (1 - UPSET.lateral * U);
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
    this.driftAngle = 0;
    if (D > 0) this._driftStep(dt, h, a, D, vx0, vz0, -yaw * dir);
    // ---- a hit slews the nose round while the auto slides on the way it was going
    // (the tyres, holding less for a moment, then bring it back in line)
    if (this.yawKick) {
      this.heading = wrapAngle(this.heading + this.yawKick * dt);
      this.yawKick *= Math.exp(-UPSET.kickFade * dt);
      if (Math.abs(this.yawKick) < 0.03) this.yawKick = 0;
    }
    if (U > 0) this.upset = Math.max(0, U - dt / UPSET.time);

    // ---- integrate
    const prevS = this.proj.s;
    this.pos.x += this.vx * dt;
    this.pos.z += this.vz * dt;

    // ---- anything solid beside the road: posts, trees, piers… (first:
    // the face where a footpath ends at a flyover's ramp stops an auto
    // on it before the walls below see it past the end)
    tr.solids?.collide(this);
    this.solidTimer = Math.max(0, this.solidTimer - dt);

    // ---- stay inside the corridor: the walls at the back of the footpath,
    // the median's far kerb, a flyover's parapets (or a shortcut's)
    tr.project(this.pos.x, this.pos.z, this.proj.index, this.proj);
    const d = this.proj.d;
    // (no corridor built, a test's track: the road's own edge here, a street of its own widths' too)
    const wall = tr.wallL ? (d < 0 ? tr.wallL : tr.wallR)[this.proj.index] : tr.hwAt(this.proj.index);
    const limit = wall - this.halfW;
    const lane = this._shortcut(limit);
    // (the player can pull into a shortcut's opening: the road's edge is further out there)
    const open = this.isPlayer ? (d < 0 ? tr.openL : tr.openR)?.[this.proj.index] || 0 : 0;
    const edge = Math.max(limit, open - P.halfWidth);
    if (lane) this._laneWalls(lane, dt);
    else if (Math.abs(d) > edge) {
      const fr = tr.frameAt(this.proj.s, _fr);
      const side = Math.sign(d);
      const nx = fr.rx * side;
      const nz = fr.rz * side;
      const pen = Math.abs(d) - edge;
      this.pos.x -= nx * pen;
      this.pos.z -= nz * pen;
      const vn = this.vx * nx + this.vz * nz;
      if (vn > 0) {
        const hit = hitShare(vn, Math.hypot(this.vx, this.vz));
        this.vx -= nx * vn * 1.3;
        this.vz -= nz * vn * 1.3;
        this.wallImpact = Math.max(this.wallImpact, vn);
        // a real hit (hard, and more than a glance: a brush on a turn only slides along it):
        // struck at the corner that met the wall, the leading one, it slews round and slides
        // (knock), and for a moment isn't straightened up along the wall (not where a two-way
        // road's far side ends: that edge only eases it back across)
        if (hit > 0 && !this.crash && !tr.eased?.[this.proj.index]) {
          const hf = Math.sin(this.heading);
          const hz = Math.cos(this.heading);
          const lead = Math.sign(this.vx * hf + this.vz * hz) || 1;
          const reach = (this.circleOffset + this.radius * 0.6) * lead;
          knock(this, hf * reach + nx * this.halfW, hz * reach + nz * this.halfW, -nx, -nz, vn * 1.3, hit);
          if (hit > 0.25) this.wallSpinT = WALL_SPIN;
        }
      }
      // scraping friction (where a two-way road's far side ends, it just eases the auto across)
      const glide = tr.eased?.[this.proj.index] && vn < 1;
      const fric = Math.min(1, (glide ? 0.15 : 1.6 + vn * 0.35) * dt);
      this.vx *= 1 - fric;
      this.vz *= 1 - fric;
      // steer the nose back along the wall (hardly, just after a hard hit: its spin plays out)
      const along = Math.sign(Math.sin(this.heading) * fr.tx + Math.cos(this.heading) * fr.tz) || 1;
      const wallHeading = along > 0 ? fr.heading : wrapAngle(fr.heading + Math.PI);
      this.heading = wrapAngle(this.heading + wrapAngle(wallHeading - this.heading) * Math.min(1, (this.wallSpinT > 0 ? 0.6 : 4) * dt));
      if (!glide) this.wallTimer = 0.12;
      this.driftWall = true; // (a drift that hits a wall scores nothing)
      this.proj.d = side * edge;
    }
    this.wallTimer = Math.max(0, this.wallTimer - dt);
    if (this.wallSpinT > 0) this.wallSpinT -= dt;
    if (lane) {
      // (lanes are at street level; their verge, a drain and paving or a footpath, a step up)
      const surf = lane.groundAt(this.scProj.d);
      const was = this.surf;
      if (!this.air) {
        if (surf - was > 0.02 || surf - was < -0.02) this.stepLag -= surf - was;
        if (was < KERB_MID !== surf < KERB_MID) this._kerbJolt(surf > was);
      }
      this.pos.y = surf;
      this.vy = 0;
      this.air = false;
      this.surf = surf;
      this.ground = surf > 0 ? 'kerb' : 'road';
      this.groundY = surf;
    } else this._vertical(dt);

    // ---- progress along the lap
    this.progress += tr.deltaS(prevS, this.proj.s);

    // ---- wrong-way detection
    const k = lane ? this.scProj.index : this.proj.index;
    const fwdDot = Math.sin(this.heading) * (lane ? lane.tx[k] : tr.tx[k]) + Math.cos(this.heading) * (lane ? lane.tz[k] : tr.tz[k]);
    if (fwdDot < -0.35 && Math.abs(vfNew) > 3) this.wrongWay += dt;
    else this.wrongWay = Math.max(0, this.wrongWay - dt * 2);
  }

  /**
   * Shortcuts (real lanes off the race road): the player's auto that drives
   * off the road through a lane's opening is on the lane until it drives
   * back onto the road at either end. Rivals keep to the race road.
   * Returns the lane, or null.
   */
  _shortcut(limit) {
    const list = this.track.shortcuts;
    if (!list?.length || !this.isPlayer) return (this.sc = null);
    const sp = (this.scProj ||= { index: -1, u: 0, d: 0, past: false });
    const onRoad = Math.abs(this.proj.d) <= limit;
    if (this.sc) {
      const sc = this.sc;
      sc.project(this.pos.x, this.pos.z, sp, sp.index);
      if (onRoad && (sp.u < sc.mouthIn || sp.u > sc.mouthOut)) this.sc = null; // back on the race road
    } else if (!onRoad) {
      for (const sc of list) {
        sc.project(this.pos.x, this.pos.z, sp, -1);
        if (!sp.past && Math.abs(sp.d) < sc.halfWidth && (sp.u < sc.mouthIn + 6 || sp.u > sc.mouthOut - 6)) {
          this.sc = sc;
          break;
        }
      }
    }
    return this.sc;
  }

  /** On a lane: its walls, and where round the lap that counts as. */
  _laneWalls(sc, dt) {
    const tr = this.track;
    const sp = this.scProj;
    const k = sp.index;
    const side = Math.sign(sp.d) || 1;
    // (out over the verge to the house fronts or the railings: see Shortcut.fitVerge)
    const lim = sc.wallAt(k, side) - PHYS.halfWidth;
    if (Math.abs(sp.d) > lim) {
      const nx = -sc.tz[k] * side;
      const nz = sc.tx[k] * side;
      const pen = Math.abs(sp.d) - lim;
      this.pos.x -= nx * pen;
      this.pos.z -= nz * pen;
      const vn = this.vx * nx + this.vz * nz;
      if (vn > 0) {
        this.vx -= nx * vn * 1.3;
        this.vz -= nz * vn * 1.3;
        this.wallImpact = Math.max(this.wallImpact, vn);
      }
      const fric = Math.min(1, (1.6 + vn * 0.35) * dt);
      this.vx *= 1 - fric;
      this.vz *= 1 - fric;
      const h = Math.atan2(sc.tx[k], sc.tz[k]);
      const along = Math.sign(Math.sin(this.heading) * sc.tx[k] + Math.cos(this.heading) * sc.tz[k]) || 1;
      const wallHeading = along > 0 ? h : wrapAngle(h + Math.PI);
      this.heading = wrapAngle(this.heading + wrapAngle(wallHeading - this.heading) * Math.min(1, 4 * dt));
      this.wallTimer = 0.12;
      this.driftWall = true;
    }
    // round the lap: as far as the stretch of road the lane skips
    const s = sc.lapS(tr, sp.u);
    this.proj.s = s;
    this.proj.index = tr.indexAt(s);
    this.proj.d = (sp.u < sc.length / 2 ? sc.side0 : sc.side1) * (tr.halfWidth + 6); // (off the road, to rivals' eyes)
    this.proj.y = 0;
  }

  /**
   * Up and down: on the road the auto rides its surface; where the road
   * drops away faster than gravity could pull the auto down after it (over
   * a crest, at speed), the auto flies until it meets the road again.
   */
  _vertical(dt) {
    const P = PHYS;
    const tr = this.track;
    const i = this.proj.index;
    // the ground under it: the road, or up on a kerb, the footpath, the median
    const surf = surfaceAt(tr, i, this.proj.d);
    this.ground = SURF.kind;
    const was = this.surf;
    this.surf = surf;
    const ry = this.proj.y + surf;
    this.groundY = ry;
    if (!this.air) {
      // (crossed fast, a kerb is one step up: draw the body catching up)
      if (surf - was > 0.02 || surf - was < -0.02) this.stepLag -= surf - was;
      // over the kerb's middle: up onto it, or down off it
      if (was < KERB_MID !== surf < KERB_MID) this._kerbJolt(surf > was);
    }
    // the road under the auto: how fast it rises (slope x speed along it),
    // and how fast that changes (vertical curvature x speed²)
    const along = this.vx * tr.tx[i] + this.vz * tr.tz[i];
    const roadVy = tr.slope[i] * along;
    const roadAy = tr.ycurv[i] * along * along;
    // a gap in the road (Track.void): nothing under the auto. Over it, it flies (off the lip at
    // the road's rise); well under the line across it, it has fallen in, and only falls on
    // (Game._voidRescue puts it back on the far side)
    if (this.fallen || tr.void?.[i]) {
      if (!this.air) {
        this.air = true;
        this.airTime = 0;
        this.vy = roadVy;
        // (a rival, Dr. D: never into it; at the lip at least fast enough to fly across)
        const v = this.speedAbs;
        if (!this.isPlayer && !this.fallen && v > 1 && v < VOID_CLEAR) {
          this.vx *= VOID_CLEAR / v;
          this.vz *= VOID_CLEAR / v;
          this.vy = Math.max(this.vy, 1.5);
        }
      }
      this.vy -= P.gravity * dt;
      this.pos.y += this.vy * dt;
      this.airTime += dt;
      if (this.pos.y < ry - VOID_DEEP) this.fallen = true;
      this.overVoid = 0.3;
      return;
    }
    if (this.overVoid > 0) this.overVoid -= dt;
    if (this.air) {
      this.vy -= P.gravity * dt;
      this.pos.y += this.vy * dt;
      this.airTime += dt;
      // (just past a gap and well under the far slab's lip: into its broken face, and down)
      if (this.overVoid > 0 && this.pos.y < ry - 1.1) {
        this.fallen = true;
        return;
      }
      if (this.pos.y <= ry || this.airTime > 4) {
        const imp = roadVy - this.vy;
        this.landImpact = Math.max(this.landImpact, imp);
        this.touchdown = Math.max(this.touchdown, imp);
        this._landing(imp);
        this.pos.y = ry;
        this.vy = roadVy;
        this.air = false;
      }
      return;
    }
    // a crest falling away faster than gravity can pull the auto after it:
    // it takes off with the road's rise (or fall) under it
    if (roadAy < -P.gravity * 1.02 && this.speedAbs > 12 && !this.frozen && !this.planted) {
      this.air = true;
      this.airTime = 0;
      this.vy = roadVy;
      this.pos.y = ry;
      return;
    }
    this.pos.y = ry;
    this.vy = roadVy;
  }

  /**
   * Down off a jump, imp m/s into the road: hard enough and the frame
   * bottoms out, the tyres skip, a little speed goes and for a moment they
   * hold less (LAND).
   */
  _landing(imp) {
    if (imp > LAND.scrubFrom) {
      const keep = 1 - Math.min(LAND.scrubMax, (imp - LAND.scrubFrom) * LAND.scrub);
      this.vx *= keep;
      this.vz *= keep;
    }
    if (imp > LAND.upsetFrom) this.upset = Math.max(this.upset, Math.min(LAND.upsetMax, (imp - LAND.upsetFrom) * LAND.upset));
  }

  /**
   * Over a kerb: going up, a jolt through the springs and a little speed
   * lost; coming down, the springs stretch and catch it.
   */
  _kerbJolt(up) {
    const k = Math.min(1, this.speedAbs / 14);
    if (up) {
      const keep = 1 - 0.06 * k;
      this.vx *= keep;
      this.vz *= keep;
      this.suspVel -= 0.5 + 1.2 * k;
    } else this.suspVel += 0.25 + 0.5 * k;
    this.kerbHit = Math.max(this.kerbHit, (up ? 0.6 : 0.4) * k);
  }

  /**
   * Sliding (the drift control): the steering asks for a slide angle, the
   * nose swings round the direction of travel to it, and the path carves
   * round towards the nose as hard as the sliding tyres allow, rubbing off
   * speed. Counter-steering or letting go straightens the auto up. D (0..1)
   * blends this with ordinary grip driving, so a drift eases in and out.
   * h: the heading before this step; a: the engine / brake / slope
   * acceleration along the auto; vx0, vz0: the velocity before this step;
   * gripYaw: the heading rate ordinary steering gave this step.
   */
  _driftStep(dt, h, a, D, vx0, vz0, gripYaw) {
    const P = PHYS;
    const V0 = Math.hypot(vx0, vz0);
    const psi = Math.atan2(vx0, vz0);
    const want = -this.steerSmooth * (this.driftMax ?? P.driftMaxAngle);
    const swing = THREE.MathUtils.clamp(wrapAngle(psi + want - h) * P.driftNose, -3.4, 3.4);
    const hN = wrapAngle(h + (swing * D + gripYaw * (1 - D)) * dt);
    let beta = wrapAngle(hN - psi);
    const carve = Math.min(Math.abs(beta) * P.driftCarveK, P.driftLatG / Math.max(V0, 5)) * D + Math.abs(beta) * 14 * (1 - D);
    const dpsi = Math.sign(beta) * Math.min(Math.abs(beta), carve * dt);
    const psiN = wrapAngle(psi + dpsi);
    beta = wrapAngle(hN - psiN);
    const along = Math.cos(beta);
    const Vg = Math.hypot(this.vx, this.vz); // (what ordinary grip made of it)
    const Vd = Math.max(0, V0 + a * dt * Math.max(0.25, along) - Math.abs(Math.sin(beta)) * V0 * P.driftRub * dt);
    const V = Vg + (Vd - Vg) * D;
    this.heading = hN;
    this.vx = Math.sin(psiN) * V;
    this.vz = Math.cos(psiN) * V;
    this.speed = V * along;
    this.driftAngle = beta;
    this.latAccel = THREE.MathUtils.lerp(this.latAccel, (-dpsi / dt) * V, 0.2 * D);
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
    this.upset = this.yawKick = 0;
    this.roll = this.rollVel = this.pitch = 0;
    this._ground();
    this.sc = null;
    this.wrongWay = 0;
    this.snapRender();
  }

  /**
   * Put the vehicle back on the racing line (R key / stuck). ahead, d: put it
   * that far on up the road, at that lateral offset (out the far side of a
   * police roadblock it has jammed in).
   */
  rescue(ahead = 0, d = THREE.MathUtils.clamp(this.proj.d, -3, 3)) {
    if (this.crash) return; // still tumbling: it gets up by itself
    const s = this.proj.s + ahead;
    const fr = this.track.frameAt(s);
    this.progress += ahead;
    this.pos.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
    this.heading = fr.heading;
    this.vx = this.vz = 0;
    this.upset = this.yawKick = 0;
    this._ground();
    this.sc = null;
    this.track.project(this.pos.x, this.pos.z, this.proj.index, this.proj);
    this._settle();
    this.snapRender();
  }

  /** Visual update: pose, wheels, lean, lights. */
  syncModel(dt) {
    if (this.crash) return this._syncCrash(dt);
    const m = this.model;
    const tr = this.track;
    const i = this.proj.index;
    // visual slide angle when the tyres are past their grip
    // (a real drift already turns the whole auto: the cosmetic slide fades out)
    this.drift = THREE.MathUtils.lerp(this.drift, THREE.MathUtils.clamp(-this.slip * 0.55, -0.4, 0.4) * (1 - this.driftAmt), 1 - Math.exp(-dt * 6));
    m.root.position.copy(this.renderPos);
    // road bumps (the old-town road is rougher)
    const rough = this.sc || tr.zones[tr.zoneIndex[i]].style === 'bazaar' ? 0.018 : 0.008;
    const t = performance.now() * 0.001;
    const spd = Math.abs(this.speed);
    m.root.position.y += Math.sin(t * 23 + this.renderPos.x) * Math.sin(t * 17 + this.renderPos.z) * rough * Math.min(1, spd / 10);
    // pitch: on the ground, the road's; in the air the nose slowly follows
    // the way the auto is flying, but never so far down (or up) near the
    // road that the wheel there would go into it
    const h = this.renderHeading;
    const fwd = Math.sin(h) * tr.tx[i] + Math.cos(h) * tr.tz[i];
    const roadPitch = this.sc ? 0 : Math.atan(tr.slope[i] * fwd);
    const along = this.vx * tr.tx[i] + this.vz * tr.tz[i];
    // down off a jump (a friend's auto: as its poses have it): the body keeps
    // the pitch it flew with, and the springs take up the difference
    if (this.air) this.flightVy = this.vy;
    else if (this.wasAir && !this.touchdown) this.touchdown = Math.max(0.01, tr.slope[i] * along - this.flightVy);
    this.wasAir = this.air;
    if (this.touchdown && !this.air) {
      this.springs.touchdown(this.touchdown, this.bodyPitch - roadPitch);
      this.bodyPitch = roadPitch;
    }
    this.touchdown = 0;
    if (this.air) {
      const flying = Math.atan2(this.vy, Math.max(6, Math.abs(this.speed))) * 0.75;
      this.bodyPitch = THREE.MathUtils.lerp(this.bodyPitch, flying, 1 - Math.exp(-dt * 2.5));
      const room = (Math.max(0, this.renderPos.y - this.groundY) + AIR_ROOM) / AXLE;
      this.bodyPitch = THREE.MathUtils.clamp(this.bodyPitch, roadPitch - room, roadPitch + room);
    } else this.bodyPitch = THREE.MathUtils.lerp(this.bodyPitch, roadPitch, 1 - Math.exp(-dt * 16));
    // the body on its springs: squashed by a landing, a dip taken fast, a
    // kerb; let out over a crest; squatting under the throttle, diving on the brakes
    if (this.suspVel) this.springs.kick(this.suspVel);
    this.suspVel = 0;
    const roadAy = this.air || this.sc ? 0 : THREE.MathUtils.clamp(tr.ycurv[i] * along * along, -25, 25);
    this.springs.update(dt, this.air, roadAy, this.longAccel);
    // (a kerb it just went up or down: the body catches up with it)
    this.stepLag *= Math.exp(-dt * 16);
    if (Math.abs(this.stepLag) < 0.002) this.stepLag = 0;
    m.root.position.y += this.stepLag;
    m.root.rotation.set(-this.bodyPitch, h + this.drift, 0, 'YXZ');
    // the contact shadow stays on the ground under a flying auto
    const blob = m.blob;
    if (blob) {
      const lift = this.renderPos.y - this.groundY;
      if (lift > 0.03) {
        m.root.updateMatrix();
        const k = Math.max(0.5, 1 - lift * 0.35);
        _crashM.compose(_crashP.set(this.renderPos.x, this.groundY + 0.03, this.renderPos.z), _crashQ.setFromEuler(_crashE.set(-Math.PI / 2, 0, -h, 'YXZ')), _crashS.set(k, k, 1));
        blob.matrix.copy(m.root.matrix).invert().multiply(_crashM);
        blob.matrixAutoUpdate = false;
      } else if (!blob.matrixAutoUpdate) blob.matrixAutoUpdate = true;
    }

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
    m.pivot.rotation.z = this.roll;
    poseSprung(m, this.springs, -side * 0.62);

    // wheels + steering
    this.wheelSpin += (this.speed * dt) / 0.23;
    for (const w of m.rearWheels) (w.userData.spin || w).rotation.x = this.wheelSpin;
    (m.frontWheel.userData.spin || m.frontWheel).rotation.x = this.wheelSpin;
    this.visualSteer = THREE.MathUtils.lerp(this.visualSteer, -this.steerSmooth * 0.5, 1 - Math.exp(-dt * 12));
    m.front.rotation.y = this.visualSteer;
    m.handle.rotation.y = this.visualSteer * 0.9;

    // lights: brake lights, the flashers (hazards while parked, an
    // indicator through a turn) and the running lights by the time of day
    const braking = this.controls.brake > 0 && this.speed > 0.5;
    this.signals.update(dt, this, this.hazard);
    lightLamps(m, braking, this.signals);
    m.wiper?.update(dt); // (sweeping the windscreen while it rains)
    // (Dr. D's cape, streaming out behind with the speed, swinging out in a bend)
    if (m.cape && m.root.visible) animateCape(m.cape, t, this.speed, this.visualSteer * Math.min(1, spd / 12));
  }

  /** The tumbling body's pose; its shadow stays flat on the road below. */
  _syncCrash(dt) {
    const m = this.model;
    const c = this.crash;
    c.renderOrigin(m.root.position);
    m.root.quaternion.copy(c.renderQ);
    m.pivot.rotation.z = 0;
    m.pivot.position.x = 0;
    poseSprung(m, null, 0); // (the body square on its wheels while it tumbles)
    // free wheels keep spinning down; the front fork flops about
    this.wheelSpin += c.grounded ? 0 : dt * 14;
    for (const w of m.rearWheels) (w.userData.spin || w).rotation.x = this.wheelSpin;
    (m.frontWheel.userData.spin || m.frontWheel).rotation.x = this.wheelSpin * 1.1;
    this.visualSteer = Math.sin(c.t * 11) * 0.45 * Math.max(0, 1 - c.t / 3);
    m.front.rotation.y = this.visualSteer;
    m.handle.rotation.y = this.visualSteer * 0.9;
    m.wiper?.update(dt);
    this.signals.reset();
    lightLamps(m, false);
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

// in the air near the road, how far the nose may tip from it (rad): what the
// wheel at that end can take on its spring, over its distance from the middle
const AXLE = 1.05; // m: each axle from the middle of the auto
const AIR_ROOM = 0.09; // m: the front's travel plus its tyre's, near enough

/**
 * Draw the body where its springs have it (s: the auto's Suspension; null:
 * square on its wheels): turned about its centre of mass, the wheels on the
 * road under it (or hanging off it), the tyres squashed at the bottom of a
 * landing. rollX: the chassis's offset for the roll (Vehicle.syncModel).
 */
function poseSprung(m, s, rollX) {
  const ch = m.chassis;
  const th = s ? s.th : 0;
  const yc = s ? s.S.yc : 0;
  const zc = s ? s.zc : 0;
  const c = Math.cos(th);
  const sn = Math.sin(th);
  ch.rotation.x = -th;
  ch.position.set(rollX, (s ? s.h : 0) + yc - (yc * c + zc * sn), zc * (1 - c) + yc * sn);
  const fy = m.front.userData.baseY;
  if (fy !== undefined) m.front.position.y = fy + (s ? s.f.w : 0);
  squash(m.frontWheel, s ? s.f.q : 0);
  for (const w of m.rearWheels) {
    const ry = w.userData.baseY;
    if (ry !== undefined) w.position.y = ry + (s ? s.r.w : 0);
    squash(w, s ? s.r.q : 0);
  }
}

/** A tyre squashed q m at the bottom: flatter, a little fatter. */
function squash(w, q) {
  const r = w.userData.radius;
  if (!r) return;
  const k = q / r;
  w.scale.set((w.userData.mirror || 1) * (1 + 0.3 * k), 1 - k, 1 + 0.5 * k);
}

const _crashM = new THREE.Matrix4();
const _crashP = new THREE.Vector3();
const _crashQ = new THREE.Quaternion();
const _crashE = new THREE.Euler();
const _crashS = new THREE.Vector3();

/**
 * Circle-based collisions between vehicles (two circles each). In an online
 * race a friend's auto (`remote`) is only ever moved by their own browser,
 * so here it is an immovable body and the local auto takes the whole push.
 * So is a tumbling wreck (`crash`), whose flight is the same in every
 * browser, and a police roadblock (`fixed`): nothing bumping into them may
 * move them. A heavier vehicle (a police jeep) shoves a lighter one about.
 */
const VEHICLE_SPIN = 0.6; // of COLLIDE's spin a vehicle hitting another takes (they're softer than a wall, and they push back)
// of that, at least, a nudge or a rub takes (hitShare gives it none): pressed on another's back
// it slides off one way or the other in a second or two, as it did before the knock, rather than
// shoving it down the road; a rival swerving into it at 5 m/s turns it ~2°, not ~5° (at 8 m/s
// ~10°, not ~16°)
const PUSH_SPIN = 0.5;
// rad/s: the most a rub (hitShare none) may slew it round, however long it goes on. Pressed on frame after
// frame, each rub's knock added to the last: a rival leaning on its side turned the player's auto ~30°
// in a second, all by itself (the user, 2026-12-10). A real hit is COLLIDE.maxKick's.
const RUB_KICK = 0.1;

export function collideVehicles(vehicles, onHit) {
  const n = vehicles.length;
  for (let a = 0; a < n; a++) {
    const A = vehicles[a];
    if (A.absent) continue;
    const fixedA = A.remote || !!A.crash || !!A.fixed;
    const reachA = A.circleOffset + A.radius;
    for (let b = a + 1; b < n; b++) {
      const B = vehicles[b];
      const fixedB = B.remote || !!B.crash || !!B.fixed;
      if (B.absent || (fixedA && fixedB)) continue;
      if (Math.abs(A.pos.y - B.pos.y) > 2) continue;
      // share of the push, and of the impulse (1 each for two autos: an
      // equal half)
      const mA = A.mass;
      const mB = B.mass;
      const wa = fixedA ? 0 : fixedB ? 1 : mB / (mA + mB);
      const wb = fixedB ? 0 : fixedA ? 1 : mA / (mA + mB);
      const ka = (2 * mB) / (mA + mB);
      const kb = (2 * mA) / (mA + mB);
      const dx0 = B.pos.x - A.pos.x;
      const dz0 = B.pos.z - A.pos.z;
      const reach = reachA + B.circleOffset + B.radius;
      if (dx0 * dx0 + dz0 * dz0 > reach * reach) continue;
      const minD = A.radius + B.radius;
      for (const ca of [-1, 1]) {
        for (const cbb of [-1, 1]) {
          const ax = A.pos.x + Math.sin(A.heading) * A.circleOffset * ca;
          const az = A.pos.z + Math.cos(A.heading) * A.circleOffset * ca;
          const bx = B.pos.x + Math.sin(B.heading) * B.circleOffset * cbb;
          const bz = B.pos.z + Math.cos(B.heading) * B.circleOffset * cbb;
          let dx = bx - ax;
          let dz = bz - az;
          const d2 = dx * dx + dz * dz;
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
            // (a nudge or a rub hardly turns them: hitShare, PUSH_SPIN)
            const share = hitShare(-rv, Math.hypot(B.vx - A.vx, B.vz - A.vz));
            const hit = Math.max(PUSH_SPIN, share) * VEHICLE_SPIN;
            const cap = share > 0 ? COLLIDE.maxKick : RUB_KICK;
            // restitution-ish: each vehicle takes its own share of the
            // impulse (a remote auto gets its half in its own browser)
            const j = -rv * 0.6;
            // each turned by where it was struck (knock: a shunt on its back corner swings
            // its tail out, one on its nose slews it off, square on it goes one way or the other)
            const cx = (ax + bx) / 2;
            const cz = (az + bz) / 2;
            if (wa) {
              A.vx -= dx * j * ka;
              A.vz -= dz * j * ka;
              knock(A, cx - A.pos.x, cz - A.pos.z, -dx, -dz, j * ka, hit, cap);
            }
            if (wb) {
              B.vx += dx * j * kb;
              B.vz += dz * j * kb;
              knock(B, cx - B.pos.x, cz - B.pos.z, dx, dz, j * kb, hit, cap);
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
