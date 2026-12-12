import { DRIFT_ANGLE } from '../progress/RaceRewards.js';

/**
 * Nitro you earn by driving (the user's pick N1, 9 Dec 2026): the tank fills
 * from near misses, drifts, airtime, overtakes, slipstreams and takedowns, on
 * top of the cans on the road. The rivals fill theirs the same way, so the
 * fight stays fair; on Easy theirs fills at half rate.
 */
export const EARN = {
  miss: 0.1, // a near miss
  chain: 0.15, // another within chainWindow s
  chainWindow: 3,
  missGap: 1, // m: body to body (or to a pole, a pillar, a barrier), never touching
  missSpeed: 60 / 3.6, // m/s: at 60 km/h and up
  missRel: 3, // m/s: one going past the other (two side by side at the same speed: no)
  solidSpell: 1.2, // s: a pole gone past, not a wall hugged
  solidGap: 2.5, // s: at least this between two near misses off the roadside (a row of lamp posts isn't a chain)
  driftPerM: 0.002, // +2% per 10 m slid
  mega: 0.05, // once, when one slide reaches megaM
  megaM: 100,
  airPerS: 0.12, // +6% per ½ s off the ground
  airMin: 0.25, // s: a bump in the road pays nothing
  overtake: 0.05, // a place gained (each place once a lap)
  slipPerS: 0.03, // in full slipstream
  slipMin: 0.2,
  takedown: 0.25, // a rival or a police unit wrecked or flipped
};
const RANGE2 = 22 * 22;
const TOUCH = 0.03; // m: bodies this close have touched

/** The gap (m) between two vehicles' bodies: their collision circles, nearest pair. */
export function bodyGap(a, b) {
  let best = Infinity;
  const ax = Math.sin(a.heading) * a.circleOffset;
  const az = Math.cos(a.heading) * a.circleOffset;
  const bx = Math.sin(b.heading) * b.circleOffset;
  const bz = Math.cos(b.heading) * b.circleOffset;
  for (let i = -1; i <= 1; i += 2) {
    for (let j = -1; j <= 1; j += 2) {
      const dx = b.pos.x + bx * j - (a.pos.x + ax * i);
      const dz = b.pos.z + bz * j - (a.pos.z + az * i);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < best) best = d;
    }
  }
  return best - a.radius - b.radius;
}

export class NitroEarn {
  /** onGain(kind, label, amount): the player's tank filled (for the HUD). */
  constructor({ onGain = null } = {}) {
    this.onGain = onGain;
    this.reset([]);
  }

  /** racers: who fills a tank here (not a friend's auto online: theirs is their own browser's). */
  reset(racers, { player = null, difficulty = 'normal' } = {}) {
    this.racers = racers;
    this.player = player;
    this.rivalRate = difficulty === 'easy' ? 0.5 : 1;
    this.t = 0;
    this.st = new Map();
    racers.forEach((v) => this.st.set(v, { pairs: new Map(), lastMiss: -9, missN: 0, slide: 0, mega: false, slideGain: 0, airGain: 0, slipGain: 0, spell: null, lap: -1, best: Infinity }));
  }

  /**
   * Once a frame while racing. traffic: every vehicle on the road (racers,
   * police, oncoming cars); standings: the racers, leader first; solids: the
   * roadside (world/Solids.js: the player's near misses with poles and pillars).
   */
  update(dt, { traffic, standings, solids = null }) {
    this.t += dt;
    for (const [v, s] of this.st) {
      if (v.absent || v.crash || v.finished || v.wrecked || v.frozen) {
        this._endRuns(v, s);
        s.pairs.clear();
        s.spell = null;
        continue;
      }
      // drifting: paid as it slides, and once more for a mega drift
      const sliding = v.driftAmt > 0.5 && Math.abs(v.driftAngle) > DRIFT_ANGLE && v.speedAbs > 8;
      if (sliding) {
        const m = Math.min(v.speedAbs * dt, 3);
        s.slide += m;
        s.slideGain += this._give(v, m * EARN.driftPerM);
        if (!s.mega && s.slide >= EARN.megaM) {
          s.mega = true;
          s.slideGain += this._give(v, EARN.mega);
        }
      } else if (s.slide) this._endDrift(v, s);
      // in the air (past a bump)
      if (v.air && v.airTime > EARN.airMin) s.airGain += this._give(v, EARN.airPerS * dt);
      else if (s.airGain && !v.air) this._report(v, 'air', 'AIRTIME', 'airGain', s);
      // in a slipstream
      const d = v.draft || 0;
      if (d > EARN.slipMin) s.slipGain += this._give(v, EARN.slipPerS * d * dt);
      else if (s.slipGain) this._report(v, 'slip', 'SLIPSTREAM', 'slipGain', s);
      this._misses(v, s, traffic);
      if (v === this.player && solids?.near) this._solidMiss(v, s, solids, dt);
    }
    if (standings) this._overtakes(standings);
  }

  /** A rival or a police unit wrecked or flipped by `by`. */
  takedown(by) {
    if (!this.st.has(by) || by.finished) return;
    const a = this._give(by, EARN.takedown);
    if (by === this.player && a > 0) this.onGain?.('takedown', 'TAKEDOWN', a);
  }

  _give(v, amount) {
    if (amount <= 0 || v.nitro >= 1) return 0;
    const a = Math.min(1 - v.nitro, amount * (v === this.player ? 1 : this.rivalRate));
    v.nitro += a;
    return a;
  }

  /** A run's gain (a drift, a jump, a slipstream) told once it's over. */
  _report(v, kind, label, key, s) {
    const a = s[key];
    s[key] = 0;
    if (v === this.player && a >= 0.01) this.onGain?.(kind, label, a);
  }

  _endDrift(v, s) {
    s.slide = 0;
    s.mega = false;
    this._report(v, 'drift', 'DRIFT', 'slideGain', s);
  }

  _endRuns(v, s) {
    if (s.slide) this._endDrift(v, s);
    if (s.airGain) this._report(v, 'air', 'AIRTIME', 'airGain', s);
    if (s.slipGain) this._report(v, 'slip', 'SLIPSTREAM', 'slipGain', s);
  }

  _miss(v, s) {
    const chained = this.t - s.lastMiss < EARN.chainWindow;
    s.missN = chained ? s.missN + 1 : 1;
    s.lastMiss = this.t;
    const a = this._give(v, chained ? EARN.chain : EARN.miss);
    if (v === this.player) this.onGain?.('miss', s.missN > 1 ? `NEAR MISS ×${s.missN}` : 'NEAR MISS', a);
  }

  /**
   * Near misses with whatever else is on the road: one going past the other,
   * either way (an overtake, an oncoming car, a rival coming by), within
   * missGap of it and never touching, at speed.
   */
  _misses(v, s, traffic) {
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const fast = v.speedAbs >= EARN.missSpeed;
    for (const o of traffic) {
      if (o === v || o.absent) continue;
      const dx = o.pos.x - v.pos.x;
      const dz = o.pos.z - v.pos.z;
      let p = s.pairs.get(o);
      if (Math.abs(o.pos.y - v.pos.y) > 2.5 || dx * dx + dz * dz > RANGE2) {
        if (p) s.pairs.delete(o);
        continue;
      }
      const along = dx * fx + dz * fz;
      const gap = bodyGap(v, o);
      if (!p) {
        s.pairs.set(o, { along, touched: gap <= TOUCH || !!o.crash, min: gap });
        continue;
      }
      if (gap <= TOUCH || o.crash) p.touched = true;
      if (gap < p.min) p.min = gap;
      if (along !== 0 && Math.sign(along) !== Math.sign(p.along)) {
        const rel = Math.hypot(o.vx - v.vx, o.vz - v.vz);
        if (!p.touched && p.min < EARN.missGap && fast && rel >= EARN.missRel) this._miss(v, s);
        p.touched = gap <= TOUCH;
        p.min = gap;
      }
      p.along = along;
    }
  }

  /** The player close by a pole, a pillar, a barrier's end: a short spell near it, never touching. */
  _solidMiss(v, s, solids, dt) {
    // (only what stands inside the drivable width: the edge's own wall, posts and parapets never count)
    const n = solids.near(v, EARN.missGap, true); // 0 clear, 1 close, 2 touching
    if (n) {
      s.spell ||= { t: 0, touched: false };
      s.spell.t += dt;
      if (n === 2 || v.solidTimer > 0) s.spell.touched = true;
      return;
    }
    const sp = s.spell;
    s.spell = null;
    if (sp && !sp.touched && sp.t <= EARN.solidSpell && v.speedAbs >= EARN.missSpeed && this.t - (s.lastSolid ?? -9) >= EARN.solidGap) {
      s.lastSolid = this.t;
      this._miss(v, s);
    }
  }

  /** A place gained: once each a lap (let one by and pass it again, nothing). */
  _overtakes(standings) {
    for (let i = 0; i < standings.length; i++) {
      const v = standings[i];
      const s = this.st.get(v);
      if (!s) continue;
      const lap = v.lapsDone ?? 0;
      if (lap !== s.lap) {
        s.lap = lap;
        s.best = i;
        continue;
      }
      if (i >= s.best) continue;
      const gained = s.best - i;
      s.best = i;
      if (v.crash || v.finished) continue;
      const a = this._give(v, EARN.overtake * gained);
      if (v === this.player && a > 0) this.onGain?.('overtake', 'OVERTAKE', a);
    }
  }
}
