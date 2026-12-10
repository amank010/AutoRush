/**
 * The rivals play along with what Rani and Ustaad teach (the user's asks, 10 Dec
 * 2026: "while all this tutorial happen i want other rival autos to cooperate
 * also with the tutorial so that new users can have the feel of how it will look
 * and work"; then, after trying it: "1 auto should purposely come in front of me
 * so rani can tell me to use nitro and hit him with high speed at the moment").
 * Single player, a new player's races (the talks' own), from the very first.
 *
 * Each lesson has two parts:
 *  - stage: a rival gets into place first, and the talk waits for it (up to
 *    STAGE_WAIT s after what brings the talk on): in front of the player, on its
 *    line and on the screen, for the nitro talk (ram it) and a weapon that fires
 *    ahead (shoot it); close behind it for grenades and mines. For a weapon the
 *    rival starts as the player nears the station (PRE_REACH), so it's there
 *    the moment the weapon is taken. A rival that's behind comes past on its
 *    nitro; one far in front eases right off for the player to catch it.
 *  - go: once the talk is over, the rival does its part:
 *    - ram: eases off and holds its line, never swerving out of the way, till
 *      the player rams it (Crashes: a takedown) or the lesson runs out;
 *    - shoot: keeps a few lengths in front, steady in its lane (no weaving, no
 *      firing back), and takes a little more from each hit (TAKEN) so a newcomer
 *      gets to see one go;
 *    - tail: sits on the player's tail, far enough back for a mine to arm
 *      before it gets there.
 *
 * AIDriver reads its `lesson` and does the driving; Combat holds a lesson
 * rival's fire and multiplies what it takes.
 */
export const LESSON = {
  ram: { time: 25, hold: 24, near: 300, back: 220 },
  shoot: { time: 30, hold: 20, ahead: 16, near: 300, back: 220 },
  tail: { time: 30, near: 260, back: 260 },
};
/** x the damage a rival takes while it's the one to shoot (the user's "continuous weapon attack" lesson). */
export const TAKEN = 1.6;
/** Which lesson goes with which talk. */
export const AFTER = { nitro: 'ram', weapon: 'shoot', grenade: 'tail', mine: 'tail' };
/** s the talk waits for its rival to be in place, once what brings it on has happened (then it comes without the rival's part). */
export const STAGE_WAIT = 9;
/** m before a weapon station that a rival starts getting into place for its talk. */
export const PRE_REACH = 170;
/** s a rival may take getting into place before it gives up (the player never got there, say). */
const STAGE_MAX = 45;

/** The talk a weapon brings on: grenades and mines their own, any other the one for firing ahead. */
export const talkFor = (weapon) => (weapon === 'grenade' || weapon === 'mine' ? weapon : 'weapon');

/**
 * Is a rival `gap` m in front of the player (- behind) where a lesson of `kind`
 * wants it for its talk? seen: it's on the screen.
 */
export function inPlace(kind, gap, seen) {
  if (kind === 'tail') return gap < -4 && gap > -30; // ("right on your tail")
  return gap > 8 && gap < 46 && !!seen;
}

/**
 * The rival a lesson of `kind` would use (pure, for the tests): from `others`,
 * each { v, gap } (m it is ahead of the player along the race, + in front), the
 * one quickest into place with the player at `ps` m/s. ram/shoot: in front (a
 * rival up ahead eases off for the player to catch it; one behind comes past on
 * its nitro); tail: behind (one in front drops back).
 */
export function pickPrey(kind, others, ps = 30) {
  const L = LESSON[kind];
  if (!L) return null;
  const close = Math.max(8, ps * 0.6); // m/s the player closes on one that's easing off
  const pass = Math.max(18, 60 - ps); // m/s one on its nitro comes past the player
  let best = null;
  let bestT = Infinity;
  for (const o of others) {
    let t = Infinity;
    if (kind === 'tail') {
      if (o.gap < -4 && -o.gap < L.back) t = Math.max(0, -o.gap - 40) / pass;
      else if (o.gap > 4 && o.gap < L.near) t = (o.gap + 20) / close;
    } else if (o.gap > 4 && o.gap < L.near) t = Math.max(0, o.gap - 40) / close;
    else if (o.gap < -4 && -o.gap < L.back) t = (-o.gap + L.hold) / pass;
    if (t < bestT) {
      bestT = t;
      best = o.v;
    }
  }
  return best;
}

export class Lessons {
  /** game: Game. seen(v): whether rival v is on the screen. */
  constructor(game, { seen = () => true } = {}) {
    this.game = game;
    this.seen = seen;
    // { key (the talk), kind, v, drv, t, phase: 'stage' | 'go', wait (s since what brings the talk on, null before), item }
    this.now = null;
  }

  /** The rivals that could play along, and how far each is in front of the player. */
  _others() {
    const g = this.game;
    const p = g.player;
    const out = [];
    for (const [v, drv] of g.ai || []) {
      if (v.police || v.remote || v.crash || v.wrecked || v.finished || v.absent || drv.lesson) continue;
      if (Math.abs(v.pos.y - p.pos.y) > 3) continue;
      out.push({ v, gap: v.progress - p.progress });
    }
    return out;
  }

  /** The lesson's rival is where its talk wants it. */
  get ready() {
    const L = this.now;
    return !!L && L.phase === 'stage' && inPlace(L.kind, L.v.progress - this.game.player.progress, L.kind === 'tail' || this.seen(L.v));
  }

  /** A rival is getting into place for another talk, or doing its part after one: no talk `key` meanwhile. */
  holds(key) {
    const L = this.now;
    return !!L && (L.phase === 'go' || L.key !== key);
  }

  /**
   * A rival into place for the talk `key`. now: what brings the talk on has
   * happened (its wait starts); else it's ahead of it (item: the weapon station
   * the player is nearing). False if there's no lesson for it, or no rival.
   */
  stage(key, { now = true, item = null } = {}) {
    const kind = AFTER[key];
    const g = this.game;
    if (!kind || g.net || g.state !== 'race') return false;
    const L = this.now;
    if (L) {
      if (L.phase !== 'stage' || L.key !== key) return false;
      if (now && L.wait === null) L.wait = 0;
      return true;
    }
    const v = pickPrey(kind, this._others(), Math.max(0, g.player.speed));
    if (!v) return false;
    const drv = g.ai.get(v);
    drv.lesson = { kind, d: v.proj.d, stage: true };
    this.now = { key, kind, v, drv, t: 0, phase: 'stage', wait: now ? 0 : null, item };
    return true;
  }

  /** The talk for `key` is over: its rival does its part. */
  go(key) {
    const L = this.now;
    if (!L || L.key !== key || L.phase !== 'stage' || this.game.state !== 'race') return false;
    L.phase = 'go';
    L.t = 0;
    L.drv.lesson.stage = false;
    if (L.kind === 'shoot') L.v.lessonTaken = TAKEN;
    return true;
  }

  /** Every frame of a race (game seconds). Over when it's done its job, or had its time. */
  update(dt) {
    const L = this.now;
    if (!L) return;
    const g = this.game;
    const p = g.player;
    L.t += dt;
    const out = L.v.crash || L.v.wrecked || L.v.finished || !g.ai.has(L.v);
    const over = g.state !== 'race' || p.finished || p.crash || p.wrecked;
    if (out || over) return this.end();
    // (its nitro, for getting into place or back past the player: a rival only has what it's earned,
    // and one with an empty tank never caught up for its talk)
    L.v.nitro = Math.max(L.v.nitro || 0, 0.6);
    if (L.phase === 'stage') {
      if (L.wait !== null) L.wait += dt;
      // (the station passed without the weapon: another time)
      else if (L.item && (!L.item.active || (p.proj.s - L.item.s > 12 && p.proj.s - L.item.s < 400))) return this.end();
      if (L.t > STAGE_MAX) this.end();
      return;
    }
    // (the grenades or mines all gone, a moment for the last to land)
    const spent = L.kind === 'tail' && !['grenade', 'mine'].includes(p.arms?.weapon) && (L.spentT = (L.spentT || 0) + dt) > 4;
    if (spent || L.t > LESSON[L.kind].time) this.end();
  }

  /** Back to racing as itself. */
  end() {
    const L = this.now;
    this.now = null;
    if (!L) return;
    L.drv.lesson = null;
    L.v.lessonTaken = undefined;
  }

  /** A new race, the menu: nothing going on. */
  reset() {
    this.end();
  }
}
