import { itchUrl, SEEN_KEY } from '../core/siteLinks.js';

/**
 * "New update" card on the home screen: what is new, for a few seconds,
 * with a link to the Support page. It comes by itself a few times and then
 * stops, and stops for good on a date, so nothing has to be taken down later:
 * a new announcement is a new NEWS entry (a new id shows again to everyone).
 */
export const NEWS = { id: 'chat-voice-2026-11', until: '2026-12-15', shows: 3, ms: 3000 };
const KEY = 'autorush.news';
const IST = 5.5 * 3600e3;

/** How many times this announcement has been shown (0 for anything odd saved). */
const seenOf = (state, news = NEWS) => (state?.id === news.id && Number.isInteger(state.seen) && state.seen > 0 ? state.seen : 0);

/** Is the card due? state: what was saved ({ id, seen, closed }); today: 'YYYY-MM-DD' in India. */
export function newsDue(state, today, news = NEWS) {
  if (today > news.until) return false;
  if (!state || state.id !== news.id) return true; // (a new announcement)
  return state.closed !== true && seenOf(state, news) < news.shows;
}

export function indiaDay(now = Date.now()) {
  return new Date(now + IST).toISOString().slice(0, 10);
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s && typeof s === 'object' ? s : null;
  } catch {
    return null;
  }
}

function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage blocked: it may show again next visit */
  }
}

export class NewsCard {
  /**
   * mode: where the game runs (siteLinks.linkMode): 'site' links to the
   * Support page here, 'itch' to autorush.autos in a new tab, 'other' (a
   * portal that allows no links out) has none. onClose(): it went.
   */
  constructor({ mode, onClose } = {}) {
    this.root = document.getElementById('news');
    this.timer = document.getElementById('newsTimer');
    this.onClose = onClose;
    this.visible = false;
    const link = document.getElementById('newsSupport');
    if (mode === 'other') link?.closest('.news-foot')?.remove();
    else if (link) {
      if (mode === 'itch') {
        const url = new URL(itchUrl(link.getAttribute('href')));
        url.searchParams.set('utm_campaign', 'update_news');
        link.href = url.href;
        link.target = '_blank';
        link.rel = 'noopener';
      }
      link.addEventListener('click', () => {
        // (the Support page has been seen: the menu's dot can go, as it does for the menu's own link)
        try {
          localStorage.setItem(SEEN_KEY, '1');
        } catch {
          /* storage blocked */
        }
        document.querySelector('#siteLinks .support-dot')?.remove();
        this.close();
      });
    }
    document.getElementById('newsClose').addEventListener('click', () => {
      this.close(true);
    });
    // the bar along the bottom drains in NEWS.ms; when it runs out, the card goes
    // (hovering it, or a key in it, holds the bar: see styles.css)
    this.timer.addEventListener('animationend', () => this.close());
    // anything done elsewhere (a tap, a key) is the player moving on
    this._away = (e) => {
      if (!this.visible || this.root.contains(e.target)) return;
      if (e.type === 'keydown' && (e.key === 'Tab' || e.key === 'Shift')) return;
      this.close();
    };
  }

  /** Show it if it is due (once a visit at most). force: show it anyway (?news=1). */
  maybeShow({ force = false, now = Date.now() } = {}) {
    if (this.shownThisVisit || !this.root) return false;
    const state = load();
    if (!force && !newsDue(state, indiaDay(now))) return false;
    this.shownThisVisit = true;
    save({ id: NEWS.id, seen: seenOf(state) + 1, closed: false });
    this.root.style.setProperty('--news-ms', `${NEWS.ms}ms`);
    this.root.classList.remove('hidden', 'out');
    this._place();
    this.visible = true;
    window.addEventListener('pointerdown', this._away, true);
    window.addEventListener('keydown', this._away, true);
    return true;
  }

  /**
   * A phone held upright: just under the logo and the sound hint, whatever
   * height they ended up at on this screen (wider screens: styles.css).
   */
  _place() {
    this.root.style.top = '';
    this.root.style.width = '';
    document.body.classList.remove('news-on-hint');
    if (innerWidth / innerHeight > 0.8) {
      // wider screens: top right, in the room the menu's column leaves (narrower if need be)
      let edge = 0;
      for (const el of document.querySelectorAll('#menu #autoCard, #menu .home-city, #startBtn, #menu .home-row')) {
        const r = el.getBoundingClientRect();
        if (r.height) edge = Math.max(edge, r.right);
      }
      const n = this.root.getBoundingClientRect();
      const free = innerWidth - (innerWidth - n.right) - edge - 12;
      if (edge && free < n.width) this.root.style.width = `${Math.max(220, Math.floor(free))}px`;
      return;
    }
    let below = 0;
    for (const el of document.querySelectorAll('#menu .home-top, #soundHint')) {
      const r = el.getBoundingClientRect();
      if (r.height && el.checkVisibility?.() !== false) below = Math.max(below, r.bottom);
    }
    if (!below) return;
    let top = below + 12;
    // a short phone has no room there before the auto's card (its arrows,
    // UPGRADE): then over the logo instead, just under the points chips
    const card = document.querySelector('#menu .auto-card');
    const wallet = document.querySelector('#menu .wallet-bar');
    const room = card?.getBoundingClientRect().top;
    if (room && top + this.root.offsetHeight > room - 8 && wallet) {
      top = wallet.getBoundingClientRect().bottom + 10;
      // (and the sound hint under the logo steps aside while it shows: a tap
      // anywhere closes the card, and the hint comes back, as it says)
      document.body.classList.add('news-on-hint');
    }
    this.root.style.top = `${Math.round(top)}px`;
  }

  /** closedByPlayer: the ×, so it doesn't come back. */
  close(closedByPlayer = false) {
    if (!this.visible) return;
    this.visible = false;
    window.removeEventListener('pointerdown', this._away, true);
    window.removeEventListener('keydown', this._away, true);
    if (closedByPlayer) {
      const state = load();
      save({ id: NEWS.id, seen: Math.max(1, seenOf(state)), closed: true });
    }
    this.root.classList.add('out');
    document.body.classList.remove('news-on-hint');
    setTimeout(() => {
      if (!this.visible) this.root.classList.add('hidden');
    }, 220);
    this.onClose?.();
  }
}
