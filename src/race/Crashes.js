import * as THREE from 'three';
import { CrashBody, COM } from '../vehicles/CrashBody.js';
import { AIDriver } from '../vehicles/AIDriver.js';
import { Debris } from '../fx/Debris.js';
import { mulberry32 } from '../world/textures.js';
import { wrapAngle } from '../track/Track.js';
import { WreckCine } from './WreckCine.js';
import { calmAt } from './holdFire.js';
import { bang } from './bangs.js';

/**
 * Takedowns: ram an auto from behind fast enough and it flips — tumbling
 * physics (CrashBody), flying debris, a fireball, smoke and dust, and a
 * crunch — then picks itself up a few seconds later and races on.
 *
 * The first one of a single-player race also gets a slow-motion cinematic:
 * the camera swings round the flipping auto from behind to the front while
 * everyone swerves past it, the player's auto comes out of the smoke, and
 * the camera drops back behind it as time snaps back to normal. Later
 * takedowns are the crash alone, so the cut scene never gets old. Online
 * there is no slow motion (nobody else's race can pause): the crash is sent
 * to the room and every browser plays the same flip.
 *
 * The player's own wreck (out of health) in single player is a slow-motion
 * shot of its own: see WreckCine.
 */

const STEP = 1 / 120;
const MIN_SPEED = 21; // m/s (~75 km/h): the player must be really moving
const MIN_CLOSING = 6.5; // m/s (~23 km/h) faster than the auto in front
const CINE_CLEAR = 260; // m: no cut scene this close to the chequered flag

// the cinematic (seconds of real time)
const FREEZE = 0.14; // hit-stop on impact
const SLOW = 0.28; // slow-motion speed
const ORBIT = 3.1; // round the flipping auto, back → side → front
const RAMP = 1.3; // time speeding back up as the autos come out of the smoke
const EMERGE_MAX = 3.4;
const EXIT = 0.9; // blend back into the chase camera
const LONGEST = ORBIT + EMERGE_MAX + EXIT + 1.5; // whatever happens, it is over by then
const SLOWEST = 1 / 14; // s a frame: a game slower than this gets the crash alone (the scene would crawl)
// in the rain, the scene's lightning (fx/Lightning.js): its leader sets off out of the cloud this far into the
// orbit, and comes down about BOLT_HIT, the camera round in front of the wreck looking back past it
const BOLT_AT = 1.45;
const BOLT_HIT = 2.5;

const $ = (id) => document.getElementById(id);
const smooth = (t) => {
  t = THREE.MathUtils.clamp(t, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const ENGINE = new THREE.Vector3(0, 0.55, -1.15).sub(COM); // smoke pours out of the engine bay
const UP = new THREE.Vector3(0, 1, 0);

export class Crashes {
  constructor(game) {
    this.game = game;
    this.debris = new Debris(game.scene);
    this.cine = null;
    this.cineUsed = false;
    this.pilot = null; // drives the player's auto through the cut scene
    this.timeScale = 1;
    this.scrapeLevel = 0;
    this.trail = new Map(); // auto → seconds of smoke left once it is back up
    this.crashCam = null; // online: the player's own auto was flipped
    this.wreckCine = new WreckCine(this); // single player: the player's own wreck, in slow motion
    const pp = game.post.params;
    this.grade = { vignette: pp.vignette, saturation: pp.saturation, contrast: pp.contrast, warm: pp.warm }; // (retaken as a scene starts)
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this._fr = {};
  }

  /** New race, back to the menu…: no wrecks, no cut scene, normal time. */
  reset() {
    this._endCine(true);
    this.wreckCine.reset();
    this.game.world?.rainFx?.setTimeScale(1);
    this.game.combat?.fx?.setTimeScale(1);
    this.cineUsed = false;
    this.game.world?.bolts?.stop(); // (a scene's lightning still to come: not in the next race)
    this.debris.clear();
    this.trail.clear();
    this._releaseCam();
    this.scrapeLevel = 0;
  }

  // ---------------------------------------------------------------- hits
  /** After the physics: did the player just ram somebody hard from behind? */
  checkHits(hits) {
    const g = this.game;
    const p = g.player;
    if (g.state !== 'race' || !p || p.crash || p.finished || p.remote) return;
    for (const h of hits) {
      const o = h.a === p ? h.b : h.b === p ? h.a : null;
      // (not in a lane: the wreck would tumble out of it; a police unit spins out instead, see Police)
      // (nor Dr. D: his armoured auto takes a shunt, never goes over for one, race/Boss.js)
      if (!o || o.crash || o.absent || o.gone || o.finished || o.police || o.boss || p.sc) continue;
      if (this._rearEnd(p, o, h.imp)) {
        this.takedown(o, p, h.imp);
        return;
      }
    }
  }

  /**
   * Online, Play Online: a bot this browser drives, on a run at the player's back
   * (AIDriver ramT), hits it nose to tail hard enough: it takes the player down,
   * as a person can (the operator's rule: bots may flip the player, never each
   * other). Its own case with the police follows (Police.botOffence).
   */
  checkBotHits(hits) {
    const g = this.game;
    const p = g.player;
    if (!g.net || g.state !== 'race' || !p || p.crash || p.finished || p.sc || p.remote) return;
    for (const h of hits) {
      const b = h.a === p ? h.b : h.b === p ? h.a : null;
      if (!b?.netBot || b.crash || b.finished || b.sc || b.absent) continue;
      const drv = g.ai?.get(b);
      if (!(drv?.ramT > 0) || drv.ramWho !== p || !this._rearEnd(b, p, h.imp)) continue;
      drv.ramT = 0;
      this.takedown(p, b, h.imp);
      g.police?.botOffence?.(b, 'takedown');
      g.botSay?.(b, 'takedown');
      return;
    }
  }

  /** Fast enough, and nose-to-tail with an auto going the same way. */
  _rearEnd(p, o, closing) {
    // the collision has already taken ~60% of the closing speed off the player
    if (closing < MIN_CLOSING || p.speed + closing * 0.6 < MIN_SPEED) return false;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const dx = o.pos.x - p.pos.x;
    const dz = o.pos.z - p.pos.z;
    const along = dx * fx + dz * fz;
    const lat = Math.abs(-dx * fz + dz * fx);
    return along > 1.5 && lat < 1.35 && Math.abs(wrapAngle(o.heading - p.heading)) < 0.9;
  }

  /** The player flips `victim` (closing: m/s). */
  takedown(victim, striker, closing) {
    const g = this.game;
    if (g.net) {
      // online, the whole room plays the same flip (an older server can't
      // pass it on: then nothing flips, rather than a flip only one sees)
      const pid = this._pidOf(victim);
      if (!pid || !g.mp.supports('crash')) return;
      const seed = (Math.random() * 0x7fffffff) | 0;
      const init = CrashBody.launch(victim, striker, closing, mulberry32(seed));
      this._start(victim, init, { striker, closing });
      // (a Play Online bot this browser drives did it: sent as that bot)
      const as = striker?.netBot ? this._pidOf(striker) : null;
      g.mp.crash(pid, [Math.round(g.mp.serverNow()), ...CrashBody.pack(init), Math.round(closing * 100) / 100], as);
      if (victim === g.player) {
        g.hud.toast(striker?.name ? `FLIPPED BY ${striker.name.toUpperCase()}!` : 'FLIPPED!');
        this.crashCam = { pos: g.camera.position.clone(), look: g.chase.look.clone(), out: 0 };
      }
      if (striker === g.player) {
        g.rewards?.takedown();
        g.police?.takedown(); // (a friend flipped: the police come for you, as for a rival)
        g.nitroEarn?.takedown(striker);
      }
      return;
    }
    if (striker && striker !== victim) g.nitroEarn?.takedown(striker); // (a takedown fills the tank: race/NitroEarn.js)
    const init = CrashBody.launch(victim, striker, closing, Math.random);
    const left = g.track.progressAtLap(g.laps) - g.player.progress;
    const cine = !this.cineUsed && left > CINE_CLEAR && !this.cine && !this.wreckCine.active && !(g.frameTime > SLOWEST) && !calmAt(g.track, victim.proj?.s, 60); // (nor by a temple: holdFire.js)
    this._start(victim, init, { striker, closing, cine });
    if (cine) this._startCine(victim);
    if (striker === g.player) {
      g.rewards?.takedown(); // a daily challenge may count it
      g.police?.takedown(); // and the police come for you
    }
  }

  /**
   * An auto that ran nose first into something solid hard enough
   * (Solids.collide sets v.slam) goes over, as a rammed one does. Online
   * only our own auto can, and only when the server passes it on to the
   * room (feature 'wreck'): with an older one it just bounces off.
   */
  slam(v) {
    const g = this.game;
    const speed = v.slam;
    v.slam = 0;
    if (v.crash || v.remote || v.absent || v.sc || v.finished || g.state !== 'race') return;
    const n = v.slamN;
    if (g.net) {
      // (ours, or a Play Online bot this browser drives: sent as that bot)
      const pid = v === g.player ? g.mp.me : v.netBot ? this._pidOf(v) : null;
      if (!pid || !g.mp.supports('wreck')) return;
      const init = CrashBody.slam(v, speed, n.x, n.y, mulberry32((Math.random() * 0x7fffffff) | 0));
      this._start(v, init, { closing: speed, front: true });
      g.mp.crash(pid, [Math.round(g.mp.serverNow()), ...CrashBody.pack(init), Math.round(speed * 100) / 100], v === g.player ? null : pid);
    } else this._start(v, CrashBody.slam(v, speed, n.x, n.y, Math.random), { closing: speed, front: true });
    if (v !== g.player) return;
    // watch it go over from behind and above (as when a friend flips us)
    this.crashCam = { pos: g.camera.position.clone(), look: g.chase.look.clone(), out: 0 };
    g.rewards?.scratch();
  }

  /**
   * A police unit rammed `victim` (the player's auto) from behind, flat out,
   * closing at `closing` m/s: over it goes, the way a rammed rival does, and
   * the camera watches it go from behind and above. Online the room sees the
   * same flip, sent as the racer's own wreck (feature 'wreck'; with an older
   * server it doesn't flip). Returns whether it flipped.
   */
  flipBy(victim, striker, closing) {
    const g = this.game;
    if (g.state !== 'race' || victim.crash || victim.sc || victim.finished || victim.absent || this.cine || this.wreckCine.active) return false;
    if (g.net) {
      // (ours, or a Play Online bot this browser drives, its police after it: sent as that bot)
      const as = victim.netBot ? this._pidOf(victim) : null;
      if ((victim !== g.player && !as) || !g.mp.supports('wreck')) return false;
      const init = CrashBody.launch(victim, striker, closing, mulberry32((Math.random() * 0x7fffffff) | 0));
      this._start(victim, init, { striker, closing });
      g.mp.crash(as || g.mp.me, [Math.round(g.mp.serverNow()), ...CrashBody.pack(init), Math.round(closing * 100) / 100], as);
    } else this._start(victim, CrashBody.launch(victim, striker, closing, Math.random), { striker, closing });
    if (victim === g.player) {
      this.crashCam = { pos: g.camera.position.clone(), look: g.chase.look.clone(), out: 0 };
      g.hud.toast('FLIPPED BY THE POLICE!', 'cop');
      g.rewards?.scratch();
    }
    return true;
  }

  /**
   * The player's own auto out of health and going over (Game.onWrecked): in
   * single player, the slow-motion shot of it. Returns whether that plays (if
   * not, the plain view does).
   */
  wreck(v) {
    return this.wreckCine.start(v);
  }

  /**
   * The player has shot rival `v` to pieces (Combat._wreck): the first time in
   * a race, the slow-motion shot of it. Returns whether that plays.
   */
  shotDown(v) {
    return this.wreckCine.shotDown(v);
  }

  _pidOf(v) {
    for (const [pid, veh] of this.game.net.byPid) if (veh === v) return pid;
    return null;
  }

  /** Online: somebody flipped an auto (maybe ours). d: [at, …pack, closing]. */
  onNet(victimPid, byPid, d) {
    const g = this.game;
    const net = g.net;
    if (!net || !Array.isArray(d) || !['race', 'finished', 'results'].includes(g.state)) return;
    const v = net.byPid.get(victimPid);
    const init = CrashBody.unpack(d.slice(1, 14));
    if (!v || v.crash || v.gone || v.absent || !init) return;
    // only a crash where that auto actually is (no teleporting someone)
    if (init.pos.distanceTo(v.pos) > 30) return;
    const at = typeof d[0] === 'number' ? d[0] : g.mp.serverNow();
    const age = THREE.MathUtils.clamp((g.mp.serverNow() - at) / 1000, 0, 1.5);
    const closing = THREE.MathUtils.clamp(typeof d[14] === 'number' ? d[14] : 10, 0, 40);
    const by = net.byPid.get(byPid);
    // (a racer wrecking their own auto: nobody hit it, its nose met something)
    this._start(v, init, by === v ? { closing, age, front: true } : { striker: by, closing, age });
    if (v === g.player) {
      g.hud.toast(by?.name ? `FLIPPED BY ${by.name.toUpperCase()}!` : 'FLIPPED!');
      this.crashCam = { pos: g.camera.position.clone(), look: g.chase.look.clone(), out: 0 };
    }
  }

  _start(victim, init, { striker = null, closing = 10, age = 0, cine = false, front = false }) {
    const g = this.game;
    const body = new CrashBody(victim, init);
    if (age > 0) body.advance(age, STEP);
    victim.startCrash(body);
    this.trail.delete(victim);
    // (the player's own auto going over costs it health, whatever did it)
    if (victim === g.player) g.combat?.crashed(victim, closing, striker);

    // where the bumpers met (front: its nose met something solid)
    const h = victim.heading;
    const e = front ? 1.3 : -1.3;
    const at = this._v.set(victim.pos.x + Math.sin(h) * e, victim.pos.y + 0.7, victim.pos.z + Math.cos(h) * e).clone();
    const dir = striker ? new THREE.Vector3(Math.sin(striker.heading), 0, Math.cos(striker.heading)) : new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    const vel = new THREE.Vector3(init.vel.x, 0, init.vel.z);
    const lv = victim.livery;
    const colors = [lv.body, lv.body, lv.roof, lv.trim, lv.stripe].map((c) => new THREE.Color(c));
    const power = THREE.MathUtils.clamp(closing / 12, 0.7, 1.3);
    this.debris.burst(victim.track, victim.proj.index, at, vel, dir, colors, cine ? 1.25 : power);
    g.particles.fireball(at, vel, cine ? 1.4 : power);
    g.particles.dustCloud(this._w.set(at.x, victim.pos.y, at.z), cine ? 22 : 14, power);

    const near = this._near(at);
    if (near.vol > 0.05) {
      const pp = g.post.params;
      pp.flash = Math.max(pp.flash, (cine ? 0.45 : 0.25) * near.vol);
      pp.flashColor.setRGB(1, 0.72, 0.42);
      pp.aberration = Math.max(pp.aberration, 0.03);
    }
    g.audio.crash(closing, near.vol, near.pan);
    const feel = g.state === 'race'; // through the controller (not after the finish)
    if (striker === g.player || victim === g.player) {
      g.chase.addShake(cine ? 1.2 : 0.9);
      if (feel) g.haptics.pulse(1, 1, cine ? 650 : 450); // a takedown: both motors, flat out
    } else {
      g.chase.addShake(0.5 * near.vol);
      if (feel && near.vol > 0.3) g.haptics.pulse(0.45 * near.vol, 0.3 * near.vol, 220); // a wreck right beside us
    }
    if (!cine && near.vol > 0.2) g.hud.comic(bang(g.track, 'crash'), at, g.camera, g.width, g.height, '#ff8a3d');
  }

  /** Loudness and pan of something happening at `p`, heard from the camera. */
  _near(p) {
    const cam = this.game.camera;
    const dx = p.x - cam.position.x;
    const dz = p.z - cam.position.z;
    const d = Math.hypot(dx, dz);
    const right = this._w.setFromMatrixColumn(cam.matrixWorld, 0);
    return { vol: Math.max(0, 1 - d / 70), pan: (dx * right.x + dz * right.z) / Math.max(d, 1), d };
  }

  // --------------------------------------------------------------- per frame
  /** Wreck effects and finished crashes (dt: game time, realDt: wall clock). */
  update(dt, realDt) {
    const g = this.game;
    const r = Math.random;
    let scrape = 0;
    for (const v of g.vehicles) {
      const c = v.crash;
      if (!c) continue;
      if (v.gone) {
        v.endCrash(); // a friend who left mid-flip: their auto is already hidden
        continue;
      }
      const near = this._near(c.renderPos);
      if (c.fxImpact > 0) this.wreckCine.touched(v, c.fxImpact); // (the player's wreck, back down: its shot's beat)
      // landings: dust, sparks, a few more bits, a thud
      if (c.fxImpact > 2.2) {
        const k = THREE.MathUtils.clamp(c.fxImpact / 6, 0.3, 1.2);
        const at = c.fxImpactAt;
        g.particles.dustCloud(at, Math.round(10 + 12 * k), k * 1.2);
        g.particles.smokePuff(at, c.vel, false);
        g.particles.sparks(at, Math.round(6 + 10 * k));
        if (c.fxImpact > 4.5) {
          const lv = v.livery;
          this.debris.burst(v.track, v.proj.index, at, this._w.set(c.vel.x, 0, c.vel.z), this._w.clone().normalize(), [new THREE.Color(lv.body), new THREE.Color(lv.roof)], 0.22);
        }
        g.audio.thud(c.fxImpact, near.vol, near.pan);
        if (this.cine || v === g.player) g.chase.addShake(0.25 * k);
        if (v === g.player && g.state === 'race') g.haptics.pulse(Math.min(1, k), Math.min(1, k * 0.6), 160); // our own auto, bouncing
      }
      // panels grinding along the road
      if (c.fxScrape > 2.5) {
        if (r() < Math.min(1, dt * 60)) g.particles.sparks(c.fxScrapeAt, 3);
        if (r() < dt * 24) g.particles.dustCloud(c.fxScrapeAt, 3, 0.6);
        scrape = Math.max(scrape, Math.min(1, c.fxScrape / 12) * near.vol);
      }
      if (c.fxWall > 2) g.particles.sparks(c.renderPos, 12);
      c.resetFx();
      // black smoke from the engine
      if (r() < dt * 30) {
        const p = this._w.copy(ENGINE).applyQuaternion(c.renderQ).add(c.renderPos);
        g.particles.smokePuff(p, c.vel, true);
      }
      if (c.done) {
        v.endCrash();
        this.trail.set(v, 3);
        g.particles.dustCloud(v.pos, 8, 0.5);
        if (v === g.player && this.crashCam) this.crashCam.out = 0.7;
      }
    }
    // back on the road, still smoking for a while
    for (const [v, left] of this.trail) {
      if (left <= 0 || !g.vehicles.includes(v) || v.crash) {
        this.trail.delete(v);
        continue;
      }
      this.trail.set(v, left - dt);
      if (r() < dt * 7 * left) {
        const p = v.localToWorld(this._w.set(0, 0.7, -1.2), new THREE.Vector3());
        g.particles.smokePuff(p, this._v.set(v.vx, 0, v.vz), false);
      }
    }
    this.scrapeLevel = scrape;
    this.debris.update(dt, g.track, g.camera.position);
    if (this.cine) this._updateCine(this._wallDt(realDt));
    this.wreckCine.update(this._wallDt(realDt));
    // (in slow motion a fast shutter catches the rain as drops, a round as a short bolt)
    g.world?.rainFx?.setTimeScale(this.timeScale);
    g.combat?.fx?.setTimeScale(this.timeScale);
  }

  /**
   * How long the frame really took. The game's clock stops at 1/15 s a frame
   * (a slow device races in slow motion rather than jumping about), but the
   * cut scene keeps to the clock on the wall: on it, a laptop drawing 5
   * frames a second sat in the scene for half a minute, as if frozen.
   */
  _wallDt(dt) {
    const raw = this.game.rawDt;
    return raw > dt ? Math.min(raw, 2) : dt;
  }

  // ------------------------------------------------------------ cinematic
  _startCine(victim) {
    const g = this.game;
    const p = g.player;
    this.cineUsed = true;
    // (the grade to go back to: this time of day's, not the one the game started with)
    const pp = g.post.params;
    this.grade = { vignette: pp.vignette, saturation: pp.saturation, contrast: pp.contrast, warm: pp.warm };
    this.cine = {
      victim,
      t: 0,
      phase: 'orbit',
      phaseT: 0,
      side: victim.proj.d > 0.5 ? -1 : victim.proj.d < -0.5 ? 1 : Math.random() < 0.5 ? -1 : 1,
      fromPos: g.camera.position.clone(),
      fromLook: g.chase.look.clone(),
      fromFov: g.camera.fov,
      look: g.chase.look.clone(),
      pos: g.camera.position.clone(),
      fov: g.camera.fov,
      roll: 0,
      beat: 0.35,
      camS: 0,
      camD: 0,
      saved: { skill: p.skill, gripMul: p.gripMul },
    };
    // the player's auto threads through the wreckage by itself
    this.pilot = new AIDriver(p, g.track, g.racing, Math.random, 'hard');
    this.timeScale = 0.03;
    document.body.classList.add('cine');
    const word = $('cineWord');
    word.textContent = bang(this.game.track, 'crash');
    word.classList.remove('pop');
    void word.offsetWidth;
    word.classList.add('pop');
    $('cine').classList.remove('hidden');
    g.audio.cineHit();
    g.audio.slowMo(1);
    this._cineBolt(victim);
  }

  /**
   * In the rain (the user, 2026-12-10): lightning in the scene, in slow motion. It comes down
   * behind the wreck, where the camera looks back past it from in front (a little less far
   * round than the camera is: it's still in the picture once the camera drops down the road).
   */
  _cineBolt(victim) {
    const g = this.game;
    const w = g.world;
    if (!w?.raining || w.snowing || !w.bolts) return;
    const c = this.cine;
    const fr = g.track.frameAt(victim.proj.s, this._fr);
    // (the orbit's angle then, as _cineCamera has it: 0 is straight in front)
    const a = 0.75 * THREE.MathUtils.lerp(Math.PI * 0.8, Math.PI * 0.12, smooth(BOLT_HIT / ORBIT));
    const look = new THREE.Vector3(-(fr.tx * Math.cos(a) + fr.rx * c.side * Math.sin(a)), 0, -(fr.tz * Math.cos(a) + fr.rz * c.side * Math.sin(a)));
    w.bolts.cine({ at: victim.renderPos, look, wait: BOLT_AT, side: c.side });
  }

  /** After the AI drivers ran: the cut-scene pilot never fires nitro. */
  drive(dt) {
    if (!this.pilot) return;
    this.pilot.update(dt, this.game.vehicles, null);
    this.game.player.controls.nitro = false;
  }

  _updateCine(dt) {
    const g = this.game;
    const c = this.cine;
    if (g.state !== 'race' || g.player.crash) return this._endCine(true);
    c.t += dt;
    c.phaseT += dt;
    if (c.t > LONGEST) return this._endCine(false);
    if (c.phase === 'orbit' && c.t >= ORBIT) this._phase('emerge');
    else if (c.phase === 'emerge') {
      const passed = g.track.deltaS(g.player.proj.s, c.camS) < 1.2;
      if (passed || c.phaseT > EMERGE_MAX) this._phase('exit');
    } else if (c.phase === 'exit' && c.phaseT >= EXIT) return this._endCine(false);

    // ---- time
    let k;
    if (c.phase === 'orbit') k = c.t < FREEZE ? 0.03 : THREE.MathUtils.lerp(0.03, SLOW, smooth((c.t - FREEZE) / 0.36));
    else if (c.phase === 'emerge') k = THREE.MathUtils.lerp(SLOW, 1, smooth(c.phaseT / RAMP));
    else k = 1;
    this.timeScale = k;
    g.audio.slowMo(THREE.MathUtils.clamp((1 - k) / (1 - SLOW), 0, 1));
    if (k < 0.6 && (c.beat -= dt) <= 0) {
      c.beat = 0.85;
      g.audio.heartbeat();
    }
  }

  _phase(name) {
    const g = this.game;
    const c = this.cine;
    c.phase = name;
    c.phaseT = 0;
    if (name === 'emerge') {
      // a spot down the road, looking back at the smoke the autos burst out of
      const w = c.victim;
      const tr = g.track;
      c.camS = tr.wrapS(w.proj.s + Math.max(14, tr.deltaS(w.proj.s, g.player.proj.s) + 14));
      const hw = tr.hwAt(tr.indexAt(c.camS));
      c.camD = THREE.MathUtils.clamp(w.proj.d * 0.35, -hw + 1.5, hw - 1.5);
      g.audio.whoosh();
    } else if (name === 'exit') {
      c.fromPos.copy(c.pos);
      c.fromLook.copy(c.look);
      c.fromFov = c.fov;
      document.body.classList.remove('cine');
      $('cine').classList.add('hidden');
    }
  }

  _endCine(instant) {
    const g = this.game;
    const c = this.cine;
    this.timeScale = 1;
    if (!c) return;
    this.cine = null;
    if (this.pilot) {
      const p = g.player;
      p.skill = c.saved.skill;
      p.gripMul = c.saved.gripMul;
      this.pilot = null;
    }
    document.body.classList.remove('cine');
    $('cine').classList.add('hidden');
    g.audio.slowMo(0);
    Object.assign(g.post.params, this.grade);
    if (g.player) g.player.model.root.visible = true;
    this._showPickups();
  }

  /**
   * Called after the race camera has been placed: the cut scene, or the
   * player's own crash (online), takes the camera over. dt: wall clock.
   */
  camera(dt) {
    const g = this.game;
    const cam = g.camera;
    if (this.cine) return this._cineCamera(this._wallDt(dt));
    if (this.wreckCine.s) return this.wreckCine.camera(this._wallDt(dt)); // (and behind the results after it)
    const p = g.player;
    const cc = this.crashCam;
    if (!cc || !p) return;
    if (p.crash) {
      // watch our own auto tumble from behind and above
      const fr = g.track.frameAt(p.crash.proj.s, this._fr);
      const f = p.crash.renderPos;
      const want = this._v.set(f.x - fr.tx * 7.5, f.y + 3.2, f.z - fr.tz * 7.5);
      cc.pos.lerp(want, 1 - Math.exp(-dt * 3));
      cc.look.lerp(f, 1 - Math.exp(-dt * 8));
    } else if (cc.out > 0) {
      // back on the wheels: hand the camera back to the chase cam
      cc.out -= dt;
      const e = smooth(1 - cc.out / 0.7);
      cc.pos.lerp(cam.position, e);
      cc.look.lerp(g.chase.look, e);
    } else {
      this._releaseCam();
      return;
    }
    cam.position.copy(cc.pos);
    cam.lookAt(cc.look);
    if (cc.out < 0) this._releaseCam(); // blended all the way back: the chase cam's again
    else this._hideNearLens();
  }

  _cineCamera(dt) {
    const g = this.game;
    const c = this.cine;
    const cam = g.camera;
    const tr = g.track;
    const w = c.victim;
    const p = g.player;
    const hw = tr.hwAt(w.proj.index);
    const focus = w.crash ? w.crash.renderPos : this._w.copy(w.renderPos).add(this._v.set(0, 0.8, 0));
    const pos = this._v;
    let look;
    let fov;
    let roll = 0;
    if (c.phase === 'orbit') {
      // round the flipping auto, from behind it (high, over the player's
      // shoulder, so their own auto doesn't block the view) down to the side
      // and on round to the front
      const u = smooth(c.t / ORBIT);
      const th = THREE.MathUtils.lerp(Math.PI * 0.8, Math.PI * 0.12, u);
      const r = 7 - Math.sin(th) * 1.2;
      const s = w.proj.s + Math.cos(th) * r;
      const d = THREE.MathUtils.clamp(w.proj.d + c.side * Math.sin(th) * r, -hw + 0.5, hw - 0.5);
      const fr = tr.frameAt(s, this._fr);
      const high = 1 - smooth(c.t / (ORBIT * 0.45));
      pos.set(fr.x + fr.rx * d, fr.y + 1.15 + (1 - Math.sin(th)) * 0.4 + high * 1.3, fr.z + fr.rz * d);
      look = focus.clone();
      fov = 50;
      roll = Math.sin(th) * 0.07 * c.side;
      // ease out of the chase view the player was looking through
      const e = smooth(c.t / 0.45);
      pos.lerpVectors(c.fromPos, pos, e);
      look.lerpVectors(c.fromLook, look, e);
      fov = THREE.MathUtils.lerp(c.fromFov, fov, e);
    } else if (c.phase === 'emerge') {
      // a low shot down the road, looking back into the smoke; it backs away
      // from a wreck still sliding at it, and turns to the player as they come through
      if (tr.deltaS(c.camS, w.proj.s + 11) > 0) c.camS = tr.wrapS(w.proj.s + 11);
      const fr = tr.frameAt(c.camS, this._fr);
      pos.set(fr.x + fr.rx * c.camD, fr.y + 1.55, fr.z + fr.rz * c.camD);
      const gap = tr.deltaS(p.proj.s, c.camS);
      const k = smooth(1 - (gap - 3) / 18);
      look = focus.clone().lerp(this._w.copy(p.renderPos).add(UP), k);
      fov = 42;
    } else {
      // exit: swoop up over the traffic into the chase camera (already
      // placed this frame), eyes on the player's auto all the way
      const e = smooth(c.phaseT / EXIT);
      const chasePos = cam.position.clone();
      pos.lerpVectors(c.fromPos, chasePos, e);
      pos.y += Math.sin(Math.PI * e) * 1.4;
      const onPlayer = this._w.copy(p.renderPos).add(UP);
      look = c.fromLook.clone().lerp(onPlayer, smooth(c.phaseT / 0.3)).lerp(g.chase.look, e);
      fov = THREE.MathUtils.lerp(c.fromFov, g.chase.fov, e);
    }
    // this screen's view, as the chase camera has it
    if (c.phase !== 'exit') fov = this._wide(fov);
    // smooth everything a touch (the wreck jolts on every landing)
    const k = c.phase === 'exit' ? 1 : 1 - Math.exp(-dt * 10);
    c.pos.lerp(pos, c.t < 0.05 ? 1 : k);
    c.look.lerp(look, c.t < 0.05 ? 1 : k);
    c.fov += (fov - c.fov) * Math.min(1, dt * 6);
    c.roll += (roll - c.roll) * Math.min(1, dt * 4);
    // impact shake rides on top
    const sh = g.chase.shake * g.chase.shake * 0.3;
    const t = performance.now() * 0.001;
    cam.position.set(c.pos.x + Math.sin(t * 47) * sh, c.pos.y + Math.sin(t * 59 + 1.3) * sh, c.pos.z + Math.cos(t * 43) * sh);
    cam.lookAt(c.look);
    cam.rotateZ(c.roll);
    if (Math.abs(cam.fov - c.fov) > 0.01) {
      cam.fov = c.fov;
      cam.updateProjectionMatrix();
    }
    this._hideNearLens();
  }

  _wide(fov) {
    return Math.min(88, this.game.chase.screenFov(fov));
  }

  /**
   * The race hides any rival the camera passes through; away from its usual
   * spot behind the player's auto, the camera can pass through that one, or
   * an N₂O canister, too.
   */
  _hideNearLens() {
    const g = this.game;
    const c = g.camera.position;
    const v = g.player;
    const dx = v.renderPos.x - c.x;
    const dy = v.renderPos.y + 0.9 - c.y;
    const dz = v.renderPos.z - c.z;
    v.model.root.visible = dx * dx + dy * dy + dz * dz > 2.7 * 2.7;
    for (const it of g.pickups.items) it.spin.visible = it.root.position.distanceToSquared(c) > 4 * 4;
    g.pickups.hideRadius = 6;
  }

  /** The crash camera is done: everything it hid comes back. */
  _releaseCam() {
    this.crashCam = null;
    if (this.game.player) this.game.player.model.root.visible = true;
    this._showPickups();
  }

  _showPickups() {
    const pk = this.game.pickups;
    if (!pk) return;
    for (const it of pk.items) it.spin.visible = true;
    pk.hideRadius = 2.4;
  }

  /** After the race's post effects: the cut scene's film look. */
  afterPost() {
    const g = this.game;
    const pp = g.post.params;
    if (pp.flash <= 0.001 && pp.flashColor.r !== 1) pp.flashColor.setRGB(1, 1, 1);
    this.wreckCine.afterPost();
    const c = this.cine;
    if (!c) return;
    const w = c.phase === 'exit' ? 1 - smooth(c.phaseT / EXIT) : smooth(c.t / 0.3);
    const lerp = THREE.MathUtils.lerp;
    pp.vignette = lerp(this.grade.vignette, 0.7, w);
    pp.saturation = lerp(this.grade.saturation, 0.88, w);
    pp.contrast = lerp(this.grade.contrast, 1.14, w);
    pp.warm = lerp(this.grade.warm, 0.08, w);
    pp.speedLines *= 1 - w;
    pp.speedBlur *= 1 - w;
    g.speedRing.mesh.visible = c.phase === 'exit' && w < 0.3;
  }
}
