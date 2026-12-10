import { goalProgress, starCount, DIFF_NAME } from '../progress/stars.js';

/**
 * The track's three star goals on screen in a race (the user, 9 Dec 2026, of the one line
 * "★ TOP 3 ☆ OVERTAKE 3 ★ WIN" across the start: "not understandable and not readable;
 * align them vertically ... with bar completed, small text and bar"). One under another,
 * each a star, a few words and a small bar, under the race's place and time: through the
 * countdown, and back for a moment when one moves on (a rival wrecked). The results show
 * the same three with how far the race got (Game._resultStars).
 */
export class StarCard {
  constructor(hud) {
    const el = (this.el = document.createElement('div'));
    el.className = 'star-card';
    el.hidden = true;
    el.setAttribute('role', 'status');
    el.innerHTML = '<div class="sc-head"><i class="sc-star" aria-hidden="true"></i><span class="sc-title">STAR GOALS</span><b class="sc-count"></b></div><ol class="sc-list"></ol>';
    hud.append(el);
    this.hud = hud;
    this.list = el.querySelector('.sc-list');
    this.count = el.querySelector('.sc-count');
    this.title = el.querySelector('.sc-title');
    this.timer = 0;
    this.outTimer = 0;
  }

  /**
   * goals: progress/stars.js starGoals(); bits: the stars earned there before; stats: the race
   * so far (null on the grid); hold: s on screen (0: till hide()); focus: the goal that just moved.
   */
  show(goals, bits, stats = null, { hold = 0, focus = -1 } = {}) {
    this.list.innerHTML = goals
      .map((g, i) => {
        const had = (bits >> i) & 1;
        const pr = goalProgress(g, stats);
        const met = had || (stats && g.id === 'wreck' && pr.k >= 1);
        const k = had ? 1 : pr.k;
        return `<li class="${had ? 'had' : ''}${met ? ' met' : ''}${i === focus ? ' focus' : ''}"><i class="sc-star" aria-hidden="true"></i><div class="sc-body"><span>${g.line || g.text}</span><div class="sc-bar"><b style="width:${(k * 100).toFixed(0)}%"></b></div></div><em>${had ? 'DONE' : pr.text}</em></li>`;
      })
      .join('');
    this.count.textContent = `${starCount(bits)}/3`;
    // (whose three: the race's difficulty, progress/stars.js)
    this.title.textContent = goals[0]?.diff ? `STARS · ${DIFF_NAME[goals[0].diff].toUpperCase()}` : 'STAR GOALS';
    this.el.setAttribute('aria-label', `Star goals: ${goals.map((g) => g.text).join(', ')}`);
    this._place();
    requestAnimationFrame(() => this._place()); // (on the grid the race's HUD is laid out just after)
    clearTimeout(this.timer);
    clearTimeout(this.outTimer);
    const was = !this.el.hidden && !this.el.classList.contains('out');
    this.el.hidden = false;
    if (!was) {
      this.el.classList.remove('out');
      void this.el.offsetWidth; // (the slide in, again)
      this.el.classList.add('in');
    }
    if (hold) this.timer = setTimeout(() => this.hide(), hold * 1000);
  }

  /** Slide it away (now: gone at once). */
  hide(now = false) {
    clearTimeout(this.timer);
    if (this.el.hidden) return;
    if (now) {
      this.el.hidden = true;
      this.el.classList.remove('in', 'out');
      return;
    }
    this.el.classList.add('out');
    clearTimeout(this.outTimer);
    this.outTimer = setTimeout(() => {
      this.el.hidden = true;
      this.el.classList.remove('in', 'out');
    }, 320);
  }

  /** Under the race's place and time, lined up with them. */
  _place() {
    const info = this.hud.querySelector('.race-info')?.getBoundingClientRect();
    if (!info || !info.height) return;
    this.el.style.left = `${Math.round(info.left)}px`;
    this.el.style.top = `${Math.round(info.bottom + 10)}px`;
  }
}
