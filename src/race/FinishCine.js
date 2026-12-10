import * as THREE from 'three';
import { wrapAngle } from '../track/Track.js';

/**
 * The race's end (the user, 2026-12-06, after a clip of a street racer: "at the end when
 * race ends, the car drifts automatically and places itself with cinematic camera, so user
 * dont do anything at that point ... in all race ending whenever race ends"). Over the
 * line the auto is taken off the player. The camera cuts to the roadside a way up the
 * road, low down; the auto comes at it braking, goes past close, flicks round and slides
 * sideways to a stop by the far kerb with its tyres smoking; as it stops, a boom and a
 * shower of sparks. The camera turns to follow it, closes in, and holds it there behind
 * the results.
 *
 * planFinish() works the run out in road terms (s along the lap, d across it) from where
 * and how fast the auto crossed the line; FinishCine plays it, moving the auto itself
 * (Vehicle.scripted: no physics step), so nothing on the way (a wall, a crest) can spoil it.
 * It stays solid (Vehicle.fixed: the user, 2026-12-06, saw autos drive through it): whatever
 * runs into it bumps off it, as off a post, and it keeps to its line.
 *
 * brake: m/s² at most, braking to the flick; slide: m/s² sliding to a stop; flick: m/s it
 * flicks at (flickShare of its speed over the line, within these); runIn: m from the line
 * to the flick (runInTime s at its speed, within these); yaw: rad its nose comes round by
 * (side on, by the kerb); gridYaw: on a finish grid, into its own place, only a twitch;
 * kerb: m in from the road's edge it stops; camEdge, camH: the camera, m in from the other
 * edge and up; pass: m the auto goes by the lens at; camBefore: m before the flick it
 * stands; hold: s still before the results; most: s at the most, however it goes; reach:
 * how far across the road it can get per metre it slides.
 */
export const FINISH = {
  brake: 11,
  slide: 8,
  flick: [14, 23],
  flickShare: 0.55,
  runIn: [26, 72],
  runInTime: 1.35,
  yaw: [1.4, 1.8],
  gridYaw: 0.35,
  kerb: 2.1,
  camEdge: 0.8,
  camH: 0.95,
  pass: 2.6,
  camBefore: 3,
  hold: 1.4,
  most: 10,
  reach: 0.6,
};

// The roadside camera's zoom: the auto kept about FRAME_SHARE of the picture's height, between
// FOV_MIN and FOV_MAX degrees; once it's stopped (the user, 2026-12-06: "zoom the camera to the
// auto at the end"), over CLOSE_TIME s the camera closes CLOSE_IN of the way to it, never nearer
// than CLOSE_MIN m, and zooms till it fills FRAME_STOPPED of the picture.
const FRAME_SHARE = 0.42;
const FRAME_STOPPED = 0.72;
const FOV_MIN = 16;
const FOV_MAX = 62;
const CLOSE_IN = 0.65;
const CLOSE_MIN = 5.5;
const CLOSE_TIME = 2.2;

const clamp = THREE.MathUtils.clamp;
const smooth = (u) => u * u * (3 - 2 * u);

/**
 * The run out, in road terms. s0, d0: where the auto is (s along the lap, unwrapped);
 * speed: m/s; hw: the road's half-width up ahead; side: 1 to stop by the right-hand
 * kerb, -1 the left; stop: m from s0 it must stop at (a finish grid's place) and d its
 * place across, else null; r: a random number (how far round it comes).
 */
export function planFinish({ s0, d0, speed, hw, side, stop = null, r = Math.random() }) {
  const F = FINISH;
  const v0 = Math.max(6, speed);
  let vF = Math.min(v0, clamp(v0 * F.flickShare, F.flick[0], F.flick[1]));
  let slideLen = (vF * vF) / (2 * F.slide);
  let runIn = clamp(v0 * F.runInTime, F.runIn[0], F.runIn[1]);
  if (stop) {
    // (its place on the grid: the slide ends there, however short the run in has to be)
    runIn = Math.max(8, stop.ahead - slideLen);
    if (runIn + slideLen > stop.ahead) {
      slideLen = Math.max(4, stop.ahead - runIn);
      vF = Math.min(vF, Math.sqrt(2 * F.slide * slideLen));
    }
  }
  // (never harder on the brakes than F.brake: a longer run in instead, unless a grid place is waiting)
  const need = (v0 * v0 - vF * vF) / (2 * runIn);
  if (need > F.brake && !stop) runIn = (v0 * v0 - vF * vF) / (2 * F.brake);
  const brake = Math.max(0, (v0 * v0 - vF * vF) / (2 * runIn));
  const slide = (vF * vF) / (2 * slideLen);
  const edge = Math.max(1.2, hw - 1.6); // (the most its middle can be off the road's middle)
  const dCam = -side * Math.max(1, hw - F.camEdge);
  let dPass = clamp(dCam + side * F.pass, -edge, edge);
  let dStop = stop ? stop.d : side * Math.max(0.6, hw - F.kerb);
  // (a short slide can't cross the whole road: as far over as it can, F.reach of its length;
  // to a grid place, it's the line past the camera that gives)
  const reach = slideLen * F.reach;
  if (Math.abs(dStop - dPass) > reach) {
    if (stop) dPass = dStop - Math.sign(dStop - dPass) * reach;
    else dStop = dPass + Math.sign(dStop - dPass) * reach;
  }
  // (slow over the line: a smaller flick, it has less to slide on)
  const yaw = (stop ? F.gridYaw : F.yaw[0] + (F.yaw[1] - F.yaw[0]) * r) * Math.min(1, vF / 12);
  return {
    v0,
    vF,
    brake,
    slide,
    side,
    yaw,
    s0,
    d0: clamp(d0, -edge, edge),
    sFlick: s0 + runIn,
    sStop: s0 + runIn + slideLen,
    sCam: s0 + runIn - F.camBefore,
    dCam,
    dPass,
    dStop,
  };
}

/** Across the road (d) at s along it, by the plan: in to the line it passes the camera on, then over to the kerb. */
export function planD(pl, s) {
  if (s <= pl.sFlick) {
    // (settled on its line a little before the camera, so it goes by it straight)
    const u = clamp((s - pl.s0) / Math.max(1, pl.sCam - 4 - pl.s0), 0, 1);
    return pl.d0 + (pl.dPass - pl.d0) * smooth(u);
  }
  const u = clamp((s - pl.sFlick) / Math.max(0.5, pl.sStop - pl.sFlick), 0, 1);
  return pl.dPass + (pl.dStop - pl.dPass) * smooth(u);
}

/** How far round (rad) the nose has come from the way it is going, u (0..1) through the slide: quick at the flick. */
export function planYaw(pl, u) {
  const k = 1 - Math.pow(1 - clamp(u, 0, 1), 2.4);
  return pl.yaw * k;
}

/** Which kerb to stop by: the camera on the outside of any bend ahead, else by where the auto is. */
export function pickSide(turn, d0, r = Math.random()) {
  // (turn: the road's heading ahead less here; down is a bend to the right: the camera on the
  // left, the outside, so the bend doesn't hide the auto from it, and the auto stops on the right)
  if (Math.abs(turn) > 0.15) return turn < 0 ? 1 : -1;
  // (else the camera on the side the auto's already on: it has least to cross to go by it)
  if (Math.abs(d0) > 1.5) return -Math.sign(d0);
  return r < 0.5 ? -1 : 1;
}

export class FinishCine {
  constructor(game) {
    this.game = game;
    this.plan = null;
    this._fr = {};
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this.look = new THREE.Vector3();
  }

  get active() {
    return !!this.plan;
  }

  /** Whether the player's controls are off: the auto is being driven to its stop. */
  holds(v) {
    return !!this.plan && v === this.game.player;
  }

  /** In the slide (the tyres heard and smoking). */
  get sliding() {
    return this.plan?.phase === 'slide';
  }

  /** Stopped and held long enough: the results can come up. */
  get ready() {
    const pl = this.plan;
    return !!pl && ((pl.phase === 'stopped' && pl.still > FINISH.hold) || pl.t > FINISH.most);
  }

  /**
   * Over the line: take the auto and start (false: not now, it's in the air, tumbling,
   * on a shortcut's lane or the game's slow-motion shot has the camera).
   */
  start() {
    const g = this.game;
    const p = g.player;
    const tr = g.track;
    if (!p || !tr || p.crash || p.air || p.sc || p.wrecked || g.crashes?.cine || g.crashes?.wreckCine?.active) return false;
    const s0 = p.proj.s;
    const fr = this._fr;
    const here = tr.frameAt(tr.wrapS(s0), fr).heading;
    const grid = tr.finishGrid && p.parkSlot !== undefined ? tr.parkSpot(p.parkSlot, g.laps) : null;
    // (its place on a finish grid: how far on from here)
    const stop = grid ? { ahead: Math.max(12, grid.ahead - (p.progress - tr.progressAtLap(g.laps))), d: grid.d } : null;
    const ahead = tr.frameAt(tr.wrapS(s0 + 60), fr).heading;
    const side = stop ? (Math.sign(stop.d) || 1) : pickSide(wrapAngle(ahead - here), p.proj.d);
    // (the road's narrowest up ahead: the stop and the camera stay on it)
    let hw = Infinity;
    for (let a = 10; a <= 100; a += 15) hw = Math.min(hw, tr.hwAt(tr.indexAt(tr.wrapS(s0 + a))));
    const pl = planFinish({ s0, d0: p.proj.d, speed: Math.max(0, p.speed), hw, side, stop });
    pl.phase = 'run';
    pl.t = 0;
    pl.still = 0;
    pl.s = s0;
    pl.v = pl.v0;
    pl.tSlide = 0;
    pl.passed = false;
    pl.grid = !!stop;
    this.plan = pl;
    this.v = p;
    p.scripted = true;
    p.fixed = true;
    p.finishStopD = pl.dStop; // (where across the road it ends up: the rivals go round the other side, AIDriver)
    p.nitroActive = false;
    p.controls.nitro = false;
    p.controls.throttle = 0;
    p.hold = false;
    p.hazard = false;
    // the camera: by the road, low, a way up it, looking back down it at the auto coming
    this._roadPoint(pl.sCam, pl.dCam, this.camPos);
    this.camPos.y += FINISH.camH;
    this.look.copy(p.renderPos).add(this._w.set(0, 0.8, 0));
    this.fov = 40;
    this.camT = 0;
    g.hud?.root?.classList.add('finish-cine');
    g.audio?.musicDown?.(0.55, 0.8);
    return true;
  }

  /** The auto's world point at road s, d (on the road surface). */
  _roadPoint(s, d, out) {
    const fr = this.game.track.frameAt(this.game.track.wrapS(s), this._fr);
    return out.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
  }

  /** Each frame, before the poses are drawn: the auto moved along the plan. dt: game time. */
  drive(dt) {
    const pl = this.plan;
    if (!pl || !(dt > 0)) return;
    const g = this.game;
    const p = g.player;
    const tr = g.track;
    pl.t += dt;
    const F = FINISH;
    let lat = 0;
    let lon = 0;
    if (pl.phase === 'run') {
      pl.v = Math.max(pl.vF, pl.v - pl.brake * dt);
      pl.s += pl.v * dt;
      lon = -pl.brake;
      if (pl.s >= pl.sFlick) {
        pl.phase = 'slide';
        g.audio?.driftChirp?.(true, 1);
        g.haptics?.pulse?.(0.25, 0.4, 120);
      }
    } else if (pl.phase === 'slide') {
      pl.tSlide += dt;
      pl.v = Math.max(0, pl.v - pl.slide * dt);
      pl.s = Math.min(pl.sStop, pl.s + pl.v * dt);
      lon = -pl.slide * 0.5;
      const u = (pl.s - pl.sFlick) / Math.max(0.5, pl.sStop - pl.sFlick);
      lat = pl.side * (15 - 13 * u) * (pl.grid ? 0.4 : 1);
      if (pl.v <= 0.05 || pl.s >= pl.sStop - 0.01) this._stopped();
    } else pl.still += dt;
    // where that puts it: on the road at (s, d), its nose round from the way it is going by the slide
    const d = planD(pl, pl.s);
    const ds = 0.5;
    const slope = (planD(pl, pl.s + ds) - planD(pl, pl.s - ds)) / (2 * ds);
    const fr = tr.frameAt(tr.wrapS(pl.s), this._fr);
    const travel = wrapAngle(fr.heading - Math.atan(slope));
    const u = pl.phase === 'run' ? 0 : clamp(pl.tSlide / Math.max(0.3, (pl.vF / pl.slide) * 0.8), 0, 1);
    const beta = pl.phase === 'run' ? 0 : planYaw(pl, u);
    const heading = wrapAngle(travel - pl.side * beta);
    p.pos.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
    p.heading = heading;
    const sp = pl.v * Math.sqrt(1 + slope * slope);
    p.vx = Math.sin(travel) * sp;
    p.vz = Math.cos(travel) * sp;
    p.speed = sp * Math.cos(beta);
    p.slip = 0;
    p.vy = 0;
    p.air = false;
    p.driftAngle = pl.phase === 'run' ? 0 : -pl.side * beta * (pl.v > 1 ? 1 : pl.v);
    p.driftAmt = pl.phase === 'slide' && pl.v > 1 ? 1 : Math.max(0, (p.driftAmt || 0) - dt * 4);
    // (counter-steering through the slide, straight again as it stops)
    const steer = pl.phase === 'slide' ? -pl.side * 0.75 * Math.min(1, pl.v / 6) : 0;
    p.steerSmooth += (steer - p.steerSmooth) * Math.min(1, dt * 8);
    p.controls.brake = pl.phase === 'stopped' ? 0 : 1;
    p.controls.throttle = 0;
    p.controls.drift = pl.phase === 'slide';
    p.latAccel = THREE.MathUtils.lerp(p.latAccel, lat, Math.min(1, dt * 10));
    p.longAccel = lon;
    tr.project(p.pos.x, p.pos.z, p.proj.index, p.proj, fr.y);
    p.prevPos.copy(p.pos);
    p.prevHeading = p.heading;
    p.renderPos.copy(p.pos);
    p.renderHeading = p.heading;
    // gone past the lens: the rush of it
    if (!pl.passed && pl.s >= pl.sCam - 1) {
      pl.passed = true;
      const right = this._w.setFromMatrixColumn(g.camera.matrixWorld, 0);
      const dx = p.pos.x - g.camera.position.x;
      const dz = p.pos.z - g.camera.position.z;
      g.audio?.passBy?.(Math.min(1, pl.v / 18), clamp((dx * right.x + dz * right.z) / Math.max(1, Math.hypot(dx, dz)), -1, 1) * 0.8);
    }
  }

  /** Slid to a stop: held there, flashers on; the boom, the sparks, the dust. */
  _stopped() {
    const pl = this.plan;
    const g = this.game;
    const p = g.player;
    pl.phase = 'stopped';
    pl.v = 0;
    p.hold = true;
    p.hazard = true;
    p.vx = p.vz = p.speed = 0;
    // (the springs rock back as the slide's lean comes off)
    p.latAccel = -pl.side * 6;
    const at = this._v.copy(p.pos);
    g.particles?.finishSparks?.(at, 44);
    g.particles?.dustCloud?.(at, 14, 0.8);
    g.audio?.finishBoom?.();
    g.audio?.setSqueal?.(0, 0);
    g.haptics?.pulse?.(0.55, 0.7, 260);
    if (g.post?.params) {
      g.post.params.flashColor.setRGB(1, 0.85, 0.55);
      g.post.params.flash = Math.max(g.post.params.flash, 0.14);
    }
  }

  /**
   * After the race camera has been placed: the cut to the roadside, following the auto in
   * and round, closing in once it has stopped (and behind the results). On a finish grid,
   * a moment after the stop it hands back to the grid's own view. dt: wall clock.
   */
  camera(dt) {
    const pl = this.plan;
    if (!pl) return;
    if (pl.grid && pl.phase === 'stopped' && pl.still > FINISH.hold + 0.3) return;
    const g = this.game;
    const cam = g.camera;
    const p = g.player;
    this.camT += dt;
    const focus = this._v.copy(p.renderPos);
    focus.y += 0.75;
    // stopped: closing in along the line to it, rising (never nearer than CLOSE_MIN m)
    const close = pl.phase === 'stopped' ? smooth(Math.min(1, pl.still / CLOSE_TIME)) : 0;
    const pos = this._w.copy(this.camPos);
    if (close) {
      const dist = pos.distanceTo(focus);
      const k = Math.min(CLOSE_IN * close, Math.max(0, (dist - CLOSE_MIN) / dist));
      pos.lerp(focus, k);
      pos.y = Math.max(pos.y, this.camPos.y) + 0.35 * close;
    }
    // (a hand-held camera's sway)
    const t = this.camT;
    pos.x += Math.sin(t * 1.3) * 0.025;
    pos.y += Math.sin(t * 1.7 + 1) * 0.02;
    cam.position.copy(pos);
    // (it keeps up with the auto going by the lens: a whip pan, a little behind)
    this.look.lerp(focus, 1 - Math.exp(-dt * (pl.passed ? 9 : 14)));
    cam.lookAt(this.look);
    // zoomed so the auto keeps its size in the picture: wide as it goes by, long as it slides away
    const dist = cam.position.distanceTo(focus);
    const share = FRAME_SHARE + (FRAME_STOPPED - FRAME_SHARE) * close;
    const want = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(1.9 / Math.max(0.5, dist * share))), FOV_MIN, FOV_MAX);
    this.fov += (want - this.fov) * (1 - Math.exp(-dt * 5));
    const fov = g.chase?.screenFov ? g.chase.screenFov(this.fov) : this.fov;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  /** A new race, or back to the menu: the auto the player's again. */
  end() {
    const p = this.v;
    this.v = null;
    if (p) {
      p.scripted = false;
      p.fixed = false;
      p.hold = false;
      p.hazard = false;
      p.driftAmt = 0;
      p.driftAngle = 0;
    }
    this.plan = null;
    this.game.hud?.root?.classList.remove('finish-cine');
  }
}
