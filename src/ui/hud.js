import { replay } from './replay.js';
import * as THREE from 'three';
import { MEGA_DRIFT } from '../progress/RaceRewards.js';
import { Callouts } from './callouts.js';
import { stackColumn } from './stack.js';

const $ = (id) => document.getElementById(id);
export const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
};
/**
 * Phones (either way up) and portrait tablets: the compact HUD. Must match the
 * CSS media queries of the same name in styles.css.
 */
export const COMPACT_QUERY = '(max-aspect-ratio: 4/5), (max-height: 520px)';
const HIT_NUM_GAP = 170; // ms between two bounces of the number by a health bar (_hitNumber)
const HP_JOLT_MS = 240; // (the health bar's jolt for a hit: .cl-hp.hit, 0.22 s)
const HIT_MARK_HOLD = 220; // ms the hit cross stays after the last round to land (a stream keeps it up: _hitMark)
const TAG_RANGE = 150; // metres: friends' name tags fade out towards this
const SAY_TIME = 3200; // ms a chat bubble stays over a friend's auto
const POP_TIME = 0.9; // s: a centre pop's animation (.countdown.pop)
const POL_MIN_SCALE = 0.55; // the siren pill shrinks this far to stay in the strip along the top
/** Upright screens: a race banner is anchored above the pedals and can't be pushed (must match styles.css). */
const LOW_BANNER_QUERY = '(max-aspect-ratio: 4/5)';
/** Phones held upright: the stylesheet puts the siren pill under the points box (must match styles.css). */
const POL_CORNER_QUERY = '(max-aspect-ratio: 4/5) and (max-width: 500px)';
const FIT_MIN = 0.45; // a centre pop or call-out shrinks to no less than this of its size
/** With no room for everything (HUD._giveWay), what waits out of sight first: the lowest. */
const GIVE_WAY = { ptsFeed: 1, notify: 2, toast: 3, driftTag: 4, wrongWay: 5 };

export function fmtTime(t) {
  if (!isFinite(t)) return '--:--';
  // round to hundredths first: 69.998 is 1:10.00, not 1:09.100 or 1:010.00
  const cs = Math.round(t * 100);
  const m = Math.floor(cs / 6000);
  const s = (cs - m * 6000) / 100;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

export class HUD {
  constructor(track) {
    this.track = track;
    this.root = $('hud');
    this.el = {
      posNum: $('posNum'),
      posSuffix: $('posSuffix'),
      posOf: $('posOf'),
      lap: $('lapNum'),
      time: $('raceTime'),
      best: $('bestTime'),
      label: $('carLabel'),
      sig: $('clSig'),
      clPos: $('clPos'),
      clSpd: $('clSpd'),
      nitroRing: $('nitroRing'),
      nitroBtn: $('nitroBtn'),
      driftBtn: $('driftBtn'),
      driftTag: $('driftTag'),
      driftNum: $('driftNum'),
      driftWord: $('driftWord'),
      gasBtn: $('gasBtn'),
      brakeBtn: $('brakeBtn'),
      steerL: $('steerL'),
      steerR: $('steerR'),
      tiltMeter: $('tiltMeter'), // (Settings → Touch → Tilt: the lean, a dot along an arc)
      countdown: $('countdown'),
      toast: $('toast'),
      wrong: $('wrongWay'),
      minimap: $('minimap'),
      tags: $('nameTags'),
      // weapons
      fireBtn: $('fireBtn'),
      rearBtn: $('rearBtn'),
      fireRing: $('fireRing'),
      fireWord: $('fireWord'),
      fireAmmo: $('fireAmmo'),
      hp: $('clHp'),
      hpFill: $('clHpFill'),
      lock: $('lockRet'),
      hitMark: $('hitMark'),
      hpTags: $('hpTags'),
      hitEdge: $('hitEdge'),
    };
    this._markSeq = 0; // (the last of the player's hits the cross was shown for)
    this._markUntil = 0;
    this.hpTagEls = new Map(); // vehicle -> its health bar, while it shows
    this._v = new THREE.Vector3();
    this._r = new THREE.Vector3();
    this.compact = matchMedia(COMPACT_QUERY);
    this._buildMinimap();
    this._lapLabel(); // (the game can start straight on a sprint: its box says TO GO from the first race)
    this.last = {};
    this.tagEls = new Map();
    // the call-out line: one at a time, quickly one after another (see callouts.js)
    const t = this.el.toast;
    this.callouts = new Callouts({
      show: (it) => {
        t.textContent = it.text;
        t.className = 'toast';
        void t.offsetWidth; // restart the animation
        t.className = 'toast show ' + (it.cls || '');
        this._placeWords();
        this._fitCallout(t);
        this.restackSoon();
      },
      out: (it) => (t.className = 'toast out ' + (it.cls || '')),
    });
    this._popUntil = 0;
    this._clock = 0; // s: the call-outs' clock (the race's frames: it stops with a pause)
    this._stackT = 0;
    // what keeps its place (fixed) and what makes way (see stack.js), top to bottom
    // (pad: px each one's animation carries it up and down past its box: a points chip 10,
    // the pill bumps 8% bigger; a call-out comes and goes sideways)
    this.stackParts = [
      // (online, the chat feed stays where it is under the race info: what's in
      // the middle steps down past it, rather than shoving it down onto the road)
      ['.race-info', true], ['.star-card', true], ['#minimap', true], ['#ptsBox', true], ['#hudMusic', true], ['#police', true, [4, 4]], ['#countdown', true], ['#chatFeed', true],
      ['#notify', false], ['#ptsFeed', false, [10, 3]], ['#toast', false], ['#driftTag', false], ['#wrongWay', false],
    ].map(([sel, fixed, pad = [0, 0]]) => ({ sel, el: document.querySelector(sel), fixed, pad, shift: 0 }));
    const all = (sels) => sels.map((sel) => document.querySelector(sel)).filter(Boolean);
    // what a banner up in the strip along the top keeps clear of, either side (_fitBanner)
    this.sides = all(['.race-info', '#minimap', '#ptsBox', '#pauseBtn', '#hudChat', '#hudMic', '#hudMusic', '#chatFeed']);
    // the siren pill's neighbours along the top (_fitPolice), the chat feed's on the right (_fitChat)
    this.polSides = all(['.race-info', '#pauseBtn', '#hudChat', '#hudMic', '#hudMusic', '#minimap', '#ptsBox']);
    this.chatSides = all(['#minimap', '#ptsBox', '#police', '#pauseBtn', '#hudChat', '#hudMic', '#hudMusic', '#rearBtn']);
    this.bottomPads = all(['#nitroBtn', '#driftBtn', '#brakeBtn', '#gasBtn', '#fireBtn', '#rearBtn']);
    // what a centre pop (3-2-1, BUSTED!…) must not cover (_fitPop)
    this.popAvoid = all(['.race-info', '#minimap', '#ptsBox', '#police', '#pauseBtn', '#hudChat', '#hudMic', '#hudMusic', '#nitroBtn', '#driftBtn', '#brakeBtn', '#gasBtn', '#fireBtn', '#rearBtn']);
  }

  show(on) {
    this.root.classList.toggle('hidden', !on);
    document.body.classList.toggle('racing', on); // banners move clear of the gauges
    if (!on) {
      this.callouts.reset();
      this._unstack(); // (the menu places the banner itself)
    }
  }

  /**
   * Move the banner, the points ticker, the call-out, the drift count and
   * WRONG WAY just enough that none sits on another (or on the race info,
   * the minimap, the siren pill). Each keeps its own place when nothing is
   * in the way. Called when one of them comes or goes, and 10 times a second.
   */
  restack() {
    this._stackT = 0.1;
    if (!document.body.classList.contains('racing')) return;
    this._fitMusic();
    this._placeWords();
    this._fitPolice();
    this._fitChat();
    this._fitBanner();
    this._refitPop();
    const boxes = this._stackBoxes();
    const shift = stackColumn(boxes, { gap: 6, bottom: innerHeight - 8 });
    this.stackParts.forEach((part, i) => {
      if (part.fixed) return;
      const want = boxes[i]?.fixed ? 0 : shift[i]; // (an anchored banner keeps no push from before a turn of the phone)
      if (want === part.shift) return;
      part.shift = want;
      part.el.style.marginTop = want ? `${want}px` : '';
    });
    this._giveWay(boxes, shift);
    // (a horn's word that a banner or a call-out has just come on over: gone)
    if (this._comics?.length) {
      const read = this.stackParts.filter((p, i) => boxes[i] && !p.fixed).map((p) => p.el.getBoundingClientRect());
      for (const c of this._comics) {
        if (!c.el.isConnected) continue;
        const r = c.el.getBoundingClientRect();
        if (read.some((q) => r.right > q.left && r.left < q.right && r.bottom > q.top && r.top < q.bottom)) c.el.remove();
      }
    }
  }

  /**
   * A screen too small for everything at once (a little phone: the pill, the
   * chat, chips, a banner and a call-out between the race info and the
   * pedals): whatever still lands on something waits out of sight until there
   * is room, the one that matters least first. The points chips (the total in
   * the points box still counts up), then a banner under a call-out. Decided
   * from the same boxes every time, so nothing flickers.
   */
  _giveWay(boxes, shift) {
    // (a held banner, the update's countdown, outranks every call-out)
    const rank = (part, b) => (part.fixed || b.fixed ? Infinity : part.el.classList.contains('held') ? 8 : GIVE_WAY[part.el.id] ?? 9);
    const at = this.stackParts.map((part, i) => {
      const b = boxes[i];
      if (!b) return null;
      const dy = part.fixed || b.fixed ? 0 : shift[i];
      return { part, r: rank(part, b), x0: b.x0, x1: b.x1, y0: b.y0 + dy + part.pad[0], y1: b.y0 + b.h + dy - part.pad[1] };
    });
    const hide = new Set();
    for (const a of at) {
      if (!a || a.r === Infinity) continue;
      for (const b of at) {
        if (!b || b === a || hide.has(b.part.el)) continue;
        const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        if (ox > 2 && oy > 2 && a.r < b.r) hide.add(a.part.el);
      }
    }
    for (const part of this.stackParts) if (!part.fixed) part.el.classList.toggle('no-room', hide.has(part.el));
  }

  /**
   * Each stack part's box as stackColumn has them (null: not on screen), where
   * it sits on its own. A movable one's `floor` is the top of the buttons along
   * the bottom under it (nothing is pushed down onto them); an upright screen
   * anchors the banner above the pedals, so there it is fixed.
   */
  _stackBoxes() {
    const pads = this.bottomPads.filter((el) => this._shown(el)).map((el) => el.getBoundingClientRect()).filter((r) => r.width > 2);
    const lowBanner = matchMedia(LOW_BANNER_QUERY).matches;
    return this.stackParts.map((part) => {
      const el = (part.el ||= document.querySelector(part.sel)); // (the star goals' card is made after the HUD)
      if (!el || !this._shown(el)) return null;
      if (el === this.el.countdown) return this._popBox(el);
      if (lowBanner && el.id === 'notify') {
        const r = el.getBoundingClientRect();
        return r.height > 2 ? { x0: r.left, x1: r.right, y0: r.top, h: r.height, fixed: true } : null;
      }
      const r = el.getBoundingClientRect(); // (across: transforms and all)
      const top = el.offsetTop + (el.offsetParent ? el.offsetParent.getBoundingClientRect().top : 0) - part.shift; // (down: as laid out)
      const h = el.offsetHeight;
      if (h < 2 || r.width < 2) return null;
      const box = { x0: r.left, x1: r.right, y0: top - part.pad[0], h: h + part.pad[0] + part.pad[1], fixed: part.fixed };
      if (!part.fixed) {
        const below = pads.filter((q) => q.right > box.x0 && q.left < box.x1 && q.top > box.y0 + box.h * 0.5).map((q) => q.top - 6);
        if (below.length) box.floor = Math.min(...below);
      }
      return box;
    });
  }

  _unstack() {
    for (const part of this.stackParts) {
      part.el?.classList.remove('no-room');
      if (!part.shift) continue;
      part.shift = 0;
      part.el.style.marginTop = '';
    }
    this._unfitBanner();
    this._unfitPolice();
  }

  /**
   * ♪ (the next song) sits in the row along the top, left of pause and, in a
   * room, of CHAT and MIC. On a narrow screen that row would run into the
   * race info, or leave the siren pill too little room between them even at
   * its smallest (POL_MIN_SCALE; on a phone held upright the pill is in its
   * corner, so only the race info counts). Then ♪ steps down a row, just
   * left of the minimap.
   */
  _fitMusic() {
    const m = this.musicEl || (this.musicEl = $('hudMusic'));
    const info = document.querySelector('.race-info');
    const map = $('minimap');
    if (!m || !info || !map) return;
    // (measured again only when something it depends on has changed)
    const key = [innerWidth, innerHeight, info.offsetWidth, $('hudChat')?.className, $('hudMic')?.className, m.className, this.root.className].join();
    if (key === this._musicKey) return;
    this._musicKey = key;
    const pol = this.polEl || (this.polEl = $('police'));
    const size = `${innerWidth}x${innerHeight}`;
    if (pol && this._polSize !== size) {
      // (the pill's own width here, shown or not: ♪ mustn't jump when the police turn up)
      this._unfitPolice();
      const hidden = pol.classList.contains('hidden');
      pol.classList.remove('hidden');
      this._polW = pol.offsetWidth;
      if (hidden) pol.classList.add('hidden');
      this._polSize = size;
    }
    m.style.top = m.style.right = '';
    if (!this._shown(m)) return;
    const r = m.getBoundingClientRect();
    const need = matchMedia(POL_CORNER_QUERY).matches ? 10 : (this._polW || 0) * POL_MIN_SCALE + 20;
    if (r.left - info.getBoundingClientRect().right >= need) return;
    const mr = map.getBoundingClientRect();
    m.style.top = `${Math.round(mr.top)}px`;
    m.style.right = `${Math.round(innerWidth - mr.left + 8)}px`;
  }

  /**
   * The siren pill along the top, between the race info and the buttons
   * (online, CHAT and MIC beside pause make that gap narrower). Too wide for
   * the middle it moves into the gap; a little too wide for the gap it
   * shrinks to fit (to POL_MIN_SCALE); with no room up there at all it goes
   * under the points box on the right, as on a phone held upright (where the
   * stylesheet already puts it).
   */
  _fitPolice() {
    const p = this.polEl || (this.polEl = $('police'));
    if (!p) return;
    this._unfitPolice();
    if (p.classList.contains('hidden') || matchMedia(POL_CORNER_QUERY).matches) return; // (upright phone: the corner already)
    const W = innerWidth;
    const w = p.offsetWidth;
    const h = p.offsetHeight;
    const y0 = p.offsetTop;
    let left = 8;
    let right = W - 8;
    for (const el of this.polSides) {
      if (!this._shown(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.bottom + 4 <= y0 || r.top >= y0 + h + 4) continue; // (not beside it)
      if (r.left + r.right < W) left = Math.max(left, r.right + 10);
      else right = Math.min(right, r.left - 10);
    }
    if (W / 2 - w / 2 >= left && W / 2 + w / 2 <= right) return; // (the middle, where it belongs)
    const scale = Math.min(1, (right - left) / w);
    if (scale >= POL_MIN_SCALE) {
      p.style.left = `${Math.round((left + right) / 2)}px`;
      if (scale < 1) p.style.setProperty('--pol-s', scale.toFixed(3));
      return;
    }
    // no room along the top: under the points box (and its meter), on the
    // right, no wider than that column (it mustn't push the middle down)
    const col = ['ptsBox', 'minimap'].map((id) => document.getElementById(id)).filter((el) => el && this._shown(el)).map((el) => el.getBoundingClientRect());
    const under = Math.max(0, ...col.map((r) => r.bottom));
    const colW = Math.max(120, ...col.map((r) => r.width));
    p.classList.add('pol-corner');
    p.style.top = `${Math.round(under + 10)}px`;
    if (w > colW) p.style.setProperty('--pol-s', Math.max(0.5, colW / w).toFixed(3));
  }

  _unfitPolice() {
    const p = this.polEl;
    if (!p || !(p.style.left || p.style.top || p.classList.contains('pol-corner') || p.style.getPropertyValue('--pol-s'))) return;
    p.classList.remove('pol-corner');
    p.style.left = p.style.top = '';
    p.style.removeProperty('--pol-s');
  }

  /**
   * Online, the chat feed under the race info stops short of what is on the
   * right at its height (the minimap, the points, the siren pill in its
   * corner): its lines wrap sooner rather than run underneath them.
   */
  _fitChat() {
    const f = this.chatEl || (this.chatEl = $('chatFeed'));
    if (!f) return;
    if (f.style.maxWidth) f.style.maxWidth = '';
    if (!this._shown(f) || !f.childElementCount) return;
    for (let pass = 0; pass < 2; pass++) {
      const fr = f.getBoundingClientRect();
      let right = innerWidth - 12;
      for (const el of this.chatSides) {
        if (!this._shown(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.left <= fr.left || r.bottom + 6 <= fr.top || r.top >= fr.bottom + 6) continue;
        right = Math.min(right, r.left - 10);
      }
      if (fr.right <= right) return;
      f.style.maxWidth = `${Math.max(140, Math.floor(right - fr.left))}px`;
    }
  }

  /**
   * The big number in the middle (3, 2, 1, चलो!, BUSTED!…) where it stands once it
   * has popped in, not mid-animation: { x0, x1, y0, h } as stackColumn has boxes.
   * (Its translate(-50%, -50%) centres it on its offset position.)
   */
  _popBox(el, own = false) {
    const w = el.offsetWidth;
    const h = this._inkH(el);
    if (h < 2 || w < 2) return null;
    const at = el.offsetParent ? el.offsetParent.getBoundingClientRect() : { left: 0, top: 0 };
    const cx = at.left + el.offsetLeft;
    const cy = at.top + el.offsetTop;
    const box = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, h, fixed: true, over: true };
    const hold = !own && this._hold;
    if (!hold) return box;
    // (through the 3-2-1: this one and चलो!'s, where each is drawn)
    const y1 = Math.max(box.y0 + box.h, hold.y1);
    box.x0 = Math.min(box.x0, hold.x0);
    box.x1 = Math.max(box.x1, hold.x1);
    box.y0 = Math.min(box.y0, hold.y0);
    box.h = y1 - box.y0;
    return box;
  }

  /**
   * Through the 3-2-1 the box taken is as big as चलो! will be (a copy measured
   * off screen): a banner pushed under the number goes down once at 3, and
   * back up once after चलो!, rather than a little further again at the end.
   */
  _holdSize(c) {
    const ghost = c.cloneNode(false);
    ghost.className = 'countdown go';
    ghost.textContent = this.goWord || 'चलो!';
    ghost.style.cssText = 'visibility:hidden;animation:none';
    c.parentNode.append(ghost);
    this._fitPop(ghost); // (as चलो! will be drawn, and where)
    const b = this._popBox(ghost, true);
    this._hold = b && { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y0 + b.h };
    ghost.remove();
  }

  /**
   * How tall a pop's letters are drawn, with their outline and shadow: less
   * than its line box, whose leading is empty (a banner just above a 3 is
   * clear of it). Latin capitals and digits stand ~0.8 of the font size,
   * चलो! (matras above, the line through) its whole size.
   */
  _inkH(el) {
    const fs = parseFloat(getComputedStyle(el).fontSize) || 0;
    const line = el.offsetHeight;
    return fs ? Math.min(line, fs * (el.classList.contains('go') ? 1 : 0.82) + 14) : line;
  }

  /**
   * In a race a banner sits in the strip along the top, between the race info and
   * the buttons, the minimap and the points (an upright screen puts it above the
   * pedals instead: nothing to fit there). Too wide for the gap between them, it
   * takes the gap's width (its words wrap) and its middle, rather than dropping
   * down the middle of the screen onto the 3-2-1 and the speed (stackColumn).
   */
  _fitBanner() {
    const n = this.notifyEl || (this.notifyEl = document.getElementById('notify'));
    if (!n) return;
    this._unfitBanner(); // (as wide as it likes again: the gap may have grown)
    const pushed = this.stackParts.find((part) => part.el === n)?.shift || 0; // (where it sits on its own, not where the stack has it)
    if (!this._shown(n) || n.offsetTop - pushed > innerHeight * 0.3) return;
    const W = innerWidth;
    const minW = 230;
    for (let pass = 0; pass < 2; pass++) {
      const w = n.offsetWidth;
      const y0 = n.offsetTop - pushed;
      const y1 = y0 + n.offsetHeight;
      let left = 12;
      let right = W - 12;
      for (const el of this.sides) {
        if (!this._shown(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.bottom + 6 <= y0 || r.top >= y1 + 6) continue; // (not beside it)
        if (r.left + r.right < W) left = Math.max(left, r.right + 8);
        else right = Math.min(right, r.left - 8);
      }
      const cx = parseFloat(n.style.left) || W / 2;
      if (cx - w / 2 >= left && cx + w / 2 <= right) return; // (it fits where it is)
      const room = right - left;
      if (room < minW) return; // (no gap worth it: the stack drops it below what's in the way)
      const fit = Math.min(w, room);
      n.style.minWidth = '0';
      n.style.maxWidth = `${Math.floor(fit)}px`;
      const now = n.offsetWidth;
      n.style.left = `${Math.round(Math.min(Math.max(W / 2, left + now / 2), right - now / 2))}px`;
    }
  }

  _unfitBanner() {
    const n = this.notifyEl;
    if (!n || !(n.style.maxWidth || n.style.left)) return;
    n.style.maxWidth = n.style.minWidth = n.style.left = '';
  }

  /** On screen at all (a banner or a call-out on its way in or out counts). */
  _shown(el) {
    if (el === this.el.toast) return this.callouts.cur || this.callouts.leaving;
    if (el === this.el.countdown) return this._clock < this._popUntil && !!el.textContent;
    // (a banner on its way out still counts until it has faded: what's under it waits)
    if (el.id === 'notify') return el.classList.contains('show') || parseFloat(getComputedStyle(el).opacity) > 0.05;
    if (el.classList.contains('hidden')) return false;
    if (el.id === 'ptsFeed') return el.childElementCount > 0;
    return el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true }) : true;
  }

  /** Per frame (also in the countdown): call-outs come on as the line frees up. */
  _tickCallouts(dt) {
    this._clock += dt;
    if (this._hold && this._clock >= this._popUntil) this._hold = null; // (चलो! has gone: the room kept for it too)
    // (a big word that has faded is put away: turning the phone changes which animation it has, and played it again)
    if (this._popOn && this._clock >= this._popUntil + 0.3) {
      this._popOn = false;
      this.el.countdown.style.visibility = 'hidden';
    }
    this.callouts.update(this._clock, this._clock < this._popUntil);
    if ((this._stackT -= dt) <= 0) this.restack();
  }

  /** With the next frame's tick: several things coming at once (a wreck: points, a call-out) are one restack. */
  restackSoon() {
    this._stackT = 0;
  }

  /** Point the HUD at another track (redraws the minimap). */
  setTrack(track) {
    this.track = track;
    this._buildMinimap();
    this._lapLabel();
  }

  /** A sprint has no laps: its box says how far is left to go. */
  _lapLabel() {
    const label = document.querySelector('.ri-lap .ri-label');
    if (label) label.textContent = this.track?.sprint ? 'TO GO' : 'LAP';
  }

  /** Forget cached sizes (after a resize, the CSS may have changed them). */
  resized() {
    this._lw = this._lh = 0;
    // place names show only on the bigger map
    if (this._mapCompact !== undefined && this._mapCompact !== this.compact.matches) this._buildMinimap();
  }

  setupRace(vehicles, player, laps) {
    this.resized();
    this.vehicles = vehicles;
    this.player = player;
    this.laps = laps;
    this.el.posOf.textContent = '/' + vehicles.length;
    this.el.countdown.textContent = '';
    this.el.countdown.className = 'countdown';
    // Showing the HUD again (display: none -> block) restarts every CSS
    // animation in it, so the last race's final toast would replay here.
    this.el.toast.textContent = '';
    this.el.toast.className = 'toast';
    this.callouts.reset();
    this._popUntil = 0;
    this._hold = null;
    for (const el of this.root.querySelectorAll('.comic')) el.remove();
    this.el.wrong.classList.add('hidden');
    this.signalCue(null);
    this.root.classList.remove('over'); // (an arrest hid the speed and pedals)
    this.el.driftTag.className = 'drift-tag hidden';
    this._driftOn = false;
    this.el.hpTags.innerHTML = '';
    this.hpTagEls.clear();
    this.el.lock.classList.add('hidden');
    this.el.hitMark?.classList.add('hidden');
    this._markUntil = 0;
    this._markV = null;
    this._hp = 1;
    this._driftEndAt = 0;
    this.last = {};
    // online: a name tag over every friend's auto (with their chat bubble, and a light while they talk)
    for (const t of this.tagEls.values()) clearTimeout(t.sayTimer);
    this.el.tags.innerHTML = '';
    this.tagEls = new Map();
    for (const v of vehicles) {
      // (and the Play Online bots this browser drives: tagged like every other racer)
      if (!v.remote && !v.netBot) continue;
      const tag = document.createElement('div');
      tag.className = 'name-tag';
      tag.style.setProperty('--c', v.livery.body);
      const pos = document.createElement('b');
      const name = document.createElement('span');
      name.textContent = v.name;
      const talk = document.createElement('i');
      talk.className = 'tag-talk';
      const say = document.createElement('em');
      say.className = 'tag-say';
      // (their health, under the name, all race long: online the name tag is where a
      // racer's health shows; a bar of its own over them would sit under the tag)
      const hp = document.createElement('s');
      hp.className = 'tag-hp';
      const hpFill = document.createElement('i');
      hp.append(hpFill);
      tag.append(pos, name, talk, say, hp);
      this.el.tags.appendChild(tag);
      this.tagEls.set(v, { tag, pos, say, sayTimer: 0, shown: false, x: '', pos0: '', hp, hpFill, hpK: '', hpCls: '' });
    }
  }

  /** A chat bubble over a friend's auto (emoji: big, on its own). */
  say(v, text, emoji = false) {
    const t = this.tagEls.get(v);
    if (!t || !text) return;
    t.say.textContent = text.length > 34 ? text.slice(0, 32) + '…' : text;
    t.say.className = 'tag-say' + (emoji ? ' emoji' : '');
    void t.say.offsetWidth; // (restart the pop)
    t.say.classList.add('show');
    clearTimeout(t.sayTimer);
    t.sayTimer = setTimeout(() => t.say.classList.remove('show'), SAY_TIME);
  }

  /** Voice chat: light up the name tags of the friends talking (isTalking(pid)). */
  talking(isTalking) {
    for (const [v, t] of this.tagEls) t.tag.classList.toggle('talk', !!v.pid && isTalking(v.pid));
  }

  /**
   * A centre pop: 3, 2, 1, चलो!, WINNER!, BUSTED!… hold: the 3-2-1, whose box
   * stays taken until the next one replaces it (else, for the moment between
   * two digits, a banner pushed under the number would jump back up and down
   * again with every digit).
   */
  /**
   * Online, on the grid until the lights: GET READY in the middle and a line
   * under it (who it waits for, the seconds to the lights at the latest), so a
   * wait never looks like the game froze. null: gone (the 3-2-1 takes the middle).
   */
  gridWait(line) {
    const c = this.el.countdown;
    const shown = !!this._gridLine && c.contains(this._gridLine);
    if (line == null) {
      if (shown) {
        c.textContent = '';
        c.className = 'countdown';
        this._popUntil = 0;
        this._hold = null;
        this.restack();
      }
      this._gridLine = null;
      return;
    }
    if (!shown) {
      this.countdown('GET READY', false, 'wait', true);
      this._gridLine = document.createElement('small');
      c.append(this._gridLine);
    }
    if (this._gridLine.textContent !== line) {
      this._gridLine.textContent = line;
      this._fitPop(c);
    }
  }

  countdown(text, go = false, cls = '', hold = false) {
    const c = this.el.countdown;
    c.textContent = text;
    c.className = 'countdown';
    c.style.fontSize = c.style.marginTop = c.style.marginLeft = c.style.visibility = '';
    this._popOn = !!text;
    void c.offsetWidth; // restart animation
    c.className = 'countdown pop' + (go ? ' go' : '') + (cls ? ' ' + cls : '');
    // (call-outs wait for it: it covers the middle of the screen; an empty one, a clear, holds nothing up)
    this._popUntil = text ? this._clock + (hold ? Infinity : POP_TIME) : 0;
    this._fitPop(c);
    if (hold) this._holdSize(c);
    else if (!go) this._hold = null; // (चलो! itself still has the room the 3-2-1 kept for it)
    this.restack();
  }

  /**
   * A big word in the middle (BUSTED!, ESCAPED!, WINNER!, चलो!) is drawn
   * smaller where at full size it would cover the race info, the minimap,
   * the points, the siren pill or the buttons (a narrow or short window).
   */
  _fitPop(c) {
    if (!c.textContent || this.root.classList.contains('hidden')) return; // (#hud is fixed: no offsetParent to test)
    c.style.fontSize = c.style.marginTop = c.style.marginLeft = '';
    const base = parseFloat(getComputedStyle(c).fontSize);
    // (and a banner showing must have somewhere to be: above the letters, where
    // the stack has it without them, or under them, short of the buttons along
    // the bottom. Upright, a banner anchored above the pedals: just not on it)
    const banner = this._bannerRoom();
    if (c === this.el.countdown) this._popFor = this._bannerKey(banner);
    // (below: the banner may be sent down under the letters, if nothing fits with it left where it is)
    // (hard: only the HUD's own parts and the screen's edges count, not the banner)
    const hits = (below, hard = false) => {
      const box = this._popBox(c, true);
      if (!box) return false;
      const y1 = box.y0 + box.h;
      // (clear of it where it is, above the letters or below them; or, the second
      // time round, room to send it down under them before the buttons)
      const across = !hard && banner && banner.x1 > box.x0 && banner.x0 < box.x1;
      const onIt = across && banner.y1 + (banner.fixed ? 0 : 6) > box.y0 && banner.y0 - (banner.fixed ? 0 : 6) < y1;
      const onBanner = onIt && (banner.fixed || !below || y1 + 6 + banner.h > banner.floor);
      return onBanner || box.x0 < 8 || box.x1 > innerWidth - 8 || y1 > innerHeight - 8 || this.popAvoid.some((el) => {
        if (!this._shown(el)) return false;
        const r = el.getBoundingClientRect();
        return r.width > 2 && r.right > box.x0 && r.left < box.x1 && r.bottom > box.y0 && r.top < y1;
      });
    };
    // smaller where it is first; then a little lower down the screen, from its
    // full size again (a tall column on the right: the minimap, the points, the
    // pill). The banner left where it is, if anything fits that way: a banner
    // that jumps down as the count starts is what this is for
    // (and the first that is at least off the HUD's own parts: a screen with no room for all of it)
    let fallback = null;
    for (const below of banner ? [false, true] : [false]) {
      // (and a little higher up: over a banner that sits low on a narrow window)
      for (const drop of [0, 0.08, 0.16, -0.08, -0.16]) {
        c.style.marginTop = drop ? `${Math.round(innerHeight * drop)}px` : '';
        for (let f = 1; f > FIT_MIN - 1e-6; f *= 0.88) {
          c.style.fontSize = f < 1 ? `${Math.round(base * f)}px` : '';
          if (!hits(below)) return;
          if (!fallback && banner && !hits(below, true)) fallback = [c.style.marginTop, c.style.fontSize, ''];
          if (drop === 0 && f < 0.7) break; // (not tiny up there: try lower down first)
        }
      }
    }
    // (still on the HUD's own parts: a column down one side of a small window
    // taller than the room above it or below it (the minimap, the points, the
    // siren pill under them), and the letters wider than the gap beside it.
    // Further down the screen; then over towards the other side, before
    // settling for the fallback. Only ever tried where nothing above fitted)
    for (const below of banner ? [false, true] : [false]) {
      for (const drop of [0.24, 0.32, 0, 0.08, 0.16, -0.08]) {
        for (const side of drop >= 0.24 ? [0, -0.1, 0.1] : [-0.1, 0.1, -0.18, 0.18]) {
          c.style.marginTop = drop ? `${Math.round(innerHeight * drop)}px` : '';
          c.style.marginLeft = side ? `${Math.round(innerWidth * side)}px` : '';
          for (let f = 1; f > FIT_MIN - 1e-6; f *= 0.88) {
            c.style.fontSize = f < 1 ? `${Math.round(base * f)}px` : '';
            if (!hits(below)) return;
            if (!fallback && banner && !hits(below, true)) fallback = [c.style.marginTop, c.style.fontSize, c.style.marginLeft];
          }
        }
      }
    }
    // (nowhere clear of everything: off the HUD at least, the banner under it;
    // else as small as it goes, where it belongs)
    [c.style.marginTop, c.style.fontSize, c.style.marginLeft] = fallback || ['', `${Math.round(base * FIT_MIN)}px`, ''];
  }

  /**
   * The banner a pop has to leave room for: where the stack puts it without
   * the pop ({ x0, x1, y0, y1, h }), the lowest it may go (`floor`: the top
   * of the buttons under it), and whether it is anchored (`fixed`). Null: none.
   */
  _bannerRoom() {
    const n = this.notifyEl || (this.notifyEl = $('notify'));
    const i = this.stackParts.findIndex((p) => p.el === n);
    if (i < 0 || !this._shown(n)) return null;
    const boxes = this._stackBoxes().map((b, k) => (this.stackParts[k].el === this.el.countdown ? null : b));
    const b = boxes[i];
    if (!b) return null;
    const part = this.stackParts[i];
    const y0 = b.y0 + (b.fixed ? 0 : stackColumn(boxes, { gap: 6, bottom: innerHeight - 8 })[i]) + part.pad[0];
    const h = b.h - part.pad[0] - part.pad[1];
    return { x0: b.x0, x1: b.x1, y0, y1: y0 + h, h, floor: Math.min(innerHeight - 8, b.floor ?? Infinity), fixed: !!b.fixed };
  }

  /** What a pop was fitted round: the banner's place and size ('' for none). */
  _bannerKey(b) {
    return b ? [b.x0, b.x1, b.y0, b.h, b.floor].map(Math.round).join() : '';
  }

  /** A pop showing whose banner has come, gone, or grown since it was fitted: fitted again. */
  _refitPop() {
    const c = this.el.countdown;
    if (!this._shown(c) || this._bannerKey(this._bannerRoom()) === this._popFor) return;
    this._fitPop(c);
    if (this._popUntil === Infinity) this._holdSize(c);
  }

  /**
   * Where the race's words go, off the road ahead: the call-outs and the drift count under
   * the place and the time (beside the star goals while those are there, on a phone on its
   * side), and what the coins came from under the coins, or on a phone on its side, with
   * the thumb squares just under those, beside the minimap. For styles.css: --words-x/-y
   * (from the left), --coins-x/-y (from the right).
   */
  _placeWords() {
    const box = (el) => (el && this._shown(el) ? el.getBoundingClientRect() : null);
    const info = box((this._infoEl ||= document.querySelector('.race-info')));
    const map = box(this.el.minimap);
    const pts = box((this._ptsEl ||= $('ptsBox')));
    if (!info?.width || !map?.width || !pts?.width) return;
    const side = this.compact.matches && innerWidth / innerHeight >= 0.8; // (a phone on its side)
    const goals = side ? box((this._goalsEl ||= document.querySelector('.star-card'))) : null;
    const at = {
      '--words-x': goals?.width ? info.left + this._goalsEl.offsetWidth + 10 : info.left,
      '--words-y': info.bottom + 8,
      '--coins-x': innerWidth - (side ? Math.min(map.left, pts.left) - 10 : map.right),
      '--coins-y': side ? map.top + 2 : pts.bottom + 10,
    };
    const key = Object.values(at).map(Math.round).join();
    if (key === this._wordsAt) return;
    this._wordsAt = key;
    for (const k in at) this.root.style.setProperty(k, `${Math.round(at[k])}px`);
  }

  /** A call-out too long for its place at the side is drawn smaller to fit it (it never wraps). */
  _fitCallout(t) {
    t.style.fontSize = '';
    // (short of the minimap on an upright phone, else of the middle of the screen; a boss's, in
    // the middle under his bar, has it all: ui/doomsday.css)
    const map = this.el.minimap.getBoundingClientRect();
    const room = this.root.classList.contains('boss-race') ? innerWidth - 24 : innerWidth / innerHeight < 0.8 ? map.left - t.offsetLeft - 10 : Math.max(200, innerWidth * 0.38);
    const w = t.scrollWidth;
    if (w <= room || w < 2) return;
    const base = parseFloat(getComputedStyle(t).fontSize);
    t.style.fontSize = `${Math.floor(base * Math.max(FIT_MIN, room / w))}px`;
  }

  /**
   * A red or amber signal coming up (race/Police.js): a little traffic
   * light by the speed, lit the way the real one is. state: LAMP.red /
   * LAMP.amber, or null for none.
   */
  signalCue(state) {
    if (state === this._cue) return;
    this._cue = state;
    const el = this.el.sig;
    el.classList.toggle('hidden', state == null);
    el.classList.toggle('red', state === 2);
    el.classList.toggle('amber', state === 1);
  }

  /** Comic onomatopoeia near a world position (horns, crashes). */
  comic(text, worldPos, camera, width, height, color = '#ffd23f') {
    const v = this._v.copy(worldPos);
    v.project(camera);
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return;
    const el = document.createElement('div');
    el.className = 'comic';
    el.textContent = text;
    el.style.color = color;
    el.style.left = `${(v.x * 0.5 + 0.5) * width}px`;
    el.style.top = `${(-v.y * 0.5 + 0.5) * height}px`;
    el.style.setProperty('--rot', `${(Math.random() - 0.5) * 24}deg`);
    this.root.appendChild(el);
    // (two autos honking side by side: the second word goes above the first, or not at all)
    const t = performance.now();
    this._comics = (this._comics || []).filter((c) => c.until > t && c.el.isConnected);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let x = (v.x * 0.5 + 0.5) * width;
    let y = (-v.y * 0.5 + 0.5) * height;
    // (nor on a banner, the pill, a call-out, the points ticker, the race info: those are read)
    const read = [];
    for (const part of this.stackParts) {
      if (part.el && this._shown(part.el)) read.push(part.el.getBoundingClientRect());
    }
    if (this._clock < this._popUntil) read.push(this.el.countdown.getBoundingClientRect());
    // (all the room a word takes in its life: it rises half its height as it fades, and it's tilted)
    const span = (cx, cy, cw, ch) => ({ l: cx - cw / 2 - 10, r: cx + cw / 2 + 10, t: cy - ch * 1.5 - 16, b: cy + 16 });
    const meet = (a, r) => a.r > r.left && a.l < r.right && a.b > r.top && a.t < r.bottom;
    const hits = (yy) => {
      const a = span(x, yy, w, h);
      return this._comics.some((c) => meet(a, ((o) => ({ left: o.l, right: o.r, top: o.t, bottom: o.b }))(span(c.x, c.y, c.w, c.h)))) || read.some((r) => meet(a, r));
    };
    for (let k = 0; k < 2 && hits(y); k++) y -= h * 1.6 + 32;
    if (hits(y) || y - h < 0) {
      el.remove();
      return;
    }
    el.style.top = `${y}px`;
    this._comics.push({ el, x, y, w, h, until: t + 900 });
    setTimeout(() => el.remove(), 900);
  }

  /** A call-out in the middle of the screen: in turn, after any before it (callouts.js). */
  toast(text, cls = '') {
    this.callouts.push(text, cls, this._clock);
    this.callouts.update(this._clock, this._clock < this._popUntil); // (straight on, if the line is free)
  }

  /** Take back the call-outs test(text) picks (on screen or waiting): what they warned of is off. */
  untoast(test) {
    this.callouts.drop(test, this._clock);
  }

  /** Per frame: metres slid in the drift going on now (0: none). */
  drift(metres) {
    const el = this.el.driftTag;
    const live = metres >= 6;
    if (!live) {
      // (a banked or lost drift's animation plays out first)
      if (this._driftOn && performance.now() > this._driftEndAt) {
        el.classList.add('hidden');
        this._driftOn = false;
      }
      return;
    }
    if (!this._driftOn || this._driftEndAt) {
      el.className = 'drift-tag';
      this.el.driftWord.textContent = 'M DRIFT';
      this._driftOn = true;
      this._driftEndAt = 0;
      this._driftM = -1;
    }
    const m = Math.floor(metres);
    if (m !== this._driftM) {
      this._driftM = m;
      this.el.driftNum.textContent = String(m);
      el.classList.toggle('mega', m >= MEGA_DRIFT);
    }
  }

  /** A drift ended: { kind: 'bank' (paid) | 'lost' (a wall), metres, points }. */
  driftEnd({ kind, metres, points }) {
    const el = this.el.driftTag;
    el.className = 'drift-tag';
    void el.offsetWidth; // restart the animation
    el.classList.add(kind);
    const m = Math.round(metres);
    this.el.driftNum.textContent = kind === 'bank' ? `+${points}` : String(m);
    this.el.driftWord.textContent = kind === 'bank' ? `${m >= MEGA_DRIFT ? 'MEGA ' : ''}DRIFT ${m} M` : 'M · DRIFT LOST';
    this._driftOn = true;
    this._driftEndAt = performance.now() + 900;
    this._driftM = -1;
  }

  _set(key, el, value, prop = 'textContent') {
    if (this.last[key] === value) return;
    this.last[key] = value;
    el[prop] = value;
  }

  update(dt, { race, camera, input, width, height, standings, combat = null }) {
    this._tickCallouts(dt);
    const p = this.player;
    const pos = standings.indexOf(p) + 1;
    this._set('pos', this.el.posNum, String(pos));
    this._set('suf', this.el.posSuffix, ordinal(pos));
    // (a sprint: what's left of the run, not a lap count)
    const tr = p.track;
    this._set('lap', this.el.lap, tr?.sprint ? `${Math.max(0, (tr.raceLength - p.progress) / 1000).toFixed(1)} KM` : `${Math.min(this.laps, p.lapsDone + 1)}/${this.laps}`);
    this._set('time', this.el.time, fmtTime(race.time));
    this._set('best', this.el.best, fmtTime(p.bestLap));

    // speed + position float just off the auto's left flank, measured from
    // where that flank is on screen so they never drift away from it
    const lbl = this.el.label;
    const r = this._r.setFromMatrixColumn(camera.matrixWorld, 0); // camera right
    const v = this._v.copy(p.renderPos).addScaledVector(r, -1.05);
    v.y += 1.25;
    v.project(camera);
    const visible = v.z < 1;
    if (visible) {
      const lw = (this._lw ||= lbl.offsetWidth || 120);
      const lh = (this._lh ||= lbl.offsetHeight || 110);
      const x = Math.max(8, (v.x * 0.5 + 0.5) * width - lw - 10);
      const y = Math.max(70, (-v.y * 0.5 + 0.5) * height - lh / 2);
      lbl.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    this._set('lblop', lbl.style, visible ? '1' : '0', 'opacity');
    this._set('clpos', this.el.clPos, String(pos));
    this._set('clspd', this.el.clSpd, String(Math.round(Math.abs(p.speed) * 3.6)));

    // nitro ring + buttons
    const off = (276.46 * (1 - p.nitro)).toFixed(1);
    this._set('nring', this.el.nitroRing.style, off, 'strokeDashoffset');
    this.el.nitroBtn.classList.toggle('ready', p.nitro > 0.33 && !p.nitroActive);
    this.el.nitroBtn.classList.toggle('empty', p.nitro < 0.01);
    this.el.nitroBtn.classList.toggle('full', p.nitro > 0.98 && !p.nitroActive); // (touch.css: lit and glowing)
    this.el.nitroBtn.classList.toggle('pressed', p.nitroActive);
    this.el.driftBtn.classList.toggle('pressed', input.drift);
    this.el.gasBtn.classList.toggle('pressed', input.throttle > 0);
    this.el.brakeBtn.classList.toggle('pressed', input.brake > 0);
    this.el.steerL.classList.toggle('pressed', input.left);
    this.el.steerR.classList.toggle('pressed', input.right);
    this.el.rearBtn?.classList.toggle('pressed', input.lookBack);
    // the glass buttons (ui/touch.css): N2O fills from the bottom; the tilt meter's dot
    const n = (Math.round(p.nitro * 50) / 50).toFixed(2);
    if (n !== this.last.nfill) {
      this.el.nitroBtn.style.setProperty('--n', n);
      this.last.nfill = n;
    }
    if (input.tilting && this.el.tiltMeter) {
      const t = (Math.round(input.steer * 40) / 40).toFixed(3);
      if (t !== this.last.tilt) {
        this.el.tiltMeter.style.setProperty('--t', t);
        this.last.tilt = t;
      }
    }

    this.el.wrong.classList.toggle('hidden', p.wrongWay < 1.2);
    if (combat) this._combat(combat, camera, width, height);
    this._drawMinimap();
    if (this.tagEls.size) this._updateTags(camera, width, height, standings);
  }

  /** Friends' names over their autos, fading out with distance. */
  _updateTags(camera, width, height, standings) {
    const v3 = this._v;
    const cam = camera.position;
    for (const [v, t] of this.tagEls) {
      const d = v.gone ? Infinity : v.renderPos.distanceTo(cam);
      let show = d < TAG_RANGE && v.model.root.visible;
      if (show) {
        v3.copy(v.renderPos);
        v3.y += 2.25;
        v3.project(camera);
        show = v3.z < 1 && Math.abs(v3.x) < 1.2 && Math.abs(v3.y) < 1.2;
      }
      if (show !== t.shown) {
        t.tag.style.display = show ? '' : 'none';
        t.shown = show;
      }
      if (!show) continue;
      const x = `translate(${((v3.x * 0.5 + 0.5) * width).toFixed(1)}px, ${((-v3.y * 0.5 + 0.5) * height).toFixed(1)}px)`;
      if (x !== t.x) {
        t.tag.style.transform = x;
        t.x = x;
      }
      t.tag.style.opacity = THREE.MathUtils.clamp((TAG_RANGE - d) / 50, 0, 1).toFixed(2);
      t.tag.style.zIndex = String(1000 - Math.round(d)); // the nearer auto's name on top
      const pos = String(standings.indexOf(v) + 1);
      if (pos !== t.pos0) {
        t.pos.textContent = pos;
        t.pos0 = pos;
      }
      // their health: green, then amber, then red; bright for a moment when they're hit
      const k = v.hpMax ? Math.max(0, Math.min(1, v.wrecked ? 0 : v.hp / v.hpMax)) : 1;
      const hk = k.toFixed(3);
      if (hk !== t.hpK) {
        t.hp.style.setProperty('--hp', hk); // (its fill, and the white that catches up: styles.css)
        t.hpK = hk;
      }
      const cls = 'tag-hp' + (k < 0.25 ? ' low' : k < 0.5 ? ' mid' : '') + (v.hpShowT > 0 ? ' hit' : '');
      if (cls !== t.hpCls) {
        t.hp.className = cls;
        t.hpCls = cls;
      }
    }
  }

  // ------------------------------------------------------------- weapons
  /**
   * The guns on the HUD: the player's health under the speed, the FIRE button
   * (the guns' heat round it, a special weapon's shots left on it), brackets
   * round whatever the guns are locked on to, a health bar over anyone just
   * hit, and the screen's edges flashing red when we are.
   */
  _combat(combat, camera, width, height) {
    const st = combat.status;
    if (!st) return;
    const el = this.el;
    // health
    const hp = Math.max(0, Math.min(1, st.hp));
    const hk = hp.toFixed(3);
    if (hk !== this.last.hp) {
      el.hp.style.setProperty('--hp', hk);
      el.hp.classList.toggle('mid', hp < 0.5 && hp >= 0.25);
      el.hp.classList.toggle('low', hp < 0.25);
      // (a jolt for a hit; under a stream of them, each jolt plays out before the next: restarted
      // every round, it would judder)
      const now = performance.now();
      if (hp < this._hp - 0.004 && !(now - this._hpHitAt < HP_JOLT_MS)) {
        this._hpHitAt = now;
        el.hp.classList.remove('hit');
        void el.hp.offsetWidth;
        el.hp.classList.add('hit');
      }
      // (a repair kit: the bar swells green as it fills)
      if (hp > this._hp + 0.04) {
        el.hp.classList.remove('heal');
        void el.hp.offsetWidth;
        el.hp.classList.add('heal');
      }
      this._hp = hp;
      this.last.hp = hk;
    }
    // FIRE: the guns' heat, or a special weapon and what's left of it
    const special = st.weapon !== 'mg';
    const ring = special ? 0 : 276.46 * (1 - st.heat);
    this._set('fring', el.fireRing.style, ring.toFixed(1), 'strokeDashoffset');
    const b = el.fireBtn.classList;
    b.toggle('pressed', st.firing);
    b.toggle('hot', !special && st.hot);
    b.toggle('locked', !!st.lock);
    b.toggle('special', special);
    b.toggle('quiet', !!st.quiet); // (by a temple or under a gate: race/holdFire.js)
    this._set('fword', el.fireWord, st.quiet ? 'HOLD' : special ? st.label : st.hot ? 'HOT' : 'FIRE');
    const ammo = special && Number.isFinite(st.ammo) ? String(st.ammo) : '';
    this._set('fammo', el.fireAmmo, ammo);
    el.fireAmmo.classList.toggle('hidden', !ammo);
    // locked on
    const v3 = this._v;
    const lock = st.lock;
    let shown = false;
    if (lock && !lock.absent) {
      const lp = lock.renderPos || lock.pos;
      v3.set(lp.x, lp.y + (lock.bodyTop ?? 1.8) * 0.55, lp.z).project(camera);
      if (v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1) {
        const d = lp.distanceTo(camera.position);
        const size = Math.max(34, Math.min(120, 980 / Math.max(1, d)));
        el.lock.style.transform = `translate(${((v3.x * 0.5 + 0.5) * width).toFixed(1)}px, ${((-v3.y * 0.5 + 0.5) * height).toFixed(1)}px)`;
        el.lock.style.setProperty('--s', size.toFixed(0) + 'px');
        el.lock.classList.toggle('firing', st.firing);
        shown = true;
      }
    }
    el.lock.classList.toggle('hidden', !shown);
    this._hitMark(combat, camera, width, height);
    // the edges, when we're hit
    this._set('hit', el.hitEdge.style, (Math.min(1, st.flash) * 0.95).toFixed(2), 'opacity');
    // health over whoever has just been hit
    const seen = this._seenTags || (this._seenTags = new Set());
    seen.clear();
    for (const v of combat.targets) {
      // (anyone with a name tag over them, online: their health is on the tag)
      if (v === this.player || !(v.hpShowT > 0) || v.wrecked || !v.hpMax || this.tagEls.has(v)) continue;
      const p = v.renderPos || v.pos;
      const d = p.distanceTo(camera.position);
      if (d > 120) continue;
      v3.set(p.x, p.y + (v.bodyTop ?? 1.8) + (v.isPlayer ? 0 : 0.75), p.z).project(camera);
      if (v3.z >= 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1) continue;
      let t = this.hpTagEls.get(v);
      if (!t) {
        const tag = document.createElement('div');
        tag.className = 'hp-tag' + (v.police ? ' cop' : '');
        const fill = document.createElement('i');
        tag.append(fill);
        el.hpTags.append(tag);
        // (what the player's run of hits has taken off: one small number at its end)
        const num = document.createElement('b');
        num.className = 'hp-num';
        const said = document.createElement('i'); // (what bounces: the box itself is placed by its transform, and would jump aside)
        num.append(said);
        el.hpTags.append(num);
        t = { tag, num, said, hp: '', seq: 0, n: '' };
        this.hpTagEls.set(v, t);
      }
      seen.add(v);
      const at = `translate(${((v3.x * 0.5 + 0.5) * width).toFixed(1)}px, ${((-v3.y * 0.5 + 0.5) * height).toFixed(1)}px)`;
      const alpha = (Math.min(1, v.hpShowT / 0.5) * Math.max(0, Math.min(1, (120 - d) / 40))).toFixed(2);
      t.tag.style.transform = t.num.style.transform = at;
      t.tag.style.opacity = t.num.style.opacity = alpha;
      this._hitNumber(v.tally, t);
      const k = Math.max(0, v.hp / v.hpMax).toFixed(3);
      if (k !== t.hp) {
        t.tag.style.setProperty('--hp', k);
        t.tag.classList.toggle('low', k < 0.3);
        t.hp = k;
      }
    }
    for (const [v, t] of this.hpTagEls) {
      if (seen.has(v)) continue;
      t.tag.remove();
      t.num.remove();
      this.hpTagEls.delete(v);
    }
  }

  /** The number beside a health bar: up by each hit of a run, a bounce at most every HIT_NUM_GAP; blank once the run is over. */
  _hitNumber(tally, t) {
    if (!tally || tally.n < 0.5) return;
    if (tally.seq === t.seq) return;
    t.seq = tally.seq;
    const n = '-' + Math.max(1, Math.round(tally.n));
    if (n !== t.n) t.said.textContent = t.n = n;
    const now = performance.now();
    if (now - (t.pop || 0) < HIT_NUM_GAP) return;
    t.pop = now;
    replay(t.said, 'pop');
  }

  /**
   * The player's rounds landing (Combat.mark): a small cross on what they hit.
   * The guns fire ten rounds a second, so it pops once as a stream of hits
   * starts (the lock's brackets flinching with it), stays put on the target
   * while the hits keep coming, and fades a moment after they stop: one cross
   * per round was a blizzard of them (the user's report, 3 Dec). The round
   * that wrecks it: a red cross and a ring, popped fresh.
   */
  _hitMark(combat, camera, width, height) {
    const el = this.el;
    const hm = el.hitMark;
    const m = combat.mark;
    if (!hm) return;
    const now = performance.now();
    if (m && m.seq !== this._markSeq) {
      this._markSeq = m.seq;
      // (a new stream: a new target, or the last hit long enough ago that its cross has gone)
      const fresh = m.kill || m.v !== this._markV || now > this._markUntil;
      this._markV = m.v;
      this._markUntil = now + (m.kill ? 520 : HIT_MARK_HOLD);
      hm.classList.remove('hidden', 'out');
      if (fresh) {
        hm.classList.toggle('kill', m.kill);
        hm.classList.toggle('heavy', !!m.heavy);
        replay(hm, 'go');
        if (!m.kill && !el.lock.classList.contains('hidden')) replay(el.lock, 'hit');
      }
    }
    if (!m || now > this._markUntil) {
      // (faded, then gone)
      if (!hm.classList.contains('out') && !hm.classList.contains('hidden')) {
        hm.classList.add('out');
        this._markGone = now + 180;
      } else if (!hm.classList.contains('hidden') && now > this._markGone) hm.classList.add('hidden');
      if (hm.classList.contains('hidden')) return;
    }
    // (it rides on whatever was hit, as the lock does)
    const v = m.v;
    const p = v.crash?.renderPos || v.renderPos || v.pos;
    const v3 = this._v;
    v3.set(p.x, p.y + (v.bodyTop ?? 1.8) * 0.55, p.z).project(camera);
    if (v3.z >= 1) return;
    hm.style.transform = `translate(${((v3.x * 0.5 + 0.5) * width).toFixed(1)}px, ${((-v3.y * 0.5 + 0.5) * height).toFixed(1)}px)`;
  }

  // ------------------------------------------------------------- minimap
  /**
   * The minimap is a little real map, north up: the streets, expressway,
   * metro lines, parks and water round the lap (OpenStreetMap, baked into
   * track.geo), with the race route on top like a navigation route.
   * Everything static is drawn once per track into mapBase.
   */
  _buildMinimap() {
    const tr = this.track;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < tr.N; i++) {
      if (tr.hidden?.[i]) continue; // (a sprint's hidden end, underground: not on the map)
      minX = Math.min(minX, tr.x[i]);
      maxX = Math.max(maxX, tr.x[i]);
      minZ = Math.min(minZ, tr.z[i]);
      maxZ = Math.max(maxZ, tr.z[i]);
    }
    const c = this.el.minimap;
    // render at device resolution so the map stays crisp on Retina screens
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.height = Math.round(190 * dpr);
    const S = c.width;
    this.mapDpr = dpr;
    const geo = tr.geo;
    const pad = (geo ? 12 : 16) * dpr;
    // same scale on both axes (it is a real map); without map data a long
    // thin track (two parallel roads) is stretched across so its sides
    // stay apart
    const w = maxX - minX, h = maxZ - minZ;
    const MAX_ASPECT = geo ? Infinity : 2.2;
    const kx = h > w * MAX_ASPECT ? h / (w * MAX_ASPECT) : 1;
    const kz = w > h * MAX_ASPECT ? w / (h * MAX_ASPECT) : 1;
    const scale = (S - pad * 2) / Math.max(w * kx, h * kz);
    const ox = pad + (S - pad * 2 - w * kx * scale) / 2;
    const oz = pad + (S - pad * 2 - h * kz * scale) / 2;
    const toX = (x) => ox + (x - minX) * kx * scale;
    const toY = (z) => oz + (z - minZ) * kz * scale;
    this.map = { toX, toY, kx, kz };
    const base = document.createElement('canvas');
    base.width = S;
    base.height = S;
    const ctx = base.getContext('2d');
    const R = 22 * dpr;
    const card = () => {
      ctx.beginPath();
      ctx.roundRect(1.5 * dpr, 1.5 * dpr, S - 3 * dpr, S - 3 * dpr, R);
    };
    card();
    ctx.fillStyle = geo ? '#f2efe9' : 'rgba(27,18,51,0.55)';
    ctx.fill();
    ctx.save();
    card();
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const poly = (pts, close = false) => {
      ctx.beginPath();
      for (let k = 0; k < pts.length; k += 2) {
        const x = toX(pts[k]);
        const y = toY(pts[k + 1]);
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      if (close) ctx.closePath();
    };
    if (geo) {
      // the sea (a coast track): open water up to the coastline
      for (const r of geo.sea || []) {
        poly(r, true);
        ctx.fillStyle = '#a9d3f0';
        ctx.fill();
      }
      // parks, golf courses, water
      const GREEN = { park: '#cfe7c2', golf: '#d9eccb', water: '#b6daf2', forest: '#c3dcbd' };
      for (const g of geo.green) {
        poly(g.pts, true);
        ctx.fillStyle = GREEN[g.kind];
        ctx.fill();
      }
      // streets: casings first, then the fills, small roads under big ones
      const CASE = ['#e3a93c', '#d8d2c6', '#ddd7cb', '#e2ddd3', '#e6e1d8'];
      const FILL = ['#fbd472', '#ffffff', '#ffffff', '#ffffff', '#fbfaf7'];
      const WID = [2.6, 2.1, 1.7, 1.25, 0.7].map((v) => v * dpr);
      const order = geo.roads.slice().sort((a, b) => b.cls - a.cls);
      for (const pass of [0, 1]) {
        for (const r of order) {
          poly(r.pts);
          ctx.strokeStyle = pass ? FILL[r.cls] : CASE[r.cls];
          ctx.lineWidth = WID[r.cls] + (pass ? 0 : 1.1 * dpr);
          ctx.stroke();
        }
      }
      // metro lines and stations
      const LINE = { yellow: '#e7b416', rapid: '#2f6fd6', airport: '#f08a24', magenta: '#c2338f', metro: '#7a7f8c', rail: '#8a8f99', violet: '#8e44ad', blue: '#1d5fc4' };
      for (const r of geo.rail) {
        poly(r.pts);
        ctx.strokeStyle = LINE[r.line] || '#888';
        ctx.lineWidth = (r.line === 'rail' ? 1 : 1.6) * dpr;
        // railways dashed; metro lines underground (central Delhi) dotted
        ctx.setLineDash(r.line === 'rail' ? [3 * dpr, 2 * dpr] : r.tunnel ? [1.6 * dpr, 1.6 * dpr] : []);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const st of geo.stations) {
        ctx.beginPath();
        ctx.arc(toX(st.x), toY(st.z), 2.1 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = LINE[st.line] || '#888';
        ctx.lineWidth = 1.2 * dpr;
        ctx.stroke();
      }
    }
    const path = (from, to, style, lw) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = lw * dpr;
      ctx.beginPath();
      for (let i = from; i <= to; i++) {
        const k = i % tr.N;
        const x = toX(tr.x[k]);
        const y = toY(tr.z[k]);
        if (i === from) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    // the race route: ink casing, then the route colour (a sprint's run only:
    // its hidden end, underground, isn't drawn)
    const shown = [];
    for (let i = 0; i < tr.N; i++) {
      if (tr.hidden?.[i]) continue;
      const last = shown[shown.length - 1];
      if (last && last[1] === i - 1) last[1] = i;
      else shown.push([i, i]);
    }
    if (shown.length === 1 && shown[0][0] === 0 && shown[0][1] === tr.N - 1) shown[0][1] = tr.N;
    for (const [a, b] of shown) path(a, b, '#1b1233', geo ? 7.5 : 11);
    for (const [a, b] of shown) path(a, b, geo ? '#3d7dff' : '#fff4e8', geo ? 4 : 6);
    // flyovers in orange (drawn last so they sit "above" any crossing; a
    // mountain road climbs everywhere and has none)
    const runs = [];
    for (let i = 0; i < tr.N && tr.layout.road !== 'mountain'; i++) {
      if (tr.y[i] <= 0.3) continue;
      const last = runs[runs.length - 1];
      if (last && last[1] === i - 1) last[1] = i;
      else runs.push([i, i]);
    }
    for (const [f0, f1] of runs) {
      path(f0 - 2, f1 + 2, '#1b1233', geo ? 9 : 13);
      path(f0 - 2, f1 + 2, '#ff8a3d', geo ? 5 : 7);
    }
    // underpasses: the route dashed where it runs under the roof
    for (let i = 0; i < tr.N; i++) {
      if (!tr.roofed?.[i] || tr.roofed[i - 1]) continue;
      let e = i;
      while (tr.roofed[e + 1]) e++;
      ctx.setLineDash([2 * dpr, 2 * dpr]);
      path(i - 3, e + 3, '#e8f0ff', geo ? 4 : 6);
      ctx.setLineDash([]);
    }
    // shortcuts: the lanes, dashed yellow
    for (const sc of tr.shortcuts || []) {
      ctx.beginPath();
      for (let k = 0; k < sc.N; k += 2) {
        if (k) ctx.lineTo(toX(sc.x[k]), toY(sc.z[k]));
        else ctx.moveTo(toX(sc.x[k]), toY(sc.z[k]));
      }
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#1b1233';
      ctx.lineWidth = 4.5 * dpr;
      ctx.stroke();
      ctx.setLineDash([3.5 * dpr, 2.5 * dpr]);
      ctx.strokeStyle = '#ffc53d';
      ctx.lineWidth = 2.4 * dpr;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // start line (and a sprint's finish line: chequered)
    const line = (k, fill) => {
      ctx.save();
      ctx.translate(toX(tr.x[k]), toY(tr.z[k]));
      ctx.rotate(Math.atan2(tr.tz[k], tr.tx[k]));
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#1b1233';
      ctx.lineWidth = 1.2 * dpr;
      ctx.fillRect(-2 * dpr, -7 * dpr, 4 * dpr, 14 * dpr);
      ctx.strokeRect(-2 * dpr, -7 * dpr, 4 * dpr, 14 * dpr);
      ctx.restore();
    };
    line(0, '#ff4f8b');
    // (a sprint's finish; a shuttle's other end, where every odd lap ends)
    if (tr.sprint || tr.shuttle) {
      const k = tr.indexAt(tr.raceLength);
      line(k, '#ffffff');
      ctx.save();
      ctx.translate(toX(tr.x[k]), toY(tr.z[k]));
      ctx.rotate(Math.atan2(tr.tz[k], tr.tx[k]));
      ctx.fillStyle = '#1b1233';
      for (let q = 0; q < 4; q++) ctx.fillRect((q % 2 ? 0 : -2) * dpr, (-7 + q * 3.5) * dpr, 2 * dpr, 3.5 * dpr);
      ctx.restore();
    }
    // place names (left out where the map is too small to read them)
    const roomy = !this.compact.matches;
    this._mapCompact = this.compact.matches;
    const labels = tr.layout.mapLabels || [];
    if (geo && roomy && tr.layout.geo) {
      const { origin, scale: gs } = tr.layout.geo;
      ctx.font = `600 ${9.5 * dpr}px "Teko", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const [text, rx, rz] of labels) {
        // kept inside the card
        const half = ctx.measureText(text).width / 2 + 4 * dpr;
        const x = Math.min(S - 10 * dpr - half, Math.max(10 * dpr + half, toX((rx - origin[0]) * gs)));
        const y = Math.min(S - 18 * dpr, Math.max(14 * dpr, toY((rz - origin[1]) * gs)));
        ctx.lineWidth = 3 * dpr;
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeText(text, x, y);
        ctx.fillStyle = '#4a4560';
        ctx.fillText(text, x, y);
      }
    }
    if (geo) {
      // north arrow
      const nx = S - 16 * dpr;
      const ny = 17 * dpr;
      ctx.fillStyle = '#1b1233';
      ctx.beginPath();
      ctx.moveTo(nx, ny - 8 * dpr);
      ctx.lineTo(nx + 4.5 * dpr, ny + 3 * dpr);
      ctx.lineTo(nx, ny + 1 * dpr);
      ctx.lineTo(nx - 4.5 * dpr, ny + 3 * dpr);
      ctx.closePath();
      ctx.fill();
      ctx.font = `700 ${8 * dpr}px "Teko", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('N', nx, ny + 4 * dpr);
      if (roomy) {
        ctx.font = `500 ${7 * dpr}px system-ui, sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = 'rgba(60,55,80,0.75)';
        ctx.fillText('© OpenStreetMap', S - 14 * dpr, S - 8 * dpr);
      }
    }
    ctx.restore();
    // frame
    card();
    ctx.strokeStyle = geo ? '#1b1233' : 'rgba(255,244,232,0.8)';
    ctx.lineWidth = 3 * dpr;
    ctx.stroke();
    if (geo) {
      ctx.beginPath();
      ctx.roundRect(4 * dpr, 4 * dpr, S - 8 * dpr, S - 8 * dpr, R - 2.5 * dpr);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.2 * dpr;
      ctx.stroke();
    }
    this.mapBase = base;
  }

  _drawMinimap() {
    const c = this.el.minimap;
    const ctx = c.getContext('2d');
    const k = this.mapDpr;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(this.mapBase, 0, 0);
    for (const v of this.vehicles) {
      if (v === this.player || v.absent) continue;
      ctx.fillStyle = v.livery.body;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(this.map.toX(v.pos.x), this.map.toY(v.pos.z), 5 * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // police with their lights on: dots flashing red and blue (online, friends' too)
    const units = this.police?.onMap;
    if (units?.length) {
      const red = Math.floor(performance.now() / 260) % 2 === 0;
      units.forEach((u, i) => {
        if (!u.siren) return;
        ctx.fillStyle = (i % 2 === 0) === red ? '#ff2a3a' : '#2f6bff';
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2 * k;
        ctx.beginPath();
        ctx.arc(this.map.toX(u.pos.x), this.map.toY(u.pos.z), 4.5 * k, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
    }
    const p = this.player;
    const x = this.map.toX(p.pos.x);
    const y = this.map.toY(p.pos.z);
    ctx.save();
    ctx.translate(x, y);
    // heading as drawn on the (possibly stretched) map
    ctx.rotate(Math.PI - Math.atan2(Math.sin(p.heading) * this.map.kx, Math.cos(p.heading) * this.map.kz));
    ctx.scale(k, k);
    ctx.fillStyle = '#ff3b4f';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
