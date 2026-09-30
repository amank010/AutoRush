import * as THREE from 'three';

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
      dots: $('progressDots'),
      posNum: $('posNum'),
      posSuffix: $('posSuffix'),
      posOf: $('posOf'),
      lap: $('lapNum'),
      time: $('raceTime'),
      best: $('bestTime'),
      label: $('carLabel'),
      clPos: $('clPos'),
      clSpd: $('clSpd'),
      nitroRing: $('nitroRing'),
      nitroBtn: $('nitroBtn'),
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
  }

  show(on) {
    this.root.classList.toggle('hidden', !on);
    document.body.classList.toggle('racing', on); // banners move clear of the gauges
  }

  /** Point the HUD at another track (redraws the minimap). */
  setTrack(track) {
    this.track = track;
    this._buildMinimap();
  }

  /** Forget cached sizes (after a resize, the CSS may have changed them). */
  resized() {
    this._lw = this._lh = 0;
  }

  setupRace(vehicles, player, laps) {
    this.resized();
    this.vehicles = vehicles;
    this.player = player;
    this.laps = laps;
    this.el.dots.innerHTML = '';
    this.dotEls = new Map();
    for (const v of vehicles) {
      const d = document.createElement('div');
      d.className = 'pdot' + (v === player ? ' me' : '');
      if (v !== player) d.style.background = v.livery.body;
      d.title = v.name;
      this.el.dots.appendChild(d);
      this.dotEls.set(v, d);
    }
    this.el.posOf.textContent = '/' + vehicles.length;
    this.el.countdown.textContent = '';
    this.el.countdown.className = 'countdown';
    // Showing the HUD again (display: none -> block) restarts every CSS
    // animation in it, so the last race's final toast would replay here.
    this.el.toast.textContent = '';
    this.el.toast.className = 'toast';
    for (const el of this.root.querySelectorAll('.comic')) el.remove();
    this.el.wrong.classList.add('hidden');
    this.last = {};
    // online: a name tag over every friend's auto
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
      tag.append(pos, name);
      this.el.tags.appendChild(tag);
      this.tagEls.set(v, { tag, pos, shown: false, x: '', pos0: '' });
    }
  }

  countdown(text, go = false) {
    const c = this.el.countdown;
    c.textContent = text;
    c.className = 'countdown';
    void c.offsetWidth; // restart animation
    c.className = 'countdown pop' + (go ? ' go' : '');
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
    setTimeout(() => el.remove(), 900);
  }

  toast(text, cls = '') {
    const t = this.el.toast;
    t.textContent = text;
    t.className = 'toast';
    void t.offsetWidth;
    t.className = 'toast show ' + cls;
  }

  _set(key, el, value, prop = 'textContent') {
    if (this.last[key] === value) return;
    this.last[key] = value;
    el[prop] = value;
  }

  update(dt, { race, camera, input, width, height, standings }) {
    const p = this.player;
    const L = this.track.length;
    const total = this.laps * L;
    // progress bar
    for (const v of this.vehicles) {
      const f = THREE.MathUtils.clamp(v.progress / total, 0, 1);
      const el = this.dotEls.get(v);
      const pct = v.gone ? 'gone' : (f * 100).toFixed(2) + '%';
      if (el._pct !== pct) {
        if (v.gone) el.style.display = 'none';
        else el.style.left = pct;
        el._pct = pct;
      }
    }
    const pos = standings.indexOf(p) + 1;
    this._set('pos', this.el.posNum, String(pos));
    this._set('suf', this.el.posSuffix, ordinal(pos));
    this._set('lap', this.el.lap, `${Math.min(this.laps, p.lapsDone + 1)}/${this.laps}`);
    this._set('time', this.el.time, fmtTime(race.time));
    this._set('best', this.el.best, fmtTime(p.bestLap));

    // speed + position: on phones a fixed readout between the pedals (CSS);
    // on bigger screens it floats just off the auto's left flank, measured
    // from where that flank is on screen so it never drifts away from it
    const lbl = this.el.label;
    let visible = true;
    if (!this.compact.matches) {
      const r = this._r.setFromMatrixColumn(camera.matrixWorld, 0); // camera right
      const v = this._v.copy(p.renderPos).addScaledVector(r, -1.05);
      v.y += 1.25;
      v.project(camera);
      visible = v.z < 1;
      if (visible) {
        const lw = (this._lw ||= lbl.offsetWidth || 120);
        const lh = (this._lh ||= lbl.offsetHeight || 110);
        const x = Math.max(8, (v.x * 0.5 + 0.5) * width - lw - 10);
        const y = Math.max(70, (-v.y * 0.5 + 0.5) * height - lh / 2);
        lbl.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    } else if (lbl.style.transform) lbl.style.transform = '';
    this._set('lblop', lbl.style, visible ? '1' : '0', 'opacity');
    this._set('clpos', this.el.clPos, String(pos));
    this._set('clspd', this.el.clSpd, String(Math.round(Math.abs(p.speed) * 3.6)));

    // nitro ring + buttons
    const off = (276.46 * (1 - p.nitro)).toFixed(1);
    this._set('nring', this.el.nitroRing.style, off, 'strokeDashoffset');
    this.el.nitroBtn.classList.toggle('ready', p.nitro > 0.33 && !p.nitroActive);
    this.el.nitroBtn.classList.toggle('empty', p.nitro < 0.01);
    this.el.nitroBtn.classList.toggle('pressed', p.nitroActive);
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
    const pad = 16 * dpr;
    // a long thin track (NH-48's two parallel roads) is stretched across so
    // its sides stay apart on the map
    const w = maxX - minX, h = maxZ - minZ;
    const MAX_ASPECT = 2.2;
    const kx = h > w * MAX_ASPECT ? h / (w * MAX_ASPECT) : 1;
    const kz = w > h * MAX_ASPECT ? w / (h * MAX_ASPECT) : 1;
    const scale = (S - pad * 2) / Math.max(w * kx, h * kz);
    const ox = pad + (S - pad * 2 - w * kx * scale) / 2;
    const oz = pad + (S - pad * 2 - h * kz * scale) / 2;
    this.map = { toX: (x) => ox + (x - minX) * kx * scale, toY: (z) => oz + (z - minZ) * kz * scale, kx, kz };
    const base = document.createElement('canvas');
    base.width = S;
    base.height = S;
    const ctx = base.getContext('2d');
    ctx.fillStyle = 'rgba(27,18,51,0.55)';
    ctx.beginPath();
    ctx.roundRect(0, 0, S, S, 22 * dpr);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,232,0.8)';
    ctx.lineWidth = 3 * dpr;
    ctx.stroke();
    const path = (from, to, style, w) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = w * dpr;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = from; i <= to; i++) {
        const k = i % tr.N;
        const x = this.map.toX(tr.x[k]);
        const y = this.map.toY(tr.z[k]);
        if (i === from) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    path(0, tr.N, '#1b1233', 11);
    path(0, tr.N, '#fff4e8', 6);
    // flyovers in orange (drawn last so they sit "above" any crossing)
    const runs = [];
    for (let i = 0; i < tr.N; i++) {
      if (tr.y[i] <= 0.3) continue;
      const last = runs[runs.length - 1];
      if (last && last[1] === i - 1) last[1] = i;
      else runs.push([i, i]);
    }
    for (const [f0, f1] of runs) {
      path(f0 - 2, f1 + 2, '#1b1233', 13);
      path(f0 - 2, f1 + 2, '#ff8a3d', 7);
    }
    // start line
    const sx = this.map.toX(tr.x[0]);
    const sy = this.map.toY(tr.z[0]);
    ctx.fillStyle = '#ff4f8b';
    ctx.fillRect(sx - 2 * dpr, sy - 8 * dpr, 4 * dpr, 16 * dpr);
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
