import { TRACKS, cityLadder } from '../track/layouts/index.js';
import { fmtPts } from './points.js';
import { starCount, DIFF_NAME } from '../progress/stars.js';
import { ordinal } from './hud.js';

const byId = new Map(TRACKS.map((t) => [t.id, t]));
/** A track's name on its button: the short tag where there is one (as in the lobby). */
export const trackLabel = (id) => byId.get(id)?.tag || byId.get(id)?.short || id;
/** A track's card name: its short name. */
export const trackName = (id) => byId.get(id)?.short || id;

/** A few words under each track's name on its card (what it's known for). */
export const TRACK_BLURB = {
  cyber: 'Flyover + underpass',
  nh48: 'Two U-turn flyovers',
  mahipalpur: 'Village gali shortcut',
  sansad: 'Parliament hairpin',
  cp: 'Station flyover',
  kartavya: 'India Gate straight',
  redfort: 'Lawn shortcut',
  cpc: 'Inner and outer circle',
  marine: "Queen's Necklace",
  indiranagar: 'Under the metro',
  atal: 'Through the tunnel',
  asiaafrika: 'Art Deco Braga',
  yaowarat: 'Chinatown neon',
};
/** A track's photo (public/img/tracks: a frame from the game). */
export const trackPhoto = (id) => `img/tracks/${id}.jpg`;

const LOCK = '<svg aria-hidden="true"><use href="#i-lock" /></svg>';

/**
 * Scroll a row so `el` is in its middle (or as near as the row's ends allow): the cards or
 * stops either side of the one picked show, so there's plainly more that way (the user,
 * 9 Dec 2026: picking India Gate, the row should move on to show the tracks after it).
 */
export function centreIn(row, el, smooth = true) {
  if (!row || !el || !row.clientWidth || !el.offsetWidth) return;
  const rr = row.getBoundingClientRect();
  const er = el.getBoundingClientRect();
  const k = rr.width / row.offsetWidth || 1; // (the home's stage is scaled)
  const left = Math.max(0, Math.min(row.scrollWidth - row.clientWidth, row.scrollLeft + (er.left + er.width / 2 - (rr.left + rr.width / 2)) / k));
  if (Math.abs(left - row.scrollLeft) < 2) return;
  row.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
}
const COIN = '<svg class="coin" aria-hidden="true"><use href="#i-coin" /></svg>';

/**
 * The home's track cards: every track of the city, in buying order, joined by
 * a dashed road (the route). An owned one is picked for the next race; the
 * next one to buy is picked too, and START turns into BUY & RACE (Game); one
 * further down the line says which comes first. Each card: its photo, the
 * laps and rivals while on the starter route, the stars won there, and a
 * badge: the best place finished, BUY and the price, or a lock and the price.
 */
export class TrackRowUI {
  /** onPick(id): an owned track or the next one to buy tapped; onLocked(id, button): one further down the line. */
  constructor({ profile, root, onPick, onLocked, diff = () => 'normal' }) {
    this.profile = profile;
    this.diff = diff; // the race setup's difficulty: the stars and best place shown are its own
    this.root = root;
    this.city = null;
    this.selected = null;
    this.chip = () => null;
    this.week = () => null; // the track of the week (×2 coins), if any
    this.buttons = new Map();
    // a long name ('New Delhi Station' on a phone's narrow card) shrinks to
    // fit rather than lose its end: on any change of a card's width
    this.names = new ResizeObserver(() => this._fitNames());
    document.fonts?.ready.then(() => this._fitNames());
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !root.contains(b)) return;
      const id = b.dataset.v;
      if (this.profile.ownsTrack(id) || this.profile.nextTrack(this.city) === id) onPick(id);
      else onLocked(id, b);
    });
  }

  /**
   * Show a city's tracks (rebuilt when the city changes) with `selected`
   * picked. chip(id): the words in the card's corner ('1 LAP · EASY'), or null.
   */
  render(city, selected = this.selected, { chip, week } = {}) {
    if (chip) this.chip = chip;
    if (week) this.week = week;
    if (city !== this.city) {
      this.city = city;
      this.buttons.clear();
      const ids = cityLadder(city);
      this.root.replaceChildren(...ids.map((id) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tcard';
        b.dataset.v = id;
        b.innerHTML =
          `<span class="tc-ph" style="background-image:url(${trackPhoto(id)})"><span class="ui-chip tc-chip"></span><span class="ui-chip tc-badge"></span><span class="ui-chip tc-week" hidden>×2 WEEK</span></span>` +
          `<span class="tc-tt"><b class="tr-name"></b><small class="tc-blurb"></small><span class="ui-stars" aria-hidden="true"><i></i><i></i><i></i></span></span>` +
          `<svg class="tr-lock" aria-hidden="true"><use href="#i-lock" /></svg><span class="tr-price hidden"></span>`;
        const name = b.querySelector('.tr-name');
        name.textContent = trackName(id);
        this.names.observe(name);
        b.querySelector('.tc-blurb').textContent = TRACK_BLURB[id] || '';
        this.buttons.set(id, b);
        return b;
      }));
      this.root.classList.toggle('many', ids.length > 3);
      this.root.style.setProperty('--road', `${Math.max(0, ids.length - 1) * 100}%`);
    }
    this.selected = selected;
    this.refresh();
    if (selected !== this.revealed) requestAnimationFrame(() => this.reveal(this.selected));
  }

  /** Each card's name in one line: shrunk to fit its card, down to 72% (then cut short). */
  _fitNames() {
    for (const b of this.buttons.values()) {
      const n = b.querySelector('.tr-name');
      n.style.fontSize = '';
      const room = n.clientWidth;
      const need = n.scrollWidth;
      if (!room || need <= room) continue;
      const size = parseFloat(getComputedStyle(n).fontSize);
      n.style.fontSize = `${Math.floor(size * Math.max(0.72, (room - 1) / need) * 10) / 10}px`;
    }
  }

  /** Locks, prices, stars and the pick (after a purchase, or the wallet changing). */
  refresh() {
    const pr = this.profile;
    const next = pr.nextTrack(this.city);
    const week = this.week();
    for (const [id, b] of this.buttons) {
      const t = byId.get(id);
      const owned = pr.ownsTrack(id);
      const cost = pr.trackCost(id);
      const isNext = !owned && id === next;
      const ready = isNext && pr.points >= cost;
      const on = id === this.selected && (owned || isNext);
      const diff = this.diff();
      const place = pr.bestPlace?.(id, diff);
      b.classList.toggle('on', on);
      b.classList.toggle('track-locked', !owned);
      b.classList.toggle('track-next', isNext);
      b.classList.toggle('track-ready', ready);
      b.classList.toggle('done', owned && !!place);
      // the corner: the laps and rivals (on the starter route only)
      const chip = b.querySelector('.tc-chip');
      const words = this.chip(id);
      chip.textContent = words || '';
      chip.hidden = !words;
      b.querySelector('.tc-week').hidden = id !== week;
      b.classList.toggle('week', id === week);
      // the badge: best place, BUY + price, or a lock + price
      const badge = b.querySelector('.tc-badge');
      badge.className = 'ui-chip tc-badge';
      if (owned) {
        badge.hidden = !place;
        if (place) {
          badge.classList.add('ok');
          badge.innerHTML = `<svg aria-hidden="true"><use href="#i-check" /></svg>${place}${ordinal(place).toUpperCase()}<small> · ${(DIFF_NAME[diff] || '').toUpperCase()}</small>`;
        }
      } else {
        badge.hidden = false;
        badge.classList.add(ready ? 'next' : 'dim');
        badge.innerHTML = ready ? `BUY ${fmtPts(cost)}` : `${LOCK}${fmtPts(cost)}`;
      }
      // (the old row's price tag, for tests and screen readers: the next one's)
      const price = b.querySelector('.tr-price');
      price.textContent = isNext ? fmtPts(cost) : '';
      price.classList.toggle('hidden', !isNext);
      b.querySelector('.tr-lock').classList.toggle('hidden', owned);
      const stars = starCount(pr.starBits?.(id, diff) || 0);
      b.querySelectorAll('.ui-stars i').forEach((s, i) => s.classList.toggle('off', i >= stars));
      b.setAttribute('aria-pressed', String(on));
      if (owned) {
        b.removeAttribute('aria-haspopup');
        b.setAttribute('aria-label', `${t.short}${place ? `, best ${place}${ordinal(place)} on ${DIFF_NAME[diff]}` : ''}, ${stars} of 3 stars on ${DIFF_NAME[diff] || 'Normal'}`);
        b.title = t.name;
      } else if (isNext) {
        b.removeAttribute('aria-haspopup');
        b.setAttribute('aria-label', `${t.short}, next to buy: ${fmtPts(cost)} coins`);
        b.title = `${t.short} · ${fmtPts(cost)} coins`;
      } else {
        b.setAttribute('aria-haspopup', 'dialog');
        b.setAttribute('aria-label', `${t.short}, locked: buy ${byId.get(next)?.short || 'the one before'} first`);
        b.title = `Buy ${byId.get(next)?.short} first`;
      }
    }
  }

  /** Bring a card into view (the row scrolls sideways when a city has more than fit). */
  reveal(id, smooth = true) {
    this.revealed = id;
    centreIn(this.root, this.buttons.get(id), smooth);
  }
}

export { COIN };
