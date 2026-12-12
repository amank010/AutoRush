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

/**
 * The hero shot: the Doomsday fight won (the user, 12 Dec, of the plain finish after Dr. D:
 * "currently it slowly comes and do a drift with normal camera angle ... camera angle from
 * ground tilted upward to auto, and camera moves from far away to zoom to my auto [not full
 * zoom] ... my auto can drift or may be not drift, but at last should give a front and little
 * side view"). The camera starts on the road far ahead of the auto, on the ground, looking up
 * the road at it on a long lens; it comes in towards it and cranes up as the auto brakes in,
 * straight or flicked into a short drift (driftShare of the time, slow motion at the flick),
 * and ends a few metres off its nose, a little to one side, up a little and leaning over:
 * its front and a little of its side, filling `frame[1]` of the picture.
 *
 * speed: m/s it comes in at (its own, within these); cruise: s at it before braking; brake:
 * m/s²; flick: m/s it flicks into the drift at; slide: m/s² sliding; yaw: rad its nose comes
 * round in the drift; camDist: m from its middle the camera ends; camOff: rad off its nose;
 * camH: m up, start and end; camBack: m further on than its end the camera starts; frame: how
 * much of the picture the auto fills, far off and at the end (FRAME_SHARE's measure: about half
 * that share of its height; 0.8, about 40%: close, not a full close up); roll: rad the camera
 * leans at the end; slow: the time rate at the flick (a stop straight in: as it pulls up);
 * hold: s still before the results.
 */
export const HERO = {
  speed: [18, 26],
  cruise: 1.1,
  brake: 9,
  flick: 13,
  slide: 8,
  yaw: [0.5, 0.72],
  driftShare: 0.6,
  camDist: 6.4,
  camOff: 0.55,
  camH: [0.22, 1.65],
  camBack: 14,
  frame: [0.3, 0.8],
  roll: 0.075,
  slow: 0.45,
  hold: 2.2,
};

const clamp = THREE.MathUtils.clamp;
const smooth = (u) => u * u * (3 - 2 * u);

/**
 * The nearest s from s0 on (in 2 m steps) from which `len` m of road, and 3 m behind it, has
 * no gap in it (Track.void: the Collision's broken slabs). The user, 12 Dec: the finish's
 * drift went out over a gap, "on empty space where there was no road". s0 as it is with none.
 */
export function solidFrom(tr, s0, len) {
  const gaps = tr?.void;
  if (!gaps) return s0;
  const clear = (a) => {
    for (let x = a - 3; x <= a + len; x += 1) if (gaps[tr.indexAt(tr.wrapS(x))]) return false;
    return true;
  };
  for (let k = 0; k < 600; k++) if (clear(s0 + k * 2)) return s0 + k * 2;
  return s0;
}

/**
 * The hero shot's run in, in road terms (as planFinish's, so FinishCine.drive plays it):
 * s0, d0, speed as there; hw: the road's half width up ahead; side: which way the drift slides
 * it (1: towards the right-hand kerb); avoid: { d } across the road of something lying in its
 * way (his wreck), else null; drift, r: the coin (drift or straight in) and how far round.
 */
export function planHero({ s0, d0, speed, hw, side, avoid = null, drift = Math.random() < HERO.driftShare, r = Math.random() }) {
  const H = HERO;
  const v0 = clamp(speed, H.speed[0], H.speed[1]);
  const vF = drift ? Math.min(v0, H.flick) : 0;
  const cruise = v0 * H.cruise;
  const brakeLen = (v0 * v0 - vF * vF) / (2 * H.brake);
  const slideLen = drift ? (vF * vF) / (2 * H.slide) : 0;
  const edge = Math.max(1.2, hw - 2.2);
  // (its line: in towards the road's middle; the drift carries it a little over towards `side`)
  const shift = drift ? Math.min(2, slideLen * 0.2) : 0;
  let dPass = clamp(d0 * 0.4 - side * shift * 0.5, -edge * 0.6, edge * 0.6);
  // (never through what's lying in the road: the other side of it)
  if (avoid && Math.abs(avoid.d - dPass) < 4.2) dPass = clamp(avoid.d - (Math.sign(avoid.d - dPass) || 1) * 4.2, -edge, edge);
  const dStop = clamp(dPass + side * shift, -edge, edge);
  const sBrake = s0 + cruise;
  const sFlick = sBrake + brakeLen;
  return {
    hero: true,
    drift,
    v0,
    vF,
    brake: H.brake,
    slide: H.slide, // (straight in it never slides: drive's sums still want it)
    side,
    yaw: drift ? H.yaw[0] + (H.yaw[1] - H.yaw[0]) * r : 0,
    s0,
    d0: clamp(d0, -edge, edge),
    sBrake,
    sCam: sBrake + 4, // (planD: settled on its line by the time it brakes)
    sFlick: drift ? sFlick : sFlick + 0.01,
    sStop: sFlick + slideLen,
    dPass,
    dStop,
  };
}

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
    this.rate = 1; // (the game's time rate: slow motion in the hero shot, Game)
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
    return !!pl && ((pl.phase === 'stopped' && pl.still > (pl.hero ? HERO.hold : FINISH.hold)) || pl.t > FINISH.most);
  }

  /**
   * Over the line: take the auto and start (false: not now, it's in the air, tumbling,
   * on a shortcut's lane or the game's slow-motion shot has the camera).
   */
  start({ hero = false } = {}) {
    const g = this.game;
    const p = g.player;
    const tr = g.track;
    if (!p || !tr || p.crash || p.air || p.sc || p.wrecked || g.crashes?.cine || g.crashes?.wreckCine?.active) return false;
    // (held still through a cut scene, the Doomsday throne's: the speed it had going into it,
    // not the crawl it was left at, ThroneCine)
    const speed = Math.max(0, p.speed, p.heldSpeed || 0);
    p.heldSpeed = 0;
    p.frozen = false;
    if (hero) return this._startHero(speed);
    let s0 = p.proj.s;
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
    let pl = planFinish({ s0, d0: p.proj.d, speed, hw, side, stop });
    // (a gap in the road on the way, the Collision's: from past it, a cut anyway)
    const safe = stop ? s0 : solidFrom(tr, s0, pl.sStop - s0 + 6);
    if (safe !== s0) {
      s0 = safe;
      pl = planFinish({ s0, d0: p.proj.d, speed, hw, side, stop });
    }
    pl.phase = 'run';
    pl.t = 0;
    pl.still = 0;
    pl.s = s0;
    pl.v = pl.v0;
    pl.tSlide = 0;
    pl.passed = false;
    pl.grid = !!stop;
    this._take(p, pl);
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

  /** The auto taken off the player for the plan `pl`. */
  _take(p, pl) {
    this.plan = pl;
    this.v = p;
    this.rate = 1;
    p.scripted = true;
    p.fixed = true;
    p.finishStopD = pl.dStop; // (where across the road it ends up: the rivals go round the other side, AIDriver)
    p.nitroActive = false;
    p.controls.nitro = false;
    p.controls.throttle = 0;
    p.hold = false;
    p.hazard = false;
    // (a run in that starts somewhere else, past a gap in the road: put there now, as the camera cuts)
    if (Math.abs(this.game.track.deltaS(p.proj.s, pl.s0)) > 0.5) {
      this._roadPoint(pl.s0, pl.d0, p.pos);
      p.prevPos.copy(p.pos);
      p.renderPos.copy(p.pos);
    }
  }

  /** The hero shot (HERO): planned from `speed`, the camera's start and end worked out from where the auto will stop. */
  _startHero(speed) {
    const g = this.game;
    const p = g.player;
    const tr = g.track;
    const H = HERO;
    const fr = this._fr;
    // (the road ahead, its narrowest; how long a run, the camera's start beyond it, all on solid road)
    const len = speed * H.cruise + (H.speed[1] * H.speed[1]) / (2 * H.brake) + H.camDist + H.camBack + 6;
    const s0 = solidFrom(tr, p.proj.s, len);
    let hw = Infinity;
    for (let a = 0; a <= len; a += 10) hw = Math.min(hw, tr.hwAt(tr.indexAt(tr.wrapS(s0 + a))));
    // (his wreck lying in the road ahead, in Doom City or Sky City: gone round, on the other side)
    const bv = g.boss?.v;
    let avoid = null;
    if (bv && !bv.absent && bv.model?.root?.visible !== false) {
      const ahead = tr.deltaS(s0, bv.proj.s);
      if (ahead > -8 && ahead < len) avoid = { d: bv.proj.d };
    }
    const side = Math.abs(p.proj.d) > 1.5 ? -Math.sign(p.proj.d) : Math.random() < 0.5 ? -1 : 1;
    const pl = planHero({ s0, d0: p.proj.d, speed, hw, side, avoid });
    pl.phase = 'run';
    pl.t = 0;
    pl.still = 0;
    pl.s = s0;
    pl.v = pl.v0;
    pl.tSlide = 0;
    pl.passed = true; // (it never goes by the lens: it pulls up in front of it)
    pl.grid = false;
    // where it ends, which way its nose: the camera off its nose by camOff, on the side that keeps
    // it on the road and looking back up the road (in a drift: near straight down the road)
    const hRoad = tr.frameAt(tr.wrapS(pl.sStop), fr).heading;
    const hEnd = wrapAngle(hRoad - pl.side * pl.yaw);
    const stopAt = this._roadPoint(pl.sStop, pl.dStop, new THREE.Vector3());
    const rx = fr.rx;
    const rz = fr.rz;
    let best = null;
    for (const sign of [1, -1]) {
      const hc = hEnd + sign * H.camOff;
      const ex = Math.sin(hc) * H.camDist;
      const ez = Math.cos(hc) * H.camDist;
      const along = Math.cos(wrapAngle(hc - hRoad));
      const d = pl.dStop + ex * rx + ez * rz;
      const score = along - (Math.abs(d) > hw - 0.8 ? 5 : 0) - 0.03 * Math.abs(d);
      if (!best || score > best.score) best = { score, d: clamp(d, -(hw - 0.8), hw - 0.8), s: pl.sStop + along * H.camDist };
    }
    pl.cam = {
      from: { s: best.s + H.camBack, d: pl.dPass + 0.3 * (best.d - pl.dPass) },
      to: best,
      end: stopAt,
    };
    this._take(p, pl);
    this.look.copy(p.renderPos).add(this._w.set(0, 0.95, 0));
    // (the lens from the first frame as it will want it: no zoom in over the first moment)
    const far = this._roadPoint(pl.cam.from.s, pl.cam.from.d, new THREE.Vector3()).distanceTo(p.renderPos);
    this.fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(1.9 / Math.max(0.5, far * H.frame[0]))), 12, 62);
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
      // (the hero shot: at its speed a moment, far off, before it brakes: sBrake)
      const braking = pl.s >= (pl.sBrake ?? pl.s0);
      if (braking) pl.v = Math.max(pl.vF, pl.v - pl.brake * dt);
      pl.s += pl.v * dt;
      lon = braking ? -pl.brake : 0;
      // (straight in, no drift: on the brakes to a stop)
      if (pl.vF <= 0 && (pl.v <= 0.05 || pl.s >= pl.sStop - 0.01)) {
        pl.s = Math.min(pl.s, pl.sStop);
        this._stopped();
      } else if (pl.s >= pl.sFlick) {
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
    if (pl.hero) return this._heroCamera(dt);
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

  /**
   * The hero shot's camera (HERO): from the ground far up the road, in towards the auto and up
   * as it comes and pulls up, to its front three-quarter view, leaning over at the end; slow
   * motion as it flicks into its drift (or, straight in, as it pulls up). dt: wall clock.
   */
  _heroCamera(dt) {
    const pl = this.plan;
    const g = this.game;
    const H = HERO;
    const cam = g.camera;
    const p = g.player;
    this.camT += dt;
    // how far through its run in it is: the camera's move follows it (so slow motion slows both)
    const u = clamp((pl.s - pl.s0) / Math.max(1, pl.sStop - pl.s0), 0, 1);
    const k = smooth(u) * 0.92 + 0.08 * smooth(clamp(pl.still / 1.2, 0, 1)); // (the last of it as it settles)
    const up = smooth(clamp((u - 0.3) / 0.7, 0, 1) * 0.9 + 0.1 * clamp(pl.still / 1.2, 0, 1));
    const c = pl.cam;
    const s = c.from.s + (c.to.s - c.from.s) * k;
    const d = c.from.d + (c.to.d - c.from.d) * k;
    const pos = this._roadPoint(s, d, this._w);
    pos.y += H.camH[0] + (H.camH[1] - H.camH[0]) * up;
    // (a hand-held camera's sway, less of it on the ground)
    const t = this.camT;
    pos.x += Math.sin(t * 1.3) * 0.02 * (0.3 + up);
    pos.y += Math.sin(t * 1.7 + 1) * 0.015 * (0.3 + up);
    cam.position.copy(pos);
    // looking up at it from the ground, level with it by the end
    const focus = this._v.copy(p.renderPos);
    focus.y += 0.95 - 0.25 * up;
    this.look.lerp(focus, 1 - Math.exp(-dt * 10));
    cam.lookAt(this.look);
    // leaning over as it comes up (the tilted hero frame), the way the auto turned
    cam.rotateZ(-pl.side * H.roll * up);
    // the lens: long far off, wider as it comes in, the auto from frame[0] to frame[1] of the picture
    const dist = cam.position.distanceTo(focus);
    const share = H.frame[0] + (H.frame[1] - H.frame[0]) * k;
    const want = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(1.9 / Math.max(0.5, dist * share))), 12, 62);
    this.fov += (want - this.fov) * (1 - Math.exp(-dt * 6));
    const fov = g.chase?.screenFov ? g.chase.screenFov(this.fov) : this.fov;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    // slow motion: the flick into the drift; straight in, the last of the braking
    const slow = pl.phase === 'slide' ? pl.tSlide < 0.6 : pl.phase === 'run' && pl.vF <= 0 && pl.v < 8;
    const rate = slow ? H.slow : 1;
    this.rate += (rate - this.rate) * Math.min(1, dt * (slow ? 9 : 4));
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
    this.rate = 1;
    this.game.hud?.root?.classList.remove('finish-cine');
  }
}
