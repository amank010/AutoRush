/**
 * Rani's tour (the user's ask, 10 Dec 2026): once a new player's first race is
 * over, she says who she is and goes through the results with them, then has
 * them tap MENU and takes them round the home: the coins, the free box, the
 * day streak, signing in, the countries, cities and tracks, their auto; then
 * into each section (Online, Garage, Missions, Ranks, Crew, Settings, Race setup),
 * the player tapping the real button she lights up, a line or two about what's
 * there, and back out the same way; and last, START RACE.
 *
 * Each step lights up one thing on the screen (the rest dark, and nothing else
 * takes a tap) with Rani's balloon beside it. A step that tells: a tap
 * anywhere (or Enter, Space, a controller's A) goes on. A step that shows the
 * way: the player taps the lit button itself (or presses Enter), and the next
 * step waits for the screen that opens. SKIP TOUR (or Esc) ends it. It runs
 * once (stored), and only for a player on their first few races (TOUR_UNTIL).
 *
 * A player back for another visit (the user's ask, 10 Dec 2026: "make Rani show
 * up for old users too", the home being new to them) gets it on the home as the
 * game loads (start({ back: true })): her hello by their own name ("Hi Aman!
 * Welcome back", their Google name when they're signed in), who she is and that
 * the game has a new look, then the home's steps and each section, to START.
 *
 * The lines are in ui/guideLines.js (TOUR), in the player's language. The
 * first step is Rani's comic panel (ui/guide.js), the rest are this balloon.
 */
import { TOUR, CHROME, SCRIPT, lineHtml, guideName } from './guideLines.js';

export const TOUR_KEY = 'tour'; // stored 'done' once it's been (or been skipped)
export const TOUR_UNTIL = 3; // races: a player further on than this never gets it
const SETTLE = 0.25; // s what's lit keeps still before its step shows (a panel still popping in)
const MISSING = 1.5; // s a step's screen shows without its thing on it before the step is left out
const LOST = 10; // s with the step's screen nowhere before it looks for the home again
const DEAF = 0.3; // s after a step shows that a tap doesn't count (a finger already on its way)
const WAIT_ASSETS = 1.5; // s at most for her picture or the script's font
const NARROW = 250; // px: the narrowest her balloon goes, beside what's lit when there's no room over or under it

/**
 * The tour. at: the screen the step is on (Game's tour screens); focus: what's
 * lit, the first of these showing; tap: the player taps that to go on (it
 * opens the next step's screen); group: a section's steps, all left out if
 * its button isn't there; line: its words in TOUR (else its id); name: the
 * button the 'back' line names; face: Rani's.
 */
export const STEPS = [
  { id: 'hello', at: 'results', big: true, face: 'cheer' },
  { id: 'table', at: 'results', focus: ['#resultsTable'], face: 'point' },
  { id: 'coins', at: 'results', focus: ['#results .rewards'], face: 'cheer' },
  { id: 'stars', at: 'results', focus: ['#rwStars'], face: 'sure' },
  { id: 'route', at: 'results', focus: ['#resRoute'], face: 'point' },
  { id: 'again', at: 'results', focus: ['#againBtn'], face: 'point' },
  { id: 'garage', at: 'results', focus: ['#garageBtn'], face: 'sure' },
  { id: 'menu', at: 'results', focus: ['#menuBtn'], tap: true, face: 'point' },
  { id: 'coinsHome', at: 'home', focus: ['#walletPts'], wide: '.chip', face: 'point' },
  { id: 'box', at: 'home', focus: ['#walletBox'], face: 'cheer' },
  { id: 'day', at: 'home', focus: ['#walletDaily'], wide: '.chip', face: 'sure' },
  { id: 'signin', at: 'home', focus: ['#accountBtn'], face: 'think' },
  { id: 'country', at: 'home', focus: ['#countryTabs'], face: 'whoa' },
  { id: 'city', at: 'home', focus: ['#menu .city-stops'], face: 'point' },
  { id: 'tracks', at: 'home', focus: ['#trackTabs'], face: 'point' },
  { id: 'auto', at: 'home', focus: ['#autoCard'], face: 'sure' },
  { id: 'online', at: 'home', focus: ['#mpBtn'], tap: true, group: 'online', face: 'cheer' },
  { id: 'lobbyFind', at: 'lobby', focus: ['#poCard'], group: 'online', face: 'point' },
  { id: 'lobbyFriends', at: 'lobby', focus: ['#friendsCard'], group: 'online', face: 'cheer' },
  { id: 'lobbyBack', line: 'back', name: 'BACK', at: 'lobby', focus: ['#lobbyBack'], tap: true, group: 'online', face: 'point' },
  { id: 'garageTap', at: 'home', focus: ['#navGarage'], tap: true, group: 'garage', face: 'point' },
  { id: 'garUps', at: 'garage', focus: ['#garCards'], group: 'garage', face: 'sure' },
  { id: 'garTabs', at: 'garage', focus: ['#garTabs'], group: 'garage', face: 'point' },
  { id: 'garBack', line: 'back', name: 'BACK', at: 'garage', focus: ['#garBack'], tap: true, group: 'garage', face: 'point' },
  { id: 'missionsTap', at: 'home', focus: ['#chalChip'], tap: true, group: 'missions', face: 'cheer' },
  { id: 'missionsList', at: 'missions', focus: ['#chalPopList'], group: 'missions', face: 'sure' },
  { id: 'missionsClose', line: 'back', name: 'CLOSE', at: 'missions', focus: ['#chalPopClose'], tap: true, group: 'missions', face: 'point' },
  { id: 'ranksTap', at: 'home', focus: ['#navRanks'], tap: true, group: 'ranks', face: 'whoa' },
  { id: 'ranksList', at: 'ranks', focus: ['#ranksTracks'], group: 'ranks', face: 'point' },
  { id: 'ranksClose', line: 'back', name: 'CLOSE', at: 'ranks', focus: ['#ranksClose'], tap: true, group: 'ranks', face: 'point' },
  // (the user, 23 Dec: "is crew option got included in the tutorial"; left out where there are no crews)
  { id: 'crewTap', at: 'home', focus: ['#navCrew'], tap: true, group: 'crew', face: 'cheer' },
  { id: 'crewLook', at: 'crew', focus: ['#crewPanel .cw-search', '#crewPanel .cw-goal'], group: 'crew', face: 'point' },
  { id: 'crewClose', line: 'back', name: 'CLOSE', at: 'crew', focus: ['#crewPanel .cw-foot [data-do="close"]', '#crewPanel .setup-close'], tap: true, group: 'crew', face: 'point' },
  { id: 'settingsTap', at: 'home', focus: ['#settingsBtn'], tap: true, group: 'settings', face: 'think' },
  { id: 'settingsTalk', at: 'settings', focus: ['.talk-opts', '.talk-opt'], group: 'settings', face: 'cheer' },
  { id: 'settingsDone', line: 'back', name: 'DONE', at: 'settings', focus: ['#setDone'], tap: true, group: 'settings', face: 'point' },
  { id: 'setupTap', at: 'home', focus: ['#setupBtn'], tap: true, group: 'setup', face: 'point' },
  { id: 'setupAll', at: 'setup', focus: ['#setup .options'], group: 'setup', face: 'whoa' },
  { id: 'setupDone', line: 'back', name: 'DONE', at: 'setup', focus: ['#setupDone'], tap: true, group: 'setup', face: 'point' },
  { id: 'start', at: 'home', focus: ['#startBtn', '#unlockBtn'], tap: true, face: 'cheer' },
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** An element's box on the screen; one with no size of its own (the garage's cards, placed absolutely) the box round what's in it. */
function boxOf(el) {
  const r = el.getBoundingClientRect();
  if ((r.width >= 4 && r.height >= 4) || !el.children.length) return r;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const c of el.children) {
    const k = c.getBoundingClientRect();
    if (k.width < 2 || k.height < 2) continue;
    left = Math.min(left, k.left);
    top = Math.min(top, k.top);
    right = Math.max(right, k.right);
    bottom = Math.max(bottom, k.bottom);
  }
  return right > left ? { left, top, right, bottom, width: right - left, height: bottom - top } : r;
}

/**
 * Where the balloon (bw × bh) goes by what's lit (`hole`, a rect) on a W×H
 * screen (pure: Guide.test.js): under it or over it, whichever has more room
 * and fits; else beside it; else, nowhere clear, at the end of the screen
 * with the most room (the balloon on top of it). tail: which edge its tail is
 * on ('up' under the hole, 'down' over it, 'left', 'right', or 'none'); tx:
 * how far along that edge.
 */
export function placeTip({ W, H, hole, bw, bh, pad = 10, gap = 18 }) {
  const cx = hole.x + hole.w / 2;
  const cy = hole.y + hole.h / 2;
  const across = (x) => clamp(x, pad, W - pad - bw);
  const roomBelow = H - pad - (hole.y + hole.h + gap);
  const roomAbove = hole.y - gap - pad;
  const below = { y: hole.y + hole.h + gap, tail: 'up' };
  const above = { y: hole.y - gap - bh, tail: 'down' };
  for (const o of roomBelow >= roomAbove ? [below, above] : [above, below]) {
    if (o.y < pad || o.y + bh > H - pad) continue;
    const x = across(cx - bw / 2);
    return { x, y: o.y, tail: o.tail, tx: clamp(cx - x, 24, bw - 24) };
  }
  const right = [hole.x + hole.w + gap, 'left'];
  const left = [hole.x - gap - bw, 'right'];
  for (const [x, tail] of W - hole.x - hole.w >= hole.x ? [right, left] : [left, right]) {
    if (x < pad || x + bw > W - pad) continue;
    const y = clamp(cy - bh / 2, pad, H - pad - bh);
    return { x, y, tail, tx: clamp(cy - y, 24, bh - 24) };
  }
  return { x: across(cx - bw / 2), y: roomBelow >= roomAbove ? H - pad - bh : pad, tail: 'none', tx: 0 };
}

export class Tour {
  /**
   * store(key[, value]): core/storage.js. lang(): the language (talkLang.js).
   * tap(): a touch screen. screens: { [at]: () => bool }: that screen is up,
   * nothing over it (Game). gone(): the player has left for a race (the tour
   * is over). big(page, onEnd(how)): Rani's comic panel (Guide.show).
   * load(art, lang): her picture and the script's font, ready. onEnd(how):
   * 'done' | 'skipped'. name(): the player's own name for her hello to a
   * player back for another visit ('' if none). lineFor(step): another line
   * for a step than its own (TOUR's key), or null (signed in already…).
   */
  constructor({ store, lang = () => 'en', host = () => 'rani', tap = () => false, screens = {}, gone = () => false, big = null, load = () => Promise.resolve(), onEnd = null, name = () => '', lineFor = () => null }) {
    // (host(): Settings → Guide, 'rani' or 'ustaad': he takes the tour round in her place, her lines as his)
    Object.assign(this, { store, lang, host, tap, screens, gone, big, load, onEnd, name, lineFor });
    this.steps = [];
    this.i = -1;
    this.shown = null; // { step, el, at }
    this.clock = 0;
    this._build();
  }

  get done() {
    this._done ??= this.store(TOUR_KEY) === 'done'; // (asked every frame: read once)
    return this._done;
  }

  /** On, a step up or waiting for its screen. */
  get active() {
    return this.i >= 0;
  }

  /** A step's balloon or Rani's panel is up (nothing else should be). */
  get showing() {
    return !!this.shown || !!this.bigUp;
  }

  /**
   * From the results (from: 'results'), or from the home if they were missed ('home').
   * won: first in that race. back: a player back for another visit (her welcome-back hello);
   * newLook: from before the game's new look (she says it's new), else just started with it.
   * again: races behind them this visit, not the first (who she is, no "first race").
   */
  start({ from = 'results', won = false, back = false, again = false, newLook = true } = {}) {
    if (this.active || this.done) return false;
    this.steps = STEPS.filter((s) => from === 'results' || s.at !== 'results' || s.big).map((s) => (s.big ? { ...s, at: from } : s));
    this.won = won;
    this.back = back;
    this.again = again;
    this.newLook = newLook;
    this.i = 0;
    this._wait();
    return true;
  }

  /** Every frame. dt: real seconds. */
  update(dt) {
    this.clock += dt;
    if (!this.active) return;
    if (this.gone()) return this.finish('done');
    const st = this.steps[this.i];
    const on = !!this.screens[st.at]?.();
    if (this.shown) {
      // (its screen gone from under it, or what's lit moved: back to waiting, or placed again)
      if (!on || !this.shown.el.isConnected) return this._wait();
      const r = this._rect(this.shown.el, st);
      const was = this.shown.rect;
      if (Math.abs(r.x - was.x) + Math.abs(r.y - was.y) + Math.abs(r.w - was.w) + Math.abs(r.h - was.h) > 3) this._layout(r);
      this._pad();
      return;
    }
    if (this.bigUp) return;
    if (!on) {
      this.lost += dt;
      this.missing = 0;
      if (this.lost > LOST) this._resync();
      return;
    }
    this.lost = 0;
    if (st.big) return this._big(st);
    const el = this._find(st);
    if (!el) {
      this.missing += dt;
      if (this.missing > MISSING) this._leaveOut(st);
      return;
    }
    this.missing = 0;
    const r = this._rect(el, st);
    const was = this.settle;
    if (!was || Math.abs(r.x - was.x) + Math.abs(r.y - was.y) + Math.abs(r.w - was.w) + Math.abs(r.h - was.h) > 1) {
      this.settle = { ...r, t: 0 };
      return;
    }
    if ((was.t += dt) < SETTLE) return;
    this._show(st, el, r);
  }

  /** Over: done, or skipped. Never again either way. */
  finish(how = 'done') {
    if (!this.active) return;
    this.store(TOUR_KEY, 'done');
    this._done = true;
    this._hide();
    this.i = -1;
    this.bigUp = false;
    this.onEnd?.(how);
  }

  // ---------------------------------------------------------------- steps

  _next() {
    this._hide();
    if (++this.i >= this.steps.length) return this.finish('done');
    this._wait();
  }

  _wait() {
    this._hide();
    this.lost = 0;
    this.missing = 0;
    this.settle = null;
  }

  /** Its thing isn't there (not signed-in-able, no Online here, no stars this race…): the step goes, its section's with it if it's the way in. */
  _leaveOut(st) {
    if (st.tap && st.group) {
      while (this.steps[this.i + 1]?.group === st.group) this.i++;
    }
    this._next();
  }

  /** Lost (the player went their own way): the next step on the home, if that's where they are now. */
  _resync() {
    this.lost = 0;
    if (!this.screens.home?.()) return;
    const j = this.steps.findIndex((s, k) => k > this.i && s.at === 'home');
    if (j < 0) return this.finish('done');
    this.i = j;
    this._wait();
  }

  _big(st) {
    if (!this.big) return this._next();
    this.bigUp = true;
    let page = { who: 'rani', face: this.won ? 'cheer' : st.face, say: TOUR[this.won ? 'helloWin' : 'hello'] };
    if (this.again) page = { who: 'rani', face: this.won ? 'cheer' : 'point', say: TOUR.welcomeTour };
    else if (this.back) {
      // (back for another visit: hello by name, then who she is and what's new)
      const name = String(this.name() || '').trim();
      page = [
        { who: 'rani', face: 'cheer', say: TOUR[name ? 'welcome' : 'welcomeAnon'], name },
        { who: 'rani', face: 'point', say: TOUR[this.newLook ? 'welcomeNew' : 'welcomeTour'] },
      ];
    }
    this.big(page, (how) => {
      if (!this.bigUp) return;
      this.bigUp = false;
      if (how === 'x') this.finish('skipped');
      else this._next();
    });
  }

  _find(st) {
    for (const sel of st.focus) {
      const e = document.querySelector(sel);
      if (!e) continue;
      const r = boxOf(e);
      if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false) return e;
    }
    return null;
  }

  /** What's lit, as a rect: the element (or the chip round it, `wide`), a little room round it, kept on the screen. */
  _rect(el, st) {
    const box = (st.wide && el.closest(st.wide)) || el;
    const r = boxOf(box);
    const m = 6;
    const x = Math.max(2, r.left - m);
    const y = Math.max(2, r.top - m);
    return { x, y, w: Math.min(innerWidth - 2, r.right + m) - x, h: Math.min(innerHeight - 2, r.bottom + m) - y };
  }

  // ---------------------------------------------------------------- the balloon

  _build() {
    const el = (this.el = document.createElement('div'));
    el.className = 'gt hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Rani');
    el.innerHTML =
      '<div class="gt-hole"></div><div class="gt-block" data-b="t"></div><div class="gt-block" data-b="r"></div><div class="gt-block" data-b="b"></div><div class="gt-block" data-b="l"></div>' +
      '<div class="gt-say" aria-live="polite"><span class="gt-face" aria-hidden="true"></span><b class="gp-tag">RANI</b><p class="gt-line"></p>' +
      '<div class="gt-foot"><span class="gt-hint"></span><span class="gt-n"></span><button class="gt-skip" type="button"></button></div><i class="gt-tail"></i></div>';
    el.addEventListener('click', (e) => {
      const s = this.shown;
      if (!s) return;
      if (e.target.closest('.gt-skip')) return this.finish('skipped');
      if (this.clock - s.at < DEAF) return;
      // (a step that tells: any tap goes on; one that shows the way: only its button does, a nudge otherwise)
      if (!s.step.tap) this._next();
      else this._nudge();
    });
    document.body.append(el);
    window.addEventListener('keydown', (e) => this._key(e), true);
    addEventListener('resize', () => this.shown && this._layout(this._rect(this.shown.el, this.shown.step)));
    this.padWas = { a: true, b: true };
  }

  async _show(st, el, r) {
    const lang = this.lang();
    const host = this.host() === 'ustaad' ? 'ustaad' : 'rani';
    const face = host === 'ustaad' ? 'ustaad' : `rani-${st.face || 'point'}`;
    const token = (this.showing_ = {});
    await Promise.race([this.load(face, lang), new Promise((res) => setTimeout(res, WAIT_ASSETS * 1000))]);
    if (this.showing_ !== token || this.steps[this.i] !== st || !this.active) return;
    const c = CHROME[lang] || CHROME.en;
    const tap = this.tap();
    const box = this.el;
    box.dataset.script = SCRIPT[lang] || 'latin';
    box.dataset.who = host;
    box.setAttribute('aria-label', guideName(host, lang)); // (Ustaad is Raka in Bahasa: guideLines.js)
    box.querySelector('.gp-tag').textContent = guideName(host, lang).toUpperCase();
    box.classList.toggle('next', !st.tap);
    let line = this.lineFor(st) || st.line || st.id;
    let name = st.name || '';
    // (the home's big button says what it does: START RACE, or BUY & RACE for the next track on the route)
    if (st.id === 'start') {
      if (el.id === 'unlockBtn') line = 'startUnlock';
      else name = (el.querySelector('#startLabel') || el).textContent.trim() || 'START RACE';
    }
    // (Ustaad alone: no "Ustaad and I", he speaks for himself)
    if (host === 'ustaad' && TOUR[`${line}Solo`]) line = `${line}Solo`;
    box.querySelector('.gt-line').innerHTML = lineHtml(TOUR[line] || {}, lang, { tap, name, host });
    box.querySelector('.gt-face').style.backgroundImage = `url(img/guide/${face}-face.webp)`;
    box.querySelector('.gt-hint').textContent = st.tap ? (tap ? c.tapIt : c.clickIt) : tap ? c.more : c.moreKey;
    const k = this.steps.filter((s) => !s.big).indexOf(st) + 1;
    box.querySelector('.gt-n').textContent = `${k}/${this.steps.filter((s) => !s.big).length}`;
    box.querySelector('.gt-skip').textContent = c.skip;
    this.shown = { step: st, el, at: this.clock, rect: r };
    // (a step that shows the way: its button's own tap goes on, after it has done its own thing)
    if (st.tap) {
      const go = () => {
        if (this.shown?.el === el) this._next();
      };
      el.addEventListener('click', go, { once: true, capture: true });
      this.shown.off = () => el.removeEventListener('click', go, { capture: true });
    }
    box.classList.remove('hidden', 'up');
    this._layout(r);
    void box.offsetWidth;
    box.classList.add('up');
  }

  _layout(r) {
    const s = this.shown;
    if (!s) return;
    s.rect = r;
    const W = innerWidth;
    const H = innerHeight;
    const box = this.el;
    const hole = box.querySelector('.gt-hole');
    Object.assign(hole.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, borderRadius: `${Math.min(18, r.h / 2, r.w / 2)}px` });
    const set = (b, x, y, w, h) => Object.assign(box.querySelector(`[data-b="${b}"]`).style, { left: `${x}px`, top: `${y}px`, width: `${Math.max(0, w)}px`, height: `${Math.max(0, h)}px` });
    set('t', 0, 0, W, r.y);
    set('b', 0, r.y + r.h, W, H - r.y - r.h);
    set('l', 0, r.y, r.x, r.h);
    set('r', r.x + r.w, r.y, W - r.x - r.w, r.h);
    const say = box.querySelector('.gt-say');
    const bw = Math.min(430, W - 20);
    say.style.width = `${bw}px`;
    let P = placeTip({ W, H, hole: r, bw, bh: say.offsetHeight });
    if (P.tail === 'none') {
      // (nowhere clear at full width, as on a phone on its side: beside it, narrower, if that fits)
      const side = Math.max(W - (r.x + r.w), r.x) - 18 - 10;
      if (side >= NARROW && side < bw) {
        say.style.width = `${side}px`;
        const Q = placeTip({ W, H, hole: r, bw: side, bh: say.offsetHeight });
        if (Q.tail !== 'none') P = Q;
        else say.style.width = `${bw}px`;
      }
    }
    Object.assign(say.style, { left: `${P.x}px`, top: `${P.y}px` });
    say.dataset.tail = P.tail;
    say.style.setProperty('--tx', `${P.tx}px`);
  }

  _hide() {
    this.showing_ = null;
    this.shown?.off?.();
    this.shown = null;
    this.el.classList.add('hidden');
    this.el.classList.remove('up');
  }

  _nudge() {
    const say = this.el.querySelector('.gt-say');
    say.classList.remove('nudge');
    void say.offsetWidth;
    say.classList.add('nudge');
  }

  /** Enter or Space: on (or the lit button, pressed); Esc: the tour skipped. Nothing else gets them meanwhile. */
  _key(e) {
    const s = this.shown;
    if (!s || !['Space', 'Enter', 'NumpadEnter', 'Escape'].includes(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === 'Escape') return this.finish('skipped');
    if (this.clock - s.at < DEAF) return;
    if (s.step.tap) s.el.click();
    else this._next();
  }

  /** A controller: A goes on (pressing the lit button), B skips. */
  _pad() {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    const a = pads.some((p) => p.buttons[0]?.pressed);
    const b = pads.some((p) => p.buttons[1]?.pressed);
    const s = this.shown;
    if (a && !this.padWas.a && s && this.clock - s.at >= DEAF) {
      if (s.step.tap) s.el.click();
      else this._next();
    } else if (b && !this.padWas.b) this.finish('skipped');
    this.padWas = { a, b };
  }
}
