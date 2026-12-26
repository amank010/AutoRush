import * as THREE from 'three';
import { COM } from '../vehicles/CrashBody.js';
import { AIDriver } from '../vehicles/AIDriver.js';
import { GLASS } from '../fx/Debris.js';
import { surfaceAt } from '../world/corridor.js';
import { calmAt } from './holdFire.js';
import { bang } from './bangs.js';

/**
 * An auto wrecked, as one unbroken slow-motion shot (single player). Two of
 * them:
 *
 * The player's own (out of health: shot to pieces, blown up, or one flip too
 * many). The CNG tank goes up under the auto and throws it into the air,
 * turning over. Time all but stops on the blast, then crawls. The camera,
 * the chase camera an instant before, is thrown back by the blast (the whole
 * fireball and the street round it in the picture), comes in close behind the
 * auto as it rises, swings round its side to the front and drops to the road
 * to look up at it turning over overhead; it sees it smash back down, and as
 * time comes back to normal it cranes up and away from the burning wreck:
 * WRECKED!, and the results, the camera still drifting round behind them.
 *
 * The first rival of a race the player shoots to pieces (the user's rule:
 * the first only, so it never gets old). On the blast the camera leaves the
 * player's view and flies in over the player's auto, along the line of fire,
 * to the rival's wreck as it goes up; round its side and down to the road to
 * look up at it turning over overhead as the fire takes hold with a second
 * blast; it sees it smash down, and glides back into the player's view, which
 * the race goes on in. Meanwhile the player's auto drives itself (Crashes.pilot)
 * and nobody fires but the player, whose rounds crawl into the wreck.
 *
 * Everything round it goes on in slow motion with it: the guns that had it in
 * their sights fire on into it a moment longer (a round that finds it now goes
 * clean through the tin and out the far side), tracers crawling through the
 * air, debris, smoke and fire, the rain falling as drops a fast shutter
 * catches, and the traffic and the police going by.
 *
 * Online (nobody else's race can stop) and in a game already crawling there
 * is no shot: the player's wreck is watched from behind and above, as before;
 * a rival's is just the wreck.
 */

const G = 9.81;
const ROOF_UP = 4; // m/s up under an underpass's roof (not into it)
const MIN_SPIN = 4.4; // rad/s: it turns over at least this fast
const SLOWEST = 1 / 14; // s a frame: a game slower than this gets the plain view (the shot would crawl)
const LAND_H = 0.95; // m: the wreck's middle this far over the road: it's down
const FLOWN = 0.5; // m over that: it's in the air
const NEAR = 3.1; // m: the lens never comes closer to the wreck's middle than this
const EDGE = 0.35; // m the lens keeps in from the road's edge (the kerb's posts and trees stay out of it)
const ROOF_CLEAR = 3.6; // m: under an underpass the lens stays this low…
const ROOF_NEAR = 8; // m: …and coming up to one, outside its end, no higher than…
const ROOF_SLOPE = 0.5; // …this much more a metre further out
const CLEAR = 1.3; // m: a vehicle's side this close to where the lens would be, and it goes up over its roof
const SPAN = 3.4; // m across the picture the shot keeps for the auto turning over (a narrow screen backs off)

/**
 * Each shot's beats, in seconds on the clock on the wall from the blast:
 * up: m/s the tank throws the auto (its middle tops out up²/2g higher); hold:
 * the hit-stop (time at `still`), eased over `ease` into the crawl; apex, land:
 * the top of its flight and back on the road about here (time is paced to
 * them; a rival's count from when the camera gets to it); the smash at
 * `crunch` for `dip`, then `ramp` back up to normal; after: s from the smash to
 * the end (a rival's: `out` s gliding back into the player's view, from
 * `outAt` after the smash); longest: whatever happens, it's over by then.
 */
export const SHOTS = {
  own: { up: 6.8, hold: 0.16, still: 0.02, ease: 0.5, apex: 4.3, land: 6.0, crunch: 0.22, dip: 0.5, ramp: 1.1, after: 2.6, longest: 11 },
  rival: { up: 6.0, hold: 0.12, still: 0.03, ease: 0.4, apex: 1.3, land: 2.5, crunch: 0.3, dip: 0.3, ramp: 0.6, outAt: 0.45, out: 1.15, longest: 9 },
};
const RIVAL_REACH = 55; // m: a rival wrecked further off than this (or behind the player) gets no shot
const FINISH_CLEAR = 260; // m: nor this close to the chequered flag (the player's own auto drives itself meanwhile)

/**
 * The last round followed in (WreckCine.follow), by what it is: secs: about
 * how long on the wall's clock the ride in takes (time slowed to fit: a
 * bullet crawls); back, up, off: where the camera rides, metres behind the
 * round, over it and to one side of it (a round seen end on is a dot: from
 * the side, it's a bullet, long, its trail behind it).
 */
const FOLLOW = {
  round: { secs: 1.1, back: 1.2, up: 0.2, off: 0.75 },
  rocket: { secs: 1.3, back: 2.4, up: 0.45, off: 0.8 },
  grenade: { secs: 1.2, back: 2.8, up: 1.0, off: 0.5 },
};
const FOLLOW_REACH = 75; // m: a rival further off than this when the round sets off gets no ride in
const FOLLOW_IN = 0.45; // s from the player's view onto the round's tail
const RIDE_STILL = 0.008; // time's pace meanwhile (and the slowest riding in): the round all but stopped
const LEAVE_UP = 1.3; // m higher the camera rides at first, over the player's roof, settling down to it…
const LEAVE = 8; // …over the round's first this-many metres
const STOP = 3.6; // m: riding in, the camera eases to a stop this far short of what the round hits (it goes on in)
const SOFT = 1.5; // m: over about this much
const LET_GO = 0.3; // s (the wall's clock) before the hit: the camera lets the round go on in alone, at rest by the hit
const IN_VIEW = 0.7; // riding in, the round never further off the middle of the picture than this of the way to its edge
const RIDE_CLEAR = 2.6; // m: riding in, up over an auto from this far back along the way (further, going faster)…
const SIDE_CLEAR = 0.9; // m: …one the lens would go through or pass this close beside (none further off)…
const RIDE_OVER = 1.2; // m: …this far over its roof (the lens is 0.3 m deep: none of the roof cut away)
const RIDE_FAST = 45; // m/s on the wall's clock: the most a round crosses the picture riding in (a long shot rides in longer)
const FOLLOWED = 0.55; // s: after the round, the camera is right there: this long to the shot's first mark

/**
 * The camera's path round the wreck, after the chase camera it starts from:
 * [t, az, r, h, fov, roll]. az: round the wreck from behind (0) by its side
 * (0.5, on the roomier side of the road) to in front of it (1) and on;
 * r: metres out from it; h: metres over the road; fov: degrees, for a 16:9
 * screen (wider on a narrow one); roll: the horizon's tilt, radians.
 */
export const PATH = [
  [0.6, null, 8.0, 3.3, 58, 0], // thrown back by the blast (straight back from where it was)
  [1.6, 0.08, 3.8, 1.6, 50, 0.02], // in close behind as it lifts off, the engine bay ablaze
  [2.7, 0.5, 4.3, 1.25, 48, 0.06], // its side, turning over
  [3.7, 0.84, 4.6, 0.75, 50, 0.05], // round to the front
  [4.5, 1.0, 4.3, 0.2, 60, 0.03], // down on the road, looking up at it turning over overhead
  [6.0, 1.1, 5.3, 0.3, 56, 0], // it smashes down in front of the lens
  [7.0, 1.14, 6.8, 1.4, 52, -0.02], // up off the road
  [8.6, 1.18, 9.0, 4.6, 50, 0], // and away, high over the burning wreck (down the road, not into the kerb)
];
/**
 * A rival's, after the fly in to it from the player's view: the same, its
 * times counted from when the camera gets there (`fly`: longer from further off).
 */
export const RIVAL_PATH = [
  [0, 0.15, 5.0, 2.0, 54, 0.02], // got there: just behind it and to one side, above it, as it goes up
  [0.65, 0.45, 4.5, 1.25, 50, 0.05], // its side, turning over
  [1.25, 0.75, 4.3, 0.22, 60, 0.03], // down on the road, looking up at it overhead as the fire takes hold
  [2.5, 0.88, 5.0, 0.3, 56, 0], // it smashes down in front of the lens (then back into the player's view)
];
/** s the camera takes to fly in to a rival's wreck `r` m off, and back from it into the player's view. */
export const flyIn = (r) => clamp(0.7 + r / 30, 1.0, 2.0);
export const glideBack = (r) => clamp(0.75 + r / 30, 1.1, 1.9);
const LINGER = { r: 9.0, h: 4.6, fov: 50, ease: 1.6, drift: 0.012 }; // behind the results: out to here, then round slowly
/** In the rain, the shot's lightning: s into it the leader sets off (a rival's after the fly in), the path's az as it comes down. */
const BOLT = { own: { at: 3.0, az: 0.92 }, rival: { at: 0.35, az: 0.77 } };
const GLOW = 0.8; // the fire's glow in the shot: exposed for the fire, a few metres from it (it's set for the chase camera)

const $ = (id) => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const Y_UP = new THREE.Vector3(0, 1, 0);
const smooth = (t) => {
  t = clamp(t, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const ENGINE = new THREE.Vector3(0, 0.55, -1.15).sub(COM); // the engine bay (the tank's under the back seat)
const SCREEN = new THREE.Vector3(0, 1.3, 1.0).sub(COM); // the windscreen

/**
 * Steffen's monotone cubic through the points (xs, ys), at x: smooth, never
 * overshooting a key (a camera that swings past a mark and back looks lost),
 * setting off from the first and coming to rest on the last.
 */
export function monotone(xs, ys, x) {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let i = 0;
  while (x > xs[i + 1]) i++;
  const slope = (k) => {
    if (k === 0 || k === n - 1) return 0;
    const h0 = xs[k] - xs[k - 1];
    const h1 = xs[k + 1] - xs[k];
    const s0 = (ys[k] - ys[k - 1]) / h0;
    const s1 = (ys[k + 1] - ys[k]) / h1;
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    return (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p));
  };
  const h = xs[i + 1] - xs[i];
  const t = (x - xs[i]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * slope(i) + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * slope(i + 1);
}

/**
 * The keys of a shot's path (PATH, or RIVAL_PATH `offset` s on), starting
 * from where the chase camera is (az0, r0, h0, fov0, roll0: its place round
 * the wreck, and its view). Round it only ever goes on (no swinging back),
 * even from a chase camera caught off to one side.
 */
export function pathKeys(az0, r0, h0, fov0, roll0, path = PATH, offset = 0) {
  const k = { t: [0], az: [az0], r: [r0], h: [h0], fov: [fov0], roll: [roll0] };
  let az = az0;
  for (const [t, a, r, h, fov, roll] of path) {
    az = a === null ? az : Math.max(az + 0.02, a);
    k.t.push(t + offset);
    k.az.push(az);
    k.r.push(r);
    k.h.push(h);
    k.fov.push(fov);
    k.roll.push(roll);
  }
  return k;
}

export class WreckCine {
  constructor(crashes) {
    this.crashes = crashes;
    this.game = crashes.game;
    this.s = null; // the shot (the player's own kept on after it, as the camera behind the results: s.over)
    this.rivalDone = false; // a rival's shot has been had this race (the first one only)
    this._a = new THREE.Vector3();
    this._b = new THREE.Vector3();
    this._c = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this._e = new THREE.Vector3();
    this._fr = {};
    this._fr2 = {};
    this._pj = { index: 0, s: 0, d: 0, y: 0 };
  }

  /** The shot is playing (not just the camera drifting on behind the results). */
  get active() {
    return !!this.s && !this.s.over;
  }

  /** A new race: no shot, and a rival's to be had again. */
  reset() {
    this.end(true);
    this.rivalDone = false;
  }

  /**
   * The player's auto `v` has just been wrecked (Game.onWrecked) and is going
   * over (v.crash), however it was done. Returns whether the shot plays (if
   * not, the plain view does).
   */
  start(v) {
    const g = this.game;
    const c = v?.crash;
    // (a shortcut's lane isn't the race road the shot is laid out on)
    // (nor by a temple or under a gate: holdFire.js)
    if (g.net || v !== g.player || !c || v.sc || g.frameTime > SLOWEST || calmAt(g.track, v.proj?.s, 40)) return false;
    if (this.active) {
      if (this.s.kind === 'own') return false;
      this.end(true); // (wrecked while a rival's shot was on: this is the one that matters now)
    }
    this._begin(v, 'own');
    return true;
  }

  /**
   * Can rival `v` have the shot of its wreck now? The first time in a race,
   * single player, nothing else on, the player racing on the race road (its
   * auto drives itself meanwhile, by the racing line: g.racing), the game
   * going smoothly, and the finish not close.
   */
  _canRival(v) {
    const g = this.game;
    const p = g.player;
    if (this.rivalDone || g.net || g.state !== 'race' || !g.racing || !v || v === p || v.police || v.remote || this.active || this.crashes.cine) return false;
    if (!p || p.crash || p.wrecked || p.finished || p.sc || v.sc || g.frameTime > SLOWEST || calmAt(g.track, v.proj?.s, 40)) return false;
    return g.track.progressAtLap(g.laps) - p.progress >= FINISH_CLEAR;
  }

  /**
   * The player's round (a bullet, a rocket, a grenade: Combat) is on its way
   * to rival `v` and will finish it: from here, slow motion, the camera off
   * the player's view and onto the round's tail, riding in behind it to the
   * hit (the user's rule: the last round, followed in). `round` says where it
   * is: { kind: 'round' | 'rocket' | 'grenade', pos(out), dir(out), left() (game
   * seconds to the hit), gone }. Returns whether the shot begins.
   */
  follow(v, round) {
    const g = this.game;
    if (!this._canRival(v) || v.crash || v.pos.distanceTo(g.player.pos) > FOLLOW_REACH) return false;
    this.rivalDone = true;
    const cr = this.crashes;
    const tr = g.track;
    const cam = g.camera;
    const chase = g.chase;
    const p = g.player;
    const fr = tr.frameAt(v.proj.s, this._fr);
    const sgn = Math.sin(v.heading) * fr.tx + Math.cos(v.heading) * fr.tz >= 0 ? 1 : -1;
    const pp = g.post.params;
    this.s = {
      v,
      kind: 'rival',
      stage: 'follow',
      round,
      start: round.pos(new THREE.Vector3()), // (where it set off from)
      how: FOLLOW[round.kind] || FOLLOW.round,
      cfg: SHOTS.rival,
      t: 0,
      k: 1,
      gone: 0, // s since the round got there (a miss, if the rival isn't wrecked soon after)
      goneGame: 0, // (the same, in game time)
      sgn,
      side: 1, // (which side of the round it rides on: _rideSide, below)
      F: new THREE.Vector3(fr.tx * sgn, 0, fr.tz * sgn),
      at: v.renderPos.clone(),
      vel: new THREE.Vector3(),
      fromPos: cam.position.clone(),
      fromLook: chase.look.clone(),
      fromFov: cam.fov,
      fromRoll: chase.roll || 0,
      pos: cam.position.clone(),
      look: chase.look.clone(),
      fov: cam.fov,
      roll: chase.roll || 0,
      beat: 0.2,
      over: false,
      grade: { vignette: pp.vignette, saturation: pp.saturation, contrast: pp.contrast, warm: pp.warm }, // (this time of day's)
      // the player's auto drives itself meanwhile (as in a takedown's scene)
      saved: { skill: p.skill, gripMul: p.gripMul },
      end: Infinity, // (till the hit carries it on, or a miss sends it home)
      touch: 0,
    };
    this.s.at.y += 0.8;
    this.s.side = this._rideSide(this.s.start, this.s.at, v);
    // (about how.secs riding in; a little longer from further off, or a long shot races)
    const far = this.s.start.distanceTo(this.s.at);
    this.s.secs = Math.max(this.s.how.secs * clamp(0.85 + far / 80, 0.9, 1.4), FOLLOW_IN / 2 + far / RIDE_FAST);
    // the pace it rides in at, worked out once, here: its flight over the ride-in after the
    // catch-up (whose eased pace, _ridePace, uses up half of FOLLOW_IN's worth)
    this.s.pace = clamp((round.left() - (FOLLOW_IN * RIDE_STILL) / 2) / Math.max(0.3, this.s.secs - FOLLOW_IN / 2), RIDE_STILL, 0.6);
    this.s.pilot = cr.pilot = new AIDriver(p, tr, g.racing, Math.random, 'hard');
    cr._endCine(true); // (nothing else on: this puts time back to normal, so first)
    // straight into slow motion (a round eased into it would be there before time had slowed)
    this.s.k = cr.timeScale = this._ridePace(round.left());
    document.body.classList.add('cine');
    $('cine')?.classList.remove('hidden');
    g.audio.slowMo(1);
    g.audio.heartbeat();
    return true;
  }

  /**
   * Which side of the round to ride on (+1 or -1, as _rideCam takes it): away
   * from what it flies close by on its way from `from` to `to` (else either).
   */
  _rideSide(from, to, rival) {
    const g = this.game;
    const fx = to.x - from.x;
    const fz = to.z - from.z;
    const len = Math.hypot(fx, fz) || 1;
    let vote = 0;
    for (const o of [...g.vehicles, ...(g.police?.drawn || [])]) {
      if (o === rival || o === g.player || o.absent || o.gone) continue;
      const p = o.crash ? o.crash.renderPos : o.renderPos;
      const dx = p.x - from.x;
      const dz = p.z - from.z;
      const along = (dx * fx + dz * fz) / len;
      const lat = (dx * fz - dz * fx) / len; // (+: the side +1 rides on)
      if (along > -2 && along < len + 2 && Math.abs(lat) < 4) vote += Math.sign(lat) * (4 - Math.abs(lat));
    }
    return vote > 0 ? -1 : vote < 0 ? 1 : Math.random() < 0.5 ? -1 : 1;
  }

  /**
   * The player has just shot rival `v` to pieces (Combat._wreck) and it's going
   * over. The round followed in has done it: on into the shot of the wreck.
   * Else (one nobody saw coming: a blast) the first time in a race, the shot of
   * it, if the wreck is up the road ahead and in reach. Returns whether it plays
   * (if not, no harm done: the next one may).
   */
  shotDown(v) {
    const g = this.game;
    const p = g.player;
    const s = this.s;
    if (s && !s.over && s.stage === 'follow') {
      if (s.v !== v || !v.crash) return false; // (another one, caught by the same blast: just the wreck)
      this._begin(v, 'rival', s);
      return true;
    }
    if (!v?.crash || !this._canRival(v)) return false;
    const dx = v.pos.x - p.pos.x;
    const dz = v.pos.z - p.pos.z;
    if (dx * Math.sin(p.heading) + dz * Math.cos(p.heading) < 1 || dx * dx + dz * dz > RIVAL_REACH * RIVAL_REACH) return false;
    this.rivalDone = true;
    this._begin(v, 'rival');
    return true;
  }

  /**
   * The shot of wreck `v` (its kind: 'own' or 'rival') begins: the blast, and
   * the camera taken over (prev: the shot following the round in, the camera
   * already right by it: on from where it is).
   */
  _begin(v, kind, prev = null) {
    const g = this.game;
    const cfg = SHOTS[kind];
    const c = v.crash;
    const cr = this.crashes;
    cr._endCine(true); // (a takedown's scene, if one was on)
    cr.crashCam = null;
    const tr = g.track;
    this._blast(c, tr, cfg.up);
    // laid out along the road the way the auto was going, round the roomier side of it
    const fr = tr.frameAt(c.proj.s, this._fr);
    const sgn = Math.sin(v.heading) * fr.tx + Math.cos(v.heading) * fr.tz >= 0 ? 1 : -1;
    const cam = g.camera;
    const at = c.renderPos.clone();
    const F = new THREE.Vector3(fr.tx * sgn, 0, fr.tz * sgn);
    const R = this._across(F, sgn, this._a);
    const ox = cam.position.x - at.x;
    const oz = cam.position.z - at.z;
    const along = ox * F.x + oz * F.z;
    const lat = ox * R.x + oz * R.z; // (+: the side of the road d grows toward)
    const side = this._side(c, lat, tr);
    const gy = c.groundY(at.x, at.z);
    const chase = g.chase;
    const fovNow = prev ? prev.fov : cam.fov;
    const fov0 = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fovNow / 2)) / (chase.widen || 1)));
    const roll0 = prev ? prev.roll : chase.roll || 0;
    const r0 = Math.hypot(along, lat);
    // (a rival's: the camera flies in to it first, longer from further off; after the round, it's
    // about there: further back after a long shot's, which let the round go on in from further off)
    const fly = kind !== 'rival' ? 0 : prev ? clamp(FOLLOWED + (r0 - 6) / 25, FOLLOWED, 1) : flyIn(r0);
    const keys = pathKeys(Math.atan2(lat * side, -along) / Math.PI, r0, cam.position.y - gy, fov0, roll0 * side, kind === 'rival' ? RIVAL_PATH : PATH, fly);
    const pp = g.post.params;
    const land = cfg.land + fly;
    this.s = {
      v,
      kind,
      cfg,
      t: 0,
      k: cfg.still,
      apex: cfg.apex + fly,
      land,
      second: kind === 'rival' ? fly + 1.05 : Infinity, // (a rival's: the fire taking hold, as the camera goes down to the road)
      side,
      sgn,
      F,
      at,
      vel: new THREE.Vector3(),
      keys,
      pos: cam.position.clone(),
      look: prev ? prev.look.clone() : chase.look.clone(),
      fromLook: prev ? prev.look.clone() : chase.look.clone(),
      fov: fovNow,
      roll: roll0,
      flew: false,
      landedAt: 0,
      end: kind === 'rival' ? land + cfg.outAt + cfg.out : land + cfg.after,
      beat: 0.3,
      touch: 0, // (the hardest the wreck has hit the road since the last frame)
      whoosh: false,
      named: false, // (the WRECKED! word has popped)
      out: 0, // (a rival's: when the camera set off back into the player's view)
      over: false,
      u: 0, // s since the shot ended (the camera drifting on behind the results)
      pose: null,
      grade: prev ? prev.grade : { vignette: pp.vignette, saturation: pp.saturation, contrast: pp.contrast, warm: pp.warm }, // (this time of day's)
    };
    if (kind === 'rival') {
      // the player's auto drives itself meanwhile (as in a takedown's scene; since the round set off, if followed in)
      const p = g.player;
      this.s.saved = prev ? prev.saved : { skill: p.skill, gripMul: p.gripMul };
      this.s.pilot = prev ? prev.pilot : (cr.pilot = new AIDriver(p, tr, g.racing, Math.random, 'hard'));
    }
    cr.timeScale = cfg.still;
    this._bolt(kind, fly, F, sgn, side, at);
    this._boom(v, c, tr);
    document.body.classList.add('cine');
    $('cine')?.classList.remove('hidden');
    this._word(bang(this.game.track, 'wreck'), '');
    g.audio.cineHit();
    g.audio.slowMo(1);
  }

  /**
   * In the rain (the user, 2026-12-10), the shot's lightning, in slow motion (fx/Lightning.js): its
   * leader sets off BOLT[kind].at s into the shot and comes down about BOLT[kind].az of the way round
   * the path (the camera in front of the wreck, looking back past it at the sky), behind the wreck,
   * a little less far round than the camera (it stays in the picture as the camera goes on round).
   */
  _bolt(kind, fly, F, sgn, side, at) {
    const w = this.game.world;
    if (!w?.raining || w.snowing || !w.bolts) return;
    const b = BOLT[kind];
    const R = this._across(F, sgn, new THREE.Vector3());
    const a = 0.75 * Math.PI * (1 - b.az); // (off straight back down the road)
    const look = new THREE.Vector3(-(F.x * Math.cos(a) + R.x * side * Math.sin(a)), 0, -(F.z * Math.cos(a) + R.z * side * Math.sin(a)));
    w.bolts.cine({ at, look, wait: b.at + (kind === 'rival' ? fly : 0), side });
  }

  /** Across the road: the way the track's lateral offset d grows, whichever way the auto was going. */
  _across(F, sgn, out) {
    return out.set(-F.z * sgn, 0, F.x * sgn);
  }

  /**
   * Which side of the road the camera goes round by (+1: the side d grows
   * toward): the one with the more room all the way from where the wreck goes
   * up to where it comes down, else the one the chase camera was already on.
   */
  _side(c, lat, tr) {
    const fr = tr.frameAt(c.proj.s, this._fr2);
    const across = c.vel.x * fr.rx + c.vel.z * fr.rz;
    const air = (2 * Math.max(0, c.vel.y)) / G; // (about how long it's in the air)
    const hw = tr.hwAt(c.proj.index);
    const d0 = c.proj.d;
    const d1 = clamp(d0 + across * air, -hw, hw);
    const plus = hw - Math.max(d0, d1); // (the least room on each side over the flight)
    const minus = hw + Math.min(d0, d1);
    if (Math.abs(plus - minus) > 1) return plus > minus ? 1 : -1;
    return lat > 0.2 ? 1 : lat < -0.2 ? -1 : Math.random() < 0.5 ? -1 : 1;
  }

  /** The tank going up: into the air the auto goes at `up` m/s (not into an underpass's roof), turning over. */
  _blast(c, tr, up) {
    c.vel.y = this._roofed(c, tr, up) ? Math.min(up, ROOF_UP) : Math.max(c.vel.y, up);
    const w = c.w.length();
    if (w >= MIN_SPIN) return;
    if (w > 0.5) c.w.multiplyScalar(MIN_SPIN / w);
    else {
      // (hardly turning at all: over about its own length, the way a narrow three-wheeler goes)
      const f = this._b.set(0, 0, 1).applyQuaternion(c.q);
      c.w.copy(f).multiplyScalar(MIN_SPIN * (Math.random() < 0.5 ? -1 : 1));
    }
  }

  /** Any of the road it will fly over, thrown up at `up`, under an underpass's roof (or just behind it, thrown back)? */
  _roofed(c, tr, up) {
    if (!tr.roofed) return false;
    const fr = tr.frameAt(c.proj.s, this._fr2);
    const along = c.vel.x * fr.tx + c.vel.z * fr.tz;
    const reach = Math.abs(along) * ((2 * up) / G) + 6; // (as far as it goes in the air, and a little)
    const dir = along >= 0 ? 1 : -1;
    for (let s = -6; s <= reach; s += 2) if (tr.roofed[tr.indexAt(c.proj.s + s * dir)]) return true;
    return false;
  }

  /**
   * The blast: out of the engine bay a gout of black smoke and sparks (the
   * fireball is the wreck's own: Combat), the glass going everywhere, bits,
   * dust, a flash.
   */
  _boom(v, c, tr) {
    const g = this.game;
    const at = this._point(c, ENGINE, new THREE.Vector3());
    const vel = new THREE.Vector3(c.vel.x, 0, c.vel.z);
    const dir = vel.lengthSq() > 1 ? vel.clone().normalize() : new THREE.Vector3(Math.sin(v.heading), 0, Math.cos(v.heading));
    for (let k = 0; k < 16; k++) g.particles.smokePuff(at, vel, true);
    g.particles.sparks(at, 40);
    g.particles.dustCloud(this._b.set(at.x, c.groundY(at.x, at.z), at.z), 26, 1.4);
    const lv = v.livery;
    const colors = [lv.body, lv.body, lv.roof, lv.trim, lv.stripe].map((x) => new THREE.Color(x));
    const debris = this.crashes.debris;
    debris.burst(tr, c.proj.index, at, vel, dir, colors, 1.2);
    debris.scatter(tr, 'glass', this._point(c, SCREEN, this._c), vel, 34, [GLASS], { spread: 5.5, up: 5, size: 1.3 });
    // (the player's own going up shakes the picture hardest; a rival's, up the road, less)
    const own = v === g.player;
    const pp = g.post.params;
    pp.flash = Math.max(pp.flash, own ? 0.45 : 0.25);
    pp.flashColor.setRGB(1, 0.62, 0.34);
    pp.aberration = Math.max(pp.aberration, 0.05);
    g.chase.addShake(own ? 1.2 : 0.7);
  }

  /**
   * A rival's, as the camera goes down to the road under it: the fire taking
   * hold, a second blast out of the engine bay (seen from below, turning over).
   */
  _again(c) {
    const g = this.game;
    const at = this._point(c, ENGINE, this._b);
    const vel = this._c.set(c.vel.x, 0, c.vel.z);
    g.particles.fireball(at, vel, 0.9);
    g.particles.sparks(at, 20);
    const near = this.crashes._near(at);
    g.audio.explosion(0.85, near.vol, near.pan);
    const pp = g.post.params;
    pp.flash = Math.max(pp.flash, 0.12);
    pp.flashColor.setRGB(1, 0.62, 0.34);
  }

  /** A point on the tumbling body (model space about its middle) in the world. */
  _point(c, local, out) {
    return out.copy(local).applyQuaternion(c.renderQ).add(c.renderPos);
  }

  /** The big word in the middle of the letterbox (cls: '' the blast's; 'wreck' the player's end; 'named' a rival's). */
  _word(text, cls) {
    const el = $('cineWord');
    if (!el) return;
    el.textContent = text;
    el.className = 'cine-word';
    void el.offsetWidth; // (restart its animation)
    el.className = `cine-word pop${cls ? ' ' + cls : ''}`;
  }

  // ------------------------------------------------------------ per frame
  /** dt: the clock on the wall (Crashes._wallDt). */
  update(dt) {
    const s = this.s;
    if (!s) return;
    const g = this.game;
    if (s.over) {
      s.u += dt;
      return;
    }
    if (s.stage === 'follow') return this._riding(dt);
    if (s.stage === 'back') return this._backing(dt);
    const c = s.v.crash;
    const p = g.player;
    // (the player's own: the race is over for them; a rival's: it goes on round it, unless
    // something has ended it for the player meanwhile)
    if (!c || g.state !== (s.kind === 'own' ? 'wrecked' : 'race') || (s.kind === 'rival' && (p.crash || p.wrecked || p.finished))) return this.end();
    s.t += dt;
    // in the air, and back down (a touch at any of this frame's physics steps: Crashes.touched)
    const lift = c.pos.y - c.groundY(c.pos.x, c.pos.z);
    if (lift > LAND_H + FLOWN) s.flew = true;
    const down = c.grounded || s.touch > 1;
    s.touch = 0;
    if (!s.landedAt && ((s.flew && down) || s.t > s.land + 1.4)) this._landed(c);
    this._pace(dt, c, lift);
    if (s.t >= s.second) {
      s.second = Infinity;
      this._again(c);
    }
    if (!s.named && s.landedAt && s.t - s.landedAt > (s.kind === 'own' ? 0.9 : 0.15)) {
      s.named = true;
      if (s.kind === 'own') this._word('WRECKED!', 'wreck');
      else this._word(`${(s.v.name || 'RIVAL').toUpperCase()} WRECKED!`, 'named');
    }
    if (s.kind === 'rival' && s.landedAt) {
      // back into the player's view (the race's screen coming back as the camera gets there)
      if (!s.out && s.t - s.landedAt >= s.cfg.outAt) this._out();
      if (s.out && !s.closing && s.t >= s.end - 0.4) {
        s.closing = true;
        document.body.classList.remove('cine');
        $('cine')?.classList.add('closing');
      }
    }
    if (s.t >= Math.min(s.end, s.cfg.longest)) this.end();
  }

  /**
   * Riding in behind the last round: time slowed to bring it in on its beat
   * (about how.secs on the wall's clock: a bullet all but stops, a rocket
   * crawls), slowed at once as the camera leaves the player's view (_ridePace).
   * The hit itself carries the shot on (shotDown). If the round got there and
   * the rival isn't wrecked after all (a rocket into something else first),
   * not this time: back to the player.
   */
  _riding(dt) {
    const s = this.s;
    const g = this.game;
    const p = g.player;
    if (g.state !== 'race' || p.crash || p.wrecked || p.finished || s.v.absent) return this.end();
    s.t += dt;
    const left = s.round.gone ? 0 : s.round.left();
    // (there, and no wreck after a moment, on the wall's clock and the game's)
    if (left <= 0) {
      s.gone += dt;
      s.goneGame += dt * s.k;
      if (s.gone > 0.25 && s.goneGame > 0.04) return this._missed();
    }
    if (s.t > s.secs + 1.5) return this._missed(); // (never got there)
    s.k += (this._ridePace(left) - s.k) * Math.min(1, dt * 14);
    this.crashes.timeScale = s.k;
    g.audio.slowMo(clamp((1 - s.k) / 0.7, 0, 1));
    if (s.k < 0.6 && (s.beat -= dt) <= 0) {
      s.beat = 0.95;
      g.audio.heartbeat();
    }
  }

  /**
   * How fast time runs riding in: all but stopped at first, the round barely
   * out of the barrel, while the camera gets onto its tail (FOLLOW_IN); then
   * the one pace worked out as it set off (follow), held, so the round crawls
   * in steadily and on into the hit. Only ever quicker, if it's running late
   * (`left` game seconds still to go): one re-planned all the way in brakes
   * before the hit, never quite getting there.
   */
  _ridePace(left) {
    const s = this.s;
    // (raised for good, never lowered: a pace that comes back down once it's caught up is a round braking)
    if (s.t > FOLLOW_IN) s.pace = clamp(left / Math.max(0.25, s.secs - s.t), s.pace, 0.6);
    return lerp(RIDE_STILL, s.pace, smooth(s.t / FOLLOW_IN));
  }

  /** The round followed in didn't finish it: the shot is kept for another, and the camera goes back to the player. */
  _missed() {
    const s = this.s;
    this.rivalDone = false;
    s.stage = 'back';
    this._out();
    s.outFor = Math.min(s.outFor, 1.2);
    s.end = s.t + s.outFor;
  }

  /** After a miss: time back up to normal as the camera glides home (_glideOut). */
  _backing(dt) {
    const s = this.s;
    const g = this.game;
    if (g.state !== 'race') return this.end();
    s.t += dt;
    s.k += (1 - s.k) * Math.min(1, dt * 6);
    this.crashes.timeScale = s.k;
    g.audio.slowMo(clamp((1 - s.k) / 0.7, 0, 1));
    if (!s.closing && s.t >= s.end - 0.4) {
      s.closing = true;
      document.body.classList.remove('cine');
      $('cine')?.classList.add('closing');
    }
    if (s.t >= s.end) this.end();
  }

  /**
   * A rival's, last: the camera sets off from where it is, back into the
   * player's view (_glideOut), taking longer the further that is (a camera
   * thrown 40 m back in a second is all but a cut).
   */
  _out() {
    const s = this.s;
    const g = this.game;
    s.out = s.t;
    s.outPos = s.pos.clone();
    s.outAt = s.at.clone(); // (the wreck, where it was then: the camera rides on with it as it sets off)
    s.outLook = s.look.clone();
    s.outFov = s.fov;
    s.outRoll = s.roll;
    const to = g.chase.pos || g.player.renderPos;
    s.outFor = glideBack(s.pos.distanceTo(to));
    s.end = s.t + s.outFor;
    // (which way is back off the wreck: from it to the camera, along the ground)
    s.outAway = new THREE.Vector3(s.pos.x - s.at.x, 0, s.pos.z - s.at.z);
    if (s.outAway.lengthSq() < 0.01) this._across(s.F, s.sgn, s.outAway).multiplyScalar(s.side);
    s.outAway.normalize();
  }

  /**
   * How fast time runs (Crashes.timeScale): all but stopped on the blast,
   * then a crawl paced so that the auto is at the top of its flight on the
   * shot's apex beat and back down on its land beat, slow again for the
   * smash, then back up to normal.
   */
  _pace(dt, c, lift) {
    const s = this.s;
    const g = this.game;
    const cfg = s.cfg;
    const t = s.t;
    let want;
    if (t < cfg.hold) want = cfg.still;
    else if (!s.landedAt) {
      const vy = c.vel.y;
      const rising = vy > 0.4 && t < s.apex - 0.3;
      // game seconds to the top, or down to the road, over the wall's seconds to its beat
      const left = rising ? vy / G : (vy + Math.sqrt(Math.max(0, vy * vy + 2 * G * (lift - LAND_H)))) / G;
      const wall = Math.max(0.4, (rising ? s.apex : s.land) - t);
      want = clamp(left / wall, rising ? 0.1 : 0.15, rising ? 0.3 : 0.55);
      want = lerp(cfg.still, want, smooth((t - cfg.hold) / cfg.ease));
    } else {
      const since = t - s.landedAt;
      want = since < cfg.dip ? cfg.crunch : lerp(cfg.crunch, 1, smooth((since - cfg.dip) / cfg.ramp));
    }
    // eased (no jolt in the pace), but straight into the smash
    const snap = s.landedAt && t - s.landedAt < 0.12;
    s.k += (want - s.k) * Math.min(1, dt * (snap ? 25 : 5));
    this.crashes.timeScale = s.k;
    g.audio.slowMo(clamp((1 - s.k) / (1 - cfg.crunch), 0, 1));
    if (s.k < 0.6 && (s.beat -= dt) <= 0) {
      s.beat = 0.95;
      g.audio.heartbeat();
    }
    if (s.landedAt && !s.whoosh && t - s.landedAt > cfg.dip) {
      s.whoosh = true;
      g.audio.whoosh(); // (time coming back up to speed)
    }
  }

  /**
   * The wreck `v` hit the road this hard (m/s) at one of this frame's physics
   * steps (Crashes.update, from its body's record before that's cleared): a
   * slow frame may hold a touch down and a bounce back up between two looks.
   */
  touched(v, impact) {
    const s = this.s;
    if (s && !s.over && v === s.v) s.touch = Math.max(s.touch, impact);
  }

  /** Back down on the road: a second gout of fire, dust, sparks, the thump through the pad. */
  _landed(c) {
    const s = this.s;
    const g = this.game;
    s.landedAt = s.t;
    s.end = s.t + (s.kind === 'own' ? s.cfg.after : s.cfg.outAt + s.cfg.out);
    if (!s.flew) return; // (never really got up: nothing landed)
    const at = this._point(c, ENGINE, this._b);
    const vel = this._c.set(c.vel.x, 0, c.vel.z);
    g.particles.fireball(at, vel, 0.8);
    g.particles.sparks(c.impactAt, 24);
    g.particles.dustCloud(this._a.set(c.renderPos.x, c.groundY(c.renderPos.x, c.renderPos.z), c.renderPos.z), 22, 1.3);
    g.chase.addShake(0.55); // (the shake runs on the wall's clock: in slow motion, a lighter one)
    g.haptics.pulse(0.9, 0.7, 320);
    const pp = g.post.params;
    pp.flash = Math.max(pp.flash, 0.16);
    pp.flashColor.setRGB(1, 0.62, 0.34);
  }

  /**
   * The shot is over (its end, or skipped: Game._showResults), or, instant,
   * everything's gone (a new race, the menu). Time back to normal and the
   * letterbox away. After the player's own the camera drifts on round the
   * wreck behind the results; after a rival's the race's own camera has it
   * (it's right there by then), and the player the wheel.
   */
  end(instant = false) {
    const s = this.s;
    if (!s) return;
    const g = this.game;
    if (!s.over) {
      s.over = true;
      s.u = 0;
      s.pose = s.keys ? this._pose(s.t) : null;
      this.crashes.timeScale = 1;
      document.body.classList.remove('cine');
      const bars = $('cine');
      bars?.classList.add('hidden');
      bars?.classList.remove('closing');
      const el = $('cineWord');
      if (el) el.className = 'cine-word';
      g.audio.slowMo(0);
      Object.assign(g.post.params, s.grade);
      this._glow(1);
      if (s.pilot) this._release(s);
    }
    if (instant || s.kind === 'rival' || !s.v.crash) this.s = null;
  }

  /** A rival's shot over: the wheel back to the player, and the N₂O cans by the lens drawn again. */
  _release(s) {
    const cr = this.crashes;
    const p = this.game.player;
    if (cr.pilot === s.pilot) cr.pilot = null;
    if (p) {
      p.skill = s.saved.skill;
      p.gripMul = s.saved.gripMul;
      p.model.root.visible = true;
    }
    s.pilot = null;
    cr._showPickups();
  }

  /** Where the path has the camera at t: { az, r, h, fov (16:9), roll }. */
  _pose(t) {
    const K = this.s.keys;
    return { az: monotone(K.t, K.az, t), r: monotone(K.t, K.r, t), h: monotone(K.t, K.h, t), fov: monotone(K.t, K.fov, t), roll: monotone(K.t, K.roll, t) };
  }

  // ------------------------------------------------------------ camera
  /** After the race camera: the shot's (or, behind the results, the drift's) view. dt: the wall clock. */
  camera(dt) {
    const s = this.s;
    if (!s) return;
    const g = this.game;
    if (s.stage === 'follow') return this._rideCam(dt);
    if (s.stage === 'back') {
      // (home after a miss: nothing wrecked to ride on with, just where the rival is)
      s.at.copy(s.v.renderPos);
      s.at.y += 0.8;
      return this._glideOut(dt);
    }
    const c = s.v.crash;
    if (!c || (s.over && g.state !== 'results' && g.state !== 'wrecked')) {
      this.s = null;
      return;
    }
    this._follow(s, c, dt);
    if (s.out) return this._glideOut(dt);
    let p;
    let blend = 1; // (how far from the chase camera's view: the first moments ease out of it)
    if (!s.over) {
      p = this._pose(s.t);
      blend = smooth(s.t / 0.6);
    } else {
      // on round, slowly, out to the wide view (from wherever a skip left it)
      const e = smooth(s.u / LINGER.ease);
      const q = s.pose;
      p = { az: q.az + s.u * LINGER.drift, r: lerp(q.r, Math.max(q.r, LINGER.r), e), h: lerp(q.h, Math.max(q.h, LINGER.h), e), fov: lerp(q.fov, LINGER.fov, e), roll: lerp(q.roll, 0, e) };
    }
    const fov = Math.min(88, g.chase.screenFov(p.fov));
    // a narrow screen keeps the auto in the picture from further off
    const r = Math.max(p.r, this._fit(fov) * blend);
    // (over the traffic in slow motion, where it would sit round the lens for seconds; behind the
    // results it's full speed again, and a camera hopping over everything going by is a wobble:
    // there, one coming through the lens just fades, as in the race, and it's soon up out of it;
    // whatever it was up over as the shot ended let go of gently, not dropped)
    const pos = this._place(s, c, p.az, r, p.h, this._a, s.over ? blend * (1 - smooth(s.u / 0.5)) : blend);
    const look = this._b.lerpVectors(s.fromLook, s.at, s.over ? 1 : smooth(s.t / 0.5));
    // a touch of smoothing (the wreck jolts on every landing)
    const k = !s.over && s.t < 0.05 ? 1 : 1 - Math.exp(-dt * 14);
    s.pos.lerp(pos, k);
    s.look.lerp(look, k);
    s.fov += (fov - s.fov) * Math.min(1, dt * 8);
    s.roll += (p.roll * s.side - s.roll) * Math.min(1, dt * 6);
    // the blast's and the landing's shake on top; behind the results, none: what there was as
    // the shot ended eased off at once, and nothing after it (the wreck crashing down behind
    // them, a skipped one); the race's shake run down meanwhile (its camera isn't, to wear it off)
    const cam = g.camera;
    if (s.over) {
      if (s.shake === undefined) s.shake = g.chase.shake;
      g.chase.shake = Math.max(0, g.chase.shake - dt * 2.2);
    }
    const shook = s.over ? s.shake * (1 - smooth(s.u / 0.12)) : g.chase.shake;
    const sh = shook * shook * 0.3;
    const t = performance.now() * 0.001;
    cam.position.set(s.pos.x + Math.sin(t * 47) * sh, s.pos.y + Math.sin(t * 59 + 1.3) * sh, s.pos.z + Math.cos(t * 43) * sh);
    cam.lookAt(s.look);
    cam.rotateZ(s.roll);
    if (Math.abs(cam.fov - s.fov) > 0.01) {
      cam.fov = s.fov;
      cam.updateProjectionMatrix();
    }
    // (an N₂O can right by the lens isn't drawn; the auto never comes that close)
    const pk = g.pickups;
    if (pk) {
      for (const it of pk.items) it.spin.visible = it.root.position.distanceToSquared(cam.position) > 4 * 4;
      pk.hideRadius = 6;
    }
    s.v.model.root.visible = true;
  }

  /**
   * Riding in behind the last round: just behind it, over it and to one side,
   * eyes on what it's going to hit; out of the player's view onto its tail at
   * first, and easing to a stop short of the rival as the round goes on in.
   */
  _rideCam(dt) {
    const s = this.s;
    const g = this.game;
    const cam = g.camera;
    const how = s.how;
    const v = s.v;
    s.at.copy(v.renderPos);
    s.at.y += 0.8;
    const head = s.round.pos(this._a);
    const dir = s.round.dir(this._b);
    if (!(dir.lengthSq() > 0.5)) dir.subVectors(s.at, head).normalize();
    const want = this._c.copy(head).addScaledVector(dir, -how.back);
    // (to one side of it and over it: a round seen end on is a dot; on a screen held upright,
    // over it instead, the round low in the tall picture and what it's going to hit up ahead
    // of it, not turned away from; and high over it at first, over the roof of the player's
    // own auto it leaves from, settling as it gets away)
    const wide = clamp((g.width / Math.max(1, g.height) - 0.6) / 0.9, 0, 1);
    const sl = Math.hypot(dir.x, dir.z) || 1;
    want.x += (dir.z / sl) * how.off * wide * s.side;
    want.z -= (dir.x / sl) * how.off * wide * s.side;
    want.y += how.up + how.off * (1 - wide) * 0.9 + LEAVE_UP * (1 - smooth(head.distanceTo(s.start) / LEAVE));
    // never on into the rival: easing to a stop short of it, the round going on in
    const short = (s.at.x - want.x) * dir.x + (s.at.y - want.y) * dir.y + (s.at.z - want.z) * dir.z;
    const keep = STOP + SOFT * Math.log1p(Math.exp((short - STOP) / SOFT));
    want.addScaledVector(dir, short - keep);
    this._onRoad(want, v.proj.index);
    want.y = Math.max(want.y, this._floor);
    // out of the player's view onto its tail (time all but stopped meanwhile: _ridePace),
    // up over the player's own auto it sets off from, and anything else on the way
    const e = smooth(s.t / FOLLOW_IN);
    const pos = this._d.lerpVectors(s.fromPos, want, e);
    // letting it go: over the last LET_GO s to the hit (game seconds left, at time's pace), taking
    // less and less of its way, at rest by the hit (the shot of the wreck sets off from rest)
    const left = s.round.gone ? 0 : s.round.left();
    const go = clamp((left / Math.max(s.k, 1e-3) - 0.03) / LET_GO, 0, 1);
    if (!s.held) {
      s.held = pos.clone();
      s.track = pos.clone();
      s.ref = head.clone(); // (the round as the camera rides with it: let go of with it)
      s.refFrom = head.clone();
    } else {
      s.held.addScaledVector(this._e.subVectors(pos, s.track), go);
      s.track.copy(pos);
      pos.copy(s.held);
      s.ref.addScaledVector(this._e.subVectors(head, s.refFrom), go);
      s.refFrom.copy(head);
    }
    const k = s.t < 0.02 ? 1 : 1 - Math.exp(-dt * 20);
    // a touch of smoothing, of where it is from the round (one of where it is in the world
    // would leave it trailing further behind the faster the round goes)
    pos.sub(s.ref);
    if (!s.off) s.off = pos.clone();
    s.off.lerp(pos, k);
    const was = this._b.copy(s.pos);
    s.pos.copy(s.ref).add(s.off);
    // up over the player's auto it leaves from, and anything else it goes by: after the
    // smoothing (going by this fast, a smoothed lens would be in it before it had got up),
    // from further off the faster it's going, and down off it again gently
    const speed = Math.hypot(s.pos.x - was.x, s.pos.z - was.z) / Math.max(dt, 1e-3);
    s.speed = s.speed === undefined ? speed : s.speed + (speed - s.speed) * Math.min(1, dt * 10);
    const y0 = s.pos.y;
    this._rideOver(s.pos, v, s.speed);
    const up = s.pos.y - y0;
    s.up = s.up === undefined || up >= s.up ? up : s.up + (up - s.up) * Math.min(1, dt * 7);
    s.pos.y = y0 + s.up;
    if (this._roof !== null) s.pos.y = Math.min(s.pos.y, this._roof);
    // eyes on what it's going to hit, the round always in the picture: looked down at, from up
    // over traffic, never lost off its edge (after the smoothing too, which would lag a hop)
    s.look.lerp(this._e.lerpVectors(s.fromLook, s.at, e), k);
    s.fov = lerp(s.fromFov, Math.min(88, g.chase.screenFov(50)), e);
    this._inView(s.look, s.pos, head, IN_VIEW + (1 - e) * 2, s.fov);
    s.roll = lerp(s.fromRoll, 0.04 * s.side, e);
    cam.position.copy(s.pos);
    cam.lookAt(s.look);
    cam.rotateZ(s.roll);
    if (Math.abs(cam.fov - s.fov) > 0.01) {
      cam.fov = s.fov;
      cam.updateProjectionMatrix();
    }
  }

  /**
   * Riding in: up over anything the lens would go through or brush past (an
   * auto the round flies by, or through), RIDE_OVER over its roof; from further
   * back along the way the faster it's going (it has to be up by then); not
   * for one off to the side. Softly onto that height, not stopping dead on it.
   */
  _rideOver(out, rival, speed) {
    const g = this.game;
    const ahead = Math.max(RIDE_CLEAR, speed * 0.15);
    let y = out.y;
    const check = (o) => {
      if (o === rival || o.absent || o.gone) return;
      let across;
      let along;
      let top;
      if (o.crash) {
        const p = o.crash.renderPos;
        across = along = Math.max(0, Math.hypot(out.x - p.x, out.z - p.z) - 1.6);
        top = p.y + 1.3;
      } else {
        const p = o.renderPos;
        const dx = out.x - p.x;
        const dz = out.z - p.z;
        if (dx * dx + dz * dz > (ahead + 4) * (ahead + 4)) return;
        const sn = Math.sin(o.renderHeading);
        const cs = Math.cos(o.renderHeading);
        across = Math.max(0, Math.abs(dx * cs - dz * sn) - o.halfW);
        along = Math.max(0, Math.abs(dx * sn + dz * cs) - o.circleOffset - o.radius);
        top = p.y + o.bodyTop;
      }
      if (across >= SIDE_CLEAR || along >= ahead) return;
      const w = smooth(1 - across / SIDE_CLEAR) * smooth(1 - along / ahead);
      // (the player's own it sets off from over, from the chase camera's height: less)
      const over = o === g.player ? 0.8 : RIDE_OVER;
      y = Math.max(y, out.y + w * 0.25 * Math.log1p(Math.exp((top + over - out.y) / 0.25)));
    };
    for (const o of g.vehicles) check(o);
    for (const u of g.police?.drawn || []) check(u);
    out.y = y;
  }

  /**
   * Turns the view from `pos` toward `look` (moving `look`) just enough that
   * `at` is in the picture: no further off its middle than `frac` of the way to
   * its edge, across or up and down (fov: the picture's height, degrees).
   */
  _inView(look, pos, at, frac, fov) {
    const f = this._b.subVectors(look, pos);
    const far = f.length() || 1;
    f.divideScalar(far);
    const r = this._c.crossVectors(f, Y_UP);
    if (r.lengthSq() < 1e-6) return;
    r.normalize();
    const u = this._d.crossVectors(r, f);
    const to = this._e.subVectors(at, pos);
    const z = to.dot(f);
    if (z < 0.1) return;
    const hy = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * frac;
    const hx = hy * (this.game.width / Math.max(1, this.game.height));
    const tx = to.dot(r) / z;
    const ty = to.dot(u) / z;
    const dx = tx - clamp(tx, -hx, hx);
    const dy = ty - clamp(ty, -hy, hy);
    if (dx === 0 && dy === 0) return;
    look.copy(pos).addScaledVector(f.addScaledVector(r, dx).addScaledVector(u, dy).normalize(), far);
  }

  /**
   * A rival's, last: back into the player's view. First up and back off the
   * wreck, a crane, then across, high over it and over the player's own auto
   * coming up, down onto the chase camera, which has placed the camera this
   * frame already: by the end it's exactly there, looking where it looks, and
   * the race's own view takes over without a cut.
   */
  _glideOut(dt) {
    const s = this.s;
    const g = this.game;
    const cam = g.camera;
    const chase = g.chase;
    const u = clamp((s.t - s.out) / s.outFor, 0, 1);
    const up = smooth(u / 0.35);
    // (riding on with the wreck as it was, sliding to a stop: no jolt as the move begins)
    const pos = this._a.copy(s.outPos).add(this._c.subVectors(s.at, s.outAt)).addScaledVector(s.outAway, 2.2 * up);
    pos.y += 3 * up;
    this._onRoad(pos, (s.v.crash || s.v).proj.index);
    if (this._roof !== null) pos.y = Math.min(pos.y, Math.max(this._roof, s.outPos.y));
    const e = smooth((u - 0.2) / 0.8);
    pos.lerp(cam.position, e);
    // (and anything still in the way, gone by the time it's behind the player: seen from
    // further off than in the shot, for the player's own view may sweep past them fast;
    // from as near as in the shot as it sets off, or the player's auto just there is a hop)
    this._overTraffic(pos, s.v, 1 - e, lerp(CLEAR, 2.6, up));
    this._over(pos, s.at, 1 - e, 2.0);
    // eyes off the wreck onto the player's auto, then on to where the chase camera looks
    const onPlayer = this._c.copy(g.player.renderPos);
    onPlayer.y += 1;
    const look = this._b.lerpVectors(s.outLook, onPlayer, smooth(u / 0.45)).lerp(chase.look, e);
    const fov = lerp(s.outFov, chase.fov, e);
    // (a touch of smoothing: a rule taking hold mid-move is a hitch; none at all by the
    // end, where it has to be exactly the chase camera)
    s.pos.lerp(pos, lerp(1 - Math.exp(-dt * 25), 1, smooth((u - 0.8) / 0.2)));
    cam.position.copy(s.pos);
    cam.lookAt(look);
    cam.rotateZ(lerp(s.outRoll, chase.roll || 0, e));
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    s.look.copy(look);
    s.fov = fov;
  }

  /**
   * The wreck's middle, followed: on its own velocity (no lagging behind it)
   * and eased onto where it is (no jolt off a bounce); and the way along the
   * road, as the road turns under it.
   */
  _follow(s, c, dt) {
    if (s.over) {
      // behind the results, calmly: its way along the road (as it goes, frame to frame), but
      // none of its bounces (a shot skipped as it goes up has it coming down behind them at
      // full speed): the road under it
      const was = s.was || (s.was = c.renderPos.clone());
      const went = this._c.set(c.renderPos.x - was.x, 0, c.renderPos.z - was.z).divideScalar(Math.max(dt, 1e-3));
      was.copy(c.renderPos);
      s.vel.lerp(went, 1 - Math.exp(-dt * 2));
      s.at.addScaledVector(s.vel, dt);
      const under = this._c.set(c.renderPos.x, c.groundY(c.renderPos.x, c.renderPos.z) + 0.7, c.renderPos.z);
      s.at.lerp(under, 1 - Math.exp(-dt * 1.5));
    } else {
      s.vel.lerp(this._c.copy(c.vel).multiplyScalar(this.crashes.timeScale), 1 - Math.exp(-dt * 8));
      s.at.addScaledVector(s.vel, dt);
      s.at.lerp(c.renderPos, 1 - Math.exp(-dt * 6));
    }
    const fr = this.game.track.frameAt(c.proj.s, this._fr);
    s.F.lerp(this._c.set(fr.tx * s.sgn, 0, fr.tz * s.sgn), 1 - Math.exp(-dt * 2.5)).normalize();
  }

  /** How far off the auto fits across a screen this narrow (SPAN), at this view. */
  _fit(fov) {
    const g = this.game;
    const aspect = g.width / Math.max(1, g.height);
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect);
    return SPAN / (2 * Math.tan(half));
  }

  /**
   * The camera at (az, r, h) round the wreck, kept on the road (in from its
   * edges, over its surface, under an underpass's roof), over the traffic
   * (lift: how much, 0..1: none at first, where the chase camera was) and
   * out of the wreck.
   */
  _place(s, c, az, r, h, out, lift = 1) {
    const a = az * Math.PI;
    const F = s.F;
    const R = this._across(F, s.sgn, this._c);
    const back = -Math.cos(a) * r;
    const across = Math.sin(a) * r * s.side;
    out.set(s.at.x + F.x * back + R.x * across, 0, s.at.z + F.z * back + R.z * across);
    const ground = c.groundY(s.at.x, s.at.z);
    this._onRoad(out, c.proj.index);
    out.y = Math.max(ground + h, this._floor);
    if (lift > 0) this._overTraffic(out, s.v, lift);
    this._clearOf(out, s.at, this._floor);
    if (this._roof !== null) out.y = Math.min(out.y, this._roof);
    return out;
  }

  /**
   * Never into the wreck (its middle at `at`): where the lens has to come in
   * close, it keeps its distance up over it, or down under it (not below
   * `floor`), whichever side of it it's on, and smoothly (a camera that jumps
   * up and back is a cut).
   */
  _clearOf(out, at, floor) {
    const flat = Math.hypot(out.x - at.x, out.z - at.z);
    const dy = out.y - at.y;
    const room = NEAR * NEAR - flat * flat;
    if (room > dy * dy) out.y = dy >= 0 ? at.y + Math.sqrt(room) : Math.max(floor, at.y - Math.sqrt(room));
  }

  /**
   * Up over the wreck (its middle at `at`) as the lens goes by close to it,
   * however low it was (a camera swooping past, rising as it nears, never
   * flipping from under it to over it); k: how much (0..1); band: over how
   * many metres of coming closer it rises.
   */
  _over(out, at, k, band = 0.9) {
    const flat = Math.hypot(out.x - at.x, out.z - at.z);
    if (flat >= NEAR || k <= 0) return;
    const top = at.y + Math.sqrt(NEAR * NEAR - flat * flat);
    out.y = Math.max(out.y, lerp(out.y, top, smooth((NEAR - flat) / band) * k));
  }

  /**
   * Up over anything where the lens would be: a jeep alongside, an auto going
   * by (in slow motion they'd sit round the lens for seconds; and a vehicle
   * the lens is in isn't drawn at all).
   */
  _overTraffic(out, wreck, lift, clear = CLEAR) {
    const g = this.game;
    let y = out.y;
    const check = (v) => {
      if (v === wreck || v.absent || v.gone) return;
      let flat;
      let top;
      if (v.crash) {
        // (another wreck, tumbling: round its middle)
        const p = v.crash.renderPos;
        flat = Math.max(0, Math.hypot(out.x - p.x, out.z - p.z) - 1.6);
        top = p.y + 1.3;
      } else {
        const p = v.renderPos;
        const dx = out.x - p.x;
        const dz = out.z - p.z;
        if (dx * dx + dz * dz > 64) return;
        const sn = Math.sin(v.renderHeading);
        const cs = Math.cos(v.renderHeading);
        flat = Math.hypot(Math.max(0, Math.abs(dx * cs - dz * sn) - v.halfW), Math.max(0, Math.abs(dx * sn + dz * cs) - v.circleOffset - v.radius));
        top = p.y + v.bodyTop;
      }
      if (flat >= clear) return;
      // (as high as 0.8 m over it, more so the nearer; softly: a lens coming down onto that
      // height levels off, rather than stopping dead on it)
      const w = smooth(1 - flat / clear) * lift;
      y = Math.max(y, out.y + w * 0.25 * Math.log1p(Math.exp((top + 0.8 - out.y) / 0.25)));
    };
    for (const v of g.vehicles) check(v);
    for (const u of g.police?.drawn || []) check(u);
    out.y = y;
  }

  /**
   * In from the road's edges (out.x, out.z; hint: a track sample near there);
   * sets this._floor (lowest the lens goes there) and this._roof.
   */
  _onRoad(out, hint) {
    const tr = this.game.track;
    const pj = this._pj;
    tr.project(out.x, out.z, hint, pj);
    const lim = tr.hwAt(pj.index) - EDGE;
    if (Math.abs(pj.d) > lim) {
      const fr = tr.frameAt(pj.s, this._fr2);
      const dd = Math.sign(pj.d) * lim - pj.d;
      out.x += fr.rx * dd;
      out.z += fr.rz * dd;
      pj.d += dd;
    }
    this._floor = pj.y + surfaceAt(tr, pj.index, pj.d) + 0.14;
    this._roof = this._roofOver(tr, pj);
  }

  /**
   * The most the lens may climb here (null: no underpass near): ROOF_CLEAR over
   * the road under a roof, and coming down to that already outside one's ends,
   * ROOF_SLOPE a metre nearer (a lens let up high right to the roof's edge drops
   * a metre in a frame as it goes under).
   */
  _roofOver(tr, pj) {
    const roofed = tr.roofed;
    if (!roofed) return null;
    const n = roofed.length;
    const ds = tr.ds || 1;
    const L = tr.length || n * ds;
    let out = Infinity; // (metres along the road outside the nearest roof's end: none under it)
    for (let k = 0, reach = Math.ceil(ROOF_NEAR / ds) + 1; k <= reach && out === Infinity; k++) {
      for (const j of [pj.index + k, pj.index - k]) {
        const i = ((j % n) + n) % n;
        if (!roofed[i]) continue;
        // (sample i is the road from i·ds to (i + 1)·ds: how far the lens is from that, smoothly
        // as it goes, not a sample at a time)
        let a = i * ds - pj.s;
        a -= Math.round(a / L) * L;
        out = Math.min(out, Math.max(0, a, -(a + ds)));
      }
    }
    return out <= ROOF_NEAR ? pj.y + ROOF_CLEAR + out * ROOF_SLOPE : null;
  }

  // ------------------------------------------------------------ the look
  /** After the race's post effects: the shot's film look, eased in and out. */
  afterPost() {
    const s = this.s;
    if (!s || s.over) return;
    const pp = this.game.post.params;
    const grade = s.grade;
    const w = smooth(s.t / 0.3) * (1 - smooth((s.t - (Math.min(s.end, s.cfg.longest) - 0.6)) / 0.6));
    pp.vignette = lerp(grade.vignette, 0.72, w);
    pp.saturation = lerp(grade.saturation, 0.86, w);
    pp.contrast = lerp(grade.contrast, 1.15, w);
    pp.warm = lerp(grade.warm, 0.1, w);
    pp.speedLines = 0;
    pp.speedBlur = 0;
    this._glow(lerp(1, GLOW, w));
    // (a rival's: the player's speed ring is the race's, back with the rest of its screen)
    const ring = this.game.speedRing?.mesh;
    if (ring && s.kind === 'rival') ring.visible = !!s.closing;
  }

  /** How bright fire and sparks are drawn (1: as in the race). */
  _glow(k) {
    this.game.particles?.setGlow?.(k);
  }
}
