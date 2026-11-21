import { STATS, COMBAT, UPGRADES, MAX_LEVEL } from '../progress/Profile.js';
import { AUTO_HP } from '../weapons/arsenal.js';
import { PHYS } from '../vehicles/Vehicle.js';
import { fmtPts } from './points.js';

const $ = (id) => document.getElementById(id);
const SVGNS = 'http://www.w3.org/2000/svg';
const ICON = { topSpeed: 'i-speed', accel: 'i-accel', handling: 'i-grip', gun: 'i-aim', armour: 'i-shield' };
/** Where each card sits on screen (the auto faces left, so its tyre is on the left). */
// (the WEAPONS tab's two take the places of the DRIVING tab's: the guns by the front, the armour at the top)
const SLOT = { handling: 'slot-l', topSpeed: 'slot-tr', accel: 'slot-br', gun: 'slot-l', armour: 'slot-tr' };
const TAB = { drive: STATS.map((s) => s.key), guns: COMBAT.map((s) => s.key) };

/** Seconds from standstill to 80 km/h, from the same curve Vehicle.step uses. */
function zeroTo80(accel, topSpeed) {
  const vmax = PHYS.topSpeed * topSpeed;
  let v = 0;
  let t = 0;
  const dt = 1 / 120;
  while (v < 80 / 3.6 && t < 30) {
    v += PHYS.accel * accel * Math.max(0, 1 - Math.pow(v / vmax, 1.7)) * dt;
    t += dt;
  }
  return t;
}

/** What a stat means to a player, before and after the next level. */
function readout(profile, id, key) {
  const n = profile.level(id, key);
  const now = profile.statAt(id, key, n);
  const next = n < MAX_LEVEL ? profile.statAt(id, key, n + 1) : null;
  if (key === 'topSpeed') {
    const f = (s) => Math.round(PHYS.topSpeed * s * 3.6);
    return { now: f(now), next: next && f(next), unit: 'KM/H' };
  }
  if (key === 'accel') {
    const top = profile.statAt(id, 'topSpeed');
    const f = (s) => zeroTo80(s, top).toFixed(2) + 's';
    return { now: f(now), next: next && f(next), unit: '0-80' };
  }
  if (key === 'gun') {
    // how much harder each round hits
    const f = (s) => `+${Math.round((s - 1) * 100)}%`;
    return { now: f(now), next: next && f(next), unit: 'DAMAGE' };
  }
  if (key === 'armour') {
    // what it takes to wreck the auto, in the guns' damage
    const f = (s) => Math.round(AUTO_HP * s);
    return { now: f(now), next: next && f(next), unit: 'TOUGH' };
  }
  const f = (s) => Math.round(s * 100);
  return { now: f(now), next: next && f(next), unit: 'GRIP' };
}

/**
 * The upgrade garage overlay: one card per tunable part, each joined by a
 * leader line to that part on the 3D auto (projected by the game every frame).
 */
export class GarageUI {
  /** hooks: onUpgrade(key), onDenied(key) */
  constructor(profile, hooks) {
    this.profile = profile;
    this.hooks = hooks;
    this.root = $('garage');
    this.cardsEl = $('garCards');
    this.linesEl = $('garLines');
    this.cards = {};
    this.lines = {};
    for (const [i, s] of UPGRADES.entries()) this._build(s, i % STATS.length);
    this.rects = null;
    // DRIVING | WEAPONS
    this.tab = 'drive';
    this.tabs = [...document.querySelectorAll('#garTabs button')];
    for (const b of this.tabs) b.addEventListener('click', () => this.setTab(b.dataset.tab));
    this.setTab('drive');
    window.addEventListener('resize', () => (this.rects = null));
  }

  _build({ key, label, part }, i) {
    const card = document.createElement('div');
    card.className = `up-card ${SLOT[key]}`;
    card.style.setProperty('--i', i);
    card.innerHTML = `
      <div class="uc-head">
        <div class="uc-icon"><svg><use href="#${ICON[key]}" /></svg></div>
        <div><div class="uc-label">${label}</div><div class="uc-part">${part}</div></div>
        <div class="uc-lv">LV <b></b>/${MAX_LEVEL}</div>
      </div>
      <div class="uc-pips">${'<i></i>'.repeat(MAX_LEVEL)}</div>
      <div class="uc-val"><span class="now"></span><em>→</em><span class="next"></span><small></small></div>
      <button class="uc-buy"><svg class="coin"><use href="#i-coin" /></svg><span></span></button>`;
    const el = (sel) => card.querySelector(sel);
    const parts = { card, lv: el('.uc-lv b'), pips: [...card.querySelectorAll('.uc-pips i')], now: el('.now'), arrow: el('em'), next: el('.next'), unit: el('small'), buy: el('.uc-buy'), cost: el('.uc-buy span'), coin: el('.uc-buy svg') };
    parts.buy.addEventListener('click', () => this._buy(key));
    this.cardsEl.appendChild(card);
    this.cards[key] = parts;

    const g = document.createElementNS(SVGNS, 'g');
    const line = document.createElementNS(SVGNS, 'line');
    const pulse = document.createElementNS(SVGNS, 'circle');
    pulse.setAttribute('class', 'pulse');
    pulse.setAttribute('r', 11);
    const dot = document.createElementNS(SVGNS, 'circle');
    dot.setAttribute('class', 'anchor');
    dot.setAttribute('r', 7);
    // portrait stacks the cards under the auto, where lines would cross
    // them: the part is named beside its dot instead
    const text = document.createElementNS(SVGNS, 'text');
    text.setAttribute('class', 'part-name');
    text.textContent = label;
    g.append(line, pulse, dot, text);
    this.linesEl.appendChild(g);
    this.lines[key] = { g, line, pulse, dot, text, x: NaN, y: NaN };
  }

  /** Show one tab's cards (and their leader lines): 'drive' or 'guns'. */
  setTab(tab) {
    this.tab = TAB[tab] ? tab : 'drive';
    for (const b of this.tabs) {
      const on = b.dataset.tab === this.tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    }
    for (const { key } of UPGRADES) {
      const shown = TAB[this.tab].includes(key);
      const card = this.cards[key].card;
      card.hidden = !shown;
      // (only the tab showing holds the places: one card to each slot, as before the tabs)
      card.classList.toggle(SLOT[key], shown);
      this.lines[key].g.style.display = shown ? '' : 'none';
    }
    this.rects = null;
  }

  /** The upgrades on the tab showing. */
  get keys() {
    return TAB[this.tab];
  }

  open(livery) {
    this.livery = livery;
    $('garName').textContent = livery.name;
    this.root.classList.remove('hidden');
    // replay the cards' entrance
    for (const { card } of Object.values(this.cards)) {
      card.style.animation = 'none';
      void card.offsetWidth;
      card.style.animation = '';
    }
    this.rects = null;
    this.refresh();
  }

  close() {
    this.root.classList.add('hidden');
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  refresh(justUpgraded = null) {
    const p = this.profile;
    const id = this.livery.id;
    $('garPts').textContent = fmtPts(p.points);
    // (a dot on a tab with something to buy in it)
    for (const b of this.tabs || []) b.classList.toggle('has-dot', TAB[b.dataset.tab].some((k) => {
      const c = p.upgradeCost(id, k);
      return c != null && c <= p.points;
    }));
    for (const { key } of UPGRADES) {
      const c = this.cards[key];
      const n = p.level(id, key);
      const cost = p.upgradeCost(id, key);
      const r = readout(p, id, key);
      c.lv.textContent = n;
      c.pips.forEach((pip, k) => {
        pip.classList.toggle('on', k < n);
        pip.classList.toggle('new', key === justUpgraded && k === n - 1);
      });
      c.now.textContent = r.now;
      c.arrow.hidden = c.next.hidden = r.next == null;
      c.next.textContent = r.next ?? '';
      c.unit.textContent = r.unit;
      const ready = cost != null && cost <= p.points;
      c.card.classList.toggle('ready', ready);
      c.buy.classList.toggle('cant', cost != null && !ready);
      c.buy.classList.toggle('max', cost == null);
      c.coin.style.display = cost == null ? 'none' : '';
      c.cost.textContent = cost == null ? 'MAXED' : fmtPts(cost);
      this.lines[key].g.classList.toggle('ready', ready);
    }
    if (justUpgraded) {
      const card = this.cards[justUpgraded].card;
      card.classList.remove('boost');
      void card.offsetWidth;
      card.classList.add('boost');
    }
    this.rects = null; // card heights may have changed
  }

  _buy(key) {
    if (this.profile.upgrade(this.livery.id, key)) {
      this.refresh(key);
      this.hooks.onUpgrade?.(key);
    } else if (this.profile.upgradeCost(this.livery.id, key) != null) {
      const b = this.cards[key].buy;
      b.classList.remove('shake');
      void b.offsetWidth;
      b.classList.add('shake');
      this.hooks.onDenied?.(key);
    }
  }

  /** A short "+SPEED" pop at a screen position (the upgraded part). */
  pop(text, x, y) {
    const el = document.createElement('div');
    el.className = 'gar-pop';
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.addEventListener('animationend', () => el.remove(), { once: true });
    this.root.appendChild(el);
  }

  /**
   * Point the leader lines at the parts. anchors: { key: {x, y, visible} } in
   * CSS pixels. Only touches the SVG when something moved by a pixel.
   */
  layout(anchors) {
    if (!this.rects) {
      this.rects = {};
      for (const key of this.keys) this.rects[key] = this.cards[key].card.getBoundingClientRect();
      this.stacked = getComputedStyle(this.cardsEl).display === 'grid' || innerWidth / innerHeight <= 0.8;
    }
    for (const key of this.keys) {
      const a = anchors[key];
      const l = this.lines[key];
      if (!a?.visible) {
        l.g.style.display = 'none';
        continue;
      }
      l.g.style.display = '';
      if (Math.abs(a.x - l.x) < 0.5 && Math.abs(a.y - l.y) < 0.5 && !l.dirty && this.rects === l.rects) continue;
      l.x = a.x;
      l.y = a.y;
      l.rects = this.rects;
      const r = this.rects[key];
      // leave the card from the point of its edge nearest the part (side
      // cards in landscape, the top edge of the stacked cards in portrait)
      const cx = Math.max(r.left + 14, Math.min(r.right - 14, a.x));
      const cy = Math.max(r.top + 14, Math.min(r.bottom - 14, a.y));
      const inX = a.x > r.left && a.x < r.right;
      const ex = inX ? cx : a.x < r.left ? r.left : r.right;
      const ey = inX ? (a.y < r.top ? r.top : r.bottom) : cy;
      l.line.setAttribute('x1', ex.toFixed(1));
      l.line.setAttribute('y1', ey.toFixed(1));
      l.line.setAttribute('x2', a.x.toFixed(1));
      l.line.setAttribute('y2', a.y.toFixed(1));
      l.line.style.display = this.stacked ? 'none' : '';
      l.text.style.display = this.stacked ? '' : 'none';
      l.text.setAttribute('x', a.x.toFixed(1));
      l.text.setAttribute('y', (a.y - 14).toFixed(1));
      for (const c of [l.pulse, l.dot]) {
        c.setAttribute('cx', a.x.toFixed(1));
        c.setAttribute('cy', a.y.toFixed(1));
      }
    }
  }
}
