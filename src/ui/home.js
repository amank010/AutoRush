/**
 * The home's layout (2026-12-09, the "V1 route panel"): one of three, by the
 * window's shape, each drawn in design pixels and scaled to fit (home.css):
 *
 *   wide   a computer, a tablet on its side: logo and side menu on the left,
 *          the route beside them, the auto in the scene on the right;
 *   short  a phone on its side: the same, smaller;
 *   tall   a phone upright: the logo top left, the auto in the middle, the
 *          route and START at the bottom over a tab bar.
 *
 * It also places what floats over the scene (the auto's name plate, the sound
 * prompt, notices) in the space the route leaves, and writes that space on
 * #menu (--region-l/r/t/b) for the showroom camera (Game._menuRegion).
 */
export const DESIGN = {
  wide: { w: 960, h: 800 },
  short: { w: 800, h: 508 },
  // (upright: the track cards' photos 4:3 and START closer, so the auto shows between the logo
  // and the route: the user, 9 Dec 2026, "the ui in mobile aspect ratio ... looks messy")
  tall: { w: 460, h: 516 },
};

export class HomeLayout {
  constructor() {
    this.menu = document.getElementById('menu');
    this.stage = this.menu.querySelector('.home-stage');
    this.main = this.menu.querySelector('.home-main');
    this.start = this.menu.querySelector('.start-bar');
    this.plate = this.menu.querySelector('.auto-plate');
    this.wallet = this.menu.querySelector('.wallet-bar');
    this.notice = document.getElementById('notify');
    this.sound = document.getElementById('soundHint');
    document.body.append(this.sound);
    this.frame = 0;
    this.schedule = () => {
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.fit();
      });
    };
    this.observer = new ResizeObserver(this.schedule);
    for (const el of [this.menu, this.plate, this.wallet, this.sound]) this.observer.observe(el);
    new MutationObserver(this.schedule).observe(this.menu, { attributes: true, attributeFilter: ['class'] });
    window.visualViewport?.addEventListener('resize', this.schedule);
    addEventListener('resize', this.schedule);
    document.fonts.ready.then(this.schedule);
    this.schedule();
  }

  /** The layout for a window of W x H CSS pixels. */
  static layoutFor(W, H) {
    if (W / H <= 0.8) return 'tall';
    return H < 560 ? 'short' : 'wide';
  }

  fit() {
    const W = this.menu.clientWidth;
    const H = this.menu.clientHeight;
    if (!W || !H) return;
    // (the notch and the home bar: a probe padded by the safe-area insets)
    if (!this.probe) {
      this.probe = document.createElement('div');
      this.probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      this.menu.append(this.probe);
    }
    const css = getComputedStyle(this.probe);
    const safe = (side) => parseFloat(css[`padding${side[0].toUpperCase()}${side.slice(1)}`]) || 0;
    const layout = HomeLayout.layoutFor(W, H);
    const d = DESIGN[layout];
    if (this.menu.dataset.homeLayout !== layout) this.menu.dataset.homeLayout = layout;
    let s;
    let left;
    let top;
    if (layout === 'tall') {
      s = Math.min(W / d.w, (H * 0.7) / d.h);
      left = (W - d.w * s) / 2;
      top = H - d.h * s - safe('bottom');
    } else {
      const share = layout === 'wide' ? 0.76 : 0.8;
      s = Math.min(H / d.h, (W * share) / d.w, layout === 'wide' ? 1.5 : 1.2);
      left = Math.max(layout === 'wide' ? 18 : 8, safe('left') + 4);
      // the auto's plate beside the panel: in two rows if one would come out
      // too small, and the panel smaller still if even that would not fit
      const mainR = this._design(this.main).r;
      const free = (k) => W - Math.max(8, safe('right')) - (left + mainR * k + 8);
      this.plate.classList.remove('stack');
      this.plate.style.width = '';
      if (layout !== 'wide' && free(s) < this.plate.offsetWidth * 0.62) this._stack();
      const need = this.plate.offsetWidth * 0.5;
      if (free(s) < need) s = (W - Math.max(8, safe('right')) - left - 8 - need) / mainR;
      top = (H - d.h * s) / 2;
    }
    s = Math.max(0.4, s);
    // the wallet: as big as the panel's type, never wider than the free top row
    let ws = Math.min(1, Math.max(0.62, s * (layout === 'wide' ? 1 : 0.95)));
    if (layout !== 'tall') ({ s, top, ws } = this._clearWallet(W, H, s, left, top, ws, d, safe));
    this.scale = s;
    this.menu.style.setProperty('--hs', s.toFixed(4));
    this.stage.style.left = `${left.toFixed(1)}px`;
    this.stage.style.top = `${top.toFixed(1)}px`;
    // (upright: the logo goes to the top of the screen, outside the panel)
    if (layout === 'tall') this.menu.style.setProperty('--tall-logo-gap', `${((top - 12 - safe('top')) / s).toFixed(1)}px`);
    if (layout === 'tall') {
      // (upright: beside the logo, smaller still if the chips need it: a big wallet, the free box's timer)
      const logo = this.menu.querySelector('.home-top .logo')?.getBoundingClientRect();
      const room = W - Math.max(14, safe('right')) - (logo ? logo.right + 8 : 8);
      const natural = this.wallet.offsetWidth;
      if (natural * ws > room) ws = Math.max(0.5, room / natural);
    }
    this.menu.style.setProperty('--ws', ws.toFixed(3));
    this._float(layout, W, H, s);
    // (for what else sits on the home and must fit round it: the Doomsday card, ui/doomsday.js)
    this.menu.dispatchEvent(new CustomEvent('homefit', { detail: { layout, scale: s } }));
  }

  /** An element's box in the stage's design pixels (offsets ignore the scale). */
  _design(el) {
    let l = 0;
    let t = 0;
    for (let e = el; e && e !== this.stage; e = e.offsetParent) {
      l += e.offsetLeft;
      t += e.offsetTop;
    }
    return { l, t, r: l + el.offsetWidth, b: t + el.offsetHeight };
  }

  /** The plate in two rows: the auto's name between its arrows, the book and the garage under them. */
  _stack() {
    this.plate.classList.add('stack');
    const prev = this.plate.querySelector('#prevAuto');
    const next = this.plate.querySelector('#nextAuto');
    const cs = getComputedStyle(this.plate);
    const edge = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
    this.plate.style.width = `${Math.ceil(next.offsetLeft + next.offsetWidth - prev.offsetLeft + 2 * edge)}px`;
  }

  /**
   * On its side, the country tabs run up to the top of the screen, where the
   * wallet is: the "more soon" tab to its globe, then a smaller wallet, then
   * (if the chips still meet the tabs) the panel moved down under the wallet.
   */
  _clearWallet(W, H, s, left, top, ws, d, safe) {
    const tabs = this.menu.querySelector('#countryTabs');
    const last = () => [...tabs.children].filter((c) => c.offsetWidth).at(-1);
    this.menu.classList.remove('tight-tabs');
    if (!last()) return { s, top, ws };
    const right = Math.max(14, safe('right'));
    const wTop = Math.max(12, safe('top'));
    const N = this.wallet.offsetWidth;
    const meets = (k, t, w) => left + this._design(last()).r * k + 8 > W - right - N * w && t + this._design(tabs).t * k < wTop + this.wallet.offsetHeight * w;
    if (!meets(s, top, ws)) return { s, top, ws };
    this.menu.classList.add('tight-tabs');
    if (!meets(s, top, ws)) return { s, top, ws };
    const fit = (W - right - (left + this._design(last()).r * s + 8)) / N;
    if (fit >= 0.55) return { s, top, ws: Math.min(ws, fit) };
    // (under the wallet: the panel as big as the height left allows)
    const below = wTop + this.wallet.offsetHeight * ws + 4;
    const t0 = this._design(tabs).t;
    s = Math.max(0.4, Math.min(s, (H - Math.max(4, safe('bottom')) - below) / (d.h - t0)));
    return { s, top: Math.max((H - d.h * s) / 2, below - t0 * s), ws };
  }

  /** The name plate, the sound prompt and notices in the space the route leaves; that space for the camera. */
  _float(layout, W, H, s) {
    const main = this.main.getBoundingClientRect();
    const start = this.start.getBoundingClientRect();
    const wallet = this.wallet.getBoundingClientRect();
    const pw = this.plate.offsetWidth;
    const ph = this.plate.offsetHeight;
    let region;
    if (layout === 'tall') {
      this.plate.style.setProperty('--ps', s.toFixed(3));
      const bottom = main.top - 10;
      this.plate.style.left = `${(W - pw) / 2}px`;
      this.plate.style.top = `${bottom - ph}px`;
      const logo = this.menu.querySelector('.home-top').getBoundingClientRect();
      region = { l: 8, r: W - 8, t: Math.max(wallet.bottom, logo.bottom * 0.7) + 4, b: bottom - ph * s - 4 };
      // (the sound prompt beside the logo, under the chips, when it fits there: off the auto)
      const l = (this.menu.querySelector('.home-top .logo')?.getBoundingClientRect().right ?? logo.right) + 8;
      if (this.sound.offsetWidth && this.sound.offsetWidth <= W - 8 - l) this._hint((l + W - 8) / 2, wallet.bottom + 6, l, W - 8);
      else this._hint(W / 2, Math.max(wallet.bottom, logo.bottom) + 8, 8, W - 8);
    } else {
      const l = main.right + 8;
      const cx = (l + W) / 2;
      // (a narrow free side: the plate shrinks to fit it)
      const ps = Math.max(0.5, Math.min(s, (W - 8 - l) / pw));
      this.plate.style.setProperty('--ps', ps.toFixed(3));
      const half = (pw * ps) / 2;
      const centre = Math.max(l + half, Math.min(W - 8 - half, cx));
      this.plate.style.left = `${centre - pw / 2}px`;
      // (a computer: the card's foot level with the links under START, so it takes the room
      // under the auto rather than the auto's)
      const foot = layout === 'wide' ? Math.max(start.bottom, main.bottom) : start.bottom;
      this.plate.style.top = `${foot - ph}px`;
      region = { l, r: W - 8, t: wallet.bottom + 6, b: foot - ph * ps - 8 };
      this._hint(cx, wallet.bottom + 10, l, W - 8);
    }
    for (const k of ['l', 'r', 't', 'b']) this.menu.style.setProperty(`--region-${k}`, `${Math.round(region[k])}`);
    // notices: under the wallet, over the scene's free side
    const noteW = Math.min(420, region.r - region.l - 16, W - 24);
    this.notice.style.setProperty('--home-note-width', `${Math.max(240, noteW)}px`);
    this.notice.style.setProperty('--home-note-x', `${(region.l + region.r) / 2}px`);
    this.notice.style.setProperty('--home-note-y', `${region.t + (layout === 'short' ? 4 : 44)}px`);
  }

  /** The sound prompt, centred on x, kept between l and r. */
  _hint(x, y, l, r) {
    const w = this.sound.offsetWidth || 300;
    x = Math.max(8, Math.min(r - w, Math.max(l, x - w / 2)));
    document.body.style.setProperty('--home-hint-x', `${Math.round(x)}px`);
    document.body.style.setProperty('--home-hint-y', `${Math.round(y)}px`);
  }
}
