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
const TAG_RANGE = 150; // metres: friends' name tags fade out towards this
const SAY_TIME = 3200; // ms a chat bubble stays over a friend's auto
const POP_TIME = 0.9; // s: a centre pop's animation (.countdown.pop)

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
      countdown: $('countdown'),
      toast: $('toast'),
      wrong: $('wrongWay'),
      minimap: $('minimap'),
      tags: $('nameTags'),
    };
    this._v = new THREE.Vector3();
    this._r = new THREE.Vector3();
    this.compact = matchMedia(COMPACT_QUERY);
    this._buildMinimap();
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
        this.restack();
      },
      out: (it) => (t.className = 'toast out ' + (it.cls || '')),
    });
    this._popUntil = 0;
    this._clock = 0; // s: the call-outs' clock (the race's frames: it stops with a pause)
    this._stackT = 0;
    // what keeps its place (fixed) and what makes way (see stack.js), top to bottom
    // (pad: px each one's animation carries it up and down past its box: a call-out
    // drifts 24 px up as it fades, a points chip 10, the pill bumps 8% bigger)
    this.stackParts = [
      ['.race-info', true], ['#minimap', true], ['#ptsBox', true], ['#police', true, [4, 4]],
      ['#notify', false], ['#chatFeed', false], ['#ptsFeed', false, [10, 3]], ['#toast', false, [24, 5]], ['#driftTag', false], ['#wrongWay', false],
    ].map(([sel, fixed, pad = [0, 0]]) => ({ el: document.querySelector(sel), fixed, pad, shift: 0 }));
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
    if (!document.body.classList.contains('racing')) return;
    const boxes = this.stackParts.map((part) => {
      const el = part.el;
      if (!el || !this._shown(el)) return null;
      const r = el.getBoundingClientRect(); // (across: transforms and all)
      const top = el.offsetTop + (el.offsetParent ? el.offsetParent.getBoundingClientRect().top : 0) - part.shift; // (down: as laid out)
      const h = el.offsetHeight;
      if (h < 2 || r.width < 2) return null;
      return { x0: r.left, x1: r.right, y0: top - part.pad[0], h: h + part.pad[0] + part.pad[1], fixed: part.fixed };
    });
    const shift = stackColumn(boxes, { gap: 6, bottom: innerHeight - 8 });
    this.stackParts.forEach((part, i) => {
      if (part.fixed || shift[i] === part.shift) return;
      part.shift = shift[i];
      part.el.style.marginTop = shift[i] ? `${shift[i]}px` : '';
    });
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

  _unstack() {
    for (const part of this.stackParts) {
      if (!part.shift) continue;
      part.shift = 0;
      part.el.style.marginTop = '';
    }
  }

  /** On screen at all (a banner or a call-out on its way in or out counts). */
  _shown(el) {
    if (el === this.el.toast) return this.callouts.cur || this.callouts.leaving;
    // (a banner on its way out still counts until it has faded: what's under it waits)
    if (el.id === 'notify') return el.classList.contains('show') || parseFloat(getComputedStyle(el).opacity) > 0.05;
    if (el.classList.contains('hidden')) return false;
    if (el.id === 'ptsFeed') return el.childElementCount > 0;
    return el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true }) : true;
  }

  /** Per frame (also in the countdown): call-outs come on as the line frees up. */
  _tickCallouts(dt) {
    this._clock += dt;
    this.callouts.update(this._clock, this._clock < this._popUntil);
    if ((this._stackT -= dt) <= 0) {
      this._stackT = 0.1;
      this.restack();
    }
  }

  /** Point the HUD at another track (redraws the minimap). */
  setTrack(track) {
    this.track = track;
    this._buildMinimap();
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
    for (const el of this.root.querySelectorAll('.comic')) el.remove();
    this.el.wrong.classList.add('hidden');
    this.signalCue(null);
    this.root.classList.remove('over'); // (an arrest hid the speed and pedals)
    this.el.driftTag.className = 'drift-tag hidden';
    this._driftOn = false;
    this._driftEndAt = 0;
    this.last = {};
    // online: a name tag over every friend's auto (with their chat bubble, and a light while they talk)
    for (const t of this.tagEls.values()) clearTimeout(t.sayTimer);
    this.el.tags.innerHTML = '';
    this.tagEls = new Map();
    for (const v of vehicles) {
      if (!v.remote) continue;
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
      tag.append(pos, name, talk, say);
      this.el.tags.appendChild(tag);
      this.tagEls.set(v, { tag, pos, say, sayTimer: 0, shown: false, x: '', pos0: '' });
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

  countdown(text, go = false, cls = '') {
    const c = this.el.countdown;
    c.textContent = text;
    c.className = 'countdown';
    void c.offsetWidth; // restart animation
    c.className = 'countdown pop' + (go ? ' go' : '') + (cls ? ' ' + cls : '');
    this._popUntil = this._clock + POP_TIME; // (call-outs wait for it: it covers the middle of the screen)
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

  update(dt, { race, camera, input, width, height, standings }) {
    this._tickCallouts(dt);
    const p = this.player;
    const pos = standings.indexOf(p) + 1;
    this._set('pos', this.el.posNum, String(pos));
    this._set('suf', this.el.posSuffix, ordinal(pos));
    this._set('lap', this.el.lap, `${Math.min(this.laps, p.lapsDone + 1)}/${this.laps}`);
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
    this.el.nitroBtn.classList.toggle('pressed', p.nitroActive);
    this.el.driftBtn.classList.toggle('pressed', input.drift);
    this.el.gasBtn.classList.toggle('pressed', input.throttle > 0);
    this.el.brakeBtn.classList.toggle('pressed', input.brake > 0);
    this.el.steerL.classList.toggle('pressed', input.left);
    this.el.steerR.classList.toggle('pressed', input.right);

    this.el.wrong.classList.toggle('hidden', p.wrongWay < 1.2);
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
    }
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
      // parks, golf courses, water
      const GREEN = { park: '#cfe7c2', golf: '#d9eccb', water: '#b6daf2' };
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
    // the race route: ink casing, then the route colour
    path(0, tr.N, '#1b1233', geo ? 7.5 : 11);
    path(0, tr.N, geo ? '#3d7dff' : '#fff4e8', geo ? 4 : 6);
    // flyovers in orange (drawn last so they sit "above" any crossing)
    const runs = [];
    for (let i = 0; i < tr.N; i++) {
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
    // start line
    const sx = toX(tr.x[0]);
    const sy = toY(tr.z[0]);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.atan2(tr.tz[0], tr.tx[0]));
    ctx.fillStyle = '#ff4f8b';
    ctx.strokeStyle = '#1b1233';
    ctx.lineWidth = 1.2 * dpr;
    ctx.fillRect(-2 * dpr, -7 * dpr, 4 * dpr, 14 * dpr);
    ctx.strokeRect(-2 * dpr, -7 * dpr, 4 * dpr, 14 * dpr);
    ctx.restore();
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
    // police with their lights on: dots flashing red and blue
    const units = this.police?.units;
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
