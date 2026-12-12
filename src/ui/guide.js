/**
 * Rani and Ustaad, the guides (the user's design, 2026-12-09, "option C"): at a
 * new player's firsts (first drift, near miss, full tank, jump, weapon, auto
 * bought, track bought) the race all but stops and a comic panel comes up over
 * it: one of them, big, beside a speech balloon, and what the line is about lit
 * up where it really is on the screen (the N₂O meter, the nitro's key or button,
 * the fire button…). Tap for the next panel; the last one, or the ✕, and the
 * race goes straight on. Each talk once, ever, and only for players with fewer
 * than NEW_PLAYER_RACES races behind them.
 *
 * Rani also has notes on the home (the user's ask): on the daily gift, now and
 * then that an upgrade is affordable, and when the day's missions are all done.
 *
 * They talk in the player's language (progress/talkLang.js; the lines:
 * ui/guideLines.js). The pictures are the user's (Characters/, as WebP in
 * public/img/guide/).
 */
import { guideName, TALKS, NOTES, CHROME, SCRIPT, WIN_LINES, lineHtml } from './guideLines.js';

export const NEW_PLAYER_RACES = 15;
export const SLOW = 0.06; // the race's pace while a panel is up
const EASE_IN = 10; // per s: down to SLOW (~0.3 s)
const EASE_OUT = 6; // per s: back to full speed (~0.5 s)
export const TALK_GAP = 15; // s of a race after one talk before another (the user wants them all in the first race)
// s, for the talks the player's own doing brings on (the tank full, a weapon taken), a rival placed for
// each (race/Lessons.js): they come then, or the weapon is used up before Ustaad says what it does
export const ACT_GAP = 4;
const ACTED = new Set(['nitro', 'weapon', 'grenade', 'mine']);
const DEAF = 0.35; // s after a panel comes up that a tap doesn't count (a finger already on the way)
const WAIT_ASSETS = 1.5; // s at most for a picture or a font before the panel shows anyway
const NOTE_SHOW = 6.5; // s a note on the home stays up
const KEY = 'guide';
const NOTE_KEY = 'guideNotes'; // { kind: 'YYYY-MM-DD' }: the day each home note was last shown

/** The pictures: Rani's faces and Ustaad; w: width ÷ height; face: the middle of the face (fractions; the -face.webp crops are cut round it). */
export const ART = {
  'rani-think': { w: 465 / 760, face: [0.64, 0.215] },
  'rani-point': { w: 533 / 760, face: [0.53, 0.17] },
  'rani-whoa': { w: 531 / 760, face: [0.49, 0.2] },
  'rani-sure': { w: 447 / 760, face: [0.52, 0.18] },
  'rani-cheer': { w: 626 / 760, face: [0.53, 0.235] },
  ustaad: { w: 518 / 760, face: [0.38, 0.215] },
};
const artOf = (who, face) => (who === 'rani' ? `rani-${face || 'point'}` : 'ustaad');
/** Who says a page: its own speaker, or Ustaad for Rani's when he guides alone (Settings → Guide). */
const whoOf = (p, host) => (host === 'ustaad' ? 'ustaad' : p.who);
const src = (art) => `img/guide/${art}.webp`; // (relative: a portal serves the game from a folder of its own)
/** The face alone, cut square from the picture (for a balloon's portrait). */
const faceSrc = (art) => `img/guide/${art}-face.webp`;

/** What lights up for a focus, first one showing (ui: the HUD's and the home's own elements). */
const FOCUS = {
  meter: ['#nitroBtn'],
  nitro: ['#nitroBtn'],
  fire: ['#fireBtn'],
  upgrade: ['#upgradeBtn', '#navGarage'],
  missions: ['#chalCard', '#chalChip'],
};
/** Rani on a win (the results): her cheer, one of the lines at random. */
const FONT = { tamil: 'Baloo Thambi 2', telugu: 'Baloo Tammudu 2', kannada: 'Baloo Tamma 2', devanagari: 'Baloo 2' };

const CLOSE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
/** An element's box as laid out, before any transform (a panel still popping in measures its full size). */
function layoutRect(el) {
  let left = 0;
  let top = 0;
  for (let e = el; e; e = e.offsetParent) {
    left += e.offsetLeft - (e !== el ? e.scrollLeft : 0);
    top += e.offsetTop - (e !== el ? e.scrollTop : 0);
  }
  if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return el.getBoundingClientRect();
  return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
}
const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/**
 * Where the panel's pieces go on a W×H screen (pure: Guide.test.js): the
 * character (x, bottom, h, w), the balloon (x, y, w, tail side) and the
 * sunburst, clear of `focus` (a rect, or null) where they can be. side: where
 * the character stands to start with ('left' | 'right'); aspect: its picture's
 * width ÷ height.
 */
export function placePanel({ W, H, side, aspect, focus = null, pad = 14 }) {
  const portrait = H > W * 1.15;
  // the character: most of the height (half of a tall screen, under the balloon)
  let h = portrait ? Math.min(H * 0.5, W * 1.25) : Math.max(220, Math.min(H * 0.86, 760));
  let w = h * aspect;
  const edge = Math.max(pad, W * (portrait ? 0.02 : 0.04));
  let x = side === 'left' ? edge : W - edge - w;
  let bottom = 0;
  const hit = (cx, cw, cb, ch) => !!focus && cx < focus.x + focus.w + 18 && cx + cw > focus.x - 18 && H - cb - ch < focus.y + focus.h + 18 && H - cb > focus.y - 18;
  if (hit(x, w, bottom, h)) {
    // slide it along clear of what's lit (no more than a third of it off the screen)
    const right = focus.x + focus.w + 20;
    const left = focus.x - 20 - w;
    const fits = (nx) => nx > -w * 0.33 && nx + w < W + w * 0.33;
    const tryX = focus.x + focus.w / 2 < x + w / 2 ? [right, left] : [left, right];
    const nx = tryX.find((v) => fits(v) && !hit(v, w, bottom, h));
    if (nx !== undefined) x = nx;
    else {
      // no room beside it: stand above it, smaller
      bottom = H - focus.y + 12;
      h = Math.max(120, Math.min(h, H - bottom - (portrait ? H * 0.3 : 40)));
      w = h * aspect;
      x = side === 'left' ? edge : W - edge - w;
    }
  }
  // the balloon: beside the character's head, on its other side; over it on a tall screen
  const close = 64; // (the ✕'s corner)
  let bx;
  let bw;
  let by = Math.max(pad + 4, H * 0.07);
  let tail;
  if (portrait) {
    bx = pad;
    bw = W - pad * 2;
    by = Math.max(close + 14, H * 0.08);
    tail = side === 'left' ? 'down-left' : 'down-right';
  } else if (x + w / 2 < W / 2) {
    bx = Math.min(x + w * 0.82, W - pad - 260);
    bw = Math.min(640, W - bx - close - pad);
    tail = 'left';
  } else {
    bw = Math.min(640, x + w * 0.18 - pad);
    bx = Math.max(pad, x + w * 0.18 - bw);
    tail = 'right';
  }
  bw = Math.max(200, bw);
  // the sunburst behind the character's chest
  const burst = { x: x + w / 2, y: H - bottom - h * 0.62, r: Math.max(h, w) * 0.95 };
  return { char: { x, bottom, h, w }, balloon: { x: bx, y: by, w: bw, tail }, burst, portrait };
}

export class Guide {
  /**
   * store(key[, value]): core/storage.js. races(): races finished so far.
   * lang(): the language to talk in (talkLang.js). input(focus): { key, tap }:
   * the key or button a line names ('nitro' | 'fire'), and whether it's a touch
   * screen. onTalk(on): a panel came up / went. onEnd(key): a talk is over (its
   * last panel, or the ✕): what it taught, the race now plays along with
   * (race/Lessons.js). rect(focus): the screen rect of a focus the game works
   * out itself ('prey': the rival the lesson after it uses), or null.
   */
  constructor({ store, races, lang = () => 'en', host = () => 'rani', input = () => ({ key: 'SPACE', tap: false }), onTalk = null, onEnd = null, rect = () => null, enabled = () => true }) {
    this.enabled = enabled; // (key) => false: no talk now (an autopilot driving, a rival playing along with another; tests: ?guide=off)
    this.onEnd = onEnd;
    this.rect = rect;
    this.store = store;
    this.races = races;
    this.lang = lang;
    this.host = host; // () => 'rani' | 'ustaad' (Settings → Guide: Ustaad in every place of hers)
    this.input = input;
    this.onTalk = onTalk;
    const saved = store(KEY);
    this.said = new Set(Array.isArray(saved) ? saved.filter((k) => typeof k === 'string') : []);
    this.slow = 1; // the race's pace (Game multiplies its clock by it)
    this.talk = null; // { key, lang, pages, page, at }
    this.lastTalk = -Infinity; // the clock when the last talk ended
    this.clock = 0; // real seconds
    this.padWas = { a: true, b: true };
    this.noteT = 0;
    this._build();
  }

  _build() {
    const el = (this.el = document.createElement('div'));
    el.className = 'gp hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML =
      '<div class="gp-scrim"></div><div class="gp-burst"></div><img class="gp-who" alt="" draggable="false"><div class="gp-ring"><kbd class="gp-cap"></kbd></div>' +
      '<div class="gp-say" aria-live="assertive"><b class="gp-tag"></b><p class="gp-line"></p><i class="gp-tail"></i></div>' +
      `<div class="gp-more"><i class="gp-chev l"></i><span></span><i class="gp-chev r"></i></div><button class="gp-x" type="button">${CLOSE_SVG}</button>`;
    el.addEventListener('click', (e) => {
      if (!this.talk) return;
      if (e.target.closest('.gp-x')) return this.close('x');
      if (this.clock - this.talk.at < DEAF) return;
      this.next();
    });
    document.body.append(el);
    // a key that means "go on" or "close" while a panel is up goes no further (Space is nitro)
    window.addEventListener('keydown', (e) => this._key(e), true);
    addEventListener('resize', () => this.talk && this._layout());
  }

  _key(e) {
    if (!this.talk || !['Space', 'Enter', 'NumpadEnter', 'Escape'].includes(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === 'Escape') this.close('x');
    else if (this.clock - this.talk.at >= DEAF) this.next();
  }

  /** Has this one been said already (or is the player past needing it)? */
  done(key) {
    return this.said.has(key) || this.races() >= NEW_PLAYER_RACES;
  }

  /** A panel is up (the race is in slow motion under it). */
  get talking() {
    return !!this.talk;
  }

  /** The talk for `key` is still to come, and could come in this race (a rival may get into place for it: race/Lessons.js). */
  due(key) {
    return !this.done(key) && !!TALKS[key] && this.enabled(key);
  }

  /** Whether the talk for `key` would come up now (say). */
  can(key) {
    return !this.talk && !this.done(key) && !!TALKS[key] && this.clock - this.lastTalk >= (ACTED.has(key) ? ACT_GAP : TALK_GAP) && this.enabled(key);
  }

  /**
   * The talk for `key`, now, if it hasn't been had (once, ever) and none was had
   * in the last TALK_GAP s. Returns whether it comes up.
   * prey: a rival is in place for the talk's lesson (race/Lessons.js); without
   * one, its pages about that rival (need: 'prey') are left out, and with one
   * those for when there's none (need: 'alone').
   */
  say(key, { prey = false } = {}) {
    if (!this.can(key)) return false;
    this.hideNote();
    const pages = TALKS[key].filter((p) => (p.need === 'prey' ? prey : p.need === 'alone' ? !prey : true));
    this.talk = { key, lang: this.lang(), pages, page: 0, at: this.clock };
    // (said once it comes up: a talk cut short by the race ending doesn't come again)
    this.said.add(key);
    this.store(KEY, [...this.said]);
    this.onTalk?.(true);
    this._show();
    return true;
  }

  /**
   * A panel that isn't one of the talks (Rani's tour, ui/tour.js, starts
   * with her saying who she is): page as a talk's (or a list of them, tapped
   * through: her hello to a player back for another visit; a page's `name`
   * is the player's, for {who}); onEnd(how) once it goes, how 'end' (tapped
   * on) or 'x' (the ✕, Esc: the tour skipped).
   */
  show(page, onEnd) {
    if (this.talk) return false;
    this.hideNote();
    this.talk = { key: null, lang: this.lang(), pages: Array.isArray(page) ? page : [page], page: 0, at: this.clock, onEnd };
    this.onTalk?.(true);
    this._show();
    return true;
  }

  /**
   * Rani's word on a win, last of all on its results: the big panel, the user's
   * call of 10 Dec ("as it is a big thing"), one of WIN_LINES (not the last one);
   * `lines` another set of them (Dr. D beaten: guideLines.js DOOM_WIN_LINES).
   */
  cheer(onEnd, lines = WIN_LINES) {
    const n = lines.en.length;
    let k = Math.floor(Math.random() * n);
    if (n > 1 && k === this.lastPick) k = (k + 1) % n;
    this.lastPick = k;
    const say = Object.fromEntries(Object.entries(lines).map(([lang, list]) => [lang, list[k]]));
    return this.show({ who: 'rani', face: 'cheer', say }, onEnd);
  }

  /** The next panel, or the race again after the last. */
  next() {
    const t = this.talk;
    if (!t) return;
    if (t.page + 1 < t.pages.length) {
      t.page++;
      t.at = this.clock;
      this._show();
    } else this.close('end');
  }

  /** Off, the rest of this talk with it: the race goes on. how: 'end' (the last panel tapped on), 'x' (the ✕), 'cut' (the race over). */
  close(how = 'cut') {
    const t = this.talk;
    if (!t) return;
    this.talk = null;
    this.lastTalk = this.clock;
    this.el.classList.add('hidden');
    this.el.classList.remove('up');
    this.onTalk?.(false);
    t.onEnd?.(how);
    if (t.key && how !== 'cut') this.onEnd?.(t.key);
  }

  /** Off the screen now (a race left, the results): a talk ends; a note goes. */
  hide() {
    this.close();
    this.hideNote();
  }

  /** A new race: the gap between talks starts over. */
  newRace() {
    this.lastTalk = -Infinity;
  }

  /** The pictures and the font a new player's race may want, ahead of time. */
  prefetch() {
    if (this.races() >= NEW_PLAYER_RACES) return;
    for (const a of ['rani-whoa', 'ustaad', 'rani-point']) this._img(a);
    this._font(this.lang());
  }

  /** Every frame. raw: the real seconds since the last (not slowed). */
  update(raw) {
    this.clock += raw;
    const want = this.talk ? SLOW : 1;
    this.slow += (want - this.slow) * Math.min(1, raw * (want < this.slow ? EASE_IN : EASE_OUT));
    if (Math.abs(this.slow - want) < 0.002) this.slow = want;
    if (this.talk) this._pad();
    if (this.noteT > 0 && (this.noteT -= raw) <= 0) this.hideNote();
  }

  /** A controller: A goes on, B closes. */
  _pad() {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    const a = pads.some((p) => p.buttons[0]?.pressed);
    const b = pads.some((p) => p.buttons[1]?.pressed);
    if (a && !this.padWas.a && this.clock - this.talk.at >= DEAF) this.next();
    else if (b && !this.padWas.b) this.close('x');
    this.padWas = { a, b };
  }

  async _show() {
    const t = this.talk;
    const page = t.page;
    const p = t.pages[page];
    const host = this.host();
    const who = whoOf(p, host);
    const art = artOf(who, p.face);
    // (the picture and the script's font first, a moment at most)
    await Promise.race([Promise.all([this._img(art), this._font(t.lang)]), new Promise((r) => setTimeout(r, WAIT_ASSETS * 1000))]);
    if (this.talk !== t || t.page !== page) return;
    const el = this.el;
    const c = CHROME[t.lang] || CHROME.en;
    const how = this.input(p.focus);
    el.dataset.who = who;
    el.dataset.script = SCRIPT[t.lang] || 'latin';
    el.dataset.focus = p.focus || '';
    el.dataset.tap = how.tap ? '1' : '';
    el.setAttribute('aria-label', guideName(who, t.lang)); // (Ustaad is Raka in Bahasa: guideLines.js)
    el.querySelector('.gp-who').src = src(art);
    el.querySelector('.gp-tag').textContent = guideName(who, t.lang).toUpperCase();
    el.querySelector('.gp-line').innerHTML = lineHtml(p.say, t.lang, { ...how, who: p.name || '', host: p.who === 'rani' ? host : 'rani' });
    el.querySelector('.gp-cap').textContent = (p.focus === 'nitro' || p.focus === 'fire') && !how.tap ? how.key : '';
    const more = how.tap ? c.more : c.moreKey;
    el.querySelector('.gp-more span').textContent = t.pages.length > 1 ? `${more} • ${page + 1} / ${t.pages.length}` : more;
    el.querySelector('.gp-x').setAttribute('aria-label', c.close);
    el.classList.remove('hidden', 'up');
    this._layout();
    void el.offsetWidth;
    el.classList.add('up');
  }

  /** Everything where it goes for this screen (placePanel), round what's lit. */
  _layout() {
    const t = this.talk;
    if (!t) return;
    const p = t.pages[t.page];
    const el = this.el;
    const W = innerWidth;
    const H = innerHeight;
    const target = this._focusEl(p.focus);
    let focus = FOCUS[p.focus] ? null : this.rect(p.focus);
    // (something out on the road, a rival up ahead: lit round wide, so the auto shows in its hole
    // with a little of the road round it, not a thumbnail)
    if (focus && !target) {
      const m = Math.max(150, Math.min(W, H) * 0.24);
      const w = Math.max(focus.w, m);
      const h = Math.max(focus.h, m * 0.8);
      focus = { x: focus.x + focus.w / 2 - w / 2, y: focus.y + focus.h / 2 - h / 2, w, h };
    }
    if (target) {
      const r = target.getBoundingClientRect();
      // (a computer's HUD button has its key written under it: that too)
      const under = !el.dataset.tap && ['nitro', 'fire', 'meter'].includes(p.focus) ? 18 : 0;
      focus = { x: r.left, y: r.top, w: r.width, h: r.height + under };
    }
    const speaker = whoOf(p, this.host());
    const art = ART[artOf(speaker, p.face)];
    const L = placePanel({ W, H, side: speaker === 'rani' ? 'left' : 'right', aspect: art.w, focus });
    const who = el.querySelector('.gp-who');
    Object.assign(who.style, { left: `${L.char.x}px`, bottom: `${L.char.bottom}px`, height: `${L.char.h}px`, width: `${L.char.w}px` });
    who.classList.toggle('raised', L.char.bottom > 0); // (stood over a button: the picture's cut-off foot fades)
    const say = el.querySelector('.gp-say');
    Object.assign(say.style, { left: `${L.balloon.x}px`, top: `${L.balloon.y}px`, width: `${L.balloon.w}px` });
    say.dataset.tail = L.balloon.tail;
    const burst = el.querySelector('.gp-burst');
    Object.assign(burst.style, { left: `${L.burst.x - L.burst.r}px`, top: `${L.burst.y - L.burst.r}px`, width: `${L.burst.r * 2}px`, height: `${L.burst.r * 2}px` });
    // the line fits its balloon (smaller on a small screen; never more than half the height)
    const line = el.querySelector('.gp-line');
    let size = Math.max(17, Math.min(40, L.portrait ? W * 0.06 : Math.min(W, H * 1.6) * 0.045));
    line.style.fontSize = `${size}px`;
    for (let i = 0; i < 10 && say.offsetHeight > H * (L.portrait ? 0.36 : 0.5) && size > 14; i++) line.style.fontSize = `${(size -= 2)}px`;
    // (a tall screen: the character starts under the balloon, smaller if need be)
    if (L.portrait) {
      const top = say.offsetTop + say.offsetHeight + 10;
      const h = Math.min(L.char.h, H - L.char.bottom - top);
      if (h < L.char.h && h > 80) {
        const w = h * art.w;
        const x = L.char.x + (speaker === 'rani' ? 0 : L.char.w - w);
        Object.assign(who.style, { left: `${x}px`, height: `${h}px`, width: `${w}px` });
      }
    }
    // a balloon over what's lit goes up off it
    if (focus) {
      const b = say.getBoundingClientRect();
      if (b.left < focus.x + focus.w && b.right > focus.x && b.top < focus.y + focus.h && b.bottom > focus.y) say.style.top = `${Math.max(8, focus.y - b.height - 16)}px`;
    }
    // the lit-up hole in the dark, fitted round it, and its ring
    const ring = el.querySelector('.gp-ring');
    if (focus) {
      const cx = focus.x + focus.w / 2;
      const cy = focus.y + focus.h / 2;
      const rx = focus.w / 2 + 12;
      const ry = focus.h / 2 + 12;
      el.style.setProperty('--fx', `${cx}px`);
      el.style.setProperty('--fy', `${cy}px`);
      el.style.setProperty('--frx', `${rx}px`);
      el.style.setProperty('--fry', `${ry}px`);
      Object.assign(ring.style, { left: `${cx - rx}px`, top: `${cy - ry}px`, width: `${rx * 2}px`, height: `${ry * 2}px` });
      el.classList.add('lit');
    } else el.classList.remove('lit');
  }

  _focusEl(focus) {
    for (const sel of FOCUS[focus] || []) {
      const e = document.querySelector(sel);
      if (!e) continue;
      const r = e.getBoundingClientRect();
      if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false) return e;
    }
    return null;
  }

  /** Her picture and the script's font, ready (for Rani's tour too). */
  load(art, lang) {
    return Promise.all([this._img(art), this._font(lang)]);
  }

  _img(art) {
    this.imgs ||= new Map();
    if (!this.imgs.has(art)) {
      const img = new Image();
      img.src = src(art);
      this.imgs.set(art, img.decode ? img.decode().catch(() => null) : Promise.resolve());
    }
    return this.imgs.get(art);
  }

  _font(lang) {
    const fam = FONT[SCRIPT[lang]];
    if (!fam || typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve();
    const sample = { ta: 'டிரிஃப்ட்', te: 'డ్రిఫ్ట్', kn: 'ಡ್ರಿಫ್ಟ್', mr: 'ड्रिफ्ट' }[lang] || '';
    return document.fonts.load(`700 30px "${fam}"`, sample).catch(() => null);
  }

  // ---------------------------------------------------------- Rani's notes

  /** Whether a home note of this kind was shown today already. */
  notedToday(kind) {
    const s = this.store(NOTE_KEY);
    return !!s && typeof s === 'object' && s[kind] === today();
  }

  /**
   * Rani's note: kind (NOTES) beside `anchor` (an element: the daily gift's panel,
   * the upgrade button…). In `screen` (an element over the home, e.g. the daily
   * gift's, until it goes: she stands behind its panel), else over the home for
   * NOTE_SHOW s, gone at a tap.
   */
  note(kind, { anchor = null, screen = null, side = false } = {}) {
    const n = NOTES[kind];
    if (!n || this.talk) return false;
    const lang = this.lang();
    this.hideNote();
    const s = this.store(NOTE_KEY);
    this.store(NOTE_KEY, { ...(s && typeof s === 'object' ? s : {}), [kind]: today() });
    const host = this.host();
    const art = host === 'ustaad' ? 'ustaad' : `rani-${n.face}`;
    const box = document.createElement('div');
    box.className = 'gn';
    box.dataset.kind = kind;
    box.dataset.who = host === 'ustaad' ? 'ustaad' : 'rani';
    box.dataset.script = SCRIPT[lang] || 'latin';
    box.innerHTML = `<img class="gn-who" alt="" draggable="false" src="${src(art)}"><div class="gn-say" role="status"><span class="gn-face" aria-hidden="true"></span><b class="gp-tag">${guideName(host, lang).toUpperCase()}</b><p class="gn-line"></p><i class="gn-tail"></i></div>`;
    box.querySelector('.gn-line').innerHTML = lineHtml(n.lines ? this._pick(n.lines, lang) : n.say, lang, { host });
    if (side) box.dataset.side = '1';
    box.querySelector('.gn-face').style.backgroundImage = `url(${faceSrc(art)})`;
    if (screen) screen.prepend(box);
    else {
      box.classList.add('float');
      document.body.append(box);
    }
    box.addEventListener('click', () => this.hideNote());
    this.noteEl = box;
    this.noteT = screen ? 0 : NOTE_SHOW;
    Promise.race([Promise.all([this._img(art), this._font(lang)]), new Promise((r) => setTimeout(r, WAIT_ASSETS * 1000))]).then(() => {
      if (this.noteEl !== box) return;
      this._placeNote(box, anchor, ART[art]);
      box.classList.add('up');
    });
    return true;
  }

  /** One of `lines` in `lang`, not the one picked last time. */
  _pick(lines, lang) {
    const list = lines[lang] || lines.en;
    let k = Math.floor(Math.random() * list.length);
    if (list.length > 1 && k === this.lastPick) k = (k + 1) % list.length;
    this.lastPick = k;
    return list[k];
  }

  /** Beside the anchor: standing at its left if there's room, else a portrait in the balloon by it. */
  _placeNote(box, anchor, art) {
    const W = innerWidth;
    const H = innerHeight;
    const a = anchor ? layoutRect(anchor) : { left: W / 2 - 150, right: W / 2 + 150, top: H / 2, bottom: H / 2 };
    const who = box.querySelector('.gn-who');
    const say = box.querySelector('.gn-say');
    const h = Math.min(H * 0.7, 540);
    const w = h * art.w;
    const stand = !box.classList.contains('float') && a.left - 12 > Math.max(110, w * 0.42);
    box.classList.toggle('stand', stand);
    if (stand) {
      // behind the panel's left edge, cut off by the bottom; the balloon over her head, over the
      // panel's corner at most (never down onto what's in it)
      const x = Math.max(4 - w * 0.2, a.left - w * 0.8);
      Object.assign(who.style, { left: `${x}px`, height: `${h}px`, width: `${w}px` });
      const bw = Math.min(320, Math.max(180, a.left + 60));
      const left = Math.max(8, a.left + 60 - bw);
      say.style.width = `${bw}px`;
      say.style.left = `${left}px`;
      const sh = say.offsetHeight;
      say.style.top = `${Math.max(8, Math.min(H - h - sh * 0.55, a.top + 45 - sh))}px`;
      say.dataset.tail = 'down';
      say.style.setProperty('--tx', `${Math.max(24, Math.min(bw - 24, x + w * art.face[0] - left))}px`);
      return;
    }
    // a portrait in the balloon, by the anchor: beside it if asked and there's room (the results'
    // title, with the table under it), else above it if there's room, else below
    const bw = Math.min(420, W - 16);
    if (box.dataset.side) {
      const sw = Math.min(380, W - 16);
      const right = W - a.right - 26 >= sw;
      if (right || a.left - 26 >= sw) {
        say.style.width = `${sw}px`;
        const sh = say.offsetHeight;
        const top = Math.max(8, Math.min(H - sh - 8, (a.top + a.bottom) / 2 - sh / 2));
        say.style.left = `${right ? a.right + 22 : a.left - 22 - sw}px`;
        say.style.top = `${top}px`;
        say.dataset.tail = right ? 'left' : 'right';
        say.style.setProperty('--tx', `${Math.max(20, Math.min(sh - 20, (a.top + a.bottom) / 2 - top))}px`);
        return;
      }
      // (a narrow screen: over the title itself, which her line says again, not down
      // over the table's first rows, where the player's own name is)
      const ow = Math.min(380, W - 16);
      say.style.width = `${ow}px`;
      const sh = say.offsetHeight;
      say.style.left = `${Math.max(8, Math.min(W - ow - 8, (a.left + a.right) / 2 - ow / 2))}px`;
      say.style.top = `${Math.max(8, Math.min(H - sh - 8, (a.top + a.bottom) / 2 - sh / 2))}px`;
      say.dataset.tail = 'none';
      return;
    }
    say.style.width = `${bw}px`;
    const left = Math.max(8, Math.min(W - bw - 8, (a.left + a.right) / 2 - bw / 2));
    say.style.left = `${left}px`;
    const sh = say.offsetHeight;
    const above = a.top - sh - 16;
    const below = a.bottom + 16;
    // above it, else below it, else (no room either side) over its top edge
    const top = above > 8 ? above : below + sh < H - 8 ? below : 8;
    say.style.top = `${top}px`;
    say.dataset.tail = top === below ? 'up' : 'down';
    say.style.setProperty('--tx', `${Math.max(24, Math.min(bw - 24, (a.left + a.right) / 2 - left))}px`);
  }

  hideNote() {
    this.noteEl?.remove();
    this.noteEl = null;
    this.noteT = 0;
  }
}
