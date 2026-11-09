import * as THREE from 'three';
import { PHYS } from './Vehicle.js';
import { wrapAngle } from '../track/Track.js';
import { LanePlan, CROSS_SPEED } from './lanes.js';

const tmp = new THREE.Vector3();
const clamp = THREE.MathUtils.clamp;
const TURN_GRACE = 6; // s after the chase turns round: a unit facing the old way turns round on the road …
const WRONG_LONG = 4.5; // … and only this long facing the wrong way gets it put back on the road (1.5 s otherwise)
const CALM = { lead: 0, drift: 0, swipe: 0, nitro: 0, wheelie: 0, slide: 0 };

/**
 * Drives one police unit (PoliceUnit). The chase (race/Police.js) decides
 * what the unit is doing, its `mode`, and this turns that into steering,
 * throttle and brake, the way AIDriver drives a rival:
 *  pursue: catch the player up and try to stop them, each unit its own way
 *          (`role`): 'ram' shunts them from behind, 'flank' comes alongside
 *          and swipes them towards the wall, 'cut' gets past and brakes in
 *          front of them. After each hit a unit peels off for a moment
 *          (touched), then comes again: hits, not a unit glued to the auto;
 *  box:    the player has (nearly) stopped: close in on a slot round them
 *          (`slot`: in front, behind or beside) and park there;
 *  search: nobody can see the player: on to where they were last seen;
 *  leave:  the chase is over: pull over to the kerb and stop.
 * A unit that is `parked` (a roadblock, or one waiting at a side street)
 * doesn't drive at all.
 *
 * The hotter the chase the more it dares (ctx.tactic, Police.TACTICS): it
 * aims at where the player is going, not where they are; slides through
 * corners faster than its tyres would hold them and swings its tail into a
 * swipe; burns nitro on the straights; throws itself sideways across the
 * road in front of them; and a bike's wheelie and stoppie. All of it on its
 * wheels: no jumps, no flips.
 */
export class PoliceDriver {
  constructor(unit, track, racing, cfg, rnd) {
    this.u = unit;
    this.track = track;
    this.data = racing;
    this.cfg = cfg;
    this.rnd = rnd;
    this.role = 'ram';
    this.side = rnd() < 0.5 ? -1 : 1; // which flank it works, when the player is mid-road
    this.slot = null; // box: { ds, dd } round the player
    this.stuck = 0;
    this.backoff = 0; // s left peeling off after a hit
    this.block = 0; // s spent in front of the player, blocking them ('cut')
    // (each stunt: s left of it, s until it may come again)
    this.driftT = 0;
    this.swipeT = this.swipeCool = 0;
    this.nitroT = 0;
    this.nitroCool = 2 + rnd() * 4;
    this.slideT = this.slideCool = 0;
    this.slideDir = 1;
    this.wheelieT = 0;
    this.wheelieCool = 1 + rnd() * 4;
    this.fallT = 0; // s left dropping back, to come again on nitro
    this.fallCool = rnd() * 5;
    this.chargeT = 0; // s left of a flat-out run at the player's back (hard enough, it flips them)
    this.chargeCool = 4 + rnd() * 6;
    this.lineUp = false; // going on past its place in front of a boxed-in player to get in line with it
    this.lineDone = false; // (lined up once this box: not again, the places shared out again or not)
    this.placing = false; // lining up or backing into its place round the player
    this.dir = 1; // which way round the lap the chase goes (ctx.dir)
    this.turnGrace = 0; // s left to turn round in, after the chase did
    this.against = 0; // s facing the wrong way for the chase
    this.plan = new LanePlan(racing.lanes, rnd);
    this.plan.dwell = 3; // (back and forth over a median as the chase wants it)
    this.plan.bold = true;
    this.laneTimer = 1 + rnd() * 3;
    this.farSide = rnd() < 0.5; // searching, it comes up the other side of a two-way road
    this.away = false; // its turn to run the other carriageway from the player (Police._sides)
    unit.gripMul = cfg.corner * (unit.kind === 'bike' ? 1.05 : 1);
  }

  /** It just hit the player (or the player hit it): peel off for a moment. */
  touched() {
    if (this.backoff <= 0) this.backoff = 0.9 + this.rnd() * 0.7;
  }

  /**
   * ctx: { player, top (m/s: the most this unit may do now), cruise (the
   * player's auto flat out), others (vehicles to steer round), lastSeen:
   * { s, d }, squeeze: two or more units are right on the player: a rolling
   * block, one braking in front of them and the others holding their sides;
   * dir: which way round the lap the chase is going (-1: the player turned round,
   * back the other way: everything below that is "ahead" is ahead that way);
   * hemmed: the player is boxed in (Police._hemmed) }.
   */
  update(dt, ctx) {
    this.backoff = Math.max(0, this.backoff - dt);
    const u = this.u;
    const c = u.controls;
    const tr = this.track;
    const dir = ctx.dir ?? 1;
    if (dir !== this.dir) {
      this.dir = dir;
      this.turnGrace = TURN_GRACE;
    }
    this.turnGrace = Math.max(0, this.turnGrace - dt);
    c.nitro = false;
    c.drift = false;
    u.wantWheelie = u.wantStoppie = 0;
    // (a jeep stood in its place round a boxed-in player: only while it is)
    if (u.fixed && !u.parked && (u.mode !== 'box' || u.spinT > 0 || ctx.player.crash)) u.fixed = false;
    if (u.mode !== 'box') this.lineDone = this.placing = false;
    if (u.parked || u.spinT > 0 || u.frozen) {
      c.throttle = c.brake = c.steer = 0;
      this.stuck = 0;
      return;
    }
    const T = ctx.tactic || CALM;
    const p = ctx.player;
    const s = u.proj.s;
    const i = u.proj.index;
    const speed = Math.max(0, u.speed);
    const fx = Math.sin(u.heading);
    const fz = Math.cos(u.heading);
    const heads = fx * tr.tx[i] + fz * tr.tz[i]; // (1: nose the usual way round the lap, -1: back the other way)
    const wallAt = (d) => (tr.wallL ? (d < 0 ? tr.wallL : tr.wallR)[i] : tr.halfWidth);
    const roadD = (d) => clamp(d, -wallAt(-1) + u.halfW + 0.3, wallAt(1) - u.halfW - 0.3);
    // (the racing line is for the usual way round: going back the other way, the middle)
    const line = dir > 0 ? this.data.line[tr.indexAt(s + 7 + speed * 0.42)] : 0;
    const pi = p.proj.index;
    // (a player in a lane off the road shows up beside it: aim along the road)
    // their speed the way the chase is going
    const pv = dir > 0 ? Math.max(0, p.speed) : Math.max(0, -(p.vx * tr.tx[pi] + p.vz * tr.tz[pi]));
    // … and where they are going, not where they are: their sideways speed, over
    // the time it takes to get there
    const vSide = p.vx * -tr.tz[pi] + p.vz * tr.tx[pi];
    const reach = clamp(Math.abs(tr.deltaS(s, p.proj.s)) / Math.max(8, Math.abs(speed - pv) + 10), 0, 1.1);
    // (over on the far carriageway of a two-way road, it follows; down a lane, it can't)
    const pd = p.sc ? clamp(p.proj.d, -tr.halfWidth + 1, tr.halfWidth - 1) : clamp(p.proj.d + vSide * reach * T.lead, -wallAt(-1) + 1, wallAt(1) - 1);
    let dT = u.proj.d;
    let vT = 0;
    let look = 6 + speed * 0.4;
    let avoid = true;
    let backUp = 0; // m/s: backing into its place round a boxed-in player
    let backTo = 0; // (aiming its tail here: s round the lap)
    const mode = u.mode;

    // ---- its lane and its side of a two-way road: each unit its own, spread
    // out over the road, and over the median to get to the player when they
    // are on the other side (by a clear way across, see LanePlan)
    const plan = this.plan;
    const lanes = plan.lanes;
    const pFar = lanes.isFar(pi, p.proj.d);
    // (on the player's side of the median, unless it's this unit's turn across it)
    plan.wantFar = mode === 'pursue' ? (this.away ? !pFar : pFar) : mode === 'search' ? this.farSide : pFar;
    if (dir < 0) {
      // back the other way round the lap the plan doesn't work (it looks down the road the
      // usual way): it keeps to the carriageway it is on, after the player if they share it
      plan.cross = null;
      plan.onFar = lanes.isFar(i, u.proj.d);
      plan.d = u.proj.d;
    } else {
      if (plan.cross) look = Math.max(8, speed * 0.33);
      plan.others = ctx.others;
      plan.ignore = p;
      plan.update(dt, u, s, look);
      this.laneTimer -= dt;
      if (this.laneTimer <= 0) {
        this.laneTimer = 2.5 + this.rnd() * 4;
        if (!plan.cross) plan.pickLane(u, s, ctx.others);
      }
    }
    // (on the same side as the player, or not: nobody drives at them through the median)
    const sameSide = plan.onFar === pFar && !plan.cross;
    const laneD = plan.d;

    this.fallCool -= dt;
    if (this.fallT > 0) {
      this.fallT -= dt;
      // (back up to speed: a run at the player on nitro, flames and all)
      if (this.fallT <= 0 && T.nitro) {
        this.nitroT = 1.3 + this.rnd() * 0.8;
        u.nitro = 1;
      }
    }
    // ---- a run at the player's back: dead centre, on nitro, fast enough to flip them
    // (Police._shoved); one from behind, with room to build up the speed, now and then
    this.chargeCool -= dt;
    const gapNow = dir * tr.deltaS(s, p.proj.s);
    if (mode !== 'pursue' || !ctx.charge || gapNow < -1 || gapNow > 40 || this.backoff > 0) this.chargeT = 0;
    else if (this.chargeT > 0) this.chargeT -= dt;
    else if (this.chargeCool <= 0 && this.role === 'ram' && gapNow > 6 && gapNow < 26 && this.rnd() < ctx.charge * dt) {
      this.chargeT = 4.2;
      this.chargeCool = 9 + this.rnd() * 8;
      this.nitroT = 4;
      u.nitro = 1;
    }
    const charging = this.chargeT > 0 && plan.onFar === pFar && !plan.cross;

    if (charging) {
      avoid = false;
      dT = p.proj.d;
      vT = pv + (ctx.flipAt ?? 10) + 3;
    } else if (mode === 'pursue') {
      const gap = dir * tr.deltaS(s, p.proj.s); // + while the player is ahead
      const squeeze = ctx.squeeze;
      // the squad breaks off between attacks (ctx.regroup): some fall back to come again
      if (ctx.regroup && T.lead >= 0.7 && this.role !== 'cut' && this.fallT <= 0 && this.fallCool <= 0 && gap > -2 && gap < 9) {
        this.fallT = 1 + this.rnd();
        this.fallCool = 6 + this.rnd() * 6;
      }
      // (the open side, to swipe them towards the wall; in a block, each its own)
      const side = squeeze || (pd <= 0.6 && pd >= -0.6) ? this.side : pd > 0.6 ? -1 : 1;
      // well back they put their foot down (the more the further), close up they match
      // the player. Regrouping they don't push it: the moment for a burst of nitro to get away
      // (how far back that is goes with how fast the player's auto is)
      const far = ctx.pace ?? 1;
      const chase = (ctx.regroup && gap < 45 * far ? Math.min(ctx.top, ctx.cruise * 1.05) : ctx.top) * (1 + this.cfg.catchUp * clamp((gap - 40 * far) / (60 * far), 0, 1));
      if (!sameSide) {
        // the other side of the road from them: alongside, not off down the road (a little
        // ahead is the place to come back over from), and over wherever the way is clear
        dT = laneD;
        vT = gap > 0 ? chase : Math.max(8, pv - Math.min(8, -gap * 0.3));
      } else if (gap > 40 * far) {
        dT = THREE.MathUtils.lerp(laneD + line * 0.5, pd, 0.25);
        vT = chase;
      } else if (this.fallT > 0) {
        avoid = false;
        dT = pd + side * (3.2 + u.halfW);
        vT = Math.max(4, pv - 8);
      } else if (gap > 9) {
        dT = this.role === 'ram' ? pd : pd + side * 2.6;
        vT = Math.min(chase, pv + 5 + gap * 0.3);
      } else if (gap > -2.5) {
        avoid = false;
        const beside = gap < 2.5;
        if (this.backoff > 0 && this.role !== 'cut' && !squeeze) {
          // just hit them: off to the side and ease back, then come again
          dT = pd + side * (2.9 + u.halfW);
          vT = pv - 1.5;
        } else if (this.role === 'ram' && !beside) {
          dT = pd + side * 0.35; // (a touch off-centre: a shove on one corner slews them round)
          vT = pv + 2 + 5 * this.cfg.ram;
        } else if (this.role !== 'cut') {
          // alongside: swipe them towards the wall
          dT = beside ? pd + side * (0.95 + u.halfW * 0.6 + (1 - this.cfg.ram) * 0.8) : pd + side * 2.5;
          vT = beside ? pv + 0.6 : pv + 4;
        } else {
          dT = pd + side * 2.7;
          vT = pv + 6.5;
        }
      } else if (this.role === 'cut') {
        // in front: into their path, dabbing the brakes; a while of that and it
        // lets them by (to try again), rather than being a wall in front of them
        avoid = false;
        this.block = gap > -14 ? this.block + dt : Math.max(0, this.block - dt);
        const yielding = !squeeze && this.block > 6;
        if (this.block > 8.5) this.block = 0;
        const dab = !yielding && this.backoff <= 0 && this.block % 2.6 < 1.1;
        dT = yielding ? pd + side * 3.6 : pd;
        // (a rolling block: on the brakes, all the way down)
        const brake = squeeze ? 8 * this.cfg.ram : dab ? 5.5 * this.cfg.ram : yielding ? 7 : -0.5;
        vT = Math.max(this.cfg.blockFloor ?? 3, gap < -14 ? pv - (gap > -30 ? 2 : 7) : pv - brake);
        // between attacks it runs on ahead: room to come sideways across their road
        if (ctx.regroup && T.slide && gap > -24 && this.slideT <= 0) vT = pv + 9;
      } else {
        // overshot them: ease off and let them come back past
        dT = pd + side * 2.6;
        vT = Math.max(0, pv - 5);
      }
    } else if (mode === 'box') {
      avoid = false;
      const slot = this.slot || { ds: -4.6, dd: 0 };
      // (for the slot in front: round the player first, then across. Not in line with
      // it yet, it goes on a little past it to line up, and backs into it: a unit that
      // pulls up in front but off to one side leaves the way past it open)
      const past = slot.ds <= 0 || dir * tr.deltaS(s, p.proj.s) < -1.5;
      dT = past ? pd + slot.dd : pd + this.side * (1.5 + u.halfW + 0.75);
      const off = Math.abs(u.proj.d - roadD(pd + slot.dd));
      // (once a box: in line, or still not 7 m past it, near enough: back in)
      const was = this.lineUp;
      this.lineUp = slot.ds > 0 && past && !u.fixed && !this.lineDone && (was ? off > 0.3 : off > 0.55);
      if (this.lineUp && dir * tr.deltaS(p.proj.s + dir * (slot.ds + 4), s) > 3) this.lineUp = false;
      if (was && !this.lineUp) this.lineDone = true;
      const ts = p.proj.s + dir * (slot.ds + (this.lineUp ? 4 : 0));
      const dist = dir * tr.deltaS(s, ts); // + while the slot is still ahead
      // there, a jeep stands on its brakes: an auto can't shove it out of the way (a bike
      // it can, unless the box is shut: then it's going nowhere either). And it stays
      // put, the auto pushing into it or not, until the auto is well clear of the place
      const holding = u.fixed && Math.abs(dist) < 2.5 && !p.crash;
      vT = holding ? 0 : dist > 0.5 ? Math.min(14, 1.5 + dist * 1.1) : 0;
      if (this.lineUp) vT = Math.max(vT, 2.5); // (creeping on until it's in line)
      look = clamp(dist + 2, 2.5, look);
      // (a little past it, facing the right way: it backs into it, slowly, steering its tail in)
      backUp = !holding && !this.lineUp && dist < -0.9 && dist > -9 && heads * dir > 0.8 ? -Math.min(4, 0.8 + -dist * 0.7) : 0;
      backTo = ts - dir * 2; // (aiming its tail a little past the place)
      this.placing = this.lineUp || !!backUp; // (still at the player: Police counts it as on them)
      u.fixed = holding || (!this.lineUp && (u.kind === 'jeep' || !!ctx.hemmed) && Math.abs(dist) < 1.2 && Math.abs(u.proj.d - roadD(dT)) < 1.2 && u.speedAbs < 1.5 && !p.crash);
    } else if (mode === 'search') {
      // after them, the way they went (round the lap is the only way), but
      // with no idea how far ahead they are: flat out, the player stays ahead
      const ls = ctx.lastSeen;
      dT = laneD + line * 0.5;
      // (on the side they were last seen on: towards the spot)
      if (lanes.isFar(pi, ls.d) === plan.onFar && !plan.cross && dir * tr.deltaS(s, ls.s) > 0) dT = THREE.MathUtils.lerp(dT, ls.d, 0.5);
      vT = ctx.cruise * 0.98;
    } else if (mode === 'leave') {
      dT = plan.onFar ? plan.c0 + plan.chw - 1.6 : u.proj.d >= 0 ? tr.halfWidth - 1.6 : -tr.halfWidth + 1.6;
      vT = speed > 6 ? speed - 4 : 0;
    }

    // ---- steer round whatever is in the way (rivals, the other units; a
    // roadblock's jeeps by its gap, below)
    let follow = Infinity;
    const block = tr.blockade;
    const toBlock = block && dir > 0 ? tr.deltaS(s, block.s) : Infinity;
    const threading = toBlock > -4 && toBlock < 60 && (mode === 'pursue' || mode === 'search') && !plan.onFar;
    if ((avoid || threading) && !plan.cross) {
      for (const o of ctx.others) {
        if (o === u || o === p || o.absent || (threading && o.parked) || Math.abs(o.pos.y - u.pos.y) > 2) continue;
        const gap = dir * tr.deltaS(s, o.proj.s);
        if (gap <= 0 || gap > 14) continue;
        if (Math.abs(o.proj.d - u.proj.d) < 1.2 + o.halfW + u.halfW) {
          const left = o.proj.d > 0.5 ? true : o.proj.d < -0.5 ? false : this.side < 0;
          dT = o.proj.d + (left ? -1 : 1) * (2.2 + o.halfW + u.halfW);
          // (only what it would really hit slows it, and never down to a standstill)
          if (gap < 7 && Math.abs(o.proj.d - u.proj.d) < u.halfW + o.halfW + 0.15) follow = Math.min(follow, Math.max(o.speedAbs < 3 ? 3 : 0, Math.max(0, o.speed) + gap * 0.6));
        }
      }
    }
    if (threading) {
      dT = block.d;
      vT = Math.min(vT, 15 + Math.max(0, toBlock) * 0.35);
    }
    const gapP = dir * tr.deltaS(s, p.proj.s);
    const profile = dir > 0 ? this.data.speed : this.data.speedBack;
    const open = profile[tr.indexAt(s + dir * 18)] > 30 && profile[tr.indexAt(s + dir * 45)] > 30;
    dT = roadD(dT);

    // ---- how fast: no faster than the corner ahead allows (a jeep corners worse than a bike)
    // sliding, it carries more speed through a corner than its tyres would hold
    this.driftT = Math.max(0, this.driftT - dt);
    const sharp = speed * speed * Math.abs(tr.curv[tr.indexAt(s + dir * (6 + speed * 0.3))]);
    const racing = mode === 'pursue' || mode === 'search';
    if (racing && T.drift && this.driftT <= 0 && speed > 14 && sharp > 7 && this.rnd() < T.drift * dt * 8) this.driftT = 0.7 + this.rnd() * 0.8;
    // (corner speed goes with the square root of grip: the player's auto, tuned or not, is the mark)
    const corner = profile[tr.indexAt(s + dir * 4)] * this.cfg.corner * Math.sqrt(PHYS.surfaceGrip * (p.stats.handling ?? 1)) * (u.kind === 'bike' ? 1.05 : 1) * (this.driftT > 0 ? 1.14 : 1 + T.lead * 0.03);
    vT = Math.min(vT, corner, follow);
    // over a median (grass, kerbs, tree trunks), or making for one, it takes it steady
    const crossing = Math.abs(roadD(dT) - u.proj.d) > 4.5 && Math.max(dT, u.proj.d) > tr.halfWidth;
    // (a planned way over is clear of trunks: it needn't crawl)
    if (u.ground === 'grass' || crossing) vT = Math.min(vT, plan.cross ? CROSS_SPEED : 15);
    // nitro on a straight, when it has ground to make up
    this.nitroCool -= dt;
    this.nitroT = Math.max(0, this.nitroT - dt);
    if (mode === 'pursue' && T.nitro && this.nitroCool <= 0 && gapP > 24 && speed > 18 && open && this.rnd() < T.nitro * dt) {
      this.nitroT = 1.2 + this.rnd() * 1.1;
      this.nitroCool = 6 + this.rnd() * 7;
      u.nitro = 1;
    }
    if (this.nitroT > 0 && !crossing && (gapP > 8 || charging)) {
      c.nitro = true;
      vT = Math.min(charging ? vT : vT * 1.18, corner);
    }
    // ---- facing the wrong way for the chase (the player turned round, or it spun):
    // round it comes, on the road, a handbrake turn at a crawl
    const facing = dir * heads;
    const turning = facing < -0.1 && mode !== 'leave' && mode !== 'box';
    if (turning) {
      vT = Math.min(vT, 9);
      c.nitro = false;
    }
    const engine = (c.nitro ? PHYS.nitroTop : PHYS.topSpeed) * u.stats.topSpeed;
    u.skill = Math.max(0.3, (vT + 2) / engine); // (lets the engine reach it, no more)

    // ---- steer at a point down the road (pure pursuit), the way the chase goes
    // (pulling over after one, the way it's facing)
    const way = mode === 'leave' ? (heads >= 0 ? 1 : -1) : dir;
    tr.pointAt(s + way * look, dT, tmp);
    const dx = tmp.x - u.pos.x;
    const dz = tmp.z - u.pos.z;
    const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
    c.steer = clamp(ang * 2.6, -1, 1);
    c.throttle = speed < vT - 0.3 ? 1 : 0;
    c.brake = speed > vT + 1 ? clamp((speed - vT) / 5, 0.25, 1) : 0;
    if (speed < 0.6 && vT < 0.5) c.brake = 0; // (at a standstill the brake is reverse)
    c.drift = this.driftT > 0;
    u.driftMax = null;
    if (turning) {
      // (full lock, the tail let go once it's slow enough to swing round)
      c.steer = Math.sign(ang) || this.side;
      c.drift = speed > 5 && speed < 12;
    }
    if (backUp) {
      // (in reverse the brake pedal drives it back, the throttle stops it, and the
      // steering works the other way round: it steers its tail at the place)
      tr.pointAt(backTo, dT, tmp);
      const rx = tmp.x - u.pos.x;
      const rz = tmp.z - u.pos.z;
      c.steer = -clamp(Math.atan2(rx * fz - rz * fx, -(rx * fx + rz * fz)) * 2.6, -1, 1);
      c.drift = false;
      c.brake = u.speed > backUp ? 1 : 0;
      c.throttle = u.speed < backUp - 0.6 ? 0.6 : 0;
    } else if (mode === 'box' && u.speed < -0.3) {
      c.brake = 0;
      c.throttle = 1; // (there: stop backing)
    }

    // ---- alongside them, it swings its tail in
    this.swipeCool -= dt;
    this.swipeT = Math.max(0, this.swipeT - dt);
    if (mode === 'pursue' && T.swipe && this.swipeCool <= 0 && Math.abs(gapP) < 3.5 && speed > 12 && this.backoff <= 0 && this.rnd() < T.swipe * dt * 3) {
      this.swipeT = 0.55;
      this.swipeCool = 2.5 + this.rnd() * 3;
    }
    if (this.swipeT > 0) {
      c.drift = true;
      c.steer = clamp(c.steer + Math.sign(u.proj.d - p.proj.d) * 0.6, -1, 1);
    }
    // ---- ahead of them, it throws itself sideways across their road
    this.slideCool -= dt;
    this.slideT = Math.max(0, this.slideT - dt);
    if (mode === 'pursue' && this.role === 'cut' && T.slide && this.slideCool <= 0 && gapP < -7 && gapP > -30 && speed > 14 && open && this.rnd() < T.slide * dt) {
      this.slideT = 1 + this.rnd() * 0.5;
      this.slideCool = 6 + this.rnd() * 6;
      this.slideDir = u.proj.d >= pd ? 1 : -1; // (nose round towards their line)
    }
    if (this.slideT > 0) {
      c.drift = true;
      c.steer = this.slideDir;
      c.throttle = 0;
      c.brake = 0.15;
      u.driftMax = 1.2;
    }
    // ---- a bike's wheelie and stoppie
    this.wheelieCool -= dt;
    this.wheelieT = Math.max(0, this.wheelieT - dt);
    if (mode === 'pursue' && u.kind === 'bike') {
      if (T.wheelie && this.wheelieCool <= 0 && open && speed > 11 && c.throttle && gapP > 3 && this.rnd() < T.wheelie * dt) {
        this.wheelieT = 1.2 + this.rnd() * 1.6;
        this.wheelieCool = 5 + this.rnd() * 7;
      }
      u.wantWheelie = this.wheelieT > 0 && !c.drift ? 1 : 0;
      u.wantStoppie = c.brake > 0.55 && speed > 8 && T.wheelie ? 1 : 0;
    }

    // ---- stuck (pinned against a wall, turned round): back on the road
    // (not one closing in round the player: it would jump, right beside them)
    if (speed < 1 && vT > 3 && mode !== 'box') this.stuck += dt;
    else this.stuck = 0;
    // (facing the wrong way for the chase: the usual way round the lap that's the
    // auto's own count; the chase just turned round, it gets a while to turn too)
    this.against = facing < -0.35 && speed > 3 ? this.against + dt : Math.max(0, this.against - dt * 2);
    const wrong = this.turnGrace > 0 ? (this.against > WRONG_LONG ? 2 : 0) : dir > 0 ? u.wrongWay : this.against;
    if (this.stuck > 2.5 || wrong > 1.5) {
      if (threading) u.rescue(toBlock + 7, block.d);
      else u.rescue();
      if (dir < 0) {
        u.heading = wrapAngle(u.heading + Math.PI); // (facing back the way the chase goes)
        u.snapRender();
      }
      this.stuck = 0;
      this.against = 0;
      u.wrongWay = 0;
    }
  }
}
