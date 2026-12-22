import { COMPACT_QUERY } from './hud.js';
import { CHAIN } from '../race/StuntChain.js';
const $ = (id) => document.getElementById(id);

/** Points as players read them here: 12,340 and 1,20,000 (Indian grouping). */
export const fmtPts = (n) => Math.round(n).toLocaleString('en-IN');


const compact = matchMedia(COMPACT_QUERY);

/**
 * The in-race points box: a counter that rolls up to the race total, a feed
 * of "+50 OVERTAKE" chips beneath it, and the full-throttle kilometre meter.
 * Every per-frame write is skipped unless the value changed, and the meter
 * moves with a transform, so this costs next to nothing while racing.
 */
export class PointsHUD {
  constructor() {
    this.num = $('ptsNum');
    this.main = this.num.parentElement;
    this.fill = $('cleanFill');
    this.meter = this.fill.closest('.clean-meter');
    this.feed = $('ptsFeed');
    this.box = $('ptsBox');
    this.chainRow = $('chainRow'); // (the stunt chain, in the throttle meter's place while one is on)
    this.chainNum = $('chainNum');
    this.chainFill = $('chainFill');
    this.reset();
  }

  reset() {
    this.target = 0;
    this.shown = 0;
    this.lastText = '';
    this.lastFrac = -1;
    this.feed.textContent = '';
    this.main.classList.remove('bump'); // would replay when the HUD reappears
    this.meter.classList.remove('reset');
    this._text('0');
    this._meter(0);
    clearTimeout(this.lostT);
    this.chainN = 0;
    this.chainF = -1;
    this.box.classList.remove('chaining');
    this.chainRow.className = 'chain-row';
  }

  /** Per frame: the stunt chain (race/StuntChain.js): n links, frac of its time left. */
  chain(n, frac) {
    if (n !== this.chainN) {
      const was = this.chainN;
      this.chainN = n;
      if (n >= CHAIN.show) {
        clearTimeout(this.lostT);
        this.chainNum.textContent = `×${n}`;
        this.chainRow.className = `chain-row${n >= 8 ? ' t3' : n >= 5 ? ' t2' : ''}`;
        this.box.classList.add('chaining');
        if (n > was) {
          void this.chainRow.offsetWidth;
          this.chainRow.classList.add('up');
        }
      } else if (!this.chainRow.classList.contains('lost')) this.box.classList.remove('chaining');
    }
    if (n >= CHAIN.show && Math.abs(frac - this.chainF) > 0.004) {
      this.chainF = frac;
      this.chainFill.style.transform = `scaleX(${frac.toFixed(3)})`;
    }
  }

  /** It was lost: its row says so for a moment. (Paid: the coins' chip says it.) */
  chainEvent(e) {
    if (e.type !== 'lost' || e.n < CHAIN.min) return;
    this.chainN = 0;
    this.chainF = -1;
    this.chainNum.textContent = 'LOST';
    this.chainRow.className = 'chain-row lost';
    this.box.classList.add('chaining');
    clearTimeout(this.lostT);
    this.lostT = setTimeout(() => {
      this.chainRow.className = 'chain-row';
      if (this.chainN < CHAIN.show) this.box.classList.remove('chaining');
    }, 1100);
  }

  /**
   * A reward from RaceRewards: { points, label, kind }. withChip: false when a call-out already
   * says what paid (getting away: ESCAPED! +300), so it's only counted.
   */
  add({ points, label, kind }, withChip = true) {
    this.target += points;
    if (!withChip) {
      this.main.classList.remove('bump');
      void this.main.offsetWidth;
      this.main.classList.add('bump');
      return;
    }
    const chip = document.createElement('div');
    chip.className = `pts-chip ${kind}${points >= 100 ? ' big' : ''}`;
    const b = document.createElement('b');
    b.textContent = '+' + fmtPts(points);
    const span = document.createElement('span');
    span.textContent = label;
    chip.append(b, span);
    chip.addEventListener('animationend', () => {
      chip.remove();
      this.onChange?.();
    }, { once: true });
    this.feed.prepend(chip);
    while (this.feed.children.length > (compact.matches ? 2 : 3)) this.feed.lastElementChild.remove();
    this.onChange?.(); // (the HUD keeps the ticker clear of a banner: HUD.restack)
    this.main.classList.remove('bump');
    void this.main.offsetWidth; // restart the bump animation
    this.main.classList.add('bump');
  }

  /** Nitro earned by driving that pays no coins (a near miss: race/NitroEarn.js): "+10% NEAR MISS", in green. */
  nitro(label, amount) {
    const chip = document.createElement('div');
    chip.className = 'pts-chip nitro-gain';
    const b = document.createElement('b');
    b.textContent = `+${Math.round(amount * 100)}%`;
    const span = document.createElement('span');
    span.textContent = label;
    chip.append(b, span);
    chip.addEventListener('animationend', () => {
      chip.remove();
      this.onChange?.();
    }, { once: true });
    this.feed.prepend(chip);
    while (this.feed.children.length > (compact.matches ? 2 : 3)) this.feed.lastElementChild.remove();
    this.onChange?.();
  }

  update(dt, frac) {
    if (this.shown < this.target) {
      this.shown = Math.min(this.target, this.shown + Math.max(40 * dt, (this.target - this.shown) * Math.min(1, dt * 6)));
      this._text(fmtPts(this.shown));
    }
    // the full-throttle meter snapping back to empty flashes red
    if (frac === 0 && this.lastFrac > 0.12) {
      this.meter.classList.remove('reset');
      void this.meter.offsetWidth;
      this.meter.classList.add('reset');
    }
    if (Math.abs(frac - this.lastFrac) > 0.004 || (frac === 0 && this.lastFrac !== 0)) this._meter(frac);
  }

  _text(t) {
    if (t === this.lastText) return;
    this.lastText = t;
    this.num.textContent = t;
  }

  _meter(f) {
    this.lastFrac = f;
    this.fill.style.transform = `scaleX(${f.toFixed(3)})`;
  }
}
