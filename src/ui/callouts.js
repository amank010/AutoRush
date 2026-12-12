/**
 * The race's call-outs (RED LIGHT JUMPED!, + N₂O, HEAT 2!, LAP 1:06.52…)
 * share one line in the middle of the screen. They used to overwrite each
 * other mid-animation; now they queue and come one after another, quickly:
 * one on its own plays out in full, one with others waiting behind it gives
 * way after MIN_SHOW s with a quick fade. Nothing waits for long (a call-out
 * past STALE s is old news and dropped), the same words never queue twice,
 * and while a big centre pop plays (3-2-1, चलो!, ESCAPED!) they hold back,
 * since it covers that part of the screen.
 *
 * Pure logic (no DOM): show(item) and out(item) are what the HUD does with
 * the element; time is passed in, so the tests drive it.
 */
export const CALLOUT = {
  FULL: 1.6, // s: one call-out's whole animation (styles.css .toast.show)
  MIN_SHOW: 0.75, // s on screen before it gives way to the next
  FADE: 0.14, // s of the quick fade when it does (.toast.out)
  STALE: 2.5, // s a call-out may wait before it's dropped
  MAX: 3, // waiting, at most (the oldest goes)
};

export class Callouts {
  constructor({ show, out }) {
    this.show = show;
    this.out = out;
    this.reset();
  }

  /** Nothing on, nothing waiting (a new race, the HUD hidden). */
  reset() {
    this.queue = [];
    this.cur = null;
    this.leaving = null;
  }

  get busy() {
    return !!(this.cur || this.leaving || this.queue.length);
  }

  push(text, cls, now) {
    if (this.cur?.text === text && now - this.cur.at < CALLOUT.MIN_SHOW) return; // (said just now)
    const twin = this.queue.find((q) => q.text === text);
    if (twin) {
      twin.at = now;
      twin.cls = cls;
    } else {
      this.queue.push({ text, cls, at: now });
      while (this.queue.length > CALLOUT.MAX) this.queue.shift();
    }
  }

  /** Take back call-outs no longer true (test(text)): waiting ones go, one on screen fades now. */
  drop(test, now) {
    this.queue = this.queue.filter((q) => !test(q.text));
    if (this.cur && test(this.cur.text)) {
      this.out(this.cur);
      this.leaving = { until: now + CALLOUT.FADE };
      this.cur = null;
    }
  }

  /** Per frame. blocked: a centre pop is playing. */
  update(now, blocked = false) {
    const C = CALLOUT;
    if (this.leaving && now >= this.leaving.until) this.leaving = null;
    if (this.cur && now - this.cur.at >= C.FULL) this.cur = null;
    this.queue = this.queue.filter((q) => now - q.at <= C.STALE);
    if (!this.queue.length || this.leaving || blocked) return;
    if (this.cur) {
      if (now - this.cur.at < C.MIN_SHOW) return;
      // (others waiting: a quick fade, then the next)
      this.out(this.cur);
      this.leaving = { until: now + C.FADE };
      this.cur = null;
      return;
    }
    const next = this.queue.shift();
    next.at = now;
    this.cur = next;
    this.show(next);
  }
}
