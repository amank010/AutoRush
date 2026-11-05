import * as THREE from 'three';
import { PoliceUnit } from '../vehicles/PoliceUnit.js';
import { PoliceDriver } from '../vehicles/PoliceDriver.js';
import { setPoliceDetail, setPoliceSky } from '../vehicles/policeLights.js';
import { PHYS } from '../vehicles/Vehicle.js';
import { LAMP } from '../world/signals.js';
import { SLAM_SPEED, SLAM_HEAD } from '../world/solids.js';
import { wrapAngle } from '../track/Track.js';

/**
 * Police chases (single-player races only). Heat builds with what the
 * player does: running a red light or flipping a rival brings the police
 * at once, smashing up the street and ramming rivals add up until they
 * come. Jeeps and bikes come up from behind (and, once the heat is up, pull
 * out of side streets ahead and set up roadblocks) and try to stop the
 * player: they shunt, swipe and cut in and brake. Stay out of their sight
 * for a few seconds to get away (points for that); slow to a stop with
 * police on you for BUST_TIME seconds and you're caught: the race is over,
 * last place, and a fine (Game.onBusted).
 *
 * POLICE, by the race's difficulty: units: most chasing at once; heat: the
 * highest heat level; speed: their top speed, x the player's auto's
 * (catchUp: extra while far behind); corner: their cornering, x the racing
 * line's corner speeds; ram: how hard they shove and brake-check (0..1);
 * sight: metres they see the player from; blockFloor: m/s a unit braking in
 * front of the player slows to, no less (it takes a real jam, not just a
 * brake-check, to stop them); escape: seconds out of sight to
 * get away; alert: seconds the police know where the player is after an
 * offence (the call has gone out: no slipping away before the first unit
 * even turns up); heatUp: seconds on the player's tail for a level more
 * heat (backup arrives: a long chase gets dangerous); roadblock: the heat
 * level roadblocks start at (0: never), and gap: the way through one (m);
 * heatMul: how fast smashing and ramming add up; fine: points fined per heat
 * level; bustNear: metres from the player's auto a unit counts as boxing it
 * in; order: which kind of unit comes next; tuned: heat levels a chase starts
 * above the first, per unit of how much quicker than stock the player's auto
 * is (see Police._start: one unit alone never holds on to a tuned auto).
 */
export const POLICE = {
  easy: { units: 2, heat: 2, speed: 1.12, catchUp: 0.12, corner: 0.88, ram: 0.45, sight: 42, blockFloor: 20, escape: 3.5, alert: 4, heatUp: 45, roadblock: 0, gap: 4, heatMul: 0.7, fine: 150, bustNear: 5.5, order: ['bike', 'jeep'], tuned: 0 },
  normal: { units: 4, heat: 4, speed: 1.22, catchUp: 0.15, corner: 0.93, ram: 0.75, sight: 48, blockFloor: 15, escape: 4.5, alert: 5, heatUp: 30, roadblock: 3, gap: 3.4, heatMul: 1, fine: 250, bustNear: 6, order: ['jeep', 'bike', 'jeep', 'bike'], tuned: 3 },
  hard: { units: 5, heat: 5, speed: 1.32, catchUp: 0.18, corner: 0.98, ram: 1, sight: 55, blockFloor: 11, escape: 5.5, alert: 6, heatUp: 20, roadblock: 2, gap: 2.8, heatMul: 1.3, fine: 400, bustNear: 6.5, order: ['jeep', 'bike', 'jeep', 'jeep', 'bike'], tuned: 6 },
};
/**
 * What the units dare at each heat level (index 0: no chase). lead: how far
 * they aim ahead of where the player is (1: all the way); the rest are how
 * often per second a unit tries it: drift: slide through a corner (a corner
 * comes and goes fast: x8); swipe: swing its tail in, alongside (x3); nitro;
 * wheelie: a bike's; slide: thrown sideways across the road in front. All on
 * their wheels: real drivers driving hard, no jumps or flips.
 */
export const TACTICS = [
  { lead: 0, drift: 0, swipe: 0, nitro: 0, wheelie: 0, slide: 0 },
  { lead: 0.45, drift: 0.3, swipe: 0, nitro: 0, wheelie: 0.05, slide: 0 },
  { lead: 0.7, drift: 0.7, swipe: 0.5, nitro: 0.06, wheelie: 0.12, slide: 0.03 },
  { lead: 0.9, drift: 1, swipe: 1, nitro: 0.12, wheelie: 0.2, slide: 0.08 },
  { lead: 1, drift: 1, swipe: 1, nitro: 0.2, wheelie: 0.25, slide: 0.12 },
  { lead: 1.1, drift: 1, swipe: 1, nitro: 0.3, wheelie: 0.3, slide: 0.16 },
];
/** Heat each offence adds; a whole level brings the police. */
export const HEAT = {
  redLight: 1, // (these two always start a chase)
  takedown: 1,
  redLightAgain: 0.5, // (and in one, push it up)
  takedownAgain: 0.75,
  ram: 0.25, // a hard shunt into a rival
  hitPolice: 0.35, // ramming a police unit
  spinPolice: 0.6, // … hard enough to spin it out
  smash: { signal: 0.6, hoarding: 0.5, lamp: 0.35, cart: 0.35, other: 0.15 },
};
export const BUST_TIME = 3; // s stopped with police on you: caught
const STOPPED = 3; // m/s: as good as stopped
const BOX_FROM = 7; // m/s: slower than this the units close in round the player (until 9 again)
const HEAT_FADE = 0.035; // heat lost a second while nobody is chasing
const RAM_SPEED = 8; // m/s: a shunt into a rival this hard is an offence
const MIN_SHOVE = 1.5; // m/s: a unit touching the player softer than this just rubs
const RED_GRACE = 0.5; // s: a light that has only just gone red doesn't count yet (no stopping in time)
const ROLES = ['ram', 'flank', 'cut', 'flank', 'ram'];
const LEN = { jeep: 2.15, bike: 1.1 }; // half lengths
const CONE_BITS = [new THREE.Color('#f0661c'), new THREE.Color('#f1eee6')];
const HALF_AUTO = 1.45;
const HOLD_MAX = 9; // s a rolling block may hold the player at a crawl: either it stops them or they get to run

/**
 * How much quicker than a stock auto the player's flat out (1: stock). A chase is
 * measured in seconds, so whatever is a distance grows with it: on a tuned auto
 * 55 m goes by in less time, and a burst of nitro would be out of sight in no time.
 */
export const paceOf = (p) => p.stats.topSpeed;

/** Was vehicle a driving into b, rather than b into a? (whichever was moving into the other faster) */
function struck(a, b) {
  const n = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z) || 1;
  const nx = (b.pos.x - a.pos.x) / n;
  const nz = (b.pos.z - a.pos.z) / n;
  return a.vx * nx + a.vz * nz > -(b.vx * nx + b.vz * nz);
}

export class Police {
  /**
   * build(kind, seed): makes a unit's model (policeModel.js; tests pass
   * stand-ins). cones: the roadblocks' traffic cones (buildPoliceCones).
   * report(event, params): for the analytics (core/gtag.js).
   */
  constructor(game, { build, cones = null, report = null }) {
    this.game = game;
    this.cones = cones;
    this.report = report;
    if (cones) game.scene.add(cones.mesh);
    // every unit is built up front (no hitch when one is needed), hidden until then
    const kinds = game.lite ? ['jeep', 'jeep', 'jeep', 'jeep', 'bike', 'bike'] : ['jeep', 'jeep', 'jeep', 'jeep', 'jeep', 'jeep', 'jeep', 'bike', 'bike', 'bike'];
    this.pool = kinds.map((kind, i) => {
      const model = build(kind, i);
      game.scene.add(model.root);
      return new PoliceUnit({ track: game.track, model, seed: i });
    });
    this.units = []; // in use
    this.drivers = new Map();
    this.rnd = Math.random;
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this._vel = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._back = new THREE.Vector3();
    this._fr = {};
    this._pj = { index: 0, s: 0, d: 0, y: 0 };
    this._frustum = new THREE.Frustum();
    this._m = new THREE.Matrix4();
    this.reset();
  }

  /** A new race (or back to the menu): no police, no heat. */
  reset() {
    for (const u of [...this.units]) this._release(u);
    const g = this.game;
    this.cfg = POLICE[g.settings?.difficulty] || POLICE.normal;
    this.enabled = !g.net && g.params?.get('police') !== 'off'; // online races have no police (?police=off: testing)
    this.heat = 0;
    this.level = 0;
    this.active = false;
    this.caught = false;
    this.seen = false; // a unit has the player in sight
    this.alert = 0; // s the police still know where the player is anyway
    this.boxing = false;
    this.evade = 0;
    this.bust = 0;
    this.spawnT = 0;
    this.sightT = 0;
    this.formT = 0;
    this.waveOn = false;
    this.waveT = 4;
    this.heldT = 0; // s the player has been held at a crawl
    this.awayT = 3; // s until the squad changes who runs the other side of a two-way road
    this._clearRoadblock();
    this.roadblockT = 0;
    this.t = 0;
    this.prevS = null;
    this.lastRed = -99;
    this.cooldown = new Map(); // offences that mustn't count twice in a moment
    this.lastSeen = { s: 0, d: 0 };
    this.cue = null; // the signal ahead the HUD warns about
    this.traffic = g.vehicles ? [...g.vehicles] : [];
    g.audio?.stopSirens?.();
  }

  /** Every unit drawn for a moment (as Debris.precompile: their shaders compile behind the loading screen). */
  precompile(compile) {
    const roots = this.pool.map((u) => u.model.root);
    if (this.cones) roots.push(this.cones.mesh);
    // (their painted textures uploaded now, too: no hitch when the first one turns up)
    for (const u of this.pool) {
      for (const t of [u.model.map, u.model.bar.redMat.map]) if (t) this.game.renderer?.initTexture(t);
    }
    const was = roots.map((r) => r.visible);
    for (const r of roots) r.visible = true;
    const out = compile();
    roots.forEach((r, i) => (r.visible = was[i]));
    return out;
  }

  /** Everything on the road: the race's autos and the police in use (for collisions, steering round). */
  _roster() {
    this.traffic = [...this.game.vehicles, ...this.units];
  }

  // ------------------------------------------------------------- offences
  /** The player ran a red light. */
  redLight() {
    if (this.t - this.lastRed < 2) return; // (both heads of one junction)
    this.lastRed = this.t;
    this._offence(this.active ? HEAT.redLightAgain : HEAT.redLight, 'RED LIGHT JUMPED!', true);
  }

  /** The player flipped a rival. */
  takedown() {
    this._offence(this.active ? HEAT.takedownAgain : HEAT.takedown, 'TAKEDOWN!', true);
  }

  /** The player knocked down a prop (world/solids.js breakable). */
  smash(br) {
    this._offence((HEAT.smash[br.kind] ?? HEAT.smash.other) * this.cfg.heatMul);
  }

  /** The player and rival `o` came together (imp: closing speed, m/s): a shunt, if the player did the shunting. */
  ram(o, imp) {
    if (imp < RAM_SPEED || !struck(this.game.player, o) || this._cooling(o, 1.2)) return;
    this._offence(HEAT.ram * this.cfg.heatMul);
  }

  _cooling(key, secs) {
    const last = this.cooldown.get(key);
    if (last !== undefined && this.t - last < secs) return true;
    this.cooldown.set(key, this.t);
    return false;
  }

  /** trigger: starts a chase whatever the heat was (a red light, a takedown). */
  _offence(amount, why = null, trigger = false) {
    const g = this.game;
    if (!this.enabled || this.caught || g.state !== 'race' || g.player?.finished) return;
    const top = this.cfg.heat + 0.5;
    this.heat = Math.min(top, trigger ? Math.max(1, this.heat + amount) : this.heat + amount);
    if (why) g.hud.toast(why, 'cop');
    if (this.active) this.alert = Math.max(this.alert, this.cfg.alert * 0.6);
    if (!this.active) {
      if (this.heat >= 1) this._start(why);
    } else this._heatLevel();
  }

  /** Into the next heat level, if the heat has got there: more units come. */
  _heatLevel() {
    const g = this.game;
    const lv = Math.min(this.cfg.heat, Math.floor(this.heat));
    if (lv <= this.level) return;
    this.level = lv;
    this.spawnT = Math.min(this.spawnT, 0.6);
    g.policeHud.levelUp(lv);
    g.audio.sirenBlip(0.7);
  }

  /** why: the offence that started it (already toasted), if any. */
  _start(why) {
    const g = this.game;
    this.active = true;
    // (on a tuned auto, one burst of nitro would leave a lone unit standing: backup from the start)
    this.heat = Math.max(this.heat, Math.round(1 + (paceOf(g.player) - 1) * this.cfg.tuned));
    this.level = Math.max(1, Math.min(this.cfg.heat, Math.floor(this.heat)));
    this.evade = 0;
    this.bust = 0;
    this.alert = this.cfg.alert;
    this.spawnT = 0; // the first unit comes straight away
    this.roadblockT = 12;
    // units still pulling over from the last chase turn back round, the nearest first
    const p = g.player;
    const left = this.units.filter((u) => u.mode === 'leave').sort((a, b) => a.pos.distanceToSquared(p.pos) - b.pos.distanceToSquared(p.pos));
    for (const u of left.slice(0, Math.min(this.level, this.cfg.units))) {
      u.mode = 'pursue';
      u.siren = true;
    }
    this._report('police_chase', { cause: why === 'TAKEDOWN!' ? 'takedown' : why ? 'red_light' : 'heat' });
    g.policeHud.start(this.level, why);
    g.audio.sirenBlip(1);
    g.haptics?.pulse(0.3, 0.5, 160);
  }

  _report(event, params) {
    this.report?.(event, { level: this.level, difficulty: this.game.settings.difficulty, ...params });
  }

  // ------------------------------------------------------------- per frame
  /** The units' physics (inside the race's fixed step). */
  physics(dt) {
    for (const u of this.units) if (!u.parked) u.step(dt);
  }

  /** After the physics: police in the race's collisions (hits: as collideVehicles reports them). */
  checkHits(hits) {
    const p = this.game.player;
    for (const h of hits) {
      const u = h.a.police ? h.a : h.b.police ? h.b : null;
      if (!u) continue;
      const o = u === h.a ? h.b : h.a;
      if (o.police) continue;
      if (o === p) this.drivers.get(u)?.touched(); // (it peels off, then comes again)
      if (!struck(o, u)) {
        if (o === p) this._shoved(u, h.imp);
        continue;
      }
      const n = Math.hypot(u.pos.x - o.pos.x, u.pos.z - o.pos.z) || 1;
      const nx = (u.pos.x - o.pos.x) / n;
      const nz = (u.pos.z - o.pos.z) / n;
      // nose first into a parked jeep, flat out: over the auto goes, as into a pier
      if (o === p && u.parked && h.imp >= SLAM_SPEED && Math.sin(p.heading) * nx + Math.cos(p.heading) * nz > SLAM_HEAD && h.imp > p.slam) {
        p.slam = h.imp;
        p.slamN.set(-nx, -nz);
      }
      // hit on its right (from the -x side) it slews one way, on its left the other
      const dir = Math.sign(nx * Math.cos(u.heading) - nz * Math.sin(u.heading)) || 1;
      if (h.imp >= u.type.spinAt * (o === p ? 1 : 1.3) && !u.parked && u.spinOut(h.imp, dir)) {
        this.game.particles.dustCloud(u.pos, 10, 0.7);
        if (o === p) this._offence(HEAT.spinPolice * this.cfg.heatMul);
      } else if (o === p && h.imp >= 6 && !this._cooling(u, 1)) this._offence(HEAT.hitPolice * this.cfg.heatMul);
    }
  }

  /**
   * A unit drove into the player: the crunch costs speed, and a shove on
   * one end of the auto knocks its nose off line (it steers back on). The
   * collision alone would only speed up an auto shunted from behind.
   */
  _shoved(u, imp) {
    if (imp < MIN_SHOVE || this._cooling(`shove${u.seed}`, 0.4)) return;
    const p = this.game.player;
    const k = this.cfg.ram * Math.min(1, imp / 5);
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const dx = u.pos.x - p.pos.x;
    const dz = u.pos.z - p.pos.z;
    const along = THREE.MathUtils.clamp((dx * fx + dz * fz) / 2, -1, 1);
    const side = Math.sign(-dx * fz + dz * fx) || 1; // which side of the auto it is on
    p.heading = wrapAngle(p.heading + along * side * (0.05 + 0.11 * k));
    const keep = 1 - 0.13 * k;
    p.vx *= keep;
    p.vz *= keep;
  }

  /** dt: game time; realDt: wall clock. */
  update(dt, realDt = dt) {
    const g = this.game;
    const p = g.player;
    if (!p || !this.enabled) return;
    this.t += dt;
    const racing = g.state === 'race' && !p.finished;
    if (racing) this._signals(p);
    this.prevS = p.proj.s;
    if (!this.active && this.heat > 0 && racing) this.heat = Math.max(0, this.heat - HEAT_FADE * dt);
    // the race is over for them (the finish line): the chase is off
    if (this.active && p.finished) this._end();

    if (this.active && racing) {
      // (once a visit: what to do about it; not behind a takedown's cut scene)
      if (!this.told && !g.crashes.cine) {
        this.told = true;
        g.notify({ icon: 'siren', cls: 'cop', title: 'POLICE CHASE!', text: 'Keep moving and get out of sight — stop and you’re caught', duration: 4.5 });
      }
      this._spawning(dt, p);
      if ((this.sightT -= dt) <= 0) {
        this.sightT = 0.1;
        this.seen = this.units.some((u) => this._sees(u, p));
      }
      this.alert = Math.max(0, this.alert - dt);
      const known = this.seen || this.alert > 0;
      if (known) {
        this.lastSeen.s = p.proj.s;
        this.lastSeen.d = p.proj.d;
        // the longer they're on the player's tail, the more of them
        this.heat = Math.min(this.cfg.heat + 0.5, this.heat + dt / this.cfg.heatUp);
        this._heatLevel();
      }
      this._modes(p, known);
      // stopped, with police on top of you: caught (an auto tumbling over isn't
      // stopped yet: it gets its three seconds back on its wheels)
      const r2 = this.cfg.bustNear * this.cfg.bustNear;
      const near = this.units.some((u) => u.mode !== 'leave' && u.spinT <= 0 && u.pos.distanceToSquared(p.pos) < r2);
      if (!p.crash) {
        if (p.speedAbs < STOPPED && near) this.bust += dt;
        else this.bust = Math.max(0, this.bust - dt * 1.5);
      }
      // out of sight long enough: away
      if (known) this.evade = Math.max(0, this.evade - dt * 2);
      else this.evade += dt;
      if (this.bust >= BUST_TIME) this._caught();
      else if (this.evade >= this.cfg.escape) this._escaped();
    }

    // ---- drive the units, keep the ones in use on hand, let the others go
    if (this.units.length) {
      const cruise = PHYS.topSpeed * p.stats.topSpeed; // (the player's auto, flat out)
      if (this.active && (this.formT -= dt) <= 0) {
        this.formT = 0.7;
        this._formation(p);
      }
      if (this.active) this._sides(dt);
      const tactic = TACTICS[Math.min(this.level, TACTICS.length - 1)];
      // they come in waves: all together for a few seconds, then a breather to
      // regroup (the player's chance to break away; the units' to run at them again)
      if ((this.waveT -= dt) <= 0) {
        this.waveOn = !this.waveOn;
        this.waveT = this.waveOn ? 3 + this.rnd() * 2.5 : 5 + this.rnd() * 4 - this.level * 0.4;
      }
      // (nobody crawls behind a block for minutes: past a point they let go, and come again)
      const crawl = this.active && !this.boxing && p.speedAbs < this.cfg.blockFloor + 4;
      this.heldT = crawl ? this.heldT + dt : Math.max(0, this.heldT - dt * 2);
      if (this.heldT > HOLD_MAX) {
        this.heldT = 0;
        this.waveOn = false;
        this.waveT = Math.max(this.waveT, 5);
      }
      const ctx = { player: p, top: cruise * this.cfg.speed * (1 + 0.02 * Math.max(0, this.level - 1)), cruise, pace: paceOf(p), others: this.traffic, lastSeen: this.lastSeen, squeeze: this.waveOn && this._squeeze(p), regroup: !this.waveOn, tactic };
      for (const u of this.units) this.drivers.get(u)?.update(dt, ctx);
      this._tidy(realDt);
    }
    this._effects(dt, p);
    this._hud(p);
  }

  /**
   * On a two-way road up to half the squad runs the other carriageway alongside the
   * player, in turns: never all of them, never a unit on its own, so there's
   * always someone on the player's side of the median and someone across it.
   */
  _sides(dt) {
    const list = this.units.filter((u) => u.mode === 'pursue' && !u.parked);
    const newTurn = (this.awayT -= dt) <= 0;
    // (long enough to be worth it: getting to a gap in the median and over takes about 8 s)
    if (newTurn) this.awayT = 15 + this.rnd() * 9;
    const n = list.length >> 1;
    const away = newTurn ? 0 : list.filter((u) => this.drivers.get(u).away).length;
    // (half of whoever is in the chase now: one that joins mid-turn doesn't wait for the next)
    if (!newTurn && away === n) return;
    // (a shuffle: whoever sat it out last time is as likely as any)
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    // (those already over there stay, if the numbers allow it)
    if (!newTurn) list.sort((a, b) => this.drivers.get(b).away - this.drivers.get(a).away);
    list.forEach((u, k) => (this.drivers.get(u).away = k < n));
  }

  /**
   * Who does what, by where they are, as a squad: whoever is ahead of the
   * player blocks; once the heat is up the nearest behind goes round to join
   * it; bikes take the flanks, one each side where it can; the rest shunt.
   */
  _formation(p) {
    const tr = this.game.track;
    const list = this.units.filter((u) => u.mode === 'pursue' && !u.parked).map((u) => ({ u, gap: tr.deltaS(u.proj.s, p.proj.s) })).sort((a, b) => a.gap - b.gap);
    let flanks = 0;
    let cutting = list.some((e) => e.gap < -1.5);
    list.forEach(({ u, gap }) => {
      const drv = this.drivers.get(u);
      if (gap < -1.5) drv.role = 'cut';
      else if (!cutting && this.level >= 3 && list.length >= 3 && u.kind === 'jeep') {
        drv.role = 'cut';
        cutting = true;
      } else if (u.kind === 'bike' || (gap < 14 && flanks < 2)) {
        drv.role = 'flank';
        // (the side it is already on, unless a squad mate has that one)
        const mine = Math.sign(u.proj.d - p.proj.d) || 1;
        drv.side = flanks === 1 ? -this._flankSide : mine;
        this._flankSide = drv.side;
        flanks++;
      } else drv.role = 'ram';
    });
  }

  /** Two or more units right on the player: they work together to stop them (a rolling block). */
  _squeeze(p) {
    if (!this.active) return false;
    const tr = this.game.track;
    let n = 0;
    for (const u of this.units) if (u.mode === 'pursue' && u.spinT <= 0 && Math.abs(tr.deltaS(u.proj.s, p.proj.s)) < 14) n++;
    return n >= 2;
  }

  /** Did the player cross a stop line on red? Also: the signal ahead, for the HUD. */
  _signals(p) {
    const sig = this.game.world.signals;
    this.cue = null;
    if (!sig?.lights.length || this.prevS === null) return;
    const tr = this.game.track;
    let nearest = 141;
    for (let k = 0; k < sig.lights.length; k++) {
      const l = sig.lights[k];
      const state = sig.state(k);
      const before = tr.deltaS(this.prevS, l.s);
      const after = tr.deltaS(p.proj.s, l.s);
      // (through a lane, round a signal, or tumbling: no offence)
      if (before > 0 && after <= 0 && before < 30 && state === LAMP.red && sig.since[k] > RED_GRACE && p.speed > 2 && !p.sc && !p.crash) this.redLight();
      if (after > 0 && after < nearest && (state === LAMP.red || state === LAMP.amber)) {
        nearest = after;
        this.cue = state;
      }
    }
  }

  _spawning(dt, p) {
    const lite = this.game.lite;
    const want = Math.min(this.level, this.cfg.units, lite ? 3 : 5);
    const chasers = this.units.filter((u) => u.mode !== 'leave' && u.mode !== 'block').length;
    if (chasers < want && (this.spawnT -= dt) <= 0) {
      const kind = this.cfg.order[chasers] || 'jeep';
      // once the heat is up, some pull out of a side street ahead to cut the player off
      const u = (this.level >= 2 && this.rnd() < 0.35 && this._spawnAhead(kind, p)) || this._spawnBehind(kind, p);
      this.spawnT = u ? (2.5 + this.rnd() * 2) * (1.15 - 0.1 * this.level) : 0.5; // (the hotter, the sooner backup comes)
      if (u && u.mode !== 'wait') {
        const drv = this.drivers.get(u);
        drv.role = ROLES[chasers % ROLES.length];
        drv.side = chasers % 2 ? 1 : -1; // (the flankers take a side each)
      }
    }
    if (this.cfg.roadblock && this.level >= this.cfg.roadblock && !this.roadblock && (this.roadblockT -= dt) <= 0) {
      this.roadblockT = this._roadblock(p) ? 36 - this.level * 4 : 3;
    }
  }

  /** Into the chase from out of sight behind the player, up to their speed. */
  _spawnBehind(kind, p) {
    const tr = this.game.track;
    this._viewFrustum();
    // (close enough that they have the player in sight, behind the camera; with
    // the player out of sight backup doesn't magically have them in its sights)
    const lost = !this.seen && this.alert <= 0;
    for (const k of lost ? [1.3, 1.5, 1.7, 2] : [0.85, 1, 0.7, 1.15]) {
      const back = Math.max(45, this.cfg.sight * paceOf(p) * k);
      const s = tr.wrapS(p.proj.s - back);
      const d = (this.rnd() - 0.5) * 2 * (tr.halfWidth - 2);
      const at = tr.pointAt(s, d, this._v);
      if (this._blocked(at, 8) || this._inView(at, 170)) continue;
      return this._place(kind, s, d, Math.max(0, p.speed) * 0.95);
    }
    return null;
  }

  /** Waiting at the mouth of a side street a little way ahead (it pulls out as the player comes). */
  _spawnAhead(kind, p) {
    const tr = this.game.track;
    const list = (tr.junctions || []).filter((j) => {
      const a = tr.deltaS(p.proj.s, j.s);
      return a > 150 && a < 250;
    });
    if (!list.length) return null;
    const j = list[Math.floor(this.rnd() * list.length)];
    const d = j.side * (tr.halfWidth - 1.3);
    const at = tr.pointAt(j.s, d, this._v);
    if (this._blocked(at, 8)) return null;
    const u = this._place(kind, j.s, d, 0);
    if (!u) return null;
    u.parked = u.fixed = true;
    u.mode = 'wait';
    u.heading = wrapAngle(u.heading + j.side * 0.35); // (nosing out towards the middle of the road)
    u.snapRender();
    this.drivers.get(u).role = 'cut';
    return u;
  }

  /**
   * Jeeps parked broadside across the road some way ahead, round a bend or
   * past the fog if possible, with one gap (cfg.gap wide) to get through,
   * or the footpath. Returns true if one went up.
   */
  _roadblock(p) {
    const g = this.game;
    const tr = g.track;
    this._viewFrustum();
    const max = g.lite ? 2 : 3;
    const free = this.pool.filter((u) => !u.inUse && u.kind === 'jeep').length;
    if (free < 2) return false;
    for (let ahead = 300; ahead <= 440; ahead += 20) {
      const s = tr.wrapS(p.proj.s + ahead);
      if (!this._roadblockSpot(s) || this._inView(tr.pointAt(s, 0, this._v), 200)) continue;
      const hw = tr.halfWidth;
      const gap = this.cfg.gap + (g.lite ? 0.4 : 0);
      const gc = (this.rnd() - 0.5) * 2 * (hw - gap / 2 - 1.2); // the way through
      const units = [];
      const W = 2 * LEN.jeep; // a jeep broadside is this wide across the road
      for (const side of [-1, 1]) {
        for (let c = gc + side * (gap / 2 + W / 2); Math.abs(c) - W / 2 < hw && units.length < Math.min(max, free); c += side * W) {
          const u = this._place('jeep', s + (units.length % 2 ? 0.8 : -0.8), c, 0);
          if (!u) break;
          u.parked = u.fixed = true;
          u.mode = 'block';
          u.heading = wrapAngle(u.heading + side * (Math.PI / 2 - 0.22)); // broadside, in a shallow V
          u.snapRender();
          units.push(u);
        }
      }
      if (!units.length) return false;
      this.roadblock = { s, units, t: 0, warned: false };
      tr.blockade = { s, d: gc }; // (rivals and the other units make for the gap: see AIDriver)
      this._setCones(s, gc, gap);
      return true;
    }
    return false;
  }

  /** Straight enough, at street level, clear of side streets, lanes and signals. */
  _roadblockSpot(s) {
    const tr = this.game.track;
    const hw = tr.halfWidth;
    for (let ds = -25; ds <= 25; ds += 5) {
      const i = tr.indexAt(s + ds);
      if (Math.abs(tr.curv[i]) > 1 / 180 || tr.mouth?.[i] || tr.roofed?.[i]) return false;
      if ((tr.openL?.[i] || 0) > hw + 0.1 || (tr.openR?.[i] || 0) > hw + 0.1) return false;
    }
    const sig = this.game.world.signals;
    return !sig?.lights.some((l) => Math.abs(tr.deltaS(l.s, s)) < 40);
  }

  _place(kind, s, d, speed) {
    const g = this.game;
    const u = this.pool.find((x) => !x.inUse && x.kind === kind) || this.pool.find((x) => !x.inUse);
    if (!u) return null;
    const tr = g.track;
    u.track = tr;
    u.reset();
    u.tuneTo(g.player?.stats);
    u.place(s, d);
    const fr = tr.frameAt(s, this._fr);
    u.vx = fr.tx * speed;
    u.vz = fr.tz * speed;
    u.speed = speed;
    u.inUse = true;
    u.siren = true;
    u.mode = 'pursue';
    u.model.root.visible = true;
    this.drivers.set(u, new PoliceDriver(u, tr, g.racing, this.cfg, this.rnd));
    this.units.push(u);
    this._roster();
    return u;
  }

  _release(u) {
    this._liftSkid(u);
    u.inUse = false;
    u.siren = false;
    u.mode = 'idle';
    u.parked = u.fixed = false;
    u.model.root.visible = false;
    this.drivers.delete(u);
    const k = this.units.indexOf(u);
    if (k >= 0) this.units.splice(k, 1);
    this._roster();
  }

  /** Its tyres off the road for good: the next tyre mark doesn't join up with this one. */
  _liftSkid(u) {
    if (!u.skidding) return;
    for (const key of u.skidKeys || []) this.game.skids?.lift(key);
    u.skidding = false;
  }

  /** Anything (auto or unit) within r of a spot? */
  _blocked(at, r) {
    const r2 = r * r;
    return this.traffic.some((v) => !v.absent && v.pos.distanceToSquared(at) < r2);
  }

  _viewFrustum() {
    const cam = this.game.camera;
    cam.updateMatrixWorld();
    this._frustum.setFromProjectionMatrix(this._m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  }

  /** Would a unit popping up at `at` be seen (in front of the camera, nearer than range)? */
  _inView(at, range) {
    const cam = this.game.camera.position;
    if (at.distanceToSquared(cam) > range * range) return false;
    return this._frustum.containsPoint(this._w.set(at.x, at.y + 1, at.z));
  }

  /**
   * Can unit u see the player? Near enough, round the lap the right way,
   * at their level (not up on a flyover over them), and with nothing but
   * street between them: a straight line that leaves the street's walls
   * cuts across a corner, through the buildings. A lane off the road (a
   * shortcut) hides the player but for a unit right on them.
   */
  _sees(u, p) {
    if (u.mode === 'leave' || u.spinT > 0.6) return false;
    const range = u.parked ? 60 : this.cfg.sight * paceOf(p);
    const d3 = u.pos.distanceTo(p.pos);
    if (d3 > range || Math.abs(u.pos.y - p.pos.y) > 4.5) return false;
    if (p.sc) return d3 < 22;
    const tr = this.game.track;
    const gap = tr.deltaS(u.proj.s, p.proj.s);
    if (Math.abs(gap) > range * 1.4) return false;
    for (const f of [0.25, 0.5, 0.75]) {
      const x = u.pos.x + (p.pos.x - u.pos.x) * f;
      const z = u.pos.z + (p.pos.z - u.pos.z) * f;
      tr.project(x, z, tr.indexAt(u.proj.s + gap * f), this._pj);
      const i = this._pj.index;
      const wall = tr.wallL ? (this._pj.d < 0 ? tr.wallL : tr.wallR)[i] : tr.halfWidth + 4.5;
      if (Math.abs(this._pj.d) > wall + 2) return false;
    }
    return true;
  }

  /** Each unit's mode: chase, close in round a stopped player, or search (known: where they are). */
  _modes(p, known) {
    const tr = this.game.track;
    this.boxing = p.speedAbs < (this.boxing ? 9 : BOX_FROM) || !!p.crash;
    let regroup = false;
    for (const u of this.units) {
      const gap = tr.deltaS(u.proj.s, p.proj.s);
      if (u.mode === 'wait') {
        // the player is nearly level with the side street: out it comes (the hotter
        // the chase, the later it leaves it: right in front of them)
        if (gap > -Math.max(30, Math.max(0, p.speed) * (this.level >= 3 ? 1.5 : 2.3))) {
          u.parked = u.fixed = false;
          u.mode = 'pursue';
        }
        continue;
      }
      if (u.mode === 'leave' || u.mode === 'block') continue;
      const mode = this.boxing && Math.abs(gap) < 35 ? 'box' : known ? 'pursue' : 'search';
      if (mode === 'box' && u.mode !== 'box') regroup = true;
      u.mode = mode;
    }
    if (regroup) this._slots(p);
  }

  /**
   * Places round a stopped player for the units closing in: the one ahead
   * in front, the rest behind and either side (not a side the wall already
   * closes off).
   */
  _slots(p) {
    const tr = this.game.track;
    const box = this.units.filter((u) => u.mode === 'box').sort((a, b) => tr.deltaS(p.proj.s, a.proj.s) - tr.deltaS(p.proj.s, b.proj.s));
    const pd = p.proj.d;
    const lim = tr.halfWidth + 3;
    const taken = new Set();
    for (const u of [...box].reverse()) {
      const drv = this.drivers.get(u);
      const ahead = tr.deltaS(p.proj.s, u.proj.s);
      const len = LEN[u.kind] + HALF_AUTO + 0.5;
      const side = u.halfW + 0.7 + 0.6;
      // the one furthest up takes the front (past the player, if it isn't yet)
      const options = [['front', { ds: len, dd: 0 }], ['back', { ds: -len, dd: 0 }]];
      if (ahead < -8) options.shift(); // (a long way back: not worth trying)
      for (const sd of pd > 0 ? [-1, 1] : [1, -1]) if (Math.abs(pd + sd * side) < lim) options.push([sd < 0 ? 'left' : 'right', { ds: 0.4, dd: sd * side }]);
      const pick = options.find(([k]) => !taken.has(k)) || ['back2', { ds: -len * 2 - 1, dd: 0 }];
      taken.add(pick[0]);
      drv.slot = pick[1];
    }
  }

  /** Caught: hand over to the game (the race ends there). */
  _caught() {
    const g = this.game;
    this.caught = true;
    this.active = false;
    this.bust = BUST_TIME;
    for (const u of this.units) if (u.mode !== 'leave' && !u.parked) u.mode = 'box';
    this._slots(g.player);
    this._report('police_busted');
    g.onBusted(Math.round(this.cfg.fine * Math.max(1, this.level)), this.level);
  }

  /** Away: points for it, and the police give up. */
  _escaped() {
    const g = this.game;
    const level = this.level;
    this._report('police_escape');
    const points = g.rewards?.escape(level) ?? 0;
    g.policeHud.escaped();
    if (!points) g.hud.toast('GOT AWAY!', 'cop');
    g.audio.escaped();
    g.haptics?.pulse(0.2, 0.5, 220);
    this._end();
    this.heat = 0;
  }

  /** The chase is over (escaped, or the race is): the units pull over and go. */
  _end() {
    this.active = false;
    this.level = 0;
    this.evade = 0;
    this.bust = 0;
    this.boxing = false;
    for (const u of this.units) {
      u.mode = 'leave';
      u.siren = false;
      u.parked = u.fixed = false;
    }
    this._clearRoadblock();
    this.game.policeHud.end();
  }

  _clearRoadblock() {
    this.roadblock = null;
    if (this.game.track) this.game.track.blockade = null;
    this.cones?.clear();
    this.coneList = [];
  }

  /** Orange cones funnelling up to the gap: they show the way through from a long way off. */
  _setCones(s, gc, gap) {
    const cones = this.cones;
    if (!cones) return;
    const tr = this.game.track;
    this.coneList = [];
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const at = tr.pointAt(s - 2 - k * 2.6, gc + side * (gap / 2 + 0.1 + k * 0.45));
        this.coneList.push({ i: this.coneList.length, x: at.x, y: at.y, z: at.z });
      }
    }
    cones.place(this.coneList);
  }

  /** Whatever runs over a cone sends it flying. */
  _hitCones() {
    const list = this.coneList;
    if (!list?.length) return;
    const g = this.game;
    for (const c of list) {
      if (c.down) continue;
      for (const v of this.traffic) {
        if (v.absent || v.parked) continue;
        const dx = v.pos.x - c.x;
        const dz = v.pos.z - c.z;
        const r = v.circleOffset + v.radius;
        if (dx * dx + dz * dz > r * r || Math.abs(v.pos.y - c.y) > 2) continue;
        c.down = true;
        this.cones.hide(c.i);
        const at = this._v.set(c.x, c.y + 0.3, c.z);
        g.crashes.debris?.scatter(g.track, 'panel', at, this._w.set(v.vx, 0, v.vz), 4, CONE_BITS, { spread: 2, up: 3.5, size: 1.1 });
        const near = g.crashes._near(at);
        if (near.vol > 0.05) g.audio.smash('plastic', v.speedAbs, near.vol * 0.6, near.pan, false);
        break;
      }
    }
  }

  /** Units done with (gone out of sight, or left far behind) go back in the pool. */
  _tidy(dt) {
    const g = this.game;
    const tr = g.track;
    const p = g.player;
    const cam = g.camera.position;
    this._viewFrustum();
    const rb = this.roadblock;
    if (rb) {
      // coming up on it: say so while there's still time to pick a line
      if (!rb.warned && g.state === 'race' && tr.deltaS(p.proj.s, rb.s) < 170) {
        rb.warned = true;
        g.hud.toast('ROADBLOCK AHEAD!', 'cop');
        g.audio.sirenBlip(0.5);
      }
      this._hitCones();
      // the player is through (or it's been up a while): it packs up
      rb.t += dt;
      if (tr.deltaS(rb.s, p.proj.s) > 70 || rb.t > 45) {
        for (const u of rb.units) if (u.inUse) Object.assign(u, { mode: 'leave', parked: false, fixed: false, siren: false });
        this._clearRoadblock();
      }
    }
    for (const u of [...this.units]) {
      if (u.mode === 'leave') {
        if (!this._inView(u.pos, 140)) this._release(u); // (nobody sees it go)
        continue;
      }
      if (!this.active || u.parked) continue;
      // a chaser left far behind (or gone far past) pops back in behind the player, unseen
      const gap = tr.deltaS(u.proj.s, p.proj.s);
      if ((gap > 260 || gap < -220) && !this._inView(u.pos, 200) && u.pos.distanceTo(cam) > 120) {
        const back = 120 + this.rnd() * 20;
        const s = tr.wrapS(p.proj.s - back);
        const d = (this.rnd() - 0.5) * 2 * (tr.halfWidth - 2);
        if (this._blocked(tr.pointAt(s, d, this._v), 8)) continue;
        u.place(s, d);
        const fr = tr.frameAt(s, this._fr);
        const v = Math.max(0, p.speed) * 0.95;
        u.vx = fr.tx * v;
        u.vz = fr.tz * v;
      }
    }
  }

  /** Lights, sirens, sparks and smoke; the units' per-frame impacts cleared. */
  _effects(dt, p) {
    const g = this.game;
    const cam = g.camera.position;
    const night = THREE.MathUtils.clamp((g.world.preset?.beam ?? 0) / 4.5, 0, 1);
    const sirens = [];
    if (g.world.hemi) setPoliceSky(g.world.hemi.color);
    for (const u of this.units) {
      u.syncModel(dt, this.t, night);
      setPoliceDetail(u.model, u.model.root.position.distanceTo(cam));
      if (u.siren) sirens.push(u);
      const close = u.pos.distanceToSquared(cam) < 80 * 80;
      if (close) this._stuntFx(u, dt, p);
      else this._liftSkid(u);
      // a spin-out smokes its tyres; scraping a wall throws sparks
      if (u.spinT > 0 && Math.random() < dt * 30) g.particles.smokePuff(u.localToWorld(this._v.set(0, 0.3, -1), this._w), new THREE.Vector3(u.vx, 0, u.vz), false);
      if (u.wallTimer > 0 && u.speedAbs > 6 && Math.random() < 0.6) g.particles.sparks(this._v.copy(u.pos).setY(u.pos.y + 0.4), 2);
      const imp = Math.max(u.solidImpact, u.wallImpact);
      if (imp > 3) {
        const near = g.crashes._near(u.pos);
        if (near.vol > 0.05) g.audio.impact(u.solidImpact >= u.wallImpact ? u.solidMat : 'concrete', imp, near.vol, near.pan);
      }
      if (u.slam) u.spinOut(u.slam); // nose first into a pier: round it goes
      u.wallImpact = u.hitImpact = u.solidImpact = u.kerbHit = u.landImpact = u.slam = 0;
    }
    // the two nearest sirens, panned, falling in pitch as they pass (doppler)
    const right = this._w.setFromMatrixColumn(g.camera.matrixWorld, 0);
    sirens.sort((a, b) => a.pos.distanceToSquared(cam) - b.pos.distanceToSquared(cam));
    const quiet = g.state === 'results' ? 0 : 1; // (the lights keep flashing behind the results, in silence)
    for (let k = 0; k < 2; k++) {
      const u = sirens[k];
      if (!u) {
        g.audio.setSiren(k, 0);
        continue;
      }
      const dx = cam.x - u.pos.x;
      const dz = cam.z - u.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const closing = ((u.vx - p.vx) * dx + (u.vz - p.vz) * dz) / d;
      g.audio.setSiren(k, Math.max(0, 1 - d / 170) ** 1.4 * quiet, -(dx * right.x + dz * right.z) / d, THREE.MathUtils.clamp(343 / (343 - closing), 0.86, 1.16), u.kind);
    }
  }

  /** Flames, smoke, skid marks, sparks: only for what's near enough to see. */
  _stuntFx(u, dt, p) {
    const g = this.game;
    const P = g.particles;
    const vel = this._vel.set(u.vx, 0, u.vz);
    const tmp = this._tmp;
    if (u.nitroActive && u.model.exhaustPos) {
      u.localToWorld(u.model.exhaustPos, tmp);
      P.nitroFlame?.(tmp, this._back.set(-Math.sin(u.heading), 0.05, -Math.cos(u.heading)), vel);
    }
    // tyres letting go: a chirp, smoke and tyre marks (as the autos', see Game)
    const sliding = u.driftAmt > 0.3 && Math.abs(u.driftAngle) > 0.12;
    if (sliding && !u.squealing) {
      const near = g.crashes._near(u.pos);
      if (near.vol > 0.12) g.audio.driftChirp?.(true, near.vol * 0.8);
    }
    u.squealing = sliding;
    g._driftFx?.(u, dt, vel, tmp);
    // a bike's peg on the road, sparking
    if (u.kind === 'bike' && Math.abs(u.lean) > 0.72 && Math.random() < dt * 40) P.sparks(tmp.copy(u.pos).setY(u.pos.y + 0.1), 2);
  }

  /** The siren pill (and the signal warning by the speed). */
  _hud(p) {
    const g = this.game;
    const hud = g.policeHud;
    g.hud.signalCue(g.state === 'race' ? this.cue : null);
    if (!this.enabled || g.state !== 'race') return hud.set(null);
    if (this.active) {
      if (this.bust > 0.05) hud.set('bust', this.level, this.cfg.heat, this.bust / BUST_TIME, BUST_TIME - this.bust);
      else if (!this.seen && this.alert <= 0) hud.set('evade', this.level, this.cfg.heat, this.evade / this.cfg.escape, this.cfg.escape - this.evade);
      else hud.set('pursuit', this.level, this.cfg.heat, 0, 0);
    } else if (this.heat >= 0.3 && !this.caught) hud.set('warn', 0, this.cfg.heat, Math.min(1, this.heat), 0);
    else hud.set(null);
  }
}
