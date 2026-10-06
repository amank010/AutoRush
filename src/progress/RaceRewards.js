import { ordinal } from '../ui/hud.js';

/** Points for everything the player can do in a race (before the difficulty multiplier). */
export const REWARD = {
  overtake: 50,
  combo: 25, // extra per overtake chained within COMBO_WINDOW of the last
  throttleKm: 100, // every kilometre flat out: throttle held the whole way
  nitro: 10,
  perfectStart: 50,
  bestLap: 100, // beat your own lap record on this track
  lapLeader: 50, // complete a lap in 1st
  noScratch: 150, // finish without hitting a wall or a rival hard (3 laps; scales with laps)
  streak: 750, // STREAK_WINS wins in a row
};
/** Finishing bonus by position, for a 3-lap race. */
export const PLACE = [500, 300, 200, 120, 80, 60, 40, 20];
export const DIFFICULTY_MULT = { easy: 0.8, normal: 1, hard: 1.5 };
const COMBO_WINDOW = 3.5; // seconds
const THROTTLE_KM = 1000; // metres
const LIFT_GRACE = 0.3; // seconds off the throttle before the run is broken
const PASS_RANGE = 40; // metres: only a real pass counts (not a rival being rescued far behind)
const COMBO_WORDS = ['OVERTAKE', 'DOUBLE OVERTAKE', 'TRIPLE OVERTAKE'];

/**
 * Keeps score during one race. Every award goes to onReward({ points, label,
 * kind }) straight away (for the HUD) and into a per-kind tally for the
 * results screen. Points are only banked in the profile when the race is
 * finished, so restarting a race to farm the start-line overtakes pays nothing.
 */
export class RaceRewards {
  constructor({ laps, difficulty, onReward, onStat }) {
    this.laps = laps;
    this.mult = DIFFICULTY_MULT[difficulty] ?? 1;
    this.difficulty = difficulty;
    this.onReward = onReward;
    this.onStat = onStat; // anything a daily challenge counts went up
    this.total = 0;
    this.tally = new Map(); // kind -> { count, points }
    this.counts = { takedown: 0, triple: 0 }; // counted for the challenges, worth no points
    this.throttleDist = 0;
    this.offThrottle = 0;
    this.combo = 0;
    this.lastPass = -Infinity;
    this.scratched = false;
    this.time = 0;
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
    if (p.finished) return;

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
  }

  /** 0..1 progress of the current full-throttle kilometre (for the HUD meter). */
  get throttleFrac() {
    return Math.min(1, this.throttleDist / THROTTLE_KM);
  }

  nitro() {
    this._award('nitro', REWARD.nitro, 'N₂O');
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
    this.onStat?.();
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
      takedown: this.counts.takedown,
      triple: this.counts.triple,
    };
    if (position) Object.assign(s, { finish: 1, podium: +(position <= 3), win: +(position === 1), clean: +!this.scratched });
    return s;
  }

  /**
   * End of race: finishing bonuses, then the itemised list for the results
   * screen. streak: result of Profile.recordRace(); challenges: what the
   * daily challenges paid for this race (Challenges.record), which is not
   * scaled by the difficulty; cup: { position, points } when this race ended
   * a cup.
   */
  finish(position, streak, { challenges, cup } = {}) {
    const lapScale = 0.25 + this.laps * 0.25; // 1 lap 0.5x, 3 laps 1x, 5 laps 1.5x
    const place = Math.round(PLACE[Math.min(position, PLACE.length) - 1] * lapScale);
    this._award('place', place, `${position}${ordinal(position).toUpperCase()} PLACE`);
    if (!this.scratched) this._award('noScratch', Math.round(REWARD.noScratch * lapScale), 'NO SCRATCH');
    if (streak?.streakBonus) this._award('streak', REWARD.streak, 'WIN STREAK');
    if (cup) this._award('cup', cup.points, 'CUP BONUS');
    if (challenges?.total) {
      this.total += challenges.total;
      this.tally.set('challenge', { count: challenges.done.length, points: challenges.total });
    }
    const t = (k) => this.tally.get(k);
    const lines = [];
    const add = (k, label) => t(k) && lines.push({ kind: k, label, count: t(k).count, points: t(k).points });
    add('place', `${position}${ordinal(position)} place finish`);
    if (cup) add('cup', `Cup bonus · ${cup.position}${ordinal(cup.position)} overall`);
    add('streak', `${streak?.streak ?? 0} wins in a row`);
    add('challenge', challenges?.sweep ? 'Daily challenges + sweep' : 'Daily challenges');
    add('overtake', 'Overtakes');
    add('throttleKm', 'Full-throttle kilometres');
    add('lapLeader', 'Laps led');
    add('bestLap', 'Lap records');
    add('perfectStart', 'Perfect start');
    add('nitro', 'N₂O collected');
    add('noScratch', 'No scratch');
    return { lines, total: this.total, mult: this.mult, difficulty: this.difficulty };
  }
}
