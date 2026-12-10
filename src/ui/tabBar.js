/**
 * An upright phone's tab bar (the home's menu, #homeNav), kept along the bottom
 * in every section: the home, the garage, Online, and over the missions, ranks
 * and settings pop-ups, the section it's on lit (the user, 10 Dec 2026: "let it
 * be there, so user will navigate through it in all sections"). Before, the
 * garage and Online covered it and the pop-ups dimmed it.
 *
 * On an upright phone #homeNav moves out of the home's stage into #tabBar, fixed
 * along the bottom and scaled as the stage is (ui/home.js, home.css); on its
 * side or on a computer it goes back into the stage as the side menu. A tab
 * from another section first leaves that one as its Back or CLOSE would
 * (onLeave), then the tab's own handler runs. Game._tabBarTick: every frame.
 */
import { HomeLayout, DESIGN } from './home.js';

export class TabBar {
  /** onLeave(id): out of the section on screen, for tab `id`'s own handler to take over. */
  constructor({ onLeave = null } = {}) {
    this.nav = document.getElementById('homeNav');
    this.anchor = this.nav.previousElementSibling; // (the home's logo: the side menu goes back after it)
    this.bar = document.createElement('div');
    this.bar.id = 'tabBar';
    this.bar.className = 'tab-bar hidden';
    document.body.append(this.bar);
    this.tall = false;
    this.shown = false;
    this.under = false;
    this.scale = 0;
    this.on = 'navRace';
    // (capture: before the tab's own handler)
    this.nav.addEventListener(
      'click',
      (e) => {
        const tab = e.target.closest?.('.nav-item');
        if (!tab || !this.shown) return;
        if (tab.id === this.on) {
          e.stopPropagation(); // (already there)
          return;
        }
        onLeave?.(tab.id);
      },
      true
    );
  }

  /**
   * show: a section the bar belongs on (Game); on: the id of its tab; under: something
   * else is up over it (a gift, a dialog, the news): the bar goes under that one's
   * backdrop, as the menu did before.
   */
  update(show, on, under = false) {
    const W = innerWidth;
    const H = innerHeight;
    const tall = HomeLayout.layoutFor(W, H) === 'tall';
    if (tall !== this.tall) {
      this.tall = tall;
      if (tall) this.bar.append(this.nav);
      else this.anchor.after(this.nav);
    }
    if (tall) {
      // (as ui/home.js scales the upright stage)
      const d = DESIGN.tall;
      const s = Math.max(0.4, Math.min(W / d.w, (H * 0.7) / d.h));
      if (Math.abs(s - this.scale) > 1e-4) {
        this.scale = s;
        document.body.style.setProperty('--tabs-s', s.toFixed(4));
      }
    }
    show = show && tall;
    if (show !== this.shown) {
      this.shown = show;
      this.bar.classList.toggle('hidden', !show);
      document.body.classList.toggle('tabs', show);
    }
    under = show && under;
    if (under !== this.under) {
      this.under = under;
      this.bar.classList.toggle('under', under);
    }
    if (on !== this.on) {
      this.nav.querySelector(`#${this.on}`)?.classList.remove('on');
      this.nav.querySelector(`#${this.on}`)?.removeAttribute('aria-current');
      this.on = on;
      const tab = this.nav.querySelector(`#${on}`);
      tab?.classList.add('on');
      tab?.setAttribute('aria-current', 'page');
    }
  }
}
