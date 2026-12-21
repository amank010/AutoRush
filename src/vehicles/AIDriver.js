import * as THREE from 'three';
import { PHYS, DRAFT } from './Vehicle.js';
import { REPAIR } from '../weapons/arsenal.js';
import { Lanes, LanePlan, CROSS_SPEED } from './lanes.js';
import { LESSON } from '../race/Lessons.js';
import { EASE } from '../progress/ease.js';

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
    // (4.6 on a standard 7 m half-width; a street of its own width, layout.sections: its own)
    const limAt = (i) => Math.max(0.6, track.hwAt(i) - 2.4);
    for (let i = 0; i < N; i++) {
      const lim = limAt(i);
      raw[i] = THREE.MathUtils.clamp(-curvS[(i + 8) % N] * 190, -lim, lim);
    }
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
      // (no slower than nitro itself on a straight: a rival on it goes as fast as anyone's)
      v[i] = Math.min(PHYS.nitroTop * 1.3, Math.sqrt(grip / k));
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = N - 1; i >= 0; i--) {
        const next = v[(i + 1) % N];
        v[i] = Math.min(v[i], Math.sqrt(next * next + 2 * brake * ds));
      }
    }
    this.speed = v;
    // … and for the lap driven the other way round (police after a player who turned
    // round): the same corners, braking for them on the other side
    const back = new Float32Array(N);
    for (let i = 0; i < N; i++) back[i] = Math.min(PHYS.nitroTop * 1.3, Math.sqrt(grip / Math.max(Math.abs(track.curv[i]), 1e-4)));
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        const prev = back[(i - 1 + N) % N];
        back[i] = Math.min(back[i], Math.sqrt(prev * prev + 2 * brake * ds));
      }
    }
    this.speedBack = back;
    this.N = N;
    this.lanes = new Lanes(track); // (and the far carriageways, once the corridor is built)
  }
}

/**
 * How the rivals race, by difficulty. Each driver also has a character of its
 * own (AIDriver: drift skill, aggression, defence), so on any grid some drift
 * better than others and some are the ones who lean on you.
 *  drift: how readily they slide a sharp corner (x their drift skill); a good
 *         drifter carries more speed through it (driftGain at skill 1), a poor
 *         one a little less;
 *  push:  side bumps on whoever is alongside, per second (x aggression), and
 *  shove: how hard one knocks them over towards the wall (0..1);
 *  bump:  nudges from behind when someone holds them up;
 *  pass:  how hard they go for a gap: a tighter line past, and back across in front;
 *  defend: covering the line of someone coming up to pass;
 *  payback: hitting back at whoever bumped them (the player, or another rival);
 *  reclaim: going after whoever just passed them (pace, nitro);
 *  lastLap: pace on the final lap (and more fight in all of the above);
 *  leader: how much harder a long-time leader defends;
 *  cool: s between one driver's attacks (from, to);
 *  seek: going for what lies in the road (nitro cans, weapons: _seekPickup), and
 *        which of a station's pair, by where it is against the player (the user's
 *        rule, _worth: in front, the can; behind, the weapon): look, how often it
 *        keeps an eye out (x its aggression); reach, m ahead it spots one; side, m
 *        it will move across the road for one; want, m across for the one its place
 *        in the race calls for (from one side of a station to the other); far,
 *        whether it goes over a median for a can; grab, m it will move across for
 *        the one the player left at a station (taking the other: Game._leftOver);
 *  flee: in front of the player with it coming up behind, nitro to get away (the
 *        user's rule): near, m back the player counts as after it; react, s before
 *        it hits the button (from, to: x its temper); keep, of a tank it holds back
 *        for that while the player is further back (spending it all, near the finish).
 *  hunt: behind the player, it goes after it (the user's rule, 2026-12-06: "the
 *        behind rivals should try hard to chase me and hit me"): range, m the player
 *        can be ahead for it to; react, s before it hits the nitro for it (x its
 *        temper), then burns the whole tank wherever the road lets it; pace, more
 *        skill on top of its own; aim, how far it moves over onto the player's line
 *        to get it in its sights (0..1); ram, x its nudges and side bumps on the player.
 *        It wants every can it can get then, as well as a weapon (_worth).
 *  guard: the player coming up to pass it (the user's rule, 2026-12-06: "when I try
 *        to overtake any rival, that rival should try to hit me away"): block, the
 *        chance it moves over to cover the player's line; swipe, the chance it swings
 *        into the player once alongside (after react s), to knock it off towards the wall.
 */
export const RIVAL = {
  easy: { drift: 0.45, driftGain: 0.03, push: 0.04, shove: 0.3, bump: 0.05, pass: 0.35, defend: 0.2, payback: 0.3, reclaim: 0.45, lastLap: 0.015, leader: 0.3, cool: [16, 26], seek: { look: 0.3, reach: 45, side: 2.5, want: 6.5, far: false, grab: 5 }, flee: { near: 40, react: [1.2, 2.2], keep: 0 }, weave: { react: [0.6, 1.1], amp: 1.6, rate: 0.4 }, hunt: { range: 150, react: [1, 1.6], pace: 0.03, aim: 0.2, ram: 0.7 }, guard: { block: 0.3, swipe: 0.2, react: [0.6, 1] } },
  normal: { drift: 0.8, driftGain: 0.045, push: 0.2, shove: 0.65, bump: 0.25, pass: 0.7, defend: 0.5, payback: 0.65, reclaim: 0.75, lastLap: 0.03, leader: 0.65, cool: [8, 14], seek: { look: 0.75, reach: 75, side: 5, want: 9, far: true, grab: 8.5 }, flee: { near: 70, react: [0.5, 1], keep: 0.34 }, weave: { react: [0.3, 0.6], amp: 2.3, rate: 0.5 }, hunt: { range: 260, react: [0.4, 0.7], pace: 0.075, aim: 0.45, ram: 1.8 }, guard: { block: 0.7, swipe: 0.6, react: [0.25, 0.45] } },
  hard: { drift: 1, driftGain: 0.06, push: 0.4, shove: 1, bump: 0.5, pass: 1, defend: 0.85, payback: 1, reclaim: 1, lastLap: 0.045, leader: 1, cool: [4.5, 8], seek: { look: 1, reach: 110, side: 9, want: 12, far: true, grab: 12 }, flee: { near: 100, react: [0.15, 0.4], keep: 0.68 }, weave: { react: [0.1, 0.3], amp: 2.8, rate: 0.6 }, hunt: { range: 400, react: [0.15, 0.35], pace: 0.11, aim: 0.75, ram: 2.6 }, guard: { block: 0.92, swipe: 0.9, react: [0.1, 0.25] } },
};
/**
 * Rubber banding (the user's ask, 2026-12-06: as racing games do, the pack kept
 * together round the player): a rival far behind the player gains pace, its top
 * speed and its grip in the corners alike, and finds a little nitro; with the player
 * well back, a rival far in front eases off. None of it within `near` m of the
 * player: up close it's a straight fight (catch-up players can see is the kind they
 * resent). up / down: at most, x its pace, reached `far` m off (a smooth curve from
 * near); grip: the share of that its grip takes; nitro: tank a second it finds
 * past `far` behind. Hard rivals catch up hardest and hardly wait; Easy ones wait.
 */
export const RUBBER = {
  // (stronger on 6 Dec, the user: "I want more tension in the race", won easily on a stock Neon Tuk)
  easy: { near: 25, far: 220, up: 0.07, down: 0.1, grip: 0.4, nitro: 0.008 },
  normal: { near: 12, far: 150, up: 0.16, down: 0.05, grip: 0.5, nitro: 0.016 },
  hard: { near: 8, far: 120, up: 0.2, down: 0.02, grip: 0.55, nitro: 0.025 },
};

/**
 * Rivals race autos about as quick as the player's (the user, 2026-12-06: on a
 * stock Neon Tuk, 4% quicker than the rivals' autos, every race was an easy win):
 * each of the player's auto's edges over the plain auto (topSpeed, accel,
 * handling) is added to the rival's own auto, `base` of it, and of what the
 * player's upgrades add on top, `up` of it. None of the upgrades since 21 Dec
 * (a player's email, 15 Dec: a fully tuned Raja Red couldn't catch a rival in
 * the first auto; the user: "your upgrades count in full against them").
 */
export const MATCH = { easy: { base: 0.5, up: 0 }, normal: { base: 1, up: 0 }, hard: { base: 1, up: 0 } };

/** A rival's auto's stats for a race against a player in `playerLivery` tuned to `playerStats`. */
export function rivalStats(own, playerLivery, playerStats, difficulty = 'normal') {
  const M = MATCH[difficulty] || MATCH.normal;
  const out = { ...own };
  for (const k of ['topSpeed', 'accel', 'handling']) {
    const base = playerLivery?.[k] ?? 1;
    const now = playerStats?.[k] ?? base;
    out[k] = (own[k] ?? 1) + Math.max(0, base - 1) * M.base + Math.max(0, now - base) * M.up;
  }
  return out;
}
/**
 * Mistakes and scraps, when the player has fallen back (the user's pick, 2026-12-06:
 * as Forza and F1's drivers do, rather than slowing the rivals where nobody can see
 * it): a rival in front of the player, with the player at least `from` m back, now and
 * then (`rate` a second) misses its braking point and runs wide into the corner,
 * locks its wheels in a cloud of smoke, or lifts and wobbles; and (`fight` a second)
 * picks a fight with the rival alongside it, the two of them bumping and losing time.
 * None in the last HOME m, nor with the player close.
 */
export const SLIPS = {
  easy: { from: 40, rate: 0.05, fight: 0.06 },
  normal: { from: 60, rate: 0.025, fight: 0.035 },
  hard: { from: 90, rate: 0.01, fight: 0.015 },
};
const SLIP_T = { wide: 1.3, lock: 0.5, wobble: 0.8 }; // s each kind of mistake lasts
const SHARP = 7; // m/s²: a corner this hard at this speed (v²·curvature) is one to slide
const RACE_IN = 6; // s after the start before anyone leans on anyone (the start is chaos enough)
const GRUDGE = 7; // s a bumped driver stays out to get even
const RECLAIM = 7; // s a passed driver goes after whoever passed it
const LEAD_DEFEND = 8; // s in front before a leader starts guarding it
const RIVAL_SHUNT = 4.5; // m/s: a rival bumping a rival this hard may start a feud,
const RIVAL_SPITE = 0.3; // … this much less readily than one with the player
const RECLAIM_COOL = 10; // s after going after someone before it goes after anyone again
const SWAP = 4; // m past the player (or the player past it) before it counts as in front (behind): side by side it doesn't flip back and forth
const RETHINK = 25; // m off, at least, for it to change its mind about what it's going for when the order changes
const FAVOUR = 0.3; // x the cost of the pickup its place in the race calls for (the other one, at a station: only failing that)
const FLEE_CLEAR = 30; // m past RIVAL.flee.near the player has to drop back before it lets the nitro go
const HOME = 600; // m from the finish: in front or not, it spends what nitro it has
const SHUN = 2.6; // m from a weapon's middle that it passes one it doesn't want (WeaponPickups takes one within 1.8)
const SHUN_LOOK = 34; // m ahead it starts to edge away from one
const AIM_NEAR = 9; // m: hunting the player, it lines up on its line from this far behind it …
const AIM_FAR = 55; // … out to this (its guns reach 45 m, a rifle 70)
const CATCH_UP = 50; // m: after the player and further back than this, a can is worth as much as a weapon to it
const LINE_REACH = 90; // m ahead a can on its line is always one it goes for (_onLine)
const FINISH_GAP = 1.6; // m of road it leaves between itself and the player's auto over the line
// Someone alongside (_sideRoom): within `len` m of it down the road, it keeps `gap` m of road between
// their sides, starting `look` m before it would get that close. It only ever went round those ahead,
// so one running level, easing back onto its lane, drove into their side and rubbed along it, each
// rub knocking the other's nose round (Vehicle.knock): the player's auto weaving by itself at the
// start, the pack all level (the user, 2026-12-10: "like drifting automatically, sometimes only")
const SIDE_ROOM = { len: 4.5, gap: 0.6, look: 1.2 };
const LINE_ACROSS = 2.6; // m off its line that counts as on it
const SIDE_KEEP = 250; // m ahead a can on its side of a two-way road keeps it on that side
const PASS_FROM = 16; // m: the player this close behind and closing on it is coming to pass (RIVAL guard)

/**
 * Was a driving into b (rather than b into a)? Whichever was moving into the
 * other faster, as seen moving along with the traffic: side by side it's the one
 * swinging across, nose to tail the one coming up from behind (their shared speed
 * down the road says nothing about who hit whom).
 */
export function struck(a, b) {
  const n = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z) || 1;
  const nx = (b.pos.x - a.pos.x) / n;
  const nz = (b.pos.z - a.pos.z) / n;
  const tr = a.track;
  const i = a.proj?.index ?? 0;
  const tx = tr?.tx?.[i] ?? 0;
  const tz = tr?.tz?.[i] ?? 0;
  const flow = ((a.vx + b.vx) * tx + (a.vz + b.vz) * tz) / 2;
  const fx = tx * flow;
  const fz = tz * flow;
  return (a.vx - fx) * nx + (a.vz - fz) * nz > -((b.vx - fx) * nx + (b.vz - fz) * nz);
}

/**
 * A deliberate hit (a rival's side bump, a police shove): it knocks the
 * victim away from the striker, slews its nose a little and upsets it for a
 * moment (Vehicle.upset: the tyres hold less), so a hit from the side sends
 * it sliding towards the wall rather than just bouncing. k: 0..1, how hard.
 */
export function shove(victim, striker, imp, k) {
  if (victim.crash || victim.fixed || victim.remote || k <= 0) return;
  const dx = victim.pos.x - striker.pos.x;
  const dz = victim.pos.z - striker.pos.z;
  const n = Math.hypot(dx, dz) || 1;
  const nx = dx / n;
  const nz = dz / n;
  const push = Math.min(3.4, 0.8 + imp * 0.4) * k;
  victim.vx += nx * push;
  victim.vz += nz * push;
  // (the nose swings away from the side it was hit on: towards where it is being pushed)
  const fx = Math.sin(victim.heading);
  const fz = Math.cos(victim.heading);
  const side = Math.sign(nx * -fz + nz * fx) || 1; // + : pushed to its right
  const along = THREE.MathUtils.clamp((-dx * fx - dz * fz) / 2, -1, 1); // + : hit nearer the nose
  victim.yawKick += -side * (0.25 + 0.55 * k) * (0.6 + 0.4 * Math.abs(along));
  victim.upset = Math.max(victim.upset, 0.3 + 0.5 * k);
}

/**
 * After the physics: the rivals' side of the race's collisions. Whoever gets
 * bumped (by the player or by another rival) may hold a grudge and come back
 * at them; a driver who meant the hit (a side bump, a nudge from behind)
 * shoves the one it hit towards the wall. ai: vehicle -> AIDriver.
 */
export function rivalHits(hits, ai) {
  for (const h of hits) {
    const { a, b, imp } = h;
    if (imp < 1.2 || a.police || b.police || a.crash || b.crash) continue;
    // a hit one of them went for: it lands once (the leaning on that follows is just contact)
    let meant = false;
    for (const [x, y] of [[a, b], [b, a]]) {
      const drv = ai.get(x);
      if (!drv?.meant(y)) continue;
      meant = true;
      if (drv.land(y)) shove(y, x, imp, drv.cfg.shove * (0.55 + 0.45 * drv.aggression) * (drv.finalLap ? 1.15 : 1));
    }
    if (meant) continue;
    const [hitter, hit] = struck(a, b) ? [a, b] : [b, a];
    if (ai.get(hitter) && imp > 2.5) hit.upset = Math.max(hit.upset, Math.min(0.35, imp * 0.05)); // (a knock all the same)
    ai.get(hit)?.bumpedBy(hitter, imp);
  }
}

const FAR_SHARE = 0.4; // of a field that goes down the far side of a two-way road (more: the bold ones)
const FAR_PACE = 0.05; // (see baseSkill)

const tmp = new THREE.Vector3();

export class AIDriver {
  constructor(vehicle, track, data, rnd, difficulty = 'normal') {
    this.lesson = null; // playing along with a lesson (race/Lessons.js): { kind, d }
    this.v = vehicle;
    this.track = track;
    this.data = data;
    this.rnd = rnd;
    const diff = { easy: 0.86, normal: 0.97, hard: 1.03 }[difficulty] ?? 0.97;
    // (going over a median costs time: a little more pace the more two-way road a lap has, so the
    // far side is a choice of line, not a handicap that hands the race to the player)
    this.baseSkill = diff * (0.97 + rnd() * 0.06) * (vehicle.isPlayer ? 1 : 1 + FAR_PACE * data.lanes.share);
    this.cornerSkill = { easy: 0.86, normal: 0.94, hard: 1.0 }[difficulty] * (0.96 + rnd() * 0.06);
    this.aggression = 0.3 + rnd() * 0.7;
    this.plan = new LanePlan(data.lanes, rnd);
    this.laneTimer = 2 + rnd() * 4;
    this.run = -1; // the stretch of two-way road it is on
    this.sideTimer = 0; // s until it thinks again about which side of that road to race
    this.goal = null; // the nitro canister (or weapon) it is going for
    this.seekT = rnd(); // s until it next looks for one
    this.lookT = 0; // s until it next makes up its mind whether to keep an eye out
    this.looking = false;
    this.edgeCheck = 0; // s until it next looks along its line for something solid
    this.dodge = 0; // s left steering clear of it
    this.nitroTimer = 0;
    this.burning = false; // on a nitro run: it keeps going till the tank is dry (off only for a corner)
    this.hornCooldown = 3 + rnd() * 5;
    this.stuckTime = 0;
    this.backUp = 0; // s left reversing away from something it has nosed up against
    this.goSide = 0; // which way round that something it is going
    this.difficulty = difficulty;
    vehicle.skill = this.baseSkill;
    vehicle.gripMul = this.cornerSkill;
    // ---- the racer it is (rivals only: not the player's autopilot or the cut scene's pilot)
    this.mind = !vehicle.isPlayer;
    this.cfg = RIVAL[difficulty] || RIVAL.normal;
    this.driftSkill = 0.15 + 0.85 * rnd(); // (some slide a corner beautifully, some don't)
    this.defence = rnd();
    this.laps = 3; // (the game says how many)
    this.t = 0; // s since the green light
    this.driftT = 0; // s left of a slide
    this.driftCool = rnd() * 2;
    this.attack = null; // a side bump going on: { who, t, side }
    this.attackCool = 2 + rnd() * this.cfg.cool[1];
    this.nudgeT = 0; // s left nudging whoever is holding it up, from behind
    this.cutT = 0; // s left cutting back across in front of whoever it just passed
    this.cutWho = null;
    this.defendT = 0; // s left covering the line of someone coming up to pass
    this.defendCool = 0;
    this.grudge = null; // { who, t }: bumped, out to get even
    // ---- a Play Online bot's character (applyPersona; none: a single-player rival)
    this.persona = null;
    this.maxSkill = Infinity; // (a Play Online bot's: a person's, see applyPersona)
    this.eased = 0; // notches of help for a player who keeps losing (ease; progress/ease.js)
    this.charge = 0; // per s: the chance of a run at a person's back, hard enough to flip them
    this.chargeCool = 12; // s before the first (applyPersona: its own; no draw here, so a rival's dice stay as they were)
    this.ramT = 0; // s left of one going on …
    this.ramWho = null; // … at whom
    this.mistakes = false; // a noob's: off the throttle, a wobble at the wheel
    this.oops = 0; // s left of one
    this.nitroHappy = false; // it burns its nitro whenever it can, and goes for every can
    this.wantsWeapons = false; // a weapon is what it goes for in the road
    this.gunMul = 1; // how readily and how long it fires (Combat._rivalGuns)
    this.player = null; // the player it races (update): the one it may go for
    this.chase = null; // { who, t }: just passed, going after them
    this.ahead = new Map(); // who was ahead of it last frame (to notice being passed)
    this.leadT = 0; // s in front of the whole field
    this.reclaimAt = 0; // (no going after anyone before this)
    this.boost = 1; // pace on top of its skill (a chase, the final lap, a lead to keep)
    // ---- against the player (_placeVs): what it goes for in the road, and its nitro
    this.vsPlayer = 0; // +1 in front of the player, -1 behind it, 0 no player to race
    this.playerBack = 0; // m the player is behind it (- : in front)
    this.rethink = false; // the order just changed: what it was going for may be no use now
    this.fleeing = false; // on the nitro to get away from the player
    this.fleeCool = 0; // s before it goes again (it let go for a corner)
    this.chasedT = 0; // s the player has been right behind it
    this.fleeReact = 0; // s it takes to see that and hit the nitro
    // ---- under fire from behind (underFire): weaving across its lane to spoil the aim
    this.fireT = 0; // s it keeps it up after the last round
    this.fireSeen = 0; // s it has been under fire
    this.weaveReact = 0; // s it takes to notice
    this.weaveP = 0; // where it is in its weave (a random start once it's shot at: no draw here, a rival's dice stay as they were)
    this.weaveRate = 1; // this swing's pace (each its own)
    // ---- behind the player, going after it (RIVAL hunt), and the player coming past (RIVAL guard)
    this.hunting = false; // behind the player, within RIVAL hunt.range of it
    this.huntT = 0; // s it has been
    this.huntReact = 0; // s before it hits the nitro for it
    this.guardOn = null; // the player's pass going on: { swipe (it will), swipeT (s to it) }
    this.slip = null; // a mistake going on (SLIPS): { kind: 'wide' | 'lock' | 'wobble', t }
    this.rubber = 0; // x its pace from the rubber band now (RUBBER; + behind the player)
    this.rubberGrip = 0; // … and of its grip
  }

  /**
   * The player is shooting at it from behind (weapons/Combat.js, the player's
   * lock): it weaves left and right across its lane to make itself hard to hit
   * (the user's rule, 2026-12-05), after a moment to notice (quicker, wider and
   * snappier the harder the race), and for a second and a half after the last round.
   */
  underFire() {
    if (!this.mind) return;
    if (this.fireT <= 0) {
      const W = this.cfg.weave;
      this.fireSeen = 0;
      this.weaveReact = W.react[0] + this.rnd() * (W.react[1] - W.react[0]);
      this.weaveP = this.rnd() < 0.5 ? 0 : Math.PI; // (which way it breaks first)
    }
    this.fireT = 1.5;
  }

  /**
   * In front of the player or behind it, by how far round the race each has come
   * (SWAP metres past before it changes its mind: side by side it doesn't flip
   * back and forth), and how far back the player is. That decides what it goes
   * for in the road and when it spends its nitro (the user's rule: in front,
   * nitro, to get away; behind, a weapon, to hit the player with).
   */
  _placeVs(player) {
    const v = this.v;
    const live = !!player && player !== v && !player.absent && !player.finished && !v.finished;
    const gap = live ? player.progress - v.progress : 0; // (+ : the player in front)
    const was = this.vsPlayer;
    this.vsPlayer = !live ? 0 : gap < -SWAP ? 1 : gap > SWAP ? -1 : was || (gap < 0 ? 1 : -1);
    this.playerBack = -gap;
    if (was && this.vsPlayer !== was) {
      this.rethink = true;
      this.seekT = 0;
    }
    // (behind it and near enough: after it, RIVAL hunt)
    const H = this.cfg.hunt;
    this.hunting = !!H && this.vsPlayer < 0 && gap < H.range && !player.crash && !player.wrecked;
  }

  /**
   * What `it` is worth to it against the player, from where it is (the user's rule):
   * in front, a canister (nitro, to get away), and with a full tank grenades (thrown
   * back at whoever's behind); behind, a weapon that fires forward, to hit the player
   * with (a grenade goes the wrong way), and when it's after the player (hunting) but
   * out of its guns' reach (CATCH_UP), a can just as much, to catch it up with;
   * otherwise a can only failing a weapon. 2: the one to take;
   * 1: worth having; 0: no use to it. With no player to race, anything is worth having.
   */
  _worth(it) {
    // (a Play Online bot's character: a gunner wants a weapon, a nitro fiend every can)
    if (this.wantsWeapons && it.kind) return it.kind === 'grenade' || it.kind === 'mine' ? 1 : 2;
    if (this.nitroHappy && !it.kind) return 2;
    const vs = this.vsPlayer;
    if (!vs) return 1;
    // (behind and after the player, out of its guns' reach, a can is as good as a weapon: the
    // nitro to catch it up with; close behind, the weapon first, to hit it with)
    if (!it.kind) return vs > 0 || (this.hunting && -this.playerBack > CATCH_UP) ? 2 : 1;
    // (thrown back, or laid behind: only of use with the player behind it)
    if (it.kind === 'grenade' || it.kind === 'mine') return vs > 0 ? 1 : 0;
    return vs > 0 ? 0 : 2;
  }

  /**
   * A player who keeps losing (progress/ease.js, Easy and Normal single player):
   * `n` notches of help, a single-player rival only: its pace a little lower,
   * the rubber band's and a hunt's extra pace a share of what they were.
   */
  ease(n) {
    if (!this.mind || this.persona || !(n > 0)) return;
    this.eased = n;
    this.baseSkill *= 1 - EASE.pace * n;
    this.v.skill = this.baseSkill;
  }

  /** The share of its catch-up pace (rubber band, hunt) it keeps: less with the player eased. */
  _catchUp() {
    return Math.max(0, 1 - EASE.catchUp * this.eased);
  }

  /**
   * Play Online: race as this bot's character (net/personas.js PERSONAS): its
   * RIVAL settings, temper, drifting, nitro, what it goes for in the road, how it
   * fires, takedown runs and a noob's mistakes.
   */
  applyPersona(P) {
    const base = RIVAL[P.skill] || this.cfg;
    const over = P.rival || {};
    // (it hunts the player down and guards against it as a single-player rival does: the user's
    // ask of 10 Dec 2026, the new rivals online too. Its player is the person whose browser
    // drives it, and the server shares the bots out between the people racing (rooms.py
    // _own_bots), so each has their own after them; a persona may say otherwise: a noob doesn't)
    this.cfg = { ...base, ...over, seek: { ...base.seek, ...over.seek }, flee: { ...base.flee, ...over.flee } };
    const pick = (r) => r[0] + this.rnd() * (r[1] - r[0]);
    if (P.aggression) this.aggression = pick(P.aggression);
    if (P.drift) this.driftSkill = pick(P.drift);
    this.charge = P.charge || 0;
    this.chargeCool = 8 + this.rnd() * 10;
    this.mistakes = !!P.mistakes;
    this.nitroHappy = !!P.nitro;
    this.wantsWeapons = !!P.weapons;
    this.gunMul = P.guns ?? 1;
    this.persona = P;
    if (P.mistakes) this.cornerSkill *= 0.94; // (brakes late, runs wide)
    // it looks like a person, so it is never quicker than one could be in the same
    // auto (a person's skill and grip are 1): no single-player catch-up or last-lap
    // pace on top of its upgrades (a pro behind on its last lap reached 312 km/h on
    // nitro, where a person in the same fully upgraded auto tops out at 279)
    this.maxSkill = 1;
    this.cornerSkill = Math.min(this.cornerSkill, 1);
    this.v.gripMul = this.cornerSkill;
    this.v.skill = Math.min(this.v.skill, this.maxSkill);
  }

  /** It got hit by `who` (closing at imp m/s): it may come back at them. */
  bumpedBy(who, imp) {
    if (!this.mind || who === this.v || imp < 2.5) return;
    // (the player, above all; another rival only for a proper shunt, now and then: a pack rubs)
    if (!who.isPlayer && (imp < RIVAL_SHUNT || this.grudge)) return;
    const k = this.cfg.payback * (0.4 + 0.6 * this.aggression) * (who.isPlayer ? 1 : RIVAL_SPITE);
    if (this.rnd() > k) return;
    this.grudge = { who, t: GRUDGE * (0.6 + 0.4 * k) };
    this.attackCool = Math.min(this.attackCool, 0.8 + this.rnd()); // (and soon)
    this.honk = true;
  }

  /** Was a hit on `who` this driver's doing on purpose (a side bump, a nudge)? */
  meant(who) {
    return !!((this.attack && this.attack.who === who) || (this.nudgeT > 0 && this.nudgeWho === who) || (this.cutT > 0 && this.cutWho === who));
  }

  /** The hit it went for has landed on `who`: true the first time (one shove a bump). */
  land(who) {
    const act = this.attack?.who === who ? this.attack : this.nudgeT > 0 && this.nudgeWho === who ? (this._nudge ||= {}) : this.cutT > 0 && this.cutWho === who ? (this._cut ||= {}) : null;
    if (!act || act.landed) return false;
    act.landed = true;
    if (act === this.attack) act.t = Math.min(act.t, 0.35); // (and it eases off soon after)
    return true;
  }

  /** On the last lap. */
  get finalLap() {
    return this.v.lapsDone >= this.laps - 1;
  }

  /**
   * What it goes for in the road, as sharp about it as the difficulty says
   * (RIVAL seek), and which by where it is against the player (_worth, the
   * user's rule): in front of the player, a canister, all its tank will take,
   * to get away on; behind, a weapon to hit the player with (with only its
   * guns), across the road from the can at a station if need be, and a can when
   * low on nitro and there's no weapon to have. A can may be over on the far
   * carriageway of a two-way road (further off: going over takes a while). One
   * driver to each, or the field all makes for the same one.
   * pickups / weapons: { items: [{ s, d, active, kind? }] }.
   */
  _seekPickup(dt, s, pickups, weapons = null) {
    this.seekT -= dt;
    this.lookT -= dt;
    if (this.seekT > 0) return;
    this.seekT = 0.3;
    const v = this.v;
    const goal = this.goal;
    const armed = !!v.arms && v.arms.weapon !== 'mg';
    // (gone, passed, or no use to it now: a weapon once it has one; and, when it has just gone by the
    // player or the player by it, whatever it was going for, if not the one to take now, while far
    // enough off to go for the other)
    const rethink = this.rethink;
    this.rethink = false;
    if (goal) {
      const off = this.track.deltaS(s, goal.s);
      const worth = this._worth(goal);
      if (!goal.active || off < 0 || (goal.kind && armed) || (off > RETHINK && (worth === 0 || (rethink && worth < 2)))) {
        if (goal.claim === this) goal.claim = null;
        this.goal = null;
      }
    }
    if (v.isPlayer) return;
    // what the player just left at a station (it took the other): everyone sees that one, at once
    const hot = (it) => it.hot > 0 && it.active;
    const anyHot = !!(pickups?.items.some(hot) || weapons?.items.some(hot));
    if (this.goal && (!anyHot || this.goal.hot > 0)) return;
    // (room in the tank: for one left, any; in front of the player, a can on its line full or not)
    const canNitro = !!pickups && (v.nitro < 0.95 || (v.denyCans && !!this._canAhead(s, pickups, this.plan.onFar, LINE_REACH)));
    // (in front of the player, or after it, all the nitro it can get; otherwise, when it's running low)
    const wantNitro = canNitro && (this.vsPlayer > 0 || this.hunting || v.nitro <= 0.8);
    const wantArms = !!weapons && !armed;
    if (!canNitro && !wantArms) return;
    const seek = this.cfg.seek;
    // (not every driver is always on the lookout, the harder the race the sharper they are: but
    // what its place in the race calls for, and what the player left, everyone has an eye out for)
    if (this.lookT <= 0) {
      this.looking = this.rnd() <= seek.look * (0.4 + 0.6 * this.aggression);
      this.lookT = this.looking ? 0 : 1.5;
    }
    const looking = this.looking;
    if (!looking && !anyHot && !this.vsPlayer && !this._canAhead(s, pickups, this.plan.onFar, LINE_REACH)) {
      this.seekT = this.lookT;
      return;
    }
    const tr = this.track;
    const L = this.data.lanes;
    const plan = this.plan;
    let best = this.goal;
    let bestCost = best ? this._pickupCost(best, s) : Infinity;
    for (const [list, arms] of [
      [canNitro && pickups.items, false],
      [wantArms && weapons.items, true],
    ]) {
      if (!list) continue;
      for (const it of list) {
        if (!it.active || (it.claim && it.claim !== this && it.claim.goal === it)) continue;
        const worth = this._worth(it);
        if (!worth) continue;
        const left = hot(it);
        // (a can right on its line it never drives past: the user saw one go round, 2026-12-06)
        const mine = !arms && this._onLine(it, s);
        if (!left && !mine && ((!looking && worth < 2) || (!arms && !wantNitro))) continue;
        const gap = tr.deltaS(s, it.s);
        const far = L.isFar(tr.indexAt(it.s), it.d);
        const over = far !== plan.onFar;
        // (over a median only for nitro, and only a driver who knows to)
        if (over && (arms || !seek.far)) continue;
        if (gap < (mine ? 4 : 8) || gap > (over ? 180 : mine ? Math.max(seek.reach, LINE_REACH) : seek.reach)) continue;
        // (over on the other side only with road left to get there, and not straight back again)
        if (over && (gap < 60 || plan.since < 6 || L.left(tr.indexAt(s)) < gap + 80)) continue;
        // (across the road: further for the one its place calls for, and for what the player left)
        const across = Math.max(left ? seek.grab : 0, worth > 1 ? seek.want : seek.side, mine ? LINE_ACROSS : 0);
        if (!over && Math.abs(it.d - v.proj.d) > across) continue;
        const cost = this._pickupCost(it, s);
        if (cost < bestCost) {
          bestCost = cost;
          best = it;
        }
      }
    }
    if (best && best !== this.goal) {
      if (this.goal?.claim === this) this.goal.claim = null;
      this.goal = best;
      best.claim = this;
    }
  }

  /**
   * Hurt (below REPAIR.seek of its health, the autopilot REPAIR.pilot), it goes for a
   * repair kit coming up on its side of the road, nearer than its seek reach and
   * within reach across, nobody else's. True while it has one in mind (then it goes
   * for nothing else). repairs: RepairPickups, or null.
   */
  _seekRepair(s, repairs) {
    const v = this.v;
    const goal = this.goal;
    if (goal?.repair) {
      const off = this.track.deltaS(s, goal.s);
      if (goal.active && off > 0 && repairs && v.hp < (v.hpMax || 100) - 0.5) return true;
      if (goal.claim === this) goal.claim = null;
      this.goal = null;
    }
    if (!repairs?.items.length || !v.arms || v.finished) return false;
    const want = v.isPlayer ? REPAIR.pilot : REPAIR.seek;
    if (v.hp >= (v.hpMax || 100) * want) return false;
    const tr = this.track;
    const L = this.data.lanes;
    const reach = v.isPlayer ? 160 : this.cfg.seek.reach * 1.5;
    const across = v.isPlayer ? 12 : this.cfg.seek.want + 3;
    let best = null;
    let bg = Infinity;
    for (const it of repairs.items) {
      if (!it.active || (it.claim && it.claim !== this && it.claim.goal === it)) continue;
      const gap = tr.deltaS(s, it.s);
      if (gap < 8 || gap > reach || gap >= bg) continue;
      if (L.isFar(tr.indexAt(it.s), it.d) !== this.plan.onFar) continue;
      if (Math.abs(it.d - v.proj.d) > across) continue;
      best = it;
      bg = gap;
    }
    if (!best) return false;
    if (this.goal?.claim === this) this.goal.claim = null;
    this.goal = best;
    best.claim = this;
    return true;
  }

  /**
   * With the player fallen well back (SLIPS): now and then a mistake, or a scrap with
   * the rival beside it. s: where it is round the lap; speed: m/s.
   */
  _slips(dt, s, speed, vehicles) {
    const S = SLIPS[this.difficulty] || SLIPS.normal;
    if (this.slip && (this.slip.t -= dt) <= 0) this.slip = null;
    const tr = this.track;
    const home = tr.progressAtLap(this.laps) - this.v.progress < HOME;
    if (!this.mind || this.calm || this.lesson || this.vsPlayer <= 0 || this.playerBack < S.from || home || speed < 15 || this.slip || this.attack) return;
    const rnd = this.rnd;
    if (rnd() < S.rate * dt) {
      // (a corner coming up: it brakes too late and runs wide; otherwise a lock-up or a wobble)
      const bend = speed * speed * Math.abs(tr.curv[tr.indexAt(s + 12 + speed * 0.6)]) > SHARP;
      const kind = bend ? 'wide' : rnd() < 0.5 ? 'lock' : 'wobble';
      this.slip = { kind, t: SLIP_T[kind] };
      if (kind === 'lock') this.v.lockSmoke = SLIP_T.lock;
      return;
    }
    if (!this.grudge && rnd() < S.fight * dt) {
      for (const o of vehicles) {
        if (o === this.v || o.isPlayer || o.police || !this._near(o)) continue;
        const gap = tr.deltaS(s, o.proj.s);
        if (Math.abs(gap) > 6 || Math.abs(o.proj.d - this.v.proj.d) > 4.5) continue;
        this.grudge = { who: o, t: GRUDGE };
        this.attackCool = Math.min(this.attackCool, 0.4);
        this.honk = true;
        break;
      }
    }
  }

  /** A can on its own carriageway just ahead, near enough its line that it would only have to hold it. */
  _onLine(it, s) {
    if (it.kind || !it.active || (it.claim && it.claim !== this && it.claim.goal === it)) return false;
    const gap = this.track.deltaS(s, it.s);
    if (gap < 4 || gap > LINE_REACH) return false;
    if (this.data.lanes.isFar(this.track.indexAt(it.s), it.d) !== this.plan.onFar) return false;
    return Math.abs(it.d - this.v.proj.d) <= LINE_ACROSS;
  }

  /** A can coming up on the side of the road it's on (onFar), within `reach` m, nobody else's: the first. */
  _canAhead(s, pickups, onFar, reach = SIDE_KEEP) {
    if (!pickups || (this.v.nitro >= 0.999 && !this.v.denyCans)) return null;
    const tr = this.track;
    const L = this.data.lanes;
    let best = null;
    let bg = Infinity;
    for (const it of pickups.items) {
      if (!it.active || (it.claim && it.claim !== this && it.claim.goal === it)) continue;
      const gap = tr.deltaS(s, it.s);
      if (gap < 4 || gap > reach || gap >= bg) continue;
      if (L.isFar(tr.indexAt(it.s), it.d) !== onFar) continue;
      best = it;
      bg = gap;
    }
    return best;
  }

  /**
   * The player has just left `it` (a can or a weapon it drove past, or the one beside
   * what it took at a station) and this rival, the nearest behind it, is the one to have
   * it (the user's rule, 2026-12-06: "whichever rival is just behind me should take the
   * nitro if I missed it, and fire me too"): it goes for it, whatever it was after,
   * however far across the road it lies on its carriageway.
   */
  takeLeft(it) {
    if (!this.mind || !it?.active) return false;
    if (this.goal?.claim === this && this.goal !== it) this.goal.claim = null;
    if (it.claim && it.claim !== this && it.claim.goal === it) it.claim.goal = null;
    this.goal = it;
    it.claim = this;
    this.seekT = 0.3;
    return true;
  }

  /** How much going for `it` costs (lower: better): how far on and across, far less for the one its place in the race calls for (_worth), one left by the player less again. */
  _pickupCost(it, s) {
    const tr = this.track;
    const over = this.data.lanes.isFar(tr.indexAt(it.s), it.d) !== this.plan.onFar;
    let cost = tr.deltaS(s, it.s) + Math.abs(it.d - this.v.proj.d) * (over ? 1.1 : 3);
    if (this._worth(it) > 1) cost *= FAVOUR;
    if (it.hot > 0) cost *= 0.3;
    return cost;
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
    c.drift = false;
  }

  /** Someone it has a score with, still in the race and on the road: whoever bumped it, or just passed it. */
  _foe() {
    if (this.grudge && (this.grudge.t <= 0 || !this._near(this.grudge.who))) this.grudge = null;
    if (this.chase && (this.chase.t <= 0 || !this._near(this.chase.who))) this.chase = null;
    return this.grudge?.who || this.chase?.who || null;
  }

  /** Someone it can race against: on the road, on its wheels, at its level, still going. */
  _near(o) {
    return !!o && o !== this.v && !o.absent && !o.crash && !o.sc && !o.finished && !o.frozen && !o.police && Math.abs(o.pos.y - this.v.pos.y) < 2;
  }

  /**
   * How it races the others, beyond its line and its lane (RIVAL, by the
   * difficulty, and its own character): it slides the sharp corners (and
   * round someone on a bend); leans on whoever is alongside, the player
   * above all, towards the wall; nudges whoever holds it up from behind;
   * cuts back across in front of whoever it just went past; covers the
   * line of whoever comes up to pass it; and goes after whoever bumped it
   * or got past it. More of all of it on the final lap, and a long-time
   * leader guards it harder. Returns where to steer (d), the speed not to
   * pass (follow), whether to slide (drift), and keen: nitro, if it has any.
   */
  _racecraft(dt, s, speed, vehicles, foe, d, follow) {
    const v = this.v;
    const tr = this.track;
    const cfg = this.cfg;
    const rnd = this.rnd;
    const fight = this.t > RACE_IN;
    const last = this.finalLap;
    const lastK = last ? 1.4 : 1;
    this.attackCool -= dt;
    this.driftCool -= dt;
    this.defendCool -= dt;
    this.nudgeT = Math.max(0, this.nudgeT - dt);
    this.cutT = Math.max(0, this.cutT - dt);
    if (this.grudge) this.grudge.t -= dt;
    if (this.chase) this.chase.t -= dt;
    const cool = () => cfg.cool[0] + rnd() * (cfg.cool[1] - cfg.cool[0]);
    const wallOf = (o, side) => (tr.wallL ? (side < 0 ? tr.wallL : tr.wallR)[o.proj.index] : tr.hwAt(o.proj.index)) - side * o.proj.d;

    // ---- the order of the field: who just got past it (go after them), who it just got past
    // (back across in front of them), how long it has led
    let place = 0;
    for (const o of vehicles) {
      if (o === v || o.police || o.absent) continue;
      const isAhead = o.progress > v.progress;
      if (isAhead) place++;
      const was = this.ahead.get(o);
      this.ahead.set(o, isAhead);
      if (was === undefined || was === isAhead || !fight || o.crash || v.crash) continue;
      const gap = o.progress - v.progress;
      if (isAhead && gap < 15 && !this.chase && this.t > this.reclaimAt && rnd() < cfg.reclaim * (0.5 + 0.5 * this.aggression) * (o.isPlayer ? 1 : RIVAL_SPITE)) {
        this.chase = { who: o, t: RECLAIM };
        this.reclaimAt = this.t + RECLAIM + RECLAIM_COOL;
      }
      else if (!isAhead && gap > -8 && (o.isPlayer || o === foe) && this._near(o) && rnd() < cfg.pass * this.aggression) {
        this.cutT = 1.3;
        this.cutWho = o;
        this._cut = null;
      }
    }
    this.leadT = place === 0 ? this.leadT + dt : 0;
    const leader = this.leadT > LEAD_DEFEND;
    this.boost = 1 + (this.chase ? 0.03 * cfg.reclaim : 0) + (last ? cfg.lastLap : 0) + (leader ? 0.01 * cfg.leader : 0) + (this.hunting ? cfg.hunt.pace * this._catchUp() : 0);
    let keen = !!this.chase || last;

    // ---- drift: a sharp corner coming up (or round someone, on a bend)
    let passing = false;
    for (const o of vehicles) {
      if (o === v || o.absent || o.police) continue;
      const gap = tr.deltaS(s, o.proj.s);
      const lat = Math.abs(o.proj.d - v.proj.d);
      if (gap > 2 && gap < 14 && lat > 1 && lat < 3.6 && speed > Math.max(0, o.speed) + 1) {
        passing = true;
        if (o.isPlayer || o === foe) keen = true;
        break;
      }
    }
    // (one go at it a corner: a good drifter slides most of them, a poor one now and then)
    const sharp = speed * speed * Math.abs(tr.curv[tr.indexAt(s + 6 + speed * 0.3)]);
    const bend = sharp > SHARP || (passing && sharp > SHARP * 0.5);
    if (this.driftT > 0) this.driftT -= dt;
    else if (bend && !this.inBend && this.driftCool <= 0 && speed > 14) {
      if (rnd() < Math.min(0.95, cfg.drift * this.driftSkill * (passing ? 1.6 : 1))) {
        this.driftT = 0.5 + 0.7 * this.driftSkill + 0.3 * rnd();
        this.driftCool = 1.2 + rnd();
      }
    }
    if (bend) this.inBend = true;
    else if (sharp < SHARP * 0.4) this.inBend = false;
    const out = (dd, ff) => ({ d: dd, follow: ff, drift: this.driftT > 0, keen });

    // ---- the player coming up to pass (RIVAL guard): it covers the player's line, and
    // once the player's alongside it swings into them, to knock them off towards the wall
    const G = cfg.guard;
    const P = this.player;
    if (G && fight && P?.isPlayer && this._near(P)) {
      const gap = tr.deltaS(s, P.proj.s); // (+ : the player in front of it)
      const lat = P.proj.d - v.proj.d;
      if (!this.guardOn) {
        if (gap < -2 && gap > -PASS_FROM && P.speed > speed + 1) {
          // (once a pass: whether it will cover the line, whether it will swing into them)
          this.guardOn = { swipe: rnd() < G.swipe * (0.5 + 0.5 * this.aggression) * lastK, swipeT: -1 };
          if (rnd() < G.block * (0.6 + 0.4 * this.defence) * lastK && !this.cutT) {
            this.defendT = 1.6 + rnd();
            this.defendCool = 2 + rnd() * 2;
            this.defendWho = P;
            this.defendK = 0.85;
          }
        }
      } else if (gap < -PASS_FROM - 6 || gap > 8) this.guardOn = null; // (it dropped back, or it's by)
      const g2 = this.guardOn;
      if (g2?.swipe && !this.attack && Math.abs(gap) < 3 && Math.abs(lat) > 1.1 && Math.abs(lat) < 4.2 && speed > 10) {
        if (g2.swipeT < 0) g2.swipeT = G.react[0] + rnd() * (G.react[1] - G.react[0]);
        else if ((g2.swipeT -= dt) <= 0) {
          this.attack = { who: P, t: 0.9 + 0.5 * rnd(), side: Math.sign(lat) };
          this.attackCool = cool();
          g2.swipe = false;
          if (rnd() < 0.6) this.honk = true;
        }
      }
    } else this.guardOn = null;

    // ---- a side bump going on: into them, matching their speed
    const A = this.attack;
    if (A) {
      A.t -= dt;
      const gap = tr.deltaS(s, A.who.proj.s);
      const lat = A.who.proj.d - v.proj.d;
      if (A.t <= 0 || !this._near(A.who) || Math.abs(gap) > 4 || Math.abs(lat) > 4.6 || Math.sign(lat) !== A.side) this.attack = null;
      else {
        const into = A.who.proj.d - A.side * (v.halfW + A.who.halfW - 0.75);
        const o = out(into, Math.min(follow, Math.max(0, A.who.speed) + THREE.MathUtils.clamp(gap * 1.6, -3, 3)));
        o.look = 5 + speed * 0.14; // (a sharp turn in: a lean, not a lane change)
        return o;
      }
    }
    // … or one to start: on the player, or on someone it has a score with, alongside
    if (fight && this.attackCool <= 0 && speed > 12) {
      for (const o of foe && !foe.isPlayer ? [foe, ...vehicles] : vehicles) {
        if (!this._near(o) || (!o.isPlayer && o !== foe) || o.speed < 8) continue;
        const gap = tr.deltaS(s, o.proj.s);
        const lat = o.proj.d - v.proj.d;
        if (Math.abs(gap) > 2.6 || Math.abs(lat) < 1.1 || Math.abs(lat) > 4.2) continue;
        const side = Math.sign(lat);
        const wall = wallOf(o, side) < 3.5 ? 1.8 : 1; // (more tempting with the wall right there)
        // (after the player, RIVAL hunt: more of it)
        const ram = o.isPlayer && this.hunting ? cfg.hunt.ram : 1;
        const rate = cfg.push * (0.4 + this.aggression) * (o === foe ? 1 + 2 * cfg.payback : 1) * lastK * wall * ram;
        if (rnd() < rate * dt) {
          this.attack = { who: o, t: 0.9 + 0.5 * rnd(), side };
          this.attackCool = cool();
          if (rnd() < 0.5) this.honk = true;
        }
        break;
      }
    }
    // ---- (a Play Online bot with the stomach for it) a run at the player's back, flat out
    // and on the nitro, hard enough to flip them (Crashes.checkBotHits): lined up behind them
    // at speed, now and then (persona charge), never in the first seconds of the race
    if (this.ramT > 0) {
      const o = this.ramWho;
      const gap = this._near(o) ? tr.deltaS(s, o.proj.s) : -1;
      this.ramT -= dt;
      if (this.ramT > 0 && gap > 0.4 && gap < 45) {
        if (v.nitro > 0.1) this.nitroTimer = Math.max(this.nitroTimer, 0.3);
        return out(o.proj.d, Math.max(0, o.speed) + 16);
      }
      this.ramT = 0;
    }
    if (this.charge > 0) this.chargeCool -= dt;
    const prey = this.player;
    if (fight && this.charge > 0 && this.chargeCool <= 0 && !this.calm && prey?.isPlayer && this._near(prey) && prey.speed > 15 && speed > 15) {
      const gap = tr.deltaS(s, prey.proj.s);
      if (gap > 5 && gap < 30 && Math.abs(prey.proj.d - v.proj.d) < 2.2 && rnd() < this.charge * lastK * dt * 10) {
        this.ramT = 3.5;
        this.ramWho = prey;
        this.chargeCool = 20 + rnd() * 25;
        if (rnd() < 0.4) this.honk = true;
      }
    }
    // ---- held up from right behind: a nudge
    if (this.nudgeT > 0) {
      const o = this.nudgeWho;
      const gap = this._near(o) ? tr.deltaS(s, o.proj.s) : -1;
      if (gap > 0.5 && gap < 9) return out(o.proj.d, Math.max(0, o.speed) + 2 + 1.5 * cfg.bump);
      this.nudgeT = 0;
    }
    if (fight && this.attackCool <= 0 && follow < Infinity) {
      for (const o of foe && !foe.isPlayer ? [foe, ...vehicles] : vehicles) {
        if (!this._near(o) || (!o.isPlayer && o !== foe) || o.speed < 8) continue;
        const gap = tr.deltaS(s, o.proj.s);
        if (gap < 1.5 || gap > 7 || Math.abs(o.proj.d - v.proj.d) > v.halfW + o.halfW + 0.3) continue;
        if (rnd() < cfg.bump * this.aggression * (o === foe ? 2 : 1) * (o.isPlayer && this.hunting ? cfg.hunt.ram : 1) * lastK * dt) {
          this.nudgeT = 0.6 + 0.4 * rnd();
          this.nudgeWho = o;
          this._nudge = null;
          this.attackCool = cool();
        }
        break;
      }
    }
    // ---- just got past them: back across in front (not so close it takes its own tail off)
    if (this.cutT > 0) {
      const o = this.cutWho;
      const gap = this._near(o) ? tr.deltaS(s, o.proj.s) : 0;
      if (gap < -3.5 && gap > -16) d = THREE.MathUtils.lerp(d, o.proj.d, 0.8);
      else if (gap > -1 || gap < -16) this.cutT = 0;
    }
    // ---- someone coming up to pass: cover their line, once, then let them try
    if (this.defendT > 0) {
      this.defendT -= dt;
      const o = this.defendWho;
      const gap = this._near(o) ? tr.deltaS(s, o.proj.s) : 0;
      if (gap < -2.5 && gap > -18) d = THREE.MathUtils.lerp(d, o.proj.d, this.defendK);
      else this.defendT = 0;
    } else if (fight && this.defendCool <= 0 && !this.cutT) {
      for (const o of foe && !foe.isPlayer ? [foe, ...vehicles] : vehicles) {
        if (!this._near(o) || (!o.isPlayer && o !== foe)) continue;
        const gap = tr.deltaS(s, o.proj.s);
        if (gap > -2.5 || gap < -16 || o.speed < speed + 0.5) continue;
        const k = cfg.defend * (0.3 + 0.7 * this.defence) * (leader ? 1 + cfg.leader : 1) * lastK;
        if (rnd() < k * dt * 1.5) {
          this.defendT = 1.4 + rnd();
          this.defendCool = 3 + rnd() * 3;
          this.defendWho = o;
          this.defendK = THREE.MathUtils.clamp(0.25 + 0.55 * k, 0.25, 0.85);
        }
        break;
      }
    }
    return out(d, follow);
  }

  /**
   * A weapon lying on its line that it doesn't want: driving through one takes it
   * (WeaponPickups.update), so a rival that would rather keep its own (armed with
   * another kind: the same kind is more rounds, welcome) or has no use for it where
   * it is in the race (_worth 0: a gun in front of the player, grenades behind) goes
   * round it, its line SHUN m clear of the weapon's middle by 18 m short of it, on
   * whichever side leaves road (c0, chw: its carriageway). Returns the line, d.
   */
  _shun(s, dTarget, weapons, c0, chw) {
    const v = this.v;
    if (!weapons || v.isPlayer) return dTarget;
    const tr = this.track;
    const own = v.arms && v.arms.weapon !== 'mg' ? v.arms.weapon : null;
    const way = tr.wayAt(s);
    const lo = c0 - chw + 1.3;
    const hi = c0 + chw - 1.3;
    for (const it of weapons.items) {
      if (!it.active || it === this.goal) continue;
      const gap = tr.deltaS(s, it.s);
      if (gap < -1.5 || gap > SHUN_LOOK || tr.wayAt(it.s) !== way) continue;
      if (own ? it.kind === own : this._worth(it) > 0) continue;
      if (Math.abs(dTarget - it.d) >= SHUN) continue;
      // (past it on the side it's already on, unless there's no road there)
      const goLeft = dTarget <= it.d ? it.d - SHUN >= lo || it.d + SHUN > hi : it.d + SHUN > hi && it.d - SHUN >= lo;
      const d = goLeft ? it.d - SHUN : it.d + SHUN;
      dTarget += (d - dTarget) * (1 - THREE.MathUtils.smoothstep(gap, 18, SHUN_LOOK));
    }
    return dTarget;
  }

  /** pickups: the nitro canisters (NitroPickups); weapons: the weapons in the road (WeaponPickups). */
  /** Over the line (a track with a finish grid): on at a crawl to its place on the grid, then stopped there, square, hazards on. */
  _park(v, c, spot) {
    const tr = this.track;
    c.nitro = false;
    c.drift = false;
    // (how far it still has to go: the spot's distance past the line less its own since it)
    const left = spot.ahead - (v.progress - tr.progressAtLap(this.laps));
    const speed = v.speed;
    const i = v.proj.index;
    // (its heading against the road's: + is turned to the left of it)
    let yaw = v.heading - Math.atan2(tr.tx[i], tr.tz[i]);
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    // (on its spot, or past it: stopped there and held, the handbrake on. Not
    // brake = 1 once still: at a standstill the brake is reverse, and it rocked
    // back and forth over its spot at 0-1 km/h. Shoved well off it, it drives back.)
    if (v.hold && Math.abs(left) > 4) v.hold = false;
    if (v.hold || left < 0.35) {
      c.throttle = speed < -0.5 ? 0.5 : 0; // (rolling back: the throttle brakes it)
      c.brake = speed > 0.5 ? 1 : 0;
      c.steer = 0;
      if (Math.abs(speed) < 0.5) {
        v.hold = true;
        v.hazard = true;
      }
      return;
    }
    // (a speed it can stop from in what's left: 3.5 m/s² of braking, no more than 13 m/s)
    const want = Math.min(13, Math.sqrt(2 * 3.5 * left));
    c.throttle = speed < want - 0.6 ? Math.min(1, (want - speed) * 0.25 + 0.2) : 0;
    c.brake = speed > want + 0.4 ? Math.min(1, (speed - want) * 0.3 + 0.15) : 0;
    c.steer = THREE.MathUtils.clamp((spot.d - v.proj.d) * 0.22 + yaw * 0.9, -0.5, 0.5);
  }

  /**
   * Where it goes across the road (`d`), kept off the side of anyone level with it (SIDE_ROOM):
   * on its own side of each, `gap` m of road between them. `leaning`: the one it means to touch.
   */
  _sideRoom(s, d, vehicles, leaning) {
    const v = this.v;
    const tr = this.track;
    for (const o of vehicles) {
      if (o === v || o === leaning || o.absent || o.crash || !o.proj || Math.abs(o.pos.y - v.pos.y) > 2) continue;
      if (Math.abs(tr.deltaS(s, o.proj.s)) > SIDE_ROOM.len) continue;
      const lat = o.proj.d - v.proj.d;
      const room = v.halfW + o.halfW + SIDE_ROOM.gap;
      if (Math.abs(lat) > room + SIDE_ROOM.look) continue;
      d = lat > 0 ? Math.min(d, o.proj.d - room) : Math.max(d, o.proj.d + room);
    }
    return d;
  }

  /**
   * Playing along with a lesson (race/Lessons.js, this.lesson): { d, cap, nitro }:
   * where across the road (null: wherever it was going), its top speed, and
   * whether it's on its nitro.
   *  - ram: a few lengths and more in front of the player, slowed to a bit over
   *    half its speed and holding its lane (edging toward the player's), never
   *    out of the way: there to be rammed;
   *  - shoot: LESSON.shoot.ahead m in front, at the player's pace, drifting onto
   *    its line, steady: in its sights;
   *  - tail: up behind the player on its line, as far back as a mine needs to
   *    arm before it gets there (a grenade's: close).
   * One that's on the wrong side of the player for it gets there first: past it
   * on the other side of the road on its nitro (and back past again if the
   * player gets by it), or off the gas and aside to let it by. Before its talk
   * (lesson.stage) a ram or shoot rival is held LESSON[kind].hold m in front, on
   * the player's line, for the talk to point at.
   */
  _lessonPlan(dt, s, player) {
    const L = this.lesson;
    const v = this.v;
    const ps = Math.max(0, player.speed);
    const gap = v.progress - player.progress; // (+: in front of the player)
    const aside = () => player.proj.d + (player.proj.d > v.proj.d ? -1 : 1) * 3.4;
    if (L.kind === 'tail') {
      const want = player.arms?.weapon === 'mine' ? 4 + 0.75 * ps : 11;
      const back = -gap;
      if (back < 3) return { d: aside(), cap: Math.max(6, ps * 0.7), nitro: false };
      // (on its nitro till it's near: getting into place for its talk, till ~24 m back, the player
      // flat out; and off it early by how fast it's closing, so it settles in rather than rams it)
      const far = back > (L.stage ? 24 : want + 40) + Math.max(0, (v.speed ?? ps) - ps) * 0.9;
      // (closing in: no faster than the player and a little, so it settles there rather than rams it)
      return { d: back < want + 30 ? player.proj.d : null, cap: far ? Infinity : Math.max(4, ps + (back - want) * 0.8), nitro: far };
    }
    // (the player past it, a near miss: back past the player on its nitro, and in front again)
    if (gap < -2) return { d: Math.abs(player.proj.d - v.proj.d) < 3 ? aside() : null, cap: Infinity, nitro: true };
    // (ram: onto the player's line, quicker as it comes up behind, so it connects)
    const ram = L.kind === 'ram' && !L.stage;
    L.d += (player.proj.d - L.d) * Math.min(1, dt * (!ram ? 0.5 : gap < 40 ? 0.9 : 0.2));
    if (ram) return { d: L.d, cap: THREE.MathUtils.clamp(ps * 0.55, 12, 26), nitro: false };
    // (held a few lengths in front, getting into place for its talk or to be shot at: further
    // in front than that, slower, for the player to close; nearer, a little quicker)
    const hold = L.stage ? LESSON[L.kind].hold : LESSON.shoot.ahead;
    // (getting into place, well short of it, the player on its tail: away on its nitro, or the
    // talk waits on it the whole STAGE_WAIT, a rival unable to pull away from a player flat out)
    if (L.stage && gap < hold - 8) return { d: L.d, cap: Infinity, nitro: true };
    return { d: L.d, cap: Math.max(8, ps - (gap - hold) * 0.5), nitro: false };
  }

  update(dt, vehicles, player, onHorn, pickups = null, weapons = null, repairs = null) {
    const v = this.v;
    const tr = this.track;
    const data = this.data;
    const c = v.controls;
    if (v.frozen || v.crash) {
      c.throttle = 0;
      c.brake = 0;
      c.steer = 0;
      c.nitro = false;
      c.drift = false;
      this.stuckTime = 0;
      this.nitroTimer = 0;
      this.burning = false;
      this.backUp = 0;
      this.driftT = 0;
      this.attack = null;
      return;
    }
    if (this.mind) this.t += dt;
    this.player = player;
    if (v.sc) return this._followLane(v.sc, c); // (the player's auto, finished in a shortcut)
    // a sprint's run-out: past the finish line each auto drives on to its own
    // place on the finish grid (Track.parkSpot, by the order they finished in)
    // and parks there, lined up as they started; the lap a sprint needs closes
    // underground beyond it, never driven
    if (tr.finishGrid && v.finished && v.parkSlot !== undefined) return this._park(v, c, tr.parkSpot(v.parkSlot, this.laps));
    if (tr.sprint && v.progress > tr.raceLength + 60) {
      c.throttle = 0;
      c.nitro = false;
      c.drift = false;
      c.brake = Math.max(0, v.speed) > 0.5 ? 0.85 : 0;
      c.steer = THREE.MathUtils.clamp(-v.proj.d * 0.15, -0.4, 0.4);
      return;
    }
    const s = v.proj.s;
    const speed = Math.max(0, v.speed);
    // nosed up against something: back off a little, wheels turned to swing the nose out
    if (this.backUp > 0) {
      this.backUp -= dt;
      c.throttle = 0;
      c.brake = 1;
      c.steer = -this.goSide;
      c.nitro = false;
      c.drift = false;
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
      // (never off the side with a can coming up on it for the other: the user saw one do that, 2026-12-06)
      if (run >= 0 && this.mind && this._canAhead(s, pickups, plan.onFar)) plan.wantFar = plan.onFar;
    }
    if (this.mind) this._placeVs(player); // (in front of the player, or behind it: what it goes for, and its nitro)
    v.denyCans = this.mind && this.vsPlayer > 0 && !v.boss; // (in front: every can on its line, full tank or not, Pickups)
    this._slips(dt, s, speed, vehicles); // (the player well back: a mistake now and then, SLIPS)
    // (hurt, a repair kit first: _seekRepair; while it's after one, nothing else)
    // (playing along with a lesson, race/Lessons.js: nothing on its mind but that)
    // (Dr. D goes for nothing on the road: his line is the chase's, race/Boss.js)
    if (!this.lesson && !this.v.boss && !this._seekRepair(s, repairs)) this._seekPickup(dt, s, pickups, weapons);
    const goal = this.lesson ? null : this.goal;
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
    // lined up on the canister (or weapon) it's going for, once on the right side of the road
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
    const mind = this.mind && !this.calm && !this.lesson;
    const foe = mind ? this._foe() : null;
    const leaning = mind ? this.attack?.who || (this.nudgeT > 0 ? this.nudgeWho : null) || (this.ramT > 0 ? this.ramWho : null) : null; // (it means to touch them)
    for (const o of vehicles) {
      const wreck = !!o.crash;
      if (o === v || o === leaning || o.absent || (threading && o.parked) || Math.abs(o.pos.y - v.pos.y) > (wreck ? 3 : 2)) continue;
      const gap = tr.deltaS(s, o.proj.s);
      if (gap <= (wreck ? -2.5 : 0) || gap > (wreck ? 32 : 18)) continue;
      const lat = o.proj.d - v.proj.d;
      if (Math.abs(lat) < (wreck ? 3.4 : 2.3)) {
        // pick the side with more room
        const oc = o.proj.d - c0;
        const goLeft = oc > 0.5 ? true : oc < -0.5 ? false : plan.lane < data.lanes.count / 2;
        // (past the player, or someone it has a score with, an aggressive driver goes by tight)
        const tight = mind && !wreck && (o.isPlayer || o === foe) ? 0.9 * this.cfg.pass * this.aggression : 0;
        // (in its slipstream, it stays tucked in till it's close, then pulls out and slingshots by)
        const tucked = !wreck && (v.draft || 0) > 0.3 && gap > 8;
        if (!plan.cross && !tucked) dTarget = o.proj.d + (goLeft ? -1 : 1) * (wreck ? 3.8 : 3.1 - tight);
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
    // ---- a road raced both ways (a shuttle, the Atal Tunnel): someone coming
    // the other way, up ahead on the same road, is met keeping left (as they
    // do), and slowed for if it's square in the way
    let keepLeft = Infinity;
    if (tr.shuttle && !plan.cross) {
      const i = v.proj.index;
      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      const rx = -tr.tz[i];
      const rz = tr.tx[i];
      const way = tr.wayAt(s);
      for (const o of vehicles) {
        if (o === v || o.absent || tr.wayAt(o.proj.s) === way || Math.abs(o.pos.y - v.pos.y) > 3) continue;
        const ex = o.pos.x - v.pos.x;
        const ez = o.pos.z - v.pos.z;
        const ahead = ex * fx + ez * fz;
        const close = speed + Math.max(0, o.speed);
        if (ahead < -2 || ahead > 18 + close * 2.2) continue;
        // (where it is across this road, its d)
        const od = v.proj.d + ex * rx + ez * rz;
        if (Math.abs(od) > tr.hwAt(i) + 3) continue;
        keepLeft = Math.min(keepLeft, od - 2.4, -1.8);
        if (ahead < 6 + close * 0.9 && Math.abs(od - v.proj.d) < v.halfW + o.halfW + 0.4) followSpeed = Math.min(followSpeed, Math.max(4, speed * 0.5));
      }
    }
    if (threading) {
      dTarget = block.d;
      followSpeed = Math.min(followSpeed, 15 + Math.max(0, toBlock) * 0.35);
    }
    // ---- racecraft: drifting, leaning on people, defending, settling scores
    let craft = null;
    if (mind && !plan.cross && !threading) {
      craft = this._racecraft(dt, s, speed, vehicles, foe, dTarget, followSpeed);
      dTarget = craft.d;
      followSpeed = craft.follow;
    } else this.driftT = 0;
    // (a weapon on its line it doesn't want: round it, or it would be its, _shun)
    if (!plan.cross && !threading) dTarget = this._shun(s, dTarget, weapons, c0, chw);
    // after the player (RIVAL hunt): over onto its line, to get it in its sights (and close
    // up, a nudge or a side bump is racecraft's)
    if (mind && this.hunting && !plan.cross && !threading && !this.attack && !(this.nudgeT > 0) && player.proj) {
      const gap = tr.deltaS(s, player.proj.s);
      if (gap > AIM_NEAR && gap < AIM_FAR && tr.wayAt(player.proj.s) === tr.wayAt(s) && data.lanes.isFar(player.proj.index, player.proj.d) === plan.onFar) {
        const k = this.cfg.hunt.aim * THREE.MathUtils.smoothstep(gap, AIM_NEAR, AIM_NEAR + 6) * (1 - THREE.MathUtils.smoothstep(gap, AIM_FAR - 15, AIM_FAR));
        dTarget = THREE.MathUtils.lerp(dTarget, player.proj.d, k);
      }
    }
    // under fire from behind: side to side across its line, each swing its own pace
    let weaving = false;
    if (this.fireT > 0) {
      this.fireT -= dt;
      this.fireSeen += dt;
      if (mind && !plan.cross && !threading && this.fireSeen > this.weaveReact && speed > 6) {
        const W = this.cfg.weave;
        const was = Math.sin(this.weaveP);
        this.weaveP += dt * W.rate * this.weaveRate * Math.PI * 2;
        if (Math.sign(Math.sin(this.weaveP)) !== Math.sign(was)) this.weaveRate = 0.75 + this.rnd() * 0.5;
        // (eased in, so it doesn't jerk off its line the instant it notices)
        dTarget += Math.sin(this.weaveP) * W.amp * Math.min(1, (this.fireSeen - this.weaveReact) * 2.5);
        weaving = true;
      }
    }
    dTarget = Math.min(dTarget, keepLeft); // (whatever it's up to, it meets the other way keeping left)
    if (this.honk) {
      this.honk = false;
      onHorn?.(v);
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
    // the player over the line, sliding to a stop (FinishCine) or stopped: seen from well
    // back and gone round wide, whatever else it meant to do (the user, 9 Dec 2026: "at end,
    // all autos should dodge him and move away", rather than plough into it and stay there)
    const done = player && player !== v && player.finished && !player.absent && player.proj ? player : null;
    if (done && !plan.cross && Math.abs(done.pos.y - v.pos.y) < 2.5) {
      const gap = tr.deltaS(s, done.proj.s);
      if (gap > -3 && gap < Math.max(40, speed * 1.8)) {
        const room = v.halfW + done.halfW + FINISH_GAP;
        // (sliding over to the kerb it stops by: the whole way it goes is kept clear of, so
        // round the other side of the road from that kerb, whatever side it's on now)
        const to = done.scripted && Number.isFinite(done.finishStopD) ? done.finishStopD : done.proj.d;
        const lo = Math.min(done.proj.d, to);
        const hi = Math.max(done.proj.d, to);
        if (dTarget > lo - room && dTarget < hi + room) {
          const oc = to - c0;
          const goLeft = oc > 0.3 ? true : oc < -0.3 ? false : dTarget <= done.proj.d;
          dTarget = goLeft ? lo - room : hi + room;
        }
        // (on a line into it now, and closing: off the throttle till it's round)
        if (gap > 0 && gap < 22 && Math.abs(v.proj.d - done.proj.d) < room - 0.4) followSpeed = Math.min(followSpeed, Math.max(0, done.speed) + 5 + gap * 0.8);
        // (no way by, the road too narrow: slow right down rather than hit it)
        const by = Math.abs(THREE.MathUtils.clamp(dTarget, c0 - chw + 1.3, c0 + chw - 1.3) - done.proj.d);
        if (by < v.halfW + done.halfW + 0.3 && gap < 25) followSpeed = Math.min(followSpeed, 2 + Math.max(0, gap - 4) * 0.8);
      }
    }
    // never into the side of someone alongside (bar the one it means to bump: racecraft's)
    if (!plan.cross && !threading) dTarget = this._sideRoom(s, dTarget, vehicles, leaning);
    // playing along with a lesson: where it goes across the road for it, how fast, its nitro
    const les = this.lesson && player?.proj ? this._lessonPlan(dt, s, player) : null;
    if (les && les.d != null && !plan.cross && !threading) dTarget = les.d;
    // on its carriageway (midway across a median: wherever the planned way goes),
    // and clear of the barriers easing it back where the far side ends
    if (!plan.cross) dTarget = THREE.MathUtils.clamp(dTarget, c0 - chw + 1.3, c0 + chw - 1.3);
    if (threading) dTarget = block.d;
    if (tr.wallR) dTarget = Math.min(dTarget, tr.wallR[iAhead] - v.halfW - 0.6);
    // (Dr. D: round what his Sky Fall brings down on the road, race/Boss.js clearLine; within
    // the same bounds, the wall on the right too)
    const clear = v.boss && !plan.cross ? v.boss.clearLine(s, speed, dTarget, c0 - chw + 1.3, Math.min(c0 + chw - 1.3, tr.wallR ? tr.wallR[iAhead] - v.halfW - 0.6 : Infinity)) : null;
    if (clear) {
      dTarget = clear.d;
      followSpeed = Math.min(followSpeed, clear.slow);
      look = Math.min(look, clear.look);
    }
    if (craft?.look) look = Math.min(look, craft.look);
    // (weaving: steered at a nearer point, so the swing shows on the road, not smoothed away)
    if (weaving) look = Math.min(look, 6 + speed * 0.2);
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

    // ---- rubber band (RUBBER): the pack kept together round the player, nothing up close
    this.rubber = 0;
    if (player) {
      const R = RUBBER[this.difficulty] || RUBBER.normal;
      const gap = player.progress - v.progress; // + if AI behind the player
      const k = THREE.MathUtils.smoothstep(Math.abs(gap), R.near, R.far);
      const adj = gap > 0 ? R.up * k * this._catchUp() : -R.down * k;
      this.rubber = adj;
      v.skill = Math.min(this.maxSkill, THREE.MathUtils.lerp(v.skill, this.baseSkill * (1 + adj) * (mind ? this.boost : 1), dt * 0.5));
      if (mind) {
        // (its grip with it, a share, or the help would all be on the straights; a Play Online
        // bot never past a person's)
        this.rubberGrip = adj * R.grip;
        v.gripMul = Math.min(Number.isFinite(this.maxSkill) ? 1 : Infinity, this.cornerSkill * (1 + this.rubberGrip));
        // (far behind: a little nitro now and then, to catch up with)
        if (gap > R.far && v.nitro < 1) v.nitro = Math.min(1, v.nitro + R.nitro * dt);
      }
    }
    // ---- never quicker than the player's own auto off nitro (a player's email, 15 Dec 2026: a
    // fully tuned Raja Red couldn't catch a rival in the first auto, nor get past one; the user
    // agreed): the rubber band, a hunt and a slipstream all stop at the player's top speed
    // (Vehicle topCap), so a rival makes up ground in the corners, on its line and on nitro. Not
    // Dr. D's: a touch quicker than the player on purpose, on a leash (Boss.js)
    v.topCap = this.mind && player && player !== v && !v.boss ? PHYS.topSpeed * (player.stats?.topSpeed ?? 1) : 0;

    // ---- speed control from the profile
    // corner speeds scale with the square root of available grip (wet roads; the rubber band's)
    let target = data.speed[tr.indexAt(s + 4)] * this.cornerSkill * Math.sqrt(PHYS.surfaceGrip * (mind ? 1 + (this.rubberGrip || 0) : 1));
    // (sliding it, a good drifter carries more speed through the corner than its grip would; a poor one less)
    if (craft?.drift) target *= 1 + this.cfg.driftGain * (this.driftSkill - 0.3) / 0.7;
    if (mind) target *= Math.sqrt(this.boost);
    if (plan.cross) target = Math.min(target, CROSS_SPEED);
    // (the far carriageway is on the bend's inside or outside: tighter or wider than the race road)
    if (plan.onFar) target *= Math.sqrt(THREE.MathUtils.clamp(1 + tr.curv[iAhead] * v.proj.d, 0.45, 1.5));
    // (a mistake: into the corner too fast, braking late, SLIPS)
    if (this.slip?.kind === 'wide') target *= 1.2;
    // (what the road would let it do here, the next corner's braking and all, and nobody in the way)
    const roadSpeed = Math.min(target, followSpeed, les ? les.cap : Infinity);
    // (on nitro, as fast as nitro takes anyone: the player's own; off it, never past the player's top speed)
    const top = PHYS.topSpeed * v.stats.topSpeed * v.skill * (v.nitroActive ? PHYS.nitroTop / PHYS.topSpeed : 1) * (1 + DRAFT.top * (v.draft || 0));
    target = Math.min(target, followSpeed, les ? les.cap : Infinity, !v.nitroActive && v.topCap > 0 ? Math.min(top, v.topCap) : top);
    c.throttle = speed < target - 0.3 ? 1 : 0;
    // (brakes for a corner or someone in the way, never just for going faster than it could
    // itself: off the nitro, the extra speed bleeds away on its own, as anyone's does)
    c.brake = speed > roadSpeed + 1.2 ? THREE.MathUtils.clamp((speed - roadSpeed) / 6, 0.25, 1) : 0;
    c.drift = !!craft?.drift;

    // ---- nitro: in front of the player with it coming up behind, to get away (the user's
    // rule), as soon as it sees them (RIVAL flee) and has the road to use it on; otherwise
    // on the long straights, holding some back for that while it's in front (it spends it
    // all near the finish). Never while braking, nor over a median, which it takes steady.
    this.nitroTimer -= dt;
    this.fleeCool -= dt;
    const F = this.cfg.flee;
    const home = tr.progressAtLap(this.laps) - v.progress < HOME;
    const chased = mind && this.vsPlayer > 0 && this.playerBack < F.near + (this.fleeing ? FLEE_CLEAR : 0) && !player.crash && !player.wrecked;
    if (!chased) {
      this.chasedT = 0;
      this.fleeing = false;
    } else {
      // (it sees them coming: a moment to react, quicker for a hot head)
      if (this.chasedT === 0) this.fleeReact = (F.react[0] + this.rnd() * (F.react[1] - F.react[0])) * (1.3 - 0.6 * this.aggression);
      this.chasedT += dt;
    }
    // (speed for the road to give: on until the braking for the next corner, on again out of it)
    const road = chased && speed > 12 && !plan.cross && !c.brake && roadSpeed - speed > (this.fleeing ? 1 : 4);
    if (this.fleeing && (!road || v.nitro <= 0.005)) {
      this.fleeing = false;
      this.fleeCool = 0.5; // (a corner, or someone in the way: on again after it)
    } else if (!this.fleeing && road && v.nitro > 0.05 && this.chasedT >= this.fleeReact && this.fleeCool <= 0) this.fleeing = true;
    const keep = mind && this.vsPlayer > 0 && !home ? F.keep : 0;
    // (after the player, RIVAL hunt: once it has seen it's behind, on the nitro wherever the road
    // lets it, all of it (the user's rule, 2026-12-06), a can it just picked up straight away)
    const H = this.cfg.hunt;
    const hunt = mind && this.hunting;
    if (!hunt) this.huntT = 0;
    else {
      if (this.huntT === 0) this.huntReact = (H.react[0] + this.rnd() * (H.react[1] - H.react[0])) * (1.3 - 0.6 * this.aggression);
      this.huntT += dt;
    }
    // (a run, once begun, burns the whole tank, as a person holds the button down (the user,
    // 2026-12-05: rivals let go after a little of it): off only while it brakes for a corner,
    // crosses a median or is held up behind someone, and straight back on after)
    if (this.burning && v.nitro <= 0.005) this.burning = false;
    // (room to use it: on again only well clear of the corner, kept on while there's still some)
    const room = speed > 8 && !plan.cross && !c.brake && roadSpeed - speed > (v.nitroActive ? 1 : 4);
    if (this.fleeing) c.nitro = this.burning = true;
    else if (this.burning) c.nitro = room;
    else if (hunt && this.huntT >= this.huntReact && room && speed > 12 && v.nitro > 0.05) c.nitro = this.burning = true;
    else if (this.nitroTimer > 0 && !plan.cross && !c.brake && v.nitro > keep) c.nitro = this.burning = true;
    else {
      c.nitro = false;
      // (a nitro fiend: on it at the first stretch fast enough, with whatever it has)
      const happy = this.nitroHappy;
      if (v.nitro > (happy ? 0.12 : 0.3 + keep) && speed > 20 && !plan.cross) {
        const fast = happy ? 30 : 38;
        const straight = data.speed[tr.indexAt(s + 60)] > fast && data.speed[tr.indexAt(s + 120)] > fast - 2;
        // (keener after whoever just passed it, going by someone, or on the final lap)
        const keen = (craft?.keen ? 2.5 : 1) * (happy ? 3 : 1);
        if (straight && this.rnd() < dt * (0.4 + this.aggression) * keen) this.nitroTimer = 1.2 + this.rnd() * 1.8;
      }
    }

    // (a lesson's: on only to catch up, the tank topped up for it; else off)
    if (les) {
      c.nitro = this.burning = !!les.nitro && speed > 8 && !plan.cross && !c.brake;
      if (c.nitro && v.nitro < 0.25) v.nitro = 0.6;
    }

    // ---- a mistake (SLIPS): the wheels locked, or a lift and a wobble
    if (this.slip?.kind === 'lock') {
      c.throttle = 0;
      c.brake = 1;
      c.nitro = false;
    } else if (this.slip?.kind === 'wobble') {
      c.throttle = Math.min(c.throttle, 0.3);
      c.nitro = false;
      c.steer = THREE.MathUtils.clamp(c.steer + Math.sin(this.t * 7) * 0.4, -1, 1);
    }

    // ---- a noob's moments (Play Online): off the throttle for no reason, a wobble at the wheel
    if (this.mistakes && mind) {
      if (this.oops > 0) {
        this.oops -= dt;
        c.throttle = Math.min(c.throttle, 0.25);
        c.nitro = false;
        c.steer = THREE.MathUtils.clamp(c.steer + Math.sin(this.t * 6.5) * 0.35, -1, 1);
      } else if (this.rnd() < dt * 0.05) this.oops = 0.5 + this.rnd() * 1.1;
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
    // (a Play Online bot boxed in by the police after it stays boxed in: no rescue out of an arrest)
    if ((this.stuckTime > 2.5 && !v.policeHeld) || v.wrongWay > 1.5) {
      // (jammed at a police roadblock: out the far side of it, the race goes on)
      if (threading) v.rescue(toBlock + 7, block.d);
      else v.rescue();
      this.stuckTime = 0;
      v.wrongWay = 0;
    }
  }
}
