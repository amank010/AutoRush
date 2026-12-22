import { isHandheld } from '../core/handheld.js';
import { itchUrl, SEEN_KEY } from '../core/siteLinks.js';

/**
 * "New update" card on the home screen: what is new, for a few seconds,
 * with a link to the Support page. It comes by itself a few times and then
 * stops, and stops for good on a date, so nothing has to be taken down later:
 * a new announcement is a new NEWS entry (a new id shows again to everyone).
 * One with `always` has no limit but its date: it comes on every visit, also
 * after its button or × (the Android app on Google Play).
 *
 * NEWS is the one written in index.html, and only for computers (the user's
 * rule, 3 Dec 2026): on a phone or tablet the card is for the Android app on
 * Google Play and nothing else (ui/androidTest.js; none on an iPhone or iPad,
 * which can't). On our own site a computer gets the app's card too (from
 * 22 Dec 2026), so NEWS shows only where that isn't offered: a computer on
 * itch.io or a portal. A part of the game can offer() one
 * of its own for where it applies (sign-in had one until 25 Nov 2026, when its
 * own box took over: ui/account/prompt.js, which the card waits for); an
 * offered one that is due goes first. Each announcement keeps its own count
 * of showings.
 */
// (the Sky lighting (HDRI) setting, from 5 Dec 2026, the user's: on every visit to the home screen
// on a computer, for a few seconds, no limit of showings: `always`. Manali's was 'manali-2026-11', 3 times)
export const NEWS = { id: 'hdri-2026-12', until: '2027-01-31', always: true, ms: 4000 };
const KEY = 'autorush.news';
const IST = 5.5 * 3600e3;
/** The arrow after an action button's words: drawn, as START's is (the title font's own › is thin and sits high). */
const ARROW = '<svg viewBox="8 4 10 16" aria-hidden="true"><path d="M8 4l10 8-10 8z" /></svg>';
const MIN_WIDTH = 200; // beside the route, at least this wide (px)

/** How many times this announcement has been shown (0 for anything odd saved). */
const seenOf = (state, news = NEWS) => (state?.id === news.id && Number.isInteger(state.seen) && state.seen > 0 ? state.seen : 0);

/** Is the card due? state: what was saved ({ id, seen, closed }); today: 'YYYY-MM-DD' in India. */
export function newsDue(state, today, news = NEWS) {
  if (today > news.until) return false;
  if (news.always) return true; // (every visit, whatever was done with it before)
  if (!state || state.id !== news.id) return true; // (a new announcement)
  return state.closed !== true && seenOf(state, news) < news.shows;
}

export function indiaDay(now = Date.now()) {
  return new Date(now + IST).toISOString().slice(0, 10);
}

/**
 * Every announcement's saved state, by id: { [id]: { seen, closed } }. (Saves
 * from when there was only ever one hold { id, seen, closed }: read as that.)
 */
export function readAll(raw) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  if (!s) return {};
  if (typeof s.id === 'string') return { [s.id]: { seen: s.seen, closed: s.closed } };
  return s;
}

function loadAll() {
  try {
    return readAll(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return {};
  }
}

/** One announcement's state as newsDue() takes it ({ id, seen, closed }), or null. */
function load(news) {
  const s = loadAll()[news.id];
  return s && typeof s === 'object' ? { id: news.id, seen: s.seen, closed: s.closed } : null;
}

function save(news, { seen, closed }) {
  const all = loadAll();
  all[news.id] = { seen, closed };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage blocked: it may show again next visit */
  }
}

export class NewsCard {
  /**
   * mode: where the game runs (siteLinks.linkMode): 'site' links to the
   * Support page here, 'itch' to autorush.autos in a new tab, 'other' (a
   * portal that allows no links out) has none. onClose(): it went.
   * computer(): whether this is one (NEWS is shown on nothing else).
   */
  constructor({ mode, onClose, computer = () => !isHandheld() } = {}) {
    this.computer = computer;
    this.root = document.getElementById('news');
    this.timer = document.getElementById('newsTimer');
    this.onClose = onClose;
    this.visible = false;
    this.offers = []; // ({ news, when, content, onAction }), see offer()
    this.current = NEWS; // (the announcement on show)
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
    // the phone was turned, or split-screen opened: its place is worked out
    // again, once the home has been laid out for the new shape (ui/home.js
    // does that on the next frame)
    this._resized = () => {
      cancelAnimationFrame(this.reflow);
      this.reflow = requestAnimationFrame(() => {
        this.reflow = requestAnimationFrame(() => {
          if (this.visible && !this._place()) this.close();
        });
      });
    };
  }

  /**
   * An announcement of a part of the game, shown instead of NEWS while
   * when() is true and it is due. news: { id, until, shows or always, ms }. content:
   * { icons (HTML), kicker, title, text?, action?, cls? } (action: a
   * button's words); onAction(): its button was pressed (the card has gone
   * by then).
   */
  offer(news, { when = () => true, content, onAction }) {
    this.offers.push({ news, when, content, onAction });
  }

  /** Whether an announcement could still come this visit. */
  get canShow() {
    return !this.shownThisVisit && !!this.root;
  }

  /**
   * Show it if it is due (once a visit at most). force: show it anyway
   * (?news=1). Not in a window too small for it (a phone's split screen): it
   * would cover START; that doesn't count as a showing.
   */
  maybeShow({ force = false, now = Date.now() } = {}) {
    if (this.shownThisVisit || !this.root) return false;
    const today = indiaDay(now);
    const offer = this.offers.find((o) => o.when() && (force || newsDue(load(o.news), today, o.news)));
    if (!offer && !this.computer()) return false; // (not even forced: as an offer's when())
    const news = offer ? offer.news : NEWS;
    const state = load(news);
    if (!offer && !force && !newsDue(state, today, news)) return false;
    this.current = news;
    if (offer) this._render(offer);
    this.root.style.setProperty('--news-ms', `${news.ms}ms`);
    this.root.classList.remove('hidden', 'out');
    if (!this._place()) {
      this.root.classList.add('hidden');
      document.body.classList.remove('news-on-hint', 'news-on-plate');
      return false;
    }
    this.shownThisVisit = true;
    if (!news.always) save(news, { seen: seenOf(state, news) + 1, closed: false });
    this.visible = true;
    window.addEventListener('pointerdown', this._away, true);
    window.addEventListener('keydown', this._away, true);
    window.addEventListener('resize', this._resized);
    return true;
  }

  /**
   * Put it where it covers no control, and say whether there is such a place
   * (the home's layout: ui/home.js). On a computer or a phone on its side: in
   * the room beside the route, under the wallet, narrower if need be. On a
   * phone upright: across the screen under the wallet, over the logo and the
   * auto in the scene; if that is too short, the auto's plate steps aside
   * while it shows, then its body text. A tap anywhere closes the card, and
   * what stepped aside comes back.
   */
  _place() {
    const root = this.root;
    const body = document.body.classList;
    root.style.top = '';
    root.style.width = '';
    root.style.right = '';
    root.classList.remove('mid', 'slim');
    body.remove('news-on-hint', 'news-on-plate');
    const box = (sel) => {
      const el = document.querySelector(sel);
      return el && el.checkVisibility() && el.offsetHeight ? el.getBoundingClientRect() : null;
    };
    const wallet = box('#menu .wallet-bar');
    const main = box('#menu .home-main');
    const plate = box('#menu .auto-plate');
    const top = Math.round((wallet ? wallet.bottom : 0) + 10);
    root.style.top = `${top}px`;
    const fits = (bottom) => top + root.offsetHeight <= bottom - 8;
    const sides = (a, l, r) => a && a.left < r && a.right > l;
    // (a title that wraps reads badly: a spot too narrow for it is no spot)
    const oneLine = () => {
      const range = document.createRange();
      range.selectNodeContents(document.getElementById('newsTitle'));
      return new Set([...range.getClientRects()].map((q) => Math.round(q.top))).size <= 1;
    };
    if (document.getElementById('menu')?.dataset.homeLayout !== 'tall') {
      const r = innerWidth - 12;
      const l = (main ? main.right : 0) + 12;
      const width = Math.min(370, r - l);
      if (width >= MIN_WIDTH) {
        root.style.width = `${width}px`;
        root.style.right = `${innerWidth - r}px`;
        if (oneLine() && fits(sides(plate, l, r) ? plate.top : innerHeight)) {
          if (sides(box('#soundHint'), l, r)) body.add('news-on-hint');
          return true;
        }
        root.style.width = '';
        root.style.right = '';
      }
      // a nearly square window: over the logo, above the route and the menu
      root.classList.add('mid');
      body.add('news-on-hint');
      const nav = box('#homeNav'); // (in the home, or on an upright phone the tab bar: ui/tabBar.js)
      const room = Math.min(main ? main.top : innerHeight, nav ? nav.top : innerHeight);
      if (fits(room)) return true;
      root.classList.add('slim');
      return fits(room);
    }
    root.classList.add('mid');
    body.add('news-on-hint');
    if (!plate || fits(plate.top)) return true;
    body.add('news-on-plate');
    const room = main ? main.top : innerHeight;
    if (fits(room)) return true;
    root.classList.add('slim');
    return fits(room);
  }

  /**
   * Write an offered announcement into the card (index.html holds NEWS's).
   * content.cls: a class for its own look (its part's stylesheet).
   */
  _render({ content, onAction }) {
    if (this.offerCls) this.root.classList.remove(this.offerCls);
    this.offerCls = content.cls || null;
    if (this.offerCls) this.root.classList.add(this.offerCls);
    this.root.querySelector('.news-icons').innerHTML = content.icons; // (the offering part's own markup)
    const kicker = this.root.querySelector('.news-kicker');
    kicker.lastChild.textContent = content.kicker;
    document.getElementById('newsTitle').textContent = content.title;
    const text = this.root.querySelector('.news-text');
    text.textContent = content.text || '';
    text.hidden = !content.text;
    let button = this.root.querySelector('.news-act');
    if (content.action) {
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'news-act';
        this.root.querySelector('.news-text').after(button);
      }
      button.textContent = content.action;
      button.insertAdjacentHTML('beforeend', ARROW);
      button.onclick = () => {
        this.close(true); // (done with: it doesn't come back, unless it is an `always` one)
        onAction?.(button);
      };
    } else button?.remove();
  }

  /** closedByPlayer: the ×, so it doesn't come back (an `always` one does, on the next visit). */
  close(closedByPlayer = false) {
    if (!this.visible) return;
    this.visible = false;
    window.removeEventListener('pointerdown', this._away, true);
    window.removeEventListener('keydown', this._away, true);
    window.removeEventListener('resize', this._resized);
    const news = this.current;
    if (closedByPlayer && !news.always) {
      save(news, { seen: Math.max(1, seenOf(load(news), news)), closed: true });
    }
    this.root.classList.add('out');
    document.body.classList.remove('news-on-hint', 'news-on-plate');
    setTimeout(() => {
      if (!this.visible) this.root.classList.add('hidden');
    }, 220);
    this.onClose?.();
  }
}
