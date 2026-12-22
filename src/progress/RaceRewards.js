import { StuntChain } from '../race/StuntChain.js';
import { ordinal } from '../ui/hud.js';

/** Points for everything the player can do in a race (before the difficulty multiplier). */
export const REWARD = {
  overtake: 50,
  combo: 25, // extra per overtake chained within COMBO_WINDOW of the last
  throttleKm: 100, // every kilometre flat out: throttle held the whole way
  drift: 0.5, // per metre slid in one drift (paid when the slide ends)
  air: 10, // a jump off a crest: this, plus airPerSec for every second in the air
  airPerSec: 40,
  perfectStart: 50, // (online only: single player has none, the user's call)
  bestLap: 100, // beat your own lap record on this track
  lapLeader: 50, // complete a lap in 1st
  noScratch: 150, // finish without hitting a wall or a rival hard (3 laps; scales with laps)
  streak: 750, // STREAK_WINS wins in a row
  escape: 150, // got away from the police: this x (1 + the heat level)
  wreck: 120, // a rival shot to pieces (weapons/Combat.js)
  copDown: 250, // a police unit shot out of the chase
  firstRace: 300, // a new player's very first race, finished (progress/starter.js): the first unlock in sight
  // (the Christmas event's Park Street, race/christmas.js GIFT_PAY: a gold gift opened, Santa's sack)
  gift: 150,
  sack: 500,
};
/**
 * Coins for the finishing place, by laps (2026-12-09: every place pays, each a
 * little less than the one above). 2 and 4 laps are halfway between; past 5
 * laps it keeps growing at the 3-to-5 rate.
 */
export const PLACE_PAY = {
  1: [600, 500, 450, 300, 250, 200, 150, 100],
  3: [900, 700, 600, 450, 350, 300, 250, 200],
  5: [1300, 1000, 850, 650, 500, 420, 350, 280],
};
/** The 3-lap table (what a race pays by default). */
export const PLACE = PLACE_PAY[3];
/** Coins for finishing `position` (1-based) in a race of `laps` laps, before the difficulty multiplier. */
export function placePay(position, laps = 3) {
  const i = Math.min(Math.max(1, Math.floor(position) || 1), PLACE.length) - 1;
  const n = Math.max(1, Math.floor(laps) || 1);
  if (PLACE_PAY[n]) return PLACE_PAY[n][i];
  const [a, b] = n < 3 ? [1, 3] : [3, 5];
  return Math.round(PLACE_PAY[a][i] + ((PLACE_PAY[b][i] - PLACE_PAY[a][i]) * (n - a)) / (b - a));
}
export const DIFFICULTY_MULT = { easy: 0.8, normal: 1, hard: 1.5 };
const COMBO_WINDOW = 3.5; // seconds
const THROTTLE_KM = 1000; // metres
const LIFT_GRACE = 0.3; // seconds off the throttle before the run is broken
const PASS_RANGE = 40; // metres: only a real pass counts (not a rival being rescued far behind)
const COMBO_WORDS = ['OVERTAKE', 'DOUBLE OVERTAKE', 'TRIPLE OVERTAKE'];
export const DRIFT_ANGLE = 0.14; // rad (~8°): sideways enough to count as a drift
const DRIFT_GRACE = 0.45; // s straight: a flick from one way to the other is still one drift
const DRIFT_MIN = 20; // m: a shorter slide pays nothing
export const MEGA_DRIFT = 100; // m: pays half as much again
const DRIFT_CAP = 150; // points: the most one drift pays (before the difficulty multiplier)

/**
 * Keeps score during one race. Every award goes to onReward({ points, label,
 * kind }) straight away (for the HUD) and into a per-kind tally for the
 * results screen. Points are only banked in the profile when the race is
 * finished, so restarting a race to farm the start-line overtakes pays nothing.
 */
export class RaceRewards {
  /** starter: a new player's starter race (progress/starter.js): Easy, but it pays in full. */
  constructor({ laps, difficulty, starter = false, onReward, onStat }) {
    this.laps = laps;
    this.mult = starter ? 1 : DIFFICULTY_MULT[difficulty] ?? 1;
    this.difficulty = difficulty;
    this.starter = starter;
    this.onReward = onReward;
    this.onStat = onStat; // anything a daily challenge counts went up
    this.total = 0;
    this.tally = new Map(); // kind -> { count, points }
    this.counts = { takedown: 0, triple: 0, escape: 0, autos: 0 }; // counted for the challenges (escapes pay too); autos: rivals wrecked (the star)
    this.throttleDist = 0;
    this.offThrottle = 0;
    this.combo = 0;
    this.lastPass = -Infinity;
    this.scratched = false;
    this.time = 0;
    this.driftDist = 0; // metres slid in the drift going on now (0: none)
    this.driftOff = 0;
    this.driftTotal = 0; // metres banked this race (the daily challenge counts them)
    this.onDrift = null; // ({ kind: 'bank' | 'lost', metres, points }) a drift ended
    this.onChain = null; // ({ type: 'link' | 'bank' | 'lost', n, points }) the stunt chain (race/StuntChain.js)
    this.chain = new StuntChain({ onEvent: (e) => this.onChain?.(e) });
  }

  /** Remember who is ahead at the start (the grid order). */
  start(vehicles, player) {
    this.player = player;
    this.rivals = vehicles.filter((v) => v !== player);
    this.ahead = new Map(this.rivals.map((v) => [v, v.progress > player.progress]));
    this.passedOnLap = new Map(); // rival -> player's lap when last paid for passing it
    this.lastProgress = player.progress;
  }

  _award(kind, points, label, count = 1) {
    const pts = Math.round(points * this.mult);
    this.total += pts;
    const t = this.tally.get(kind) || { count: 0, points: 0 };
    t.count += count;
    t.points += pts;
    this.tally.set(kind, t);
    this.onReward?.({ kind, points: pts, label });
    this.onStat?.();
  }

  /**
   * Per frame while racing. throttle: the accelerator is held; braking: the
   * brake is pressed.
   */
  update(dt, throttle, braking) {
    const p = this.player;
    this.time += dt;
    if (p.finished) {
      // The finish can arrive while the player is still holding drift.
      // Bank it before challenge stats and the results are calculated.
      this._endDrift(!!(p.driftWall || p.crash));
      this._payChain(this.chain.end()); // (over the line with it: it pays)
      return;
    }

    // ---- overtakes: a rival that was ahead is now behind, close by
    for (const r of this.rivals) {
      if (r.gone) continue; // a friend who quit is not an overtake
      const isAhead = r.finished || r.progress > p.progress;
      const was = this.ahead.get(r);
      this.ahead.set(r, isAhead);
      if (!was || isAhead || r.finished) continue;
      if (Math.abs(r.progress - p.progress) > PASS_RANGE) continue;
      // each rival pays once per lap: letting one by to pass it again earns nothing
      if (this.passedOnLap.get(r) === p.lapsDone) continue;
      this.passedOnLap.set(r, p.lapsDone);
      this.combo = this.time - this.lastPass < COMBO_WINDOW ? this.combo + 1 : 1;
      this.lastPass = this.time;
      if (this.combo === 3) this.counts.triple++;
      const label = this.combo <= COMBO_WORDS.length ? COMBO_WORDS[this.combo - 1] : `OVERTAKE ×${this.combo}`;
      this._award('overtake', REWARD.overtake + REWARD.combo * (this.combo - 1), label);
      this.chain.link('overtake');
    }

    // ---- full-throttle distance: forward progress with the accelerator
    // held; a brief lift is forgiven, a longer one or the brake breaks the run
    const moved = p.progress - this.lastProgress;
    this.lastProgress = p.progress;
    this.offThrottle = throttle ? 0 : this.offThrottle + dt;
    if (braking || this.offThrottle > LIFT_GRACE) this.throttleDist = 0;
    else if (moved > 0 && moved < 20) this.throttleDist += moved; // ignore teleports
    if (this.throttleDist >= THROTTLE_KM) {
      this.throttleDist -= THROTTLE_KM;
      this._award('throttleKm', REWARD.throttleKm, '1 KM FULL THROTTLE');
    }

    // ---- drifts: metres slid sideways-on, paid when the slide ends; a wall
    // (or a rescue) on the way loses the lot
    const sliding = p.driftAmt > 0.5 && Math.abs(p.driftAngle) > DRIFT_ANGLE && p.speedAbs > 8;
    if (sliding) {
      if (!this.driftDist) p.driftWall = false;
      this.driftDist += Math.min(p.speedAbs * dt, 3);
      this.driftOff = 0;
    } else if (this.driftDist && (this.driftOff += dt) > DRIFT_GRACE) this._endDrift();
    if (this.driftDist && (p.driftWall || p.crash || moved > 20)) this._endDrift(true);

    // ---- the stunt chain: its time waits while the next link is being made
    if (p.crash) this.chain.lose();
    else this._payChain(this.chain.update(dt, sliding || p.air || (p.draft || 0) > 0.2));
  }

  _payChain(done) {
    if (done) this._award('chain', done.points, `STUNT CHAIN ×${done.n}`);
  }

  _endDrift(lost = false) {
    const m = this.driftDist;
    this.driftDist = 0;
    this.driftOff = 0;
    if (lost) {
      if (m >= DRIFT_MIN) this.onDrift?.({ kind: 'lost', metres: m, points: 0 });
      return;
    }
    if (m < DRIFT_MIN) return;
    const mega = m >= MEGA_DRIFT;
    const pts = Math.min(DRIFT_CAP, m * REWARD.drift * (mega ? 1.5 : 1));
    this.driftTotal += m;
    this._award('drift', pts, `${mega ? 'MEGA ' : ''}DRIFT ${Math.round(m)} M`);
    this.onDrift?.({ kind: 'bank', metres: m, points: Math.round(pts * this.mult) });
    this.chain.link(mega ? 'megaDrift' : 'drift');
  }

  /** 0..1 progress of the current full-throttle kilometre (for the HUD meter). */
  get throttleFrac() {
    return Math.min(1, this.throttleDist / THROTTLE_KM);
  }

  /** A canister taken: counted (a daily challenge counts them), but worth no points (the user's call). */
  nitro() {
    const t = this.tally.get('nitro') || { count: 0, points: 0 };
    t.count++;
    this.tally.set('nitro', t);
    this.onStat?.();
  }

  /** A gold gift opened (the Christmas event's Park Street: race/gifts.js). */
  gift() {
    this._award('gift', REWARD.gift, 'GOLD GIFT');
  }

  /** Santa's sack opened (the last lap on Park Street: race/gifts.js). */
  sack() {
    this._award('sack', REWARD.sack, "SANTA'S SACK");
  }

  /** Back down after `secs` in the air (short hops pay nothing). */
  air(secs) {
    if (secs < 0.55 || this.player.finished) return;
    this._award('air', REWARD.air + REWARD.airPerSec * secs, `AIR ${secs.toFixed(1)} S`);
    this.chain.link('air');
  }

  perfectStart() {
    this._award('perfectStart', REWARD.perfectStart, 'PERFECT START');
  }

  bestLap() {
    this._award('bestLap', REWARD.bestLap, 'LAP RECORD');
  }

  lapLeader() {
    this._award('lapLeader', REWARD.lapLeader, 'LAP LEADER');
  }

  /** A wall or rival hit hard enough to dent the auto. */
  scratch() {
    this.scratched = true;
  }

  /** The player flipped a rival. */
  takedown() {
    this.counts.takedown++;
    this.counts.autos++;
    this.chain.link('takedown');
    this.onStat?.();
  }

  /** The player's guns wrecked a rival (a police unit: `cop`). It counts as a takedown for the challenges. */
  wrecked(o, cop = false) {
    this.counts.takedown++;
    if (!cop) this.counts.autos++;
    if (cop) this._award('copDown', REWARD.copDown, 'POLICE UNIT DOWN');
    else this._award('wreck', REWARD.wreck, 'WRECKED!');
    this.chain.link(cop ? 'copDown' : 'wreck');
  }

  /** Got away from a police chase at heat `level`. Returns the points (after the multiplier). */
  escape(level) {
    this.counts.escape++;
    const before = this.total;
    this._award('escape', REWARD.escape * (1 + level), 'ESCAPED!');
    this.chain.link('escape');
    return this.total - before;
  }

  /**
   * What the daily challenges count, so far in this race. With a finishing
   * position, the finish itself too (the race is only counted once finished).
   */
  stats(position) {
    const n = (k) => this.tally.get(k)?.count || 0;
    const s = {
      overtake: n('overtake'),
      nitro: n('nitro'),
      throttleKm: n('throttleKm'),
      lapLeader: n('lapLeader'),
      perfectStart: n('perfectStart'),
      wreck: n('wreck'),
      takedown: this.counts.takedown,
      autos: this.counts.autos,
      triple: this.counts.triple,
      driftM: Math.floor(this.driftTotal),
    };
    if (position) Object.assign(s, { finish: 1, place: position, podium: +(position <= 3), win: +(position === 1), clean: +!this.scratched });
    return s;
  }

  /**
   * End of race: finishing bonuses, then the itemised list for the results
   * screen. streak: result of Profile.recordRace(); challenges: what the
   * daily challenges paid for this race (Challenges.record), which is not
   * scaled by the difficulty; cup: { position, points } when this race ended
   * a cup; first: a new player's very first race (REWARD.firstRace); week:
   * raced on the track of the week (progress/comeback.js), the place pays twice.
   */
  finish(position, streak, { challenges, cup, first = false, stars = null, week = false } = {}) {
    const lapScale = 0.25 + this.laps * 0.25; // 1 lap 0.5x, 3 laps 1x, 5 laps 1.5x (the no-scratch bonus)
    const place = placePay(position, this.laps);
    this._award('place', place, `${position}${ordinal(position).toUpperCase()} PLACE`);
    if (week) this._award('week', place, 'TRACK OF THE WEEK ×2'); // (the place's coins once more)
    // (on the Christmas event's track the same award is the nice list: Nast's "record of behaviour", 1866)
    if (!this.scratched) this._award('noScratch', Math.round(REWARD.noScratch * lapScale), this.niceList ? 'NICE LIST!' : 'NO SCRATCH');
    if (first) this._award('firstRace', REWARD.firstRace, 'FIRST RACE BONUS');
    if (streak?.streakBonus) this._award('streak', REWARD.streak, 'WIN STREAK');
    if (cup) this._award('cup', cup.points, 'CUP BONUS');
    if (challenges?.total) {
      this.total += challenges.total;
      this.tally.set('challenge', { count: challenges.done.length, points: challenges.total });
    }
    // (stars: new ones, at their own price, as the daily challenges' isn't scaled by the difficulty)
    if (stars?.fresh) {
      this.total += stars.points;
      this.tally.set('stars', { count: stars.fresh, points: stars.points });
    }
    const t = (k) => this.tally.get(k);
    const lines = [];
    const add = (k, label) => t(k) && lines.push({ kind: k, label, count: t(k).count, points: t(k).points });
    add('place', `${position}${ordinal(position)} place finish`);
    add('week', 'Track of the week ×2');
    add('firstRace', 'First race bonus');
    if (cup) add('cup', `Cup bonus · ${cup.position}${ordinal(cup.position)} overall`);
    add('streak', `${streak?.streak ?? 0} wins in a row`);
    add('challenge', challenges?.sweep ? 'Daily challenges + sweep' : 'Daily challenges');
    add('stars', `New star${stars?.fresh > 1 ? 's' : ''}`);
    add('overtake', 'Overtakes');
    add('gift', 'Gold gifts');
    add('sack', "Santa's sack");
    add('throttleKm', 'Full-throttle kilometres');
    add('lapLeader', 'Laps led');
    add('bestLap', 'Lap records');
    add('perfectStart', 'Perfect start');
    add('drift', 'Drifts');
    add('air', 'Air time');
    add('chain', `Stunt chains${this.chain.best ? ` · best ×${this.chain.best}` : ''}`);
    add('escape', 'Police escapes');
    add('wreck', 'Rivals wrecked');
    add('copDown', 'Police units shot down');
    add('noScratch', this.niceList ? 'Nice list (no scratch)' : 'No scratch');
    return { lines, total: this.total, mult: this.mult, difficulty: this.difficulty, starter: this.starter };
  }

  /**
   * Wrecked (shot to pieces): the race is over, without a finish. What it
   * earned on the way is kept (no place bonus, no NO SCRATCH); cup: { position,
   * points } when this race ended a cup (it can't: a wreck isn't a finish, but
   * kept for symmetry with busted()).
   */
  wreckedOut(cup = null, why = 'Wrecked — no finishing bonus') {
    const t = (k) => this.tally.get(k);
    const lines = [];
    const add = (k, label) => t(k) && lines.push({ kind: k, label, count: t(k).count, points: t(k).points });
    add('overtake', 'Overtakes');
    add('gift', 'Gold gifts');
    add('sack', "Santa's sack");
    add('wreck', 'Rivals wrecked');
    add('copDown', 'Police units shot down');
    add('throttleKm', 'Full-throttle kilometres');
    add('lapLeader', 'Laps led');
    add('bestLap', 'Lap records');
    add('perfectStart', 'Perfect start');
    add('drift', 'Drifts');
    add('air', 'Air time');
    add('chain', `Stunt chains${this.chain.best ? ` · best ×${this.chain.best}` : ''}`);
    add('escape', 'Police escapes');
    lines.push({ kind: 'lost', label: why, count: 1, points: 0, lost: true });
    let total = this.total;
    if (cup) {
      const pts = Math.round(cup.points * this.mult);
      lines.unshift({ kind: 'cup', label: 'Cup bonus', count: 1, points: pts });
      total += pts;
    }
    return { lines, total, mult: this.mult, difficulty: this.difficulty, starter: this.starter };
  }

  /**
   * Caught by the police: the race's points are lost (they bank only at the
   * finish) and the fine comes off the wallet instead. fine: what was
   * actually taken (Profile.fine); cup: { position, points } when this race
   * ended a cup (its bonus still pays). The total is what to add (it can be
   * below zero: the fine is already gone from the wallet).
   */
  busted(fine, cup = null) {
    const lines = [];
    let total = 0;
    if (cup) {
      const pts = Math.round(cup.points * this.mult);
      lines.push({ kind: 'cup', label: `Cup bonus · ${cup.position}${ordinal(cup.position)} overall`, count: 1, points: pts });
      total += pts;
    }
    if (this.total > 0) lines.push({ kind: 'lost', label: 'Race points lost', count: 1, points: -this.total, lost: true });
    lines.push({ kind: 'fine', label: 'Police fine', count: 1, points: -fine });
    return { lines, total, fine, mult: this.mult, difficulty: this.difficulty, starter: this.starter };
  }
}
