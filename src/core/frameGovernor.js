/**
 * Frame pacing and render resolution on phones and tablets.
 *
 * A phone is judged by how even its frames are as much as by how many: a
 * race at a ragged 40-odd frames a second (16 ms, 33 ms, 16 ms...) looks
 * worse than one at a steady 30. And a phone's GPU, not its CPU, is what
 * runs out first, mostly on pixels (2026-12-04 measurements: the scene's
 * drawing work halves from 2x to 1x resolution). So:
 *
 *  - frames are capped at 60 a second: a 90 or 120 Hz screen asks for
 *    more, and a frame that misses its slot then waits for the next,
 *    unevenly (skip());
 *  - sharp first (the user, 2026-12-05: a phone at 1.13x looked blurred next
 *    to the live game's 2x): a phone starts at its full resolution, and one
 *    that can't keep 60 a second is held to an even 30 at that sharpness
 *    before any pixels go;
 *  - every WINDOW seconds of racing, the mean frame time is judged against
 *    the frame rate: too slow even for 30 and the picture gets lighter
 *    (ops.lighter(): the camera passes, then resolution, down to the game's
 *    floor); smooth for a while and it gets heavier again (ops.heavier():
 *    resolution back up);
 *  - each step is a trial: one that didn't make frames faster is undone and
 *    not tried again (a phone held back by its CPU, or by battery saver, is
 *    slow at any resolution, and fewer pixels would only blur it); one up
 *    that cost the frame rate is undone, and that's the ceiling.
 *
 * The decisions are made here; what lighter / heavier / undo do is the
 * game's (Game._govern). Times in ms unless named otherwise.
 */
export const WINDOW = 2; // s of racing per judgement
const SLOW = 1.1; // mean frame time over the frame's slot: too slow
const SMOOTH = 1.04; // ...comfortably on time
const KEEP_DOWN = 0.92; // a step down must make frames at least 8% faster
const GOOD_WINDOWS = 3; // on time this many windows in a row before a step up
const GOOD_AFTER_DOWN = 10; // ...after a step down (that one may have been a heavy moment, the grid at the start)
const HITCH = 4; // a frame this many times the window's median is a hitch (a shader compiled, a texture), not the frame rate

export class FrameGovernor {
  constructor({ fps = 60 } = {}) {
    this.fps = fps;
    this.locked = false; // held at 30
    this.lastShown = null;
    this.sum = 0; // s
    this.n = 0;
    this.times = []; // this window's frames (s)
    this.trial = null; // { kind: 'down' | 'up', ft }
    this.downBlocked = false;
    this.upBlocked = false;
    this.good = 0;
    this.goodNeed = GOOD_WINDOWS;
    this.last = null; // the last decision, for the frame-rate readout
  }

  /** ms a frame has at this frame rate. */
  get interval() {
    return 1000 / this.fps;
  }

  /**
   * A display frame at `now` (the requestAnimationFrame time, ms): true to
   * skip it, it being too soon after the last one drawn for the frame rate.
   * (3 ms of slack: a 60 Hz screen's frames come a little early or late.)
   */
  skip(now) {
    if (this.lastShown !== null && now >= this.lastShown && now - this.lastShown < this.interval - 3) return true;
    this.lastShown = now;
    return false;
  }

  /**
   * One drawn frame, `raw` s after the last. active: a race is on the screen
   * (the menus are lighter than racing, and say nothing about it). ops:
   * { lighter(), heavier(), undo(kind) }, each returning whether it changed
   * anything. Returns what was decided ('down', 'up', 'undo-down',
   * 'undo-up', 'lock30') or null.
   */
  sample(raw, active, ops) {
    if (!active) {
      this.sum = this.n = 0;
      this.times.length = 0;
      return null;
    }
    const t = Math.min(raw, 0.25); // (a tab switch)
    this.sum += t;
    this.n++;
    this.times.push(t);
    if (this.sum < WINDOW) return null;
    const ft = steadyMean(this.times) * 1000;
    this.sum = this.n = 0;
    this.times.length = 0;
    return (this.last = this._judge(ft, ops) || this.last);
  }

  _judge(ft, ops) {
    const slot = this.interval;
    const trial = this.trial;
    this.trial = null;
    if (trial?.kind === 'down' && ft > trial.ft * KEEP_DOWN && ft > slot * SLOW * 0.98) {
      // no faster for it. Frames come in whole screen refreshes, so one step (28 ms of work
      // down to 20) can still show as 33 ms: a second step before deciding. Still nothing:
      // both put back, and no looking lower.
      if (!trial.second && ops.lighter()) {
        this.trial = { kind: 'down', ft: trial.ft, second: true };
        return 'down';
      }
      ops.undo('down');
      if (trial.second) ops.undo('down');
      this.downBlocked = true;
      return 'undo-down';
    }
    if (trial?.kind === 'up' && ft > slot * SLOW * 0.98) {
      ops.undo('up');
      this.upBlocked = true;
      return 'undo-up';
    }
    if (ft > slot * SLOW) {
      this.good = 0;
      // (sharp first: an even 30 at this resolution before any pixels go)
      if (!this.locked) {
        this.fps = 30;
        this.locked = true;
        this.goodNeed = GOOD_AFTER_DOWN;
        return 'lock30';
      }
      if (!this.downBlocked && ops.lighter()) {
        this.trial = { kind: 'down', ft };
        // (back up only after a long smooth stretch: no see-sawing)
        this.goodNeed = GOOD_AFTER_DOWN;
        return 'down';
      }
      return null;
    }
    if (ft < slot * SMOOTH && !this.upBlocked) {
      if (++this.good >= this.goodNeed) {
        this.good = 0;
        if (ops.heavier()) {
          this.trial = { kind: 'up', ft };
          return 'up';
        }
      }
    } else this.good = 0;
    return null;
  }
}

/** The mean frame time without the hitches: frames over HITCH times the median. */
export function steadyMean(times) {
  const sorted = times.slice().sort((a, b) => a - b);
  const cap = sorted[sorted.length >> 1] * HITCH;
  let sum = 0;
  let n = 0;
  for (const t of times) {
    if (t > cap) continue;
    sum += t;
    n++;
  }
  return n ? sum / n : sorted[sorted.length >> 1];
}

/**
 * The resolution a phone starts at: what it settled on last time (saved, between
 * floor and max), else its full resolution (sharp first: the governor takes pixels
 * away only from a phone that can't hold even 30 with them).
 */
export function startRatio({ max, floor, saved = null }) {
  if (Number.isFinite(saved) && saved > 0) return Math.min(max, Math.max(floor, saved));
  return max;
}
