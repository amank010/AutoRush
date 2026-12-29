/**
 * A computer with a fast screen (90 Hz and up: a MacBook Pro's 120) that can't quite draw a frame
 * for every refresh shows 100 of 120, one frame for one refresh and the next for two, and that
 * unevenness is what is felt ("dont feel smooth/stable", the user, 29 Dec 2026, at 100 FPS), not
 * the rate. So in a steady race what costs the most for the least to see is let go, one thing at a
 * time, each kept only if it helped; and a computer still far off its screen's rate after that is
 * paced at every other refresh, all of them even.
 *
 * steps: [{ name, on() (true if it changed anything), off() }], lightest to see first.
 */
export const FAST = 83; // Hz: from here a screen is a fast one
const SHORT = 1.07; // a mean frame this many refreshes long: some are being missed
const FAR = 1.33; // … and this long: under three in four of the screen's rate
const HELPED = 0.97; // a step has to bring the frame time to this share of what it was
const TRIES = 2; // times it is paced before it stays so

export class FastScreen {
  constructor(steps) {
    this.steps = steps;
    this.next = 0;
    this.trial = null; // { step, ft }
    this.paced = false;
    this.tries = 0;
    this.lastShown = null;
  }

  /** A race starting: whole rate again (whatever else was slowing the computer may be over). */
  race() {
    this.trial = null;
    if (this.tries < TRIES) this.paced = false;
  }

  /** ft: the mean frame time (s) over a few steady seconds of a race; hz: the screen's. What was decided, or null. */
  judge(ft, hz) {
    if (hz < FAST || this.paced) return null;
    const refreshes = ft * hz;
    const t = this.trial;
    this.trial = null;
    let undone = null;
    if (t && ft > t.ft * HELPED) {
      t.step.off();
      undone = `undo-${t.step.name}`;
    }
    if (refreshes <= SHORT) return undone;
    while (this.next < this.steps.length) {
      const step = this.steps[this.next++];
      if (!step.on()) continue;
      this.trial = { step, ft };
      return step.name;
    }
    if (refreshes <= FAR) return undone;
    this.paced = true;
    this.tries++;
    return 'paced';
  }

  /** A display frame at `now` (ms): true to skip it (paced: every other one is). */
  skip(now, hz) {
    if (!this.paced) return false;
    const slot = 2000 / hz;
    if (this.lastShown !== null && now >= this.lastShown && now - this.lastShown < slot * 0.8) return true;
    this.lastShown = now;
    return false;
  }
}
