import * as THREE from 'three';
import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';

/**
 * Everything flat on Yaowarat's fronts, painted into one sheet (and its light into a second):
 * windows (casements under their transom lights, aluminium sliders, glass louvres, louvred
 * shutters, old steel ones, office glazing), balcony doors, the shops' rooms (their back walls,
 * shelves, floors, ceilings with the tubes on), folding gates and roller shutters, awnings, and,
 * cut out, the balustrades, rails, window cages, washing and plants.
 *
 * What each looks like is from photographs of the street (Wikimedia Commons); all of it is drawn
 * here, 128 pixels to the metre (64 on phones). BK[name] = { uv: [u0, v0, u1, v1], w, h } in metres.
 */
const PPM = 128;
let SHEET = null;

export function bangkokAtlas(lite = false) {
  if (SHEET && SHEET.lite === lite) return SHEET;
  return (SHEET = paintSheet(cells, lite));
}

/**
 * A painted sheet and its light: cells(add) names what is on it, add(name, width, height (m),
 * paint(g, e, w, h, r)): g the sheet, e its light (black: none), w by h pixels, r a dice.
 */
/** cells(add) lists them; W: the sheet's width in pixels, ppm: pixels to a metre, light: the emissive one's size against it (half). */
export function paintSheet(cells, lite = false, { W = 2048, ppm = PPM, light = 0.5 } = {}) {
  const k = lite ? 0.5 : 1;
  const reqs = [];
  const add = (name, w, h, paint, seed = reqs.length + 7) => reqs.push({ name, w: Math.round(w * ppm), h: Math.round(h * ppm), mw: w, mh: h, paint, seed });
  cells(add);
  // packed tallest first, each as high up as it will go: line is the skyline, [x, y, width] by width
  const pad = 6;
  let line = [[0, 0, W]], low = 0;
  for (const r of [...reqs].sort((a, b) => b.h - a.h || b.w - a.w)) {
    const w = r.w + pad, h = r.h + pad;
    let best = null;
    for (let k = 0; k < line.length; k++) {
      const x = line[k][0];
      if (x + w > W + pad) break;
      let y = 0, left = w;
      for (let j = k; j < line.length && left > 0; j++) {
        y = Math.max(y, line[j][1]);
        left -= line[j][2];
      }
      if (left > pad) continue;
      if (!best || y < best[1]) best = [x, y];
    }
    const [x, y] = best;
    r.x = x;
    r.y = y;
    low = Math.max(low, y + h);
    const next = [];
    for (const [a, b, c] of line) {
      if (a < x) next.push([a, b, Math.min(c, x - a)]);
      if (a + c > x + w) next.push([Math.max(a, x + w), b, a + c - Math.max(a, x + w)]);
    }
    next.push([x, y + h, Math.min(w, W - x)]);
    line = next.sort((a, b) => a[0] - b[0]);
  }
  const H = Math.ceil(low / 256) * 256;
  const col = makeCanvas(W * k, H * k), emi = makeCanvas(Math.round(W * k * light), Math.round(H * k * light));
  const g = col.getContext('2d'), e = emi.getContext('2d');
  e.fillStyle = '#000';
  e.fillRect(0, 0, emi.width, emi.height);
  const items = {};
  for (const r of reqs) {
    for (const [c, s] of [[g, k], [e, k * light]]) {
      c.save();
      c.scale(s, s);
      // (each cell bled a little past its edge: no neighbour shows in the smaller mips)
      c.beginPath();
      c.rect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
      c.clip();
      c.translate(r.x, r.y);
    }
    r.paint(g, e, r.w, r.h, mulberry32(r.seed * 131 + 17));
    g.restore();
    e.restore();
    const q = 0.75 / k;
    items[r.name] = { uv: [(r.x + q) / W, 1 - (r.y + r.h - q) / H, (r.x + r.w - q) / W, 1 - (r.y + q) / H], w: r.mw, h: r.mh };
  }
  const map = canvasTexture(col, { repeat: false, aniso: 8 });
  const emissive = canvasTexture(emi, { repeat: false, aniso: 4 });
  for (const t of [map, emissive]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return { lite, map, emissive, items, canvas: col, light: emi, width: W, height: H };
}

// ------------------------------------------------------------------ brushes

const box = (c, x, y, w, h, f) => {
  c.fillStyle = f;
  c.fillRect(x, y, w, h);
};
const lin = (c, x0, y0, x1, y1, stops) => {
  const l = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => (Array.isArray(s) ? l.addColorStop(s[0], s[1]) : l.addColorStop(i / (stops.length - 1), s)));
  return l;
};
const rad = (c, x, y, r, a, b) => {
  const l = c.createRadialGradient(x, y, 0, x, y, r);
  l.addColorStop(0, a);
  l.addColorStop(1, b);
  return l;
};
const pick = (a, r) => a[Math.floor(r() * a.length)];

/** Fine dirt: flecks light and dark. */
function flecks(c, x, y, w, h, r, n, dark = 0.25, light = 0.14) {
  for (let k = 0; k < n; k++) {
    c.fillStyle = r() < 0.65 ? `rgba(24,20,16,${dark * r()})` : `rgba(255,250,238,${light * r()})`;
    const s = 0.7 + r() * 2;
    c.fillRect(x + r() * w, y + r() * h, s, s * (0.6 + r() * 1.6));
  }
}
/** Rain's runs down a surface from its top edge. */
function runs(c, x, y, w, h, r, n, a = 0.22, tone = '34,28,22') {
  for (let k = 0; k < n; k++) {
    const X = x + r() * w, q = 1 + r() * 7, l = h * (0.2 + r() * 0.75);
    c.fillStyle = lin(c, 0, y, 0, y + l, [`rgba(${tone},${a * (0.4 + r() * 0.6)})`, `rgba(${tone},0)`]);
    c.fillRect(X, y, q, l);
  }
}
/** A bar of a frame: its face, a lit edge, a shaded one and its shadow on what's behind. Dark in the light's sheet. */
function barOf(g, e, x, y, w, h, f, deep = 3) {
  g.fillStyle = 'rgba(0,0,0,0.42)';
  g.fillRect(x + (h > w ? w : 0), y + (h > w ? 0 : h), h > w ? deep : w, h > w ? h : deep);
  box(g, x, y, w, h, f);
  g.fillStyle = 'rgba(255,255,255,0.28)';
  if (h > w) g.fillRect(x, y, 1.4, h);
  else g.fillRect(x, y, w, 1.4);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  if (h > w) g.fillRect(x + w - 1.4, y, 1.4, h);
  else g.fillRect(x, y + h - 1.4, w, 1.4);
  box(e, x, y, w, h, '#000');
}

/** A dark pane: a dim room behind, what is across the street on the glass. */
function dark(g, e, x, y, w, h, r, tone = 0) {
  const t = [['#2b343b', '#141a1f'], ['#36403f', '#181e1d'], ['#2a2c33', '#121317']][tone % 3];
  box(g, x, y, w, h, lin(g, x, y, x, y + h, [t[0], t[1]]));
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  // (the sky and the roofs opposite, leaning across it)
  const s = r() * 0.5;
  g.fillStyle = lin(g, x, y, x + w * 0.35, y + h, ['rgba(172,192,206,0.34)', [0.42 + s * 0.2, 'rgba(150,172,190,0.12)'], [0.46 + s * 0.2, 'rgba(20,24,28,0)'], 'rgba(20,24,28,0)']);
  g.fillRect(x, y, w, h);
  if (r() < 0.55) {
    // a curtain half drawn
    const cw = w * (0.18 + r() * 0.3), left = r() < 0.5;
    cloth(g, left ? x : x + w - cw, y, cw, h, r, pick(['#8f8676', '#7b8288', '#927a6c', '#6f7a6c'], r), 0.55);
  }
  g.restore();
  e.fillStyle = '#000';
  e.fillRect(x, y, w, h);
}

/** Cloth hanging: folds down it. */
function cloth(c, x, y, w, h, r, f, a = 1) {
  c.globalAlpha = a;
  box(c, x, y, w, h, f);
  const n = Math.max(3, Math.round(w / 9));
  for (let k = 0; k < n; k++) {
    const X = x + (k / n) * w, q = w / n;
    c.fillStyle = lin(c, X, 0, X + q, 0, ['rgba(255,255,255,0.2)', 'rgba(0,0,0,0.05)', 'rgba(0,0,0,0.32)']);
    c.fillRect(X, y, q, h);
  }
  c.globalAlpha = 1;
}

const WARM = [['#ffdf9e', '#c98a48'], ['#ffd08a', '#a8642f'], ['#fff0c8', '#d3a566']];
const COOL = [['#e9f6f0', '#93b4ae'], ['#dff0ff', '#8aa3b8']];
/** A room with its light on, seen up from the street: the ceiling, its lamp, what stands along the back wall. */
function room(g, e, x, y, w, h, r, { cool = false, drawn = 0, k = 1 } = {}) {
  const [hi, lo] = pick(cool ? COOL : WARM, r);
  const lamp = x + w * (0.25 + r() * 0.5);
  const paint = (c, m) => {
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.globalAlpha = m;
    box(c, x, y, w, h, lin(c, 0, y, 0, y + h, [hi, lo]));
    // the ceiling, seen from below, and the tube or the shade on it
    c.fillStyle = 'rgba(255,255,255,0.3)';
    c.fillRect(x, y, w, h * 0.16);
    c.fillStyle = rad(c, lamp, y + h * 0.16, h * 0.9, 'rgba(255,255,246,0.95)', 'rgba(255,255,240,0)');
    c.fillRect(x, y, w, h);
    c.globalAlpha = 1;
  };
  const things = [];
  let X = x + r() * 14;
  while (X < x + w) {
    const q = 18 + r() * 52;
    things.push([X, h * (0.16 + r() * 0.42), q, r()]);
    X += q + r() * 34;
  }
  for (const [c, m] of [[g, 1], [e, k]]) {
    paint(c, m);
    if (c === e) {
      c.globalCompositeOperation = 'destination-over';
      box(c, x, y, w, h, '#000');
      c.globalCompositeOperation = 'source-over';
    }
    for (const [tx, th, tw, q] of things) {
      c.fillStyle = q < 0.5 ? 'rgba(70,40,22,0.62)' : 'rgba(52,56,58,0.5)';
      c.fillRect(tx, y + h - th, tw, th);
      c.fillStyle = 'rgba(255,240,210,0.16)';
      c.fillRect(tx, y + h - th, tw, 2);
      if (q > 0.72) {
        c.fillStyle = 'rgba(40,24,16,0.5)';
        c.fillRect(tx + 4, y + h * 0.24, tw - 8, 14);
      }
    }
    c.restore();
  }
  if (drawn) {
    // thin curtains drawn: the light through them
    const f = pick(cool ? ['#cfdcd2', '#d5dbe2'] : ['#efd9a8', '#e8b98c', '#f0e2bf', '#d99a86'], r);
    for (const c of [g, e]) {
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
      cloth(c, x, y, w * drawn, h, r, f, c === e ? 0.62 : 0.9);
      cloth(c, x + w - w * drawn * 0.8, y, w * drawn * 0.8, h, r, f, c === e ? 0.62 : 0.9);
      c.restore();
    }
  }
}

/** What's behind a window: 'dark', 'warm', 'cool', 'drawn'. */
function behind(g, e, x, y, w, h, r, st) {
  if (st === 'dark') dark(g, e, x, y, w, h, r, Math.floor(r() * 3));
  else room(g, e, x, y, w, h, r, { cool: st === 'cool', drawn: st === 'drawn' ? 0.55 + r() * 0.2 : r() < 0.4 ? 0.16 : 0, k: 0.92 });
}

// ------------------------------------------------------------------ windows

/** Casements under a band of small transom lights: the usual shophouse window. */
const casement = (st, f, n = 3) => (g, e, w, h, r) => {
  behind(g, e, 0, 0, w, h, r, st);
  const t = 11, m = h * 0.27;
  for (let k = 0; k <= n; k++) barOf(g, e, Math.min(w - t, Math.max(0, (k * w) / n - t / 2)), 0, t, h, f);
  // each leaf in its own frame, a bar across its middle in the old ones
  for (let k = 0; k < n; k++) {
    const x0 = (k * w) / n + t / 2 + 2, q = w / n - t - 4;
    barOf(g, e, x0, m + t, 6, h - m - 2 * t, f, 2);
    barOf(g, e, x0 + q - 6, m + t, 6, h - m - 2 * t, f, 2);
    barOf(g, e, x0, h - t - 8, q, 7, f, 2);
    barOf(g, e, x0, m + t, q, 6, f, 2);
    // (its pull, and a stay)
    box(g, x0 + (k % 2 ? 8 : q - 12), m + (h - m) * 0.52, 4, 12, '#5a5650');
  }
  barOf(g, e, 0, m - t / 2, w, t, f);
  barOf(g, e, 0, 0, w, t, f);
  barOf(g, e, 0, h - t, w, t, f);
  flecks(g, 0, 0, w, h, r, 260);
  runs(g, 0, h * 0.04, w, h * 0.5, r, 10, 0.16);
};

/** Aluminium sliders: broad panes, thin frames, two tracks. */
const slider = (st, f, n = 3) => (g, e, w, h, r) => {
  behind(g, e, 0, 0, w, h, r, st);
  for (let k = 0; k < n; k++) {
    const x0 = (k * w) / n;
    if (k % 2) {
      g.fillStyle = 'rgba(0,0,0,0.16)';
      g.fillRect(x0, 0, w / n, h);
    }
    barOf(g, e, x0 + (k ? -3 : 0), 0, 7, h, f, 2);
  }
  barOf(g, e, w - 7, 0, 7, h, f, 2);
  barOf(g, e, 0, 0, w, 7, f, 2);
  barOf(g, e, 0, h - 9, w, 9, f, 2);
  // (dust and the old tint film's bubbles)
  g.fillStyle = lin(g, 0, h * 0.6, 0, h, ['rgba(190,180,160,0)', 'rgba(190,180,160,0.2)']);
  g.fillRect(0, h * 0.6, w, h * 0.4);
  flecks(g, 0, 0, w, h, r, 160, 0.2, 0.1);
};

/** Glass louvres in a frame: blade over blade, a few not quite shut. */
const louvres = (st, f, n = 3) => (g, e, w, h, r) => {
  behind(g, e, 0, 0, w, h, r, st);
  const t = 9, blades = 13;
  for (let k = 0; k < n; k++) {
    const x0 = (k * w) / n + t / 2, q = w / n - t;
    for (let b = 0; b < blades; b++) {
      const y0 = t + (b * (h - 2 * t)) / blades, bh = (h - 2 * t) / blades;
      const tilt = r() < 0.12 ? 0.5 : 0.92;
      g.fillStyle = `rgba(${st === 'dark' ? '96,118,116' : '236,232,206'},${st === 'dark' ? 0.44 : 0.34})`;
      g.fillRect(x0, y0, q, bh * tilt);
      g.fillStyle = 'rgba(226,240,238,0.42)';
      g.fillRect(x0, y0 + bh * tilt - 1.6, q, 1.6);
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.fillRect(x0, y0 + bh * tilt, q, 1.6);
      if (st !== 'dark') {
        e.fillStyle = 'rgba(0,0,0,0.38)';
        e.fillRect(x0, y0 + bh * tilt - 1, q, 3);
        e.fillStyle = 'rgba(0,0,0,0.18)';
        e.fillRect(x0, y0, q, bh);
      }
    }
  }
  for (let k = 0; k <= n; k++) barOf(g, e, Math.min(w - t, Math.max(0, (k * w) / n - t / 2)), 0, t, h, f);
  barOf(g, e, 0, 0, w, t, f);
  barOf(g, e, 0, h - t, w, t, f);
  flecks(g, 0, 0, w, h, r, 220);
};

/** One louvred leaf: its stiles and rails, the slats between. */
function leaf(g, e, x, y, w, h, f, r) {
  box(g, x, y, w, h, f);
  box(e, x, y, w, h, '#000');
  const s = 7;
  const mid = y + h * 0.5;
  for (const [a, b] of [[y + s, mid - s / 2], [mid + s / 2, y + h - s]]) {
    const n = Math.floor((b - a) / 7);
    for (let k = 0; k < n; k++) {
      const Y = a + (k * (b - a)) / n;
      g.fillStyle = 'rgba(0,0,0,0.42)';
      g.fillRect(x + s, Y, w - 2 * s, 2.6);
      g.fillStyle = 'rgba(255,255,255,0.2)';
      g.fillRect(x + s, Y + 2.6, w - 2 * s, 1.4);
    }
  }
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 1.6;
  g.strokeRect(x + s, y + s, w - 2 * s, h - 2 * s);
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.fillRect(x, y, 1.6, h);
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.fillRect(x + w - 1.6, y, 1.6, h);
  flecks(g, x, y, w, h, r, (w * h) / 260, 0.3, 0.25);
}
/** Timber windows with louvred shutters under a fixed light; open: that pair stands open. */
const shutters = (st, f, frame, open = -1, n = 2) => (g, e, w, h, r) => {
  behind(g, e, 0, 0, w, h, r, st);
  const t = 10, m = h * 0.2;
  for (let k = 0; k < n; k++) {
    const x0 = (k * w) / n + t / 2, q = w / n - t;
    // the light over it: little coloured panes
    const pn = 4;
    for (let v = 0; v < pn; v++) {
      const c = pick(['rgba(110,150,130,0.55)', 'rgba(168,128,70,0.5)', 'rgba(150,170,170,0.5)'], r);
      box(g, x0 + (v * q) / pn, t, q / pn, m - t, c);
      barOf(g, e, x0 + (v * q) / pn - 1.5, t, 3, m - t, frame, 1);
    }
    if (k === open) {
      // (the leaves folded back against the jambs, the room between)
      leaf(g, e, x0, m + t / 2, q * 0.17, h - m - t * 1.5, f, r);
      leaf(g, e, x0 + q * 0.83, m + t / 2, q * 0.17, h - m - t * 1.5, f, r);
    } else {
      leaf(g, e, x0, m + t / 2, q / 2 - 0.6, h - m - t * 1.5, f, r);
      leaf(g, e, x0 + q / 2 + 0.6, m + t / 2, q / 2 - 0.6, h - m - t * 1.5, f, r);
    }
  }
  for (let k = 0; k <= n; k++) barOf(g, e, Math.min(w - t, Math.max(0, (k * w) / n - t / 2)), 0, t, h, frame);
  barOf(g, e, 0, m - 3, w, 8, frame);
  barOf(g, e, 0, 0, w, t, frame);
  barOf(g, e, 0, h - t, w, t, frame);
  runs(g, 0, 0, w, h, r, 14, 0.2);
};

/** Old steel casements: small panes, some frosted, some painted over. */
const steel = (st, f, nx = 6, ny = 4) => (g, e, w, h, r) => {
  behind(g, e, 0, 0, w, h, r, st);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = r();
    if (q > 0.5) continue;
    g.fillStyle = q < 0.12 ? 'rgba(120,130,120,0.75)' : 'rgba(190,206,200,0.24)';
    g.fillRect((i * w) / nx, (j * h) / ny, w / nx, h / ny);
    if (q < 0.12) box(e, (i * w) / nx, (j * h) / ny, w / nx, h / ny, 'rgba(0,0,0,0.6)');
  }
  for (let i = 0; i <= nx; i++) barOf(g, e, Math.min(w - 5, Math.max(0, (i * w) / nx - 2)), 0, i % 2 ? 4 : 6, h, f, 2);
  for (let j = 0; j <= ny; j++) barOf(g, e, 0, Math.min(h - 5, Math.max(0, (j * h) / ny - 2)), w, 5, f, 2);
  flecks(g, 0, 0, w, h, r, 240, 0.35, 0.1);
  runs(g, 0, 0, w, h, r, 12, 0.2, '70,44,26');
};

/** An office's glazing: a band of tinted panes, blinds at odd heights, the ceiling's lights beyond. */
const office = (st) => (g, e, w, h, r) => {
  const n = 4;
  for (let k = 0; k < n; k++) {
    const x = (k * w) / n, q = w / n;
    const lit = st === 'cool' && r() < 0.78;
    if (lit) room(g, e, x, 0, q, h, r, { cool: true, k: 0.8 });
    else dark(g, e, x, 0, q, h, r, k);
    const b = h * pick([0, 0.2, 0.35, 0.6, 1], r);
    if (b) {
      for (let y = 0; y < b; y += 5) {
        g.fillStyle = 'rgba(206,204,192,0.62)';
        g.fillRect(x, y, q, 3.4);
        if (lit) {
          e.fillStyle = 'rgba(0,0,0,0.5)';
          e.fillRect(x, y, q, 3.4);
        }
      }
    }
  }
  for (let k = 0; k <= n; k++) barOf(g, e, Math.min(w - 7, Math.max(0, (k * w) / n - 3)), 0, 7, h, '#4d5356', 2);
  barOf(g, e, 0, 0, w, 7, '#4d5356', 2);
  barOf(g, e, 0, h - 8, w, 8, '#4d5356', 2);
};

// ------------------------------------------------------------------ balcony doors (a bay wide)

/** A pair of doors between two windows, lights over all of it. */
const balconyDoors = (st, f, shut = null) => (g, e, w, h, r) => {
  // the wall round it
  box(g, 0, 0, w, h, '#cfcac0');
  runs(g, 0, 0, w, h, r, 14, 0.18);
  const x0 = w * 0.05, W2 = w * 0.9, top = h * 0.08, sill = h * 0.66, m = h * 0.24;
  behind(g, e, x0, top, W2, h - top, r, st);
  // the wall under the side windows
  for (const [a, b] of [[x0, x0 + W2 * 0.27], [x0 + W2 * 0.73, x0 + W2]]) {
    box(g, a, sill, b - a, h - sill, '#c6c1b6');
    box(e, a, sill, b - a, h - sill, '#000');
    runs(g, a, sill, b - a, h - sill, r, 6, 0.3);
  }
  const t = 9;
  for (const u of [0, 0.27, 0.5, 0.73, 1]) barOf(g, e, x0 + W2 * u - (u === 1 ? t : u ? t / 2 : 0), top, u === 0.5 ? 6 : t, (u === 0 || u === 1 ? sill : h) - top, f);
  barOf(g, e, x0, m, W2, t, f);
  barOf(g, e, x0, top, W2, t, f);
  barOf(g, e, x0, sill - t, W2 * 0.27, t, f);
  barOf(g, e, x0 + W2 * 0.73, sill - t, W2 * 0.27, t, f);
  // the doors' foot panels
  for (const u of [0.29, 0.51]) {
    box(g, x0 + W2 * u, h * 0.8, W2 * 0.2, h * 0.2, f);
    box(e, x0 + W2 * u, h * 0.8, W2 * 0.2, h * 0.2, '#000');
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.lineWidth = 2;
    g.strokeRect(x0 + W2 * u + 7, h * 0.82, W2 * 0.2 - 14, h * 0.15);
  }
  if (shut) {
    leaf(g, e, x0 + t, m + t, W2 * 0.27 - t * 1.5, sill - m - 2 * t, shut, r);
    if (r() < 0.6) leaf(g, e, x0 + W2 * 0.73 + t / 2, m + t, W2 * 0.27 - t * 1.5, sill - m - 2 * t, shut, r);
  }
  // (shade under the slab over it)
  for (const c of [g]) {
    c.fillStyle = lin(c, 0, 0, 0, h * 0.4, ['rgba(12,10,10,0.55)', 'rgba(12,10,10,0)']);
    c.fillRect(0, 0, w, h * 0.4);
  }
  flecks(g, 0, 0, w, h, r, 420);
};
/** Sliding glass doors in aluminium, a panel and an extractor beside them. */
const balconySlide = (st, f) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, '#c9c5bb');
  runs(g, 0, 0, w, h, r, 14, 0.2);
  const x0 = w * 0.08, q = w * 0.62, top = h * 0.12;
  behind(g, e, x0, top, q, h - top, r, st);
  for (const u of [0, 1 / 3, 2 / 3, 1]) barOf(g, e, x0 + q * u - (u ? 4 : 0), top, 8, h - top, f, 2);
  barOf(g, e, x0, top, q, 8, f, 2);
  barOf(g, e, x0, h - 12, q, 12, f, 2);
  // a small louvred window beside
  const x1 = w * 0.76, q1 = w * 0.17, y1 = h * 0.2, h1 = h * 0.26;
  box(g, x1, y1, q1, h1, '#39444a');
  for (let k = 0; k < 7; k++) box(g, x1, y1 + (k * h1) / 7, q1, (h1 / 7) * 0.6, 'rgba(160,180,180,0.55)');
  g.strokeStyle = f;
  g.lineWidth = 5;
  g.strokeRect(x1, y1, q1, h1);
  g.fillStyle = lin(g, 0, 0, 0, h * 0.4, ['rgba(12,10,10,0.55)', 'rgba(12,10,10,0)']);
  g.fillRect(0, 0, w, h * 0.4);
  flecks(g, 0, 0, w, h, r, 380);
};

// ------------------------------------------------------------------ the shops

/** A lit wall in both sheets: what fn paints, k of it as light. */
function glow(g, e, w, h, k, fn) {
  for (const c of [g, e]) {
    fn(c);
    soften(c, w, h);
  }
  e.fillStyle = `rgba(0,0,0,${1 - k})`;
  e.fillRect(0, 0, w, h);
}

/** What stands deep in a room out of focus a little, its corners dark: drawn small and back. */
let SMALL = null;
function soften(c, w, h) {
  const m = c.getTransform();
  const W = Math.round(w * m.a), H = Math.round(h * m.d);
  if (W < 8) return;
  const f = 0.52;
  SMALL ||= makeCanvas(8, 8);
  SMALL.width = Math.round(W * f);
  SMALL.height = Math.round(H * f);
  const q = SMALL.getContext('2d');
  q.imageSmoothingQuality = 'high';
  q.drawImage(c.canvas, m.e, m.f, W, H, 0, 0, SMALL.width, SMALL.height);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.globalAlpha = 0.82;
  c.drawImage(SMALL, 0, 0, w, h);
  c.globalAlpha = 1;
  c.fillStyle = lin(c, 0, 0, w, 0, ['rgba(14,8,4,0.4)', [0.14, 'rgba(14,8,4,0)'], [0.86, 'rgba(14,8,4,0)'], 'rgba(14,8,4,0.4)']);
  c.fillRect(0, 0, w, h);
  c.fillStyle = lin(c, 0, 0, 0, h, ['rgba(14,8,4,0.12)', [0.1, 'rgba(14,8,4,0)'], [0.72, 'rgba(14,8,4,0)'], 'rgba(14,8,4,0.5)']);
  c.fillRect(0, 0, w, h);
}

/** A gold shop: red lacquer, the gold in rows on red velvet, a glass counter, dragons' columns. */
const goldShop = (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.95, (c) => {
    const r = mulberry32(S);
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, ['#f0372a', '#b9141a', '#7d0d12']));
    c.fillStyle = rad(c, w / 2, h * 0.1, w * 0.7, 'rgba(255,226,150,0.75)', 'rgba(255,210,120,0)');
    c.fillRect(0, 0, w, h);
    // the name board over the display
    box(c, w * 0.18, h * 0.05, w * 0.64, h * 0.13, '#8c0d10');
    c.strokeStyle = '#ffd566';
    c.lineWidth = 4;
    c.strokeRect(w * 0.18, h * 0.05, w * 0.64, h * 0.13);
    c.fillStyle = '#ffd75e';
    c.font = `700 ${h * 0.09}px "Songti TC", "Kaiti TC", "Noto Serif CJK TC", "Microsoft JhengHei", serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('福 金 滿 堂', w / 2, h * 0.117);
    // the trays of chains: row over row
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
      const x = w * (0.08 + i * 0.142), y = h * (0.22 + j * 0.115), q = w * 0.126, p = h * 0.1;
      box(c, x, y, q, p, lin(c, 0, y, 0, y + p, ['#c01a20', '#8a0f14']));
      c.strokeStyle = 'rgba(255,214,110,0.8)';
      c.lineWidth = 1.6;
      c.strokeRect(x, y, q, p);
      for (let k = 0; k < 7; k++) {
        const X = x + 5 + (k * (q - 10)) / 6.4;
        c.strokeStyle = pick(['#ffdc62', '#ffc93e', '#fff0a8'], r);
        c.lineWidth = 2.4;
        c.beginPath();
        c.moveTo(X, y + 4);
        c.quadraticCurveTo(X + 4, y + p * (0.7 + r() * 0.5), X + 7, y + 4);
        c.stroke();
      }
    }
    // the counter: glass, lit, more gold
    box(c, 0, h * 0.7, w, h * 0.13, lin(c, 0, h * 0.7, 0, h * 0.83, ['#fff6d2', '#ffd877', '#e8a93c']));
    for (let k = 0; k < 60; k++) box(c, r() * w, h * (0.725 + r() * 0.09), 5, 4, pick(['#c98a1c', '#fff6c8', '#b41418'], r));
    box(c, 0, h * 0.83, w, h * 0.17, lin(c, 0, h * 0.83, 0, h, ['#8f1016', '#4a080c']));
    for (let k = 0; k < 8; k++) box(c, w * (k / 8) + 4, h * 0.85, w / 8 - 8, h * 0.12, 'rgba(255,200,90,0.14)');
    for (const x of [0, w * 0.95]) box(c, x, 0, w * 0.05, h, lin(c, x, 0, x + w * 0.05, 0, ['#d6a032', '#ffe08a', '#a8741c']));
  });
};
/** A noodle shop and restaurant: white tiles, tubes, the menu's boards, a fridge of bottles, people eating. */
const eatery = (seedTone) => (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.86, (c) => {
    const r = mulberry32(S);
    const wall = ['#f2f4e8', '#e9efe9', '#f6ead0'][seedTone % 3];
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, [wall, wall, '#b9b6a4']));
    c.strokeStyle = 'rgba(120,130,120,0.32)';
    c.lineWidth = 1;
    for (let x = 0; x < w; x += 20) line(c, x, h * 0.3, x, h);
    for (let y = h * 0.3; y < h; y += 20) line(c, 0, y, w, y);
    // the menu: photographs of dishes with their prices
    const n = 7;
    for (let k = 0; k < n; k++) {
      const x = w * 0.05 + (k * w * 0.9) / n, q = (w * 0.9) / n - 5;
      box(c, x, h * 0.07, q, h * 0.19, pick(['#c21f1f', '#e8b524', '#1f6b3c', '#c21f1f'], r));
      c.fillStyle = pick(['#f4d9a0', '#d98b4a', '#f7efe0'], r);
      c.beginPath();
      c.ellipse(x + q / 2, h * 0.145, q * 0.36, h * 0.045, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = pick(['#a3502a', '#5f8a3a', '#e8a63a'], r);
      c.beginPath();
      c.ellipse(x + q / 2, h * 0.14, q * 0.22, h * 0.026, 0, 0, Math.PI * 2);
      c.fill();
      box(c, x + q * 0.2, h * 0.215, q * 0.6, h * 0.022, '#fff7dc');
    }
    // the drinks fridge
    const fx = w * (r() < 0.5 ? 0.04 : 0.72), fw = w * 0.24;
    box(c, fx, h * 0.31, fw, h * 0.52, '#e8f6ff');
    for (let j = 0; j < 5; j++) {
      for (let k = 0; k < 9; k++) box(c, fx + 5 + (k * (fw - 10)) / 9, h * (0.33 + j * 0.098), (fw - 10) / 9 - 2.5, h * 0.076, pick(['#d3262b', '#f08a1c', '#2f8f4a', '#25527f', '#efe6c0', '#7a3f1c'], r));
      box(c, fx, h * (0.41 + j * 0.098), fw, 3, '#9fb4bd');
    }
    c.strokeStyle = '#b22a2a';
    c.lineWidth = 6;
    c.strokeRect(fx, h * 0.31, fw, h * 0.52);
    // a steel shelf of bowls, a fan, a calendar
    const sx = fx < w / 2 ? w * 0.36 : w * 0.08;
    box(c, sx, h * 0.45, w * 0.3, 5, '#8d979b');
    for (let k = 0; k < 9; k++) {
      c.fillStyle = pick(['#f4f2ea', '#d6e3ea', '#e9c7b8'], r);
      c.beginPath();
      c.ellipse(sx + 12 + k * w * 0.031, h * 0.44, w * 0.014, h * 0.02, 0, 0, Math.PI);
      c.fill();
    }
    box(c, sx + w * 0.04, h * 0.5, w * 0.09, h * 0.13, '#ffffff');
    box(c, sx + w * 0.04, h * 0.5, w * 0.09, h * 0.04, '#c62020');
    // steel tables with their condiments, red stools under them
    for (let k = 0; k < 5; k++) {
      const x = w * (0.1 + k * 0.2) + r() * 12, q = w * 0.17;
      for (const u of [-0.42, -0.14, 0.14, 0.42]) {
        box(c, x + u * q - 7, h * 0.88, 14, 5, pick(['#c23127', '#b32a22', '#d8463a'], r));
        box(c, x + u * q - 5, h * 0.89, 2, h * 0.11, '#7c1f1a');
        box(c, x + u * q + 3, h * 0.89, 2, h * 0.11, '#7c1f1a');
      }
      box(c, x - q / 2, h * 0.8, q, h * 0.018, '#dfe4e5');
      box(c, x - q / 2, h * 0.818, q, h * 0.01, '#7d8488');
      for (const u of [-0.44, 0.42]) box(c, x + u * q, h * 0.828, 3, h * 0.172, '#8b9296');
      for (let v = 0; v < 5; v++) box(c, x - q * 0.16 + v * 8, h * (0.765 + r() * 0.012), 5, h * 0.035, pick(['#c2281f', '#e2a92c', '#5f8f3a', '#efe9da', '#5a2f18'], r));
    }
  });
};
const line = (c, x0, y0, x1, y1) => {
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.stroke();
};

/** Shelves to the ceiling: jars, tins, boxes, sacks; pal: their colours. */
const shelves = (pal, back, { rows = 7, jars = 0.4, k = 0.82, crates = true } = {}) => (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, k, (c) => {
    const r = mulberry32(S);
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, [back[0], back[1]]));
    const y0 = h * 0.06, H = h * (crates ? 0.7 : 0.9), rh = H / rows;
    for (let j = 0; j < rows; j++) {
      const y = y0 + j * rh;
      let x = 5;
      while (x < w - 8) {
        const n = 2 + Math.floor(r() * 5), q = 11 + r() * 24, p = rh * (0.5 + r() * 0.36), f = pick(pal, r), jar = r() < jars;
        for (let v = 0; v < n && x < w - q; v++) {
          const Y = y + rh - 5 - p;
          if (jar) {
            box(c, x, Y, q - 2, p, 'rgba(236,240,226,0.5)');
            box(c, x + 1.5, Y + p * 0.3, q - 5, p * 0.7, f);
            box(c, x, Y - 3, q - 2, 5, pick(['#b8231f', '#caa045', '#2c5a3a'], r));
          } else {
            box(c, x, Y, q - 1.5, p, f);
            box(c, x + 2, Y + p * 0.25, q - 5.5, p * 0.3, pick(['#fff3cf', '#ffd75e', '#ffffff', '#c21f1f'], r));
            box(c, x, Y, 1.4, p, 'rgba(255,255,255,0.35)');
          }
          box(c, x + q - 3, Y, 1.6, p, 'rgba(0,0,0,0.3)');
          x += q;
        }
        x += r() * 9;
      }
      box(c, 0, y + rh - 5, w, 5, '#7a5c3c');
      c.fillStyle = 'rgba(0,0,0,0.34)';
      c.fillRect(0, y + rh, w, 6);
    }
    if (crates) {
      // sacks and baskets open in front
      for (let i = 0; i < 6; i++) {
        const x = (i * w) / 6, q = w / 6;
        box(c, x + 3, h * 0.8, q - 6, h * 0.2, pick(['#b98f58', '#9b6c3c', '#c9b48c'], r));
        c.fillStyle = pick(pal, r);
        c.beginPath();
        c.ellipse(x + q / 2, h * 0.805, q * 0.44, h * 0.045, 0, 0, Math.PI * 2);
        c.fill();
        for (let v = 0; v < 16; v++) box(c, x + q * (0.14 + r() * 0.72), h * (0.775 + r() * 0.05), 3, 3, 'rgba(255,240,200,0.5)');
        box(c, x + q * 0.4, h * 0.74, q * 0.22, h * 0.05, '#fff6d8');
      }
    }
    c.fillStyle = rad(c, w / 2, 0, w * 0.75, 'rgba(255,246,214,0.28)', 'rgba(255,240,200,0)');
    c.fillRect(0, 0, w, h);
  });
};

/** The medicine hall: a wall of little drawers, each with its label, jars over them, the scales. */
const medicine = (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.78, (c) => {
    const r = mulberry32(S);
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, ['#a8683a', '#6e3d20']));
    for (let j = 0; j < 9; j++) for (let i = 0; i < 14; i++) {
      const x = (i * w) / 14, y = h * 0.27 + (j * h * 0.46) / 9, q = w / 14, p = (h * 0.46) / 9;
      box(c, x + 1.5, y + 1.5, q - 3, p - 3, pick(['#8f5228', '#9c5c30', '#844a24'], r));
      box(c, x + 2, y + 2, q - 4, 1.6, 'rgba(255,220,170,0.4)');
      box(c, x + q * 0.24, y + p * 0.2, q * 0.52, p * 0.32, '#f2e3bd');
      box(c, x + q * 0.42, y + p * 0.64, q * 0.16, p * 0.14, '#e0b24a');
    }
    for (let k = 0; k < 17; k++) {
      const x = 6 + (k * (w - 12)) / 17, q = (w - 12) / 17 - 4;
      box(c, x, h * 0.13, q, h * 0.12, '#e9e7dc');
      box(c, x, h * 0.17, q, h * 0.08, pick(['#8c4a22', '#c08a3c', '#54301c', '#a8562c'], r));
      box(c, x, h * 0.12, q, h * 0.016, '#b22222');
    }
    box(c, 0, h * 0.76, w, h * 0.05, lin(c, 0, h * 0.76, 0, h * 0.81, ['#ffeec2', '#d9a95a']));
    box(c, 0, h * 0.81, w, h * 0.19, '#5a2f18');
    c.fillStyle = rad(c, w / 2, 0, w * 0.7, 'rgba(255,232,186,0.7)', 'rgba(255,220,160,0)');
    c.fillRect(0, 0, w, h);
  });
};

/** A pawn or temple goods shop: everything red and gold, lanterns hung, incense, paper gifts. */
const templeGoods = (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  shelves(['#c8171c', '#e0a51f', '#d43a24', '#f0c74a', '#9c1016', '#e8d9b0'], ['#7c1512', '#3c0a09'], { rows: 5, jars: 0, crates: true, k: 0.9 })(g, e, w, h, r0);
  for (const c of [g, e]) {
    const r = mulberry32(S + 3);
    for (let k = 0; k < 6; k++) lantern(c, w * (0.09 + k * 0.165), h * (0.1 + r() * 0.08), w * 0.052);
  }
};
function lantern(c, x, y, s) {
  c.fillStyle = 'rgba(0,0,0,0.25)';
  c.fillRect(x - 0.8, y - s * 2, 1.6, s * 1.3);
  c.fillStyle = rad(c, x, y, s * 1.05, '#ff8a4a', '#d3161a');
  c.beginPath();
  c.ellipse(x, y, s, s * 0.84, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(255,206,90,0.75)';
  c.lineWidth = 1.2;
  for (const q of [0.3, 0.66]) {
    c.beginPath();
    c.ellipse(x, y, s * q, s * 0.84, 0, 0, Math.PI * 2);
    c.stroke();
  }
  box(c, x - s * 0.34, y - s * 0.94, s * 0.68, s * 0.18, '#f2b83a');
  box(c, x - s * 0.34, y + s * 0.76, s * 0.68, s * 0.18, '#f2b83a');
  box(c, x - 1.4, y + s * 0.94, 2.8, s * 0.7, '#e2342a');
}

/** Tools and spares: a pegboard of them, reels, drawers of bolts. */
const hardware = (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.7, (c) => {
    const r = mulberry32(S);
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, ['#dfe6df', '#8d948f']));
    for (let j = 0; j < 5; j++) for (let i = 0; i < 16; i++) {
      const x = (i * w) / 16 + 4, y = h * (0.05 + j * 0.125), q = w / 16 - 8, p = h * 0.1, t = r();
      if (t < 0.3) {
        c.strokeStyle = pick(['#c8301f', '#22262a', '#e2a11c', '#2a6db0'], r);
        c.lineWidth = 5;
        c.beginPath();
        c.arc(x + q / 2, y + p / 2, q * 0.36, 0, Math.PI * 2);
        c.stroke();
      } else if (t < 0.65) {
        box(c, x + q * 0.4, y, q * 0.2, p, '#6c7378');
        box(c, x + q * 0.2, y, q * 0.6, p * 0.26, pick(['#c8301f', '#e2a11c', '#2a6db0', '#2f7d47'], r));
      } else {
        box(c, x, y, q, p, pick(['#d9b23c', '#2a6db0', '#e7e4da', '#c2281f', '#2f7d47'], r));
        box(c, x + 3, y + p * 0.5, q - 6, p * 0.2, '#ffffff');
      }
    }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 18; i++) {
      const x = (i * w) / 18, y = h * (0.7 + j * 0.055);
      box(c, x + 1, y + 1, w / 18 - 2, h * 0.055 - 2, pick(['#3c5f86', '#7a4f2a', '#55606a', '#8a2a22'], r));
      box(c, x + w * 0.02, y + 6, w * 0.018, 3, '#e8e2d0');
    }
    box(c, 0, h * 0.92, w, h * 0.08, '#4a4d4c');
  });
};

/** A corner store: white light, straight aisles, a wall of drinks. */
const store = (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.98, (c) => {
    const r = mulberry32(S);
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, ['#ffffff', '#eef6f2', '#c9d6cf']));
    for (let d = 0; d < 6; d++) {
      const x = w * 0.02 + (d * w * 0.96) / 6, q = (w * 0.96) / 6 - 3;
      box(c, x, h * 0.17, q, h * 0.66, '#f6fbff');
      for (let j = 0; j < 6; j++) {
        const f = pick(['#d3262b', '#f08a1c', '#2f8f4a', '#2b6cb0', '#efe6c0', '#7a3f1c', '#e65a8a', '#f2cf2a'], r);
        for (let i = 0; i < 8; i++) box(c, x + 4 + (i * (q - 8)) / 8, h * (0.19 + j * 0.105), (q - 8) / 8 - 1.6, h * 0.082, r() < 0.7 ? f : pick(['#ffffff', '#1f5d8f', '#c2281f'], r));
        box(c, x, h * (0.275 + j * 0.105), q, 2.4, '#aebfc6');
      }
      c.strokeStyle = '#9fb0b6';
      c.lineWidth = 3;
      c.strokeRect(x, h * 0.17, q, h * 0.66);
    }
    box(c, 0, h * 0.07, w, h * 0.07, lin(c, 0, 0, w, 0, ['#f26a21', '#f8f4ea', '#1f8a4c']));
    box(c, 0, h * 0.84, w, h * 0.16, '#d5dcd8');
  });
};

/** A shop's side wall, running back: shelves of small things, their labels, the shade under each. (The rooms' two sides share it.) */
const sideWall = (tone) => (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.62, (c) => {
    const r = mulberry32(S);
    const T = { red: ['#a8241f', '#570d0e'], white: ['#e4e6da', '#9f9f90'], wood: ['#8d5d36', '#4c2a16'], grey: ['#b9c0bb', '#6c726e'] }[tone];
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, T));
    const pal = { red: ['#d9a83a', '#e9c876', '#b5201c', '#7c1512', '#c98a2c', '#efe2c0'], white: ['#b23a30', '#d8b85a', '#4f7a5e', '#e9e4d4', '#8a9aa0', '#c98a4a', '#f3efe2'], wood: ['#b07a3c', '#d9c08e', '#7c2a20', '#5a4a30', '#c9a45c', '#8a9a6a'], grey: ['#4a6f96', '#c2a24a', '#a83a30', '#4a5054', '#d9d6ca', '#6f8a78'] }[tone];
    const rows = 8, rh = (h * 0.86) / rows;
    for (let j = 0; j < rows; j++) {
      const y = h * 0.03 + j * rh;
      box(c, 0, y, w, rh, 'rgba(0,0,0,0.12)');
      let x = 2;
      while (x < w - 6) {
        const n = 2 + Math.floor(r() * 7), q = 5 + r() * 9, p = rh * (0.42 + r() * 0.42), f = pick(pal, r);
        for (let v = 0; v < n && x < w - q; v++) {
          const Y = y + rh - 4 - p;
          box(c, x, Y, q - 1, p, f);
          box(c, x + 1, Y + p * 0.3, q - 3, p * 0.28, r() < 0.6 ? 'rgba(255,248,226,0.62)' : 'rgba(40,24,16,0.34)');
          box(c, x, Y, 1, p, 'rgba(255,255,255,0.34)');
          box(c, x + q - 2, Y, 1, p, 'rgba(0,0,0,0.36)');
          x += q;
        }
        x += r() * 7;
      }
      box(c, 0, y + rh - 4, w, 4, tone === 'white' || tone === 'grey' ? '#8f8f86' : '#5c3b22');
      c.fillStyle = lin(c, 0, y + rh, 0, y + rh + 12, ['rgba(0,0,0,0.46)', 'rgba(0,0,0,0)']);
      c.fillRect(0, y + rh, w, 12);
    }
    box(c, 0, h * 0.89, w, h * 0.11, 'rgba(30,20,14,0.42)');
    c.fillStyle = lin(c, 0, 0, w, 0, ['rgba(0,0,0,0.4)', 'rgba(0,0,0,0.06)', 'rgba(0,0,0,0.2)']);
    c.fillRect(0, 0, w, h);
  });
};
// ---- the side walls, a shop's own each (from the road they are most of what is seen of a room). The
// left of the cell is the deep end; both walls share it, one of them the other way round: no letters.

/** Gold on red velvet, tray under tray, between gilt rails; a red panelled dado. */
const sideGold = (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.84, (c) => {
    const r = mulberry32(S);
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, ['#d8281f', '#a81217', '#6c0a0f']));
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = w * (0.05 + i * 0.236), y = h * (0.12 + j * 0.135), q = w * 0.21, p = h * 0.118;
      box(c, x, y, q, p, lin(c, 0, y, 0, y + p, ['#b0161c', '#7c0c12']));
      c.strokeStyle = 'rgba(255,214,110,0.75)';
      c.lineWidth = 2;
      c.strokeRect(x, y, q, p);
      const ring = (i + j) % 3 === 0;
      for (let k = 0; k < (ring ? 10 : 8); k++) {
        c.strokeStyle = pick(['#ffdc62', '#ffc93e', '#fff0a8'], r);
        c.lineWidth = 3;
        c.beginPath();
        if (ring) c.arc(x + 9 + (k % 5) * (q - 18) * 0.25, y + p * (k < 5 ? 0.3 : 0.7), 6, 0, Math.PI * 2);
        else {
          const X = x + 6 + (k * (q - 12)) / 7.4;
          c.moveTo(X, y + 5);
          c.quadraticCurveTo(X + 5, y + p * (0.75 + r() * 0.5), X + 9, y + 5);
        }
        c.stroke();
      }
    }
    for (const y of [0.075, 0.67]) box(c, 0, h * y, w, h * 0.022, lin(c, 0, h * y, 0, h * (y + 0.022), ['#fff0b0', '#d99a2c', '#8a5a14']));
    // the counter along it, glass and lit
    box(c, 0, h * 0.7, w, h * 0.1, lin(c, 0, h * 0.7, 0, h * 0.8, ['#fff2c4', '#ffce6a', '#d9942e']));
    for (let k = 0; k < 46; k++) box(c, r() * w, h * (0.715 + r() * 0.07), 5, 4, pick(['#c98a1c', '#fff6c8', '#b41418'], r));
    box(c, 0, h * 0.8, w, h * 0.2, lin(c, 0, h * 0.8, 0, h, ['#8f1016', '#3c060a']));
    for (let k = 0; k < 4; k++) {
      c.strokeStyle = 'rgba(255,200,90,0.4)';
      c.lineWidth = 2;
      c.strokeRect(w * (k / 4) + 10, h * 0.83, w / 4 - 20, h * 0.13);
    }
  });
};
/** An eating house: white tile to the shoulder, plaster over it; dishes in frames, a mirror, a fan, stools stacked, the kitchen's red shrine. */
const sideEat = (tone) => (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.72, (c) => {
    const r = mulberry32(S);
    const up = ['#dfe8d2', '#f0dfb8', '#cfe3e2'][tone % 3];
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h * 0.5, ['#ffffff', up]));
    box(c, 0, h * 0.42, w, h * 0.58, lin(c, 0, h * 0.42, 0, h, ['#f4f6f0', '#c6c8bc']));
    c.strokeStyle = 'rgba(110,122,116,0.35)';
    c.lineWidth = 1.2;
    for (let x = 0; x < w; x += 25) line(c, x, h * 0.42, x, h);
    for (let y = h * 0.42; y < h; y += 25) line(c, 0, y, w, y);
    box(c, 0, h * 0.405, w, 7, ['#3f7a5a', '#a8322a', '#2f6a94'][tone % 3]);
    // dishes in frames, their prices under them
    for (let k = 0; k < 4; k++) {
      const x = w * (0.2 + k * 0.2), y = h * 0.13, q = w * 0.16;
      box(c, x, y, q, h * 0.2, '#5a3a20');
      box(c, x + 4, y + 4, q - 8, h * 0.2 - 8, pick(['#f3e2bd', '#c9402a', '#f0c24a', '#e9efe4'], r));
      c.fillStyle = '#fbf8ee';
      c.beginPath();
      c.ellipse(x + q / 2, y + h * 0.088, q * 0.34, h * 0.05, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = pick(['#a3502a', '#5f8a3a', '#d98a2c', '#7a2c1a'], r);
      c.beginPath();
      c.ellipse(x + q / 2, y + h * 0.084, q * 0.23, h * 0.032, 0, 0, Math.PI * 2);
      c.fill();
      box(c, x + q * 0.24, y + h * 0.155, q * 0.52, h * 0.024, '#c21f1f');
    }
    // the mirror along the tables
    box(c, w * 0.22, h * 0.46, w * 0.62, h * 0.17, '#8a9698');
    box(c, w * 0.22 + 5, h * 0.46 + 5, w * 0.62 - 10, h * 0.17 - 10, lin(c, w * 0.22, 0, w * 0.84, 0, ['#d6e4e4', '#aebfc0', '#eef6f4', '#b8c8c8']));
    // a fan on the wall
    const fx = w * 0.08, fy = h * 0.27, R = w * 0.062;
    c.strokeStyle = '#4c5658';
    c.lineWidth = 3;
    for (const q of [R, R * 0.66, R * 0.3]) {
      c.beginPath();
      c.arc(fx, fy, q, 0, Math.PI * 2);
      c.stroke();
    }
    // the shrine by the kitchen's door: red, two lamps, oranges
    box(c, w * 0.02, h * 0.06, w * 0.1, h * 0.1, '#a3141a');
    box(c, w * 0.035, h * 0.08, w * 0.07, h * 0.06, '#ffc94a');
    // tables end on, their stools; a stack of stools; the drinks' crates
    for (let k = 0; k < 3; k++) {
      const x = w * (0.27 + k * 0.23);
      box(c, x, h * 0.74, w * 0.18, 6, '#eef1ef');
      box(c, x + w * 0.02, h * 0.745, 5, h * 0.23, '#8b9296');
      box(c, x + w * 0.15, h * 0.745, 5, h * 0.23, '#8b9296');
      for (const u of [-0.015, 0.155]) box(c, x + w * u, h * 0.85, w * 0.06, h * 0.13, tone % 2 ? '#c23127' : '#2f62a8');
      for (let v = 0; v < 4; v++) box(c, x + w * 0.05 + v * 9, h * 0.705, 6, h * 0.036, pick(['#c2281f', '#e2a92c', '#5f8f3a', '#5a2f18'], r));
    }
    for (let k = 0; k < 7; k++) box(c, w * 0.04, h * (0.93 - k * 0.055), w * 0.11, h * 0.045, k % 2 ? '#c23127' : '#a8261e');
    box(c, w * 0.9, h * 0.8, w * 0.1, h * 0.19, '#b8302a');
    for (let k = 0; k < 4; k++) box(c, w * 0.905 + k * 9, h * 0.76, 6, h * 0.05, '#4a7a3a');
  });
};
/** Dried goods: big glass jars on broad shelves, sausages and fish hung in front, sacks along the floor. */
const sideDry = (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.66, (c) => {
    const r = mulberry32(S);
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, ['#b98a56', '#6a4526']));
    const pal = ['#8c4a22', '#d9a03c', '#54301c', '#c9562c', '#e8d9a8', '#a8322c', '#6b7a3a', '#d8c08a'];
    for (let j = 0; j < 4; j++) {
      const y = h * (0.07 + j * 0.165), p = h * 0.13;
      for (let i = 0; i < 9; i++) {
        const q = w / 9, x = i * q + 4, f = pick(pal, r);
        box(c, x, y, q - 8, p, 'rgba(240,244,232,0.55)');
        box(c, x + 3, y + p * (0.18 + r() * 0.3), q - 14, p * 0.7, f);
        for (let v = 0; v < 7; v++) box(c, x + 4 + r() * (q - 18), y + p * (0.45 + r() * 0.5), 4, 3, 'rgba(255,236,196,0.5)');
        box(c, x + 1, y - 5, q - 10, 9, pick(['#b8231f', '#caa045', '#2c5a3a'], r));
        box(c, x + 6, y + p * 0.42, q - 20, p * 0.24, '#fff4d2');
        box(c, x + 2, y, 3, p, 'rgba(255,255,255,0.5)');
      }
      box(c, 0, y + p, w, 8, '#5c3b22');
      box(c, 0, y + p + 8, w, 8, 'rgba(0,0,0,0.35)');
    }
    // what hangs from the rail over the counter
    for (let k = 0; k < 15; k++) {
      const x = w * (0.04 + k * 0.064), l = h * (0.13 + r() * 0.07);
      box(c, x, 0, 9, l, k % 3 ? '#8e2a1c' : '#d9b27a');
      box(c, x + 1, 0, 2, l, 'rgba(255,220,180,0.5)');
    }
    for (let i = 0; i < 5; i++) {
      const x = (i * w) / 5, q = w / 5;
      box(c, x + 4, h * 0.79, q - 8, h * 0.21, pick(['#c2a271', '#a97c48', '#d8c49a'], r));
      c.fillStyle = pick(pal, r);
      c.beginPath();
      c.ellipse(x + q / 2, h * 0.795, q * 0.43, h * 0.05, 0, 0, Math.PI * 2);
      c.fill();
      for (let v = 0; v < 18; v++) box(c, x + q * (0.16 + r() * 0.68), h * (0.765 + r() * 0.055), 4, 3, 'rgba(255,240,200,0.5)');
      box(c, x + q * 0.4, h * 0.7, q * 0.24, h * 0.07, '#fff6d8');
    }
  });
};
/** Offerings: bundles of incense, gold paper, red boxes, lanterns hung over them. */
const sideTemple = (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.78, (c) => {
    const r = mulberry32(S);
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, ['#8c1a14', '#3c0a09']));
    for (let j = 0; j < 4; j++) {
      const y = h * (0.24 + j * 0.17), p = h * 0.14;
      let x = 6;
      while (x < w - 30) {
        const k = r();
        if (k < 0.4) {
          // a sheaf of joss sticks
          const q = 34;
          for (let v = 0; v < 9; v++) box(c, x + v * 3.7, y + p * 0.1 * r(), 2.4, p * 0.62, pick(['#c81e1e', '#e0a030', '#d8492c'], r));
          box(c, x, y + p * 0.62, q, p * 0.38, '#d9a02c');
          x += q + 6;
        } else if (k < 0.75) {
          const q = 40 + r() * 30;
          box(c, x, y + p * 0.2, q, p * 0.8, pick(['#d8201c', '#b0141a', '#e8b63a'], r));
          c.fillStyle = '#ffd766';
          c.beginPath();
          c.arc(x + q / 2, y + p * 0.6, p * 0.22, 0, Math.PI * 2);
          c.fill();
          x += q + 5;
        } else {
          const q = 46;
          for (let v = 0; v < 5; v++) box(c, x + v, y + p * (0.84 - v * 0.15), q, p * 0.13, v % 2 ? '#f2c84e' : '#fff0b8');
          x += q + 7;
        }
      }
      box(c, 0, y + p, w, 7, '#d9a13a');
      box(c, 0, y + p + 7, w, 7, 'rgba(0,0,0,0.45)');
    }
    for (let k = 0; k < 5; k++) lantern(c, w * (0.1 + k * 0.2), h * 0.13, w * 0.066);
  });
};
/** Hardware: coils of cable and hose on pegs, reels, boxes of bolts under them. */
const sideHard = (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.56, (c) => {
    const r = mulberry32(S);
    box(c, 0, 0, w, h, lin(c, 0, 0, 0, h, ['#c9d0c9', '#767d78']));
    for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) {
      const x = w * (0.09 + i * 0.165), y = h * (0.12 + j * 0.19), R = w * (0.05 + r() * 0.025);
      if (r() < 0.72) {
        const f = pick(['#c8301f', '#1c1f22', '#e2a11c', '#2a6db0', '#3a7f4a', '#e8e4da'], r);
        for (const q of [1, 0.84, 0.68, 0.54]) {
          c.strokeStyle = f;
          c.lineWidth = R * 0.13;
          c.beginPath();
          c.ellipse(x, y, R * q, R * q * 1.12, 0, 0, Math.PI * 2);
          c.stroke();
        }
        box(c, x - 3, y - R * 1.3, 6, R * 0.5, '#5c6266');
      } else for (let v = 0; v < 4; v++) {
        box(c, x - R + v * R * 0.55, y - R, R * 0.2, R * 2.1, '#7d858a');
        box(c, x - R + v * R * 0.55 - 3, y - R, R * 0.2 + 6, R * 0.5, pick(['#c8301f', '#e2a11c', '#2a6db0'], r));
      }
    }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) {
      const x = (i * w) / 9, y = h * (0.69 + j * 0.072);
      box(c, x + 2, y + 2, w / 9 - 4, h * 0.072 - 4, pick(['#3c5f86', '#7a4f2a', '#55606a', '#8a2a22', '#b98a3a'], r));
      box(c, x + w * 0.03, y + h * 0.024, w * 0.05, h * 0.018, '#e8e2d0');
    }
  });
};
/** A corner store's wall of cold drinks: glass doors, white light, a colour to a shelf. */
const sideStore = (g, e, w, h, r0) => {
  const S = r0() * 1e6;
  glow(g, e, w, h, 0.9, (c) => {
    const r = mulberry32(S);
    box(c, 0, 0, w, h, '#e9f1ee');
    box(c, 0, h * 0.03, w, h * 0.08, lin(c, 0, 0, w, 0, ['#f26a21', '#f8f4ea', '#1f8a4c']));
    for (let d = 0; d < 4; d++) {
      const x = (d * w) / 4, q = w / 4;
      box(c, x + 4, h * 0.14, q - 8, h * 0.76, '#23282b');
      box(c, x + 9, h * 0.155, q - 18, h * 0.73, lin(c, 0, h * 0.155, 0, h * 0.88, ['#ffffff', '#dff2fb', '#a9c4d0']));
      for (let j = 0; j < 5; j++) {
        const f = pick(['#d3262b', '#f08a1c', '#2f8f4a', '#2b6cb0', '#7a3f1c', '#f2cf2a', '#e9e4d6'], r), y = h * (0.17 + j * 0.142);
        for (let i = 0; i < 6; i++) {
          const bw = (q - 24) / 6, X = x + 12 + i * bw;
          box(c, X, y + h * 0.028, bw - 3, h * 0.09, f);
          box(c, X + bw * 0.25, y, bw * 0.4, h * 0.03, f);
          box(c, X, y + h * 0.05, bw - 3, h * 0.034, 'rgba(255,255,255,0.75)');
        }
        box(c, x + 9, y + h * 0.12, q - 18, 4, '#90a4ac');
      }
      c.fillStyle = 'rgba(255,255,255,0.2)';
      c.beginPath();
      c.moveTo(x + 9, h * 0.155);
      c.lineTo(x + q * 0.6, h * 0.155);
      c.lineTo(x + 9, h * 0.7);
      c.fill();
      box(c, x + q - 14, h * 0.45, 4, h * 0.16, '#c9d2d4');
    }
    box(c, 0, h * 0.91, w, h * 0.09, '#8d9896');
  });
};
/** A shop's ceiling: painted boards, two tubes, a fan's blades. */
const ceiling = (cool) => (g, e, w, h, r) => {
  const f = cool ? '#dfe9e6' : '#f2dfba';
  for (const c of [g, e]) {
    box(c, 0, 0, w, h, c === e ? (cool ? '#5d6b68' : '#6e5a3a') : f);
    c.strokeStyle = 'rgba(0,0,0,0.2)';
    c.lineWidth = 1.5;
    for (let x = 0; x < w; x += 32) line(c, x, 0, x, h);
    for (const y of [h * 0.28, h * 0.72]) {
      c.fillStyle = rad(c, w / 2, y, w * 0.42, cool ? 'rgba(235,255,250,0.85)' : 'rgba(255,244,206,0.85)', 'rgba(255,255,255,0)');
      c.fillRect(0, y - h * 0.24, w, h * 0.48);
      box(c, w * 0.18, y - 4, w * 0.64, 8, '#ffffff');
    }
  }
  flecks(g, 0, 0, w, h, r, 120);
};
/** Its floor: terrazzo, worn, the light on it. */
const floor = (g, e, w, h, r) => {
  box(g, 0, 0, w, h, '#9c958a');
  for (let k = 0; k < 900; k++) box(g, r() * w, r() * h, 1 + r() * 3, 1 + r() * 3, pick(['#c9c2b4', '#6d665c', '#8a6e5c', '#b8b1a4'], r));
  g.strokeStyle = 'rgba(60,54,48,0.5)';
  g.lineWidth = 2;
  for (let x = 0; x <= w; x += w / 4) line(g, x, 0, x, h);
  for (let y = 0; y <= h; y += h / 4) line(g, 0, y, w, y);
  box(e, 0, 0, w, h, '#2e2920');
};

// ------------------------------------------------------------------ closed fronts

/** The folding steel gate every shophouse has: narrow slats, the lattice's rivets, a wicket's lock. */
const foldingGate = (f, wear) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, '#22211f');
  const n = 26, q = w / n;
  for (let k = 0; k < n; k++) {
    const x = k * q;
    box(g, x, 0, q, h, lin(g, x, 0, x + q, 0, ['rgba(255,255,255,0.1)', 'rgba(0,0,0,0.05)', 'rgba(0,0,0,0.5)']));
    g.globalCompositeOperation = 'destination-over';
    g.globalCompositeOperation = 'source-over';
    box(g, x + 1, 0, q - 3, h, f);
    box(g, x + 1, 0, 1.6, h, 'rgba(255,255,255,0.3)');
    box(g, x + q - 5, 0, 3, h, 'rgba(0,0,0,0.36)');
    box(g, x + q * 0.36, 0, 1.4, h, 'rgba(0,0,0,0.2)');
  }
  for (const y of [0.2, 0.5, 0.8]) for (let k = 0; k < n; k++) {
    box(g, k * q, h * y - 2 + (k % 2) * 3, q, 3.4, 'rgba(0,0,0,0.32)');
    box(g, k * q + q * 0.4, h * y - 2, 4, 5, 'rgba(255,255,255,0.3)');
  }
  // years of posters torn off it, stickers, rust along its foot
  for (let k = 0; k < 7; k++) {
    const x = r() * w, y = h * (0.25 + r() * 0.4), a = 14 + r() * 40, b = 12 + r() * 40;
    box(g, x, y, a, b, `rgba(${pick(['226,220,204', '206,196,170', '190,60,50', '60,90,140'], r)},${0.12 + r() * 0.3})`);
  }
  g.fillStyle = lin(g, 0, h * 0.72, 0, h, ['rgba(92,52,26,0)', `rgba(78,44,24,${wear})`]);
  g.fillRect(0, h * 0.72, w, h * 0.28);
  runs(g, 0, 0, w, h, r, 34, 0.3, '66,42,26');
  g.fillStyle = lin(g, 0, 0, 0, h * 0.24, ['rgba(10,8,8,0.62)', 'rgba(10,8,8,0)']);
  g.fillRect(0, 0, w, h * 0.24);
  flecks(g, 0, 0, w, h, r, 900, 0.4, 0.22);
  box(e, 0, 0, w, h, '#000');
};
/** A roller shutter: its ribs, its foot bar, the hood's shade. */
const roller = (f, art = null) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, f);
  if (art) art(g, w, h, r);
  for (let y = 0; y < h; y += 10) {
    box(g, 0, y, w, 2.6, 'rgba(255,255,255,0.22)');
    box(g, 0, y + 6.4, w, 3.4, 'rgba(0,0,0,0.3)');
  }
  box(g, 0, h - 16, w, 16, '#5d6062');
  box(g, w * 0.46, h * 0.6, w * 0.08, 7, '#3c3e40');
  runs(g, 0, 0, w, h, r, 26, 0.26, '64,44,30');
  g.fillStyle = lin(g, 0, h * 0.7, 0, h, ['rgba(60,46,34,0)', 'rgba(60,46,34,0.45)']);
  g.fillRect(0, h * 0.7, w, h * 0.3);
  g.fillStyle = lin(g, 0, 0, 0, h * 0.2, ['rgba(10,8,8,0.6)', 'rgba(10,8,8,0)']);
  g.fillRect(0, 0, w, h * 0.2);
  flecks(g, 0, 0, w, h, r, 700, 0.35, 0.18);
  box(e, 0, 0, w, h, '#000');
};
/** Old folding timber doors, eight leaves, a barred light over them. */
const timberDoors = (f) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, '#1d1814');
  const n = 8, q = w / n, m = h * 0.2;
  for (let k = 0; k < 26; k++) box(g, (k * w) / 26 + 3, 6, 4, m - 10, '#6e6a60');
  for (let k = 0; k < n; k++) {
    const x = k * q;
    box(g, x + 1, m, q - 2, h - m, f);
    g.fillStyle = lin(g, x, 0, x + q, 0, [k % 2 ? 'rgba(0,0,0,0.32)' : 'rgba(255,255,255,0.16)', k % 2 ? 'rgba(0,0,0,0.05)' : 'rgba(0,0,0,0.1)']);
    g.fillRect(x + 1, m, q - 2, h - m);
    for (const [a, b] of [[0.06, 0.4], [0.46, 0.94]]) {
      g.strokeStyle = 'rgba(0,0,0,0.42)';
      g.lineWidth = 2.4;
      g.strokeRect(x + 9, m + (h - m) * a, q - 18, (h - m) * (b - a));
      g.strokeStyle = 'rgba(255,240,214,0.2)';
      g.lineWidth = 1.4;
      g.strokeRect(x + 11, m + (h - m) * a + 2, q - 18, (h - m) * (b - a));
    }
  }
  box(g, 0, m - 5, w, 9, '#3a2c20');
  for (let k = 0; k < 90; k++) box(g, r() * w, m + r() * (h - m), 1, 20 + r() * 60, `rgba(20,12,6,${0.1 + r() * 0.2})`);
  runs(g, 0, m, w, h - m, r, 20, 0.28);
  flecks(g, 0, 0, w, h, r, 700, 0.35, 0.2);
  g.fillStyle = lin(g, 0, 0, 0, h * 0.24, ['rgba(10,8,8,0.6)', 'rgba(10,8,8,0)']);
  g.fillRect(0, 0, w, h * 0.24);
  box(e, 0, 0, w, h, '#000');
};

// ------------------------------------------------------------------ cut out: rails, cages, washing, plants

const clear = (g, e, w, h) => {
  g.clearRect(-3, -3, w + 6, h + 6);
  box(e, -3, -3, w + 6, h + 6, '#000');
};
/** A stucco balustrade: turned balusters between two rails. */
const balusters = (f, shade) => (g, e, w, h) => {
  clear(g, e, w, h);
  const n = Math.round(w / 30), q = w / n;
  for (let k = 0; k < n; k++) {
    const x = (k + 0.5) * q, r = q * 0.34;
    g.fillStyle = lin(g, x - r, 0, x + r, 0, [f, '#fffdf6', shade]);
    g.beginPath();
    const Y = (t) => h * (0.12 + t * 0.72);
    g.moveTo(x - r * 0.5, Y(0));
    g.bezierCurveTo(x - r * 0.45, Y(0.3), x - r * 1.25, Y(0.5), x - r, Y(0.72));
    g.bezierCurveTo(x - r * 0.7, Y(0.9), x - r * 0.5, Y(0.9), x - r * 0.8, Y(1));
    g.lineTo(x + r * 0.8, Y(1));
    g.bezierCurveTo(x + r * 0.5, Y(0.9), x + r * 0.7, Y(0.9), x + r, Y(0.72));
    g.bezierCurveTo(x + r * 1.25, Y(0.5), x + r * 0.45, Y(0.3), x + r * 0.5, Y(0));
    g.fill();
    box(g, x - r * 0.95, Y(0.98), r * 1.9, h * 0.05, shade);
    box(g, x - r * 0.95, Y(0) - h * 0.02, r * 1.9, h * 0.05, f);
  }
  box(g, 0, 0, w, h * 0.13, lin(g, 0, 0, 0, h * 0.13, ['#fffdf6', f, shade]));
  box(g, 0, h * 0.87, w, h * 0.13, lin(g, 0, h * 0.87, 0, h, [f, shade]));
};
/** Bent steel: an old shophouse balcony's rail, one pattern in every bar's gap. */
const railing = (f, kind) => (g, e, w, h) => {
  clear(g, e, w, h);
  g.strokeStyle = f;
  g.fillStyle = f;
  g.lineWidth = 5;
  g.fillRect(0, 0, w, 8);
  g.fillRect(0, h - 9, w, 7);
  const n = Math.round(w / 32), q = w / n;
  for (let k = 0; k < n; k++) {
    const x = (k + 0.5) * q;
    if (kind === 0) {
      line(g, x - q / 2, 0, x - q / 2, h);
      g.beginPath();
      g.ellipse(x, h * 0.36, q * 0.32, h * 0.2, 0, 0, Math.PI * 2);
      g.stroke();
      line(g, x, h * 0.56, x, h);
    } else if (kind === 1) {
      line(g, x - q / 2, 0, x - q / 2, h);
      line(g, x - q / 2, h * 0.2, x + q / 2, h * 0.8);
      line(g, x + q / 2, h * 0.2, x - q / 2, h * 0.8);
    } else {
      line(g, x - q * 0.25, 0, x - q * 0.25, h);
      line(g, x + q * 0.25, 0, x + q * 0.25, h);
    }
  }
  if (kind !== 2) {
    g.fillRect(0, h * 0.18, w, 4);
    g.fillRect(0, h * 0.8, w, 4);
  }
};
/** The steel cage over a balcony or a window: against burglars, hung with whatever needs a hook. */
const cage = (f, step) => (g, e, w, h, r) => {
  clear(g, e, w, h);
  g.strokeStyle = f;
  g.lineWidth = 3.6;
  for (let x = 2; x <= w; x += step) line(g, x, 0, x, h);
  g.lineWidth = 5;
  for (const y of [3, h * 0.33, h * 0.66, h - 4]) line(g, 0, y, w, y);
  for (let k = 0; k < w / (step * 2); k++) if (r() < 0.45) {
    g.beginPath();
    g.ellipse(k * step * 2 + step, h * 0.5, step * 0.7, h * 0.13, 0, 0, Math.PI * 2);
    g.stroke();
  }
};
/** Pierced concrete blocks, four to a metre. */
const blocks = (f, shade) => (g, e, w, h) => {
  clear(g, e, w, h);
  box(g, 0, 0, w, h, f);
  const q = 38;
  for (let y = 0; y < h - 8; y += q) for (let x = 0; x < w - 8; x += q) {
    box(g, x, y, q, q, shade);
    box(g, x + 2, y + 2, q - 5, q - 5, f);
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.moveTo(x + q / 2, y + 8);
    g.lineTo(x + q - 8, y + q / 2);
    g.lineTo(x + q / 2, y + q - 8);
    g.lineTo(x + 8, y + q / 2);
    g.fill();
    g.restore();
  }
};
/** Washing on a pole. */
const washing = (g, e, w, h, r) => {
  clear(g, e, w, h);
  box(g, 0, 2, w, 5, '#b9b2a2');
  let x = 6;
  while (x < w - 30) {
    const q = 34 + r() * 40, p = h * (0.45 + r() * 0.45);
    const f = pick(['#e9e4d8', '#8aa3bd', '#c9574a', '#d9b45a', '#5b6b7a', '#b7c7a6', '#e2b0b0', '#3b4452'], r);
    if (x + q > w - 4) break;
    if (r() < 0.5) {
      // a shirt by its shoulders
      g.fillStyle = f;
      g.beginPath();
      g.moveTo(x, 12);
      g.lineTo(x + q * 0.3, 6);
      g.lineTo(x + q * 0.7, 6);
      g.lineTo(x + q, 12);
      g.lineTo(x + q * 0.94, p * 0.42);
      g.lineTo(x + q * 0.8, p * 0.36);
      g.lineTo(x + q * 0.8, p);
      g.lineTo(x + q * 0.2, p);
      g.lineTo(x + q * 0.2, p * 0.36);
      g.lineTo(x + q * 0.06, p * 0.42);
      g.fill();
    } else box(g, x, 5, q, p, f);
    for (let k = 1; k < 4; k++) box(g, x + (k * q) / 4, 12, 2.4, p - 16, 'rgba(0,0,0,0.16)');
    x += q + 5 + r() * 10;
  }
};
/** A row of pot plants along a ledge. */
const plants = (tall) => (g, e, w, h, r) => {
  clear(g, e, w, h);
  let x = 14;
  while (x < w - 16) {
    const q = 14 + r() * 12;
    const pot = pick(['#8f4a30', '#a35a3a', '#5a6a72', '#c9c2b2', '#2f3a3a'], r);
    g.fillStyle = pot;
    g.beginPath();
    g.moveTo(x - q * 0.7, h - q * 1.3);
    g.lineTo(x + q * 0.7, h - q * 1.3);
    g.lineTo(x + q * 0.5, h);
    g.lineTo(x - q * 0.5, h);
    g.fill();
    const H = (h - q * 1.3) * (tall ? 0.55 + r() * 0.42 : 0.4 + r() * 0.5);
    const n = 26 + Math.floor(H / 3);
    for (let k = 0; k < n; k++) {
      const a = -Math.PI / 2 + (r() - 0.5) * 2.3, l = H * (0.35 + r() * 0.65);
      const X = x + Math.cos(a) * l * 0.62, Y = h - q * 1.25 + Math.sin(a) * l;
      g.fillStyle = pick(['#2f5a2a', '#3f7434', '#557f38', '#27492a', '#7a9a48'], r);
      g.beginPath();
      g.ellipse(X, Y, 4 + r() * 6, 2.4 + r() * 3.4, a + (r() - 0.5), 0, Math.PI * 2);
      g.fill();
      if (k % 5 === 0) {
        g.strokeStyle = '#3a4a26';
        g.lineWidth = 1.6;
        line(g, x, h - q * 1.25, X, Y);
      }
    }
    x += q * 1.6 + 6 + r() * 26;
  }
};

/** An air conditioner's outdoor unit, its fan behind the grille. */
const aircon = (g, e, w, h, r) => {
  box(g, 0, 0, w, h, lin(g, 0, 0, 0, h, ['#e2ded2', '#bdb8aa']));
  const cx = w * 0.38, cy = h * 0.52, q = h * 0.42;
  g.fillStyle = '#2a2c2c';
  g.beginPath();
  g.arc(cx, cy, q, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#6a6c68';
  for (let k = 0; k < 4; k++) {
    g.save();
    g.translate(cx, cy);
    g.rotate((k * Math.PI) / 2 + 0.4);
    g.beginPath();
    g.ellipse(q * 0.45, 0, q * 0.44, q * 0.2, 0.3, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.strokeStyle = '#c4c0b4';
  g.lineWidth = 1.6;
  for (let k = 1; k < 7; k++) {
    g.beginPath();
    g.arc(cx, cy, (q * k) / 6.4, 0, Math.PI * 2);
    g.stroke();
  }
  for (let k = 0; k < 4; k++) line(g, cx - Math.cos((k * Math.PI) / 4) * q, cy - Math.sin((k * Math.PI) / 4) * q, cx + Math.cos((k * Math.PI) / 4) * q, cy + Math.sin((k * Math.PI) / 4) * q);
  for (let k = 0; k < 6; k++) box(g, w * 0.76, h * (0.24 + k * 0.1), w * 0.18, 2.4, 'rgba(0,0,0,0.3)');
  runs(g, 0, 0, w, h, r, 14, 0.4, '96,62,34');
  flecks(g, 0, 0, w, h, r, 120, 0.4, 0.1);
  box(e, 0, 0, w, h, '#000');
};
/** Electricity meters on a board, their pipes. */
const meters = (g, e, w, h, r) => {
  box(g, 0, 0, w, h, '#6f6353');
  for (let k = 0; k < 4; k++) {
    const x = (k * w) / 4 + 6, q = w / 4 - 12;
    box(g, x, h * 0.18, q, h * 0.5, '#d9d7ce');
    g.fillStyle = '#23282a';
    g.beginPath();
    g.arc(x + q / 2, h * 0.36, q * 0.36, 0, Math.PI * 2);
    g.fill();
    box(g, x + q * 0.2, h * 0.3, q * 0.6, h * 0.07, '#e9e4c8');
    box(g, x + q * 0.4, h * 0.68, q * 0.2, h * 0.32, '#2a2a2a');
  }
  flecks(g, 0, 0, w, h, r, 160);
  box(e, 0, 0, w, h, '#000');
};
/** Awning cloth, its stripes down the slope, sun-bleached, stained. */
const awning = (a, b) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, a);
  if (b) for (let x = 0; x < w; x += w / 8) box(g, x, 0, w / 16, h, b);
  g.fillStyle = lin(g, 0, 0, 0, h, ['rgba(255,246,226,0.22)', 'rgba(255,246,226,0.02)', 'rgba(20,14,10,0.24)']);
  g.fillRect(0, 0, w, h);
  runs(g, 0, 0, w, h, r, 22, 0.22);
  flecks(g, 0, 0, w, h, r, 400, 0.24, 0.16);
  box(e, 0, 0, w, h, '#000');
};
/** Small wall tiles, as the 1970s put on a shophouse's pillars and parapets. */
const mosaic = (pal) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, '#8a8478');
  const q = 8;
  for (let y = 0; y < h; y += q) for (let x = 0; x < w; x += q) box(g, x + 0.7, y + 0.7, q - 1.4, q - 1.4, pick(pal, r));
  runs(g, 0, 0, w, h, r, 16, 0.24);
  box(e, 0, 0, w, h, '#000');
};
/** Composite panels: joints, a soft sheen; lit: a light box. */
const panel = (f, light = 0) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, lin(g, 0, 0, w, h, [f, f]));
  g.fillStyle = lin(g, 0, 0, w, h, ['rgba(255,255,255,0.2)', 'rgba(255,255,255,0)', 'rgba(0,0,0,0.14)']);
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,0,0,0.42)';
  g.lineWidth = 3;
  g.strokeRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.22)';
  g.lineWidth = 1.4;
  g.strokeRect(3, 3, w - 6, h - 6);
  runs(g, 0, 0, w, h, r, 6, 0.16);
  flecks(g, 0, 0, w, h, r, 90, 0.16, 0.1);
  box(e, 0, 0, w, h, '#000');
  if (light) {
    e.globalAlpha = light;
    box(e, 0, 0, w, h, f);
    e.globalAlpha = 1;
  }
};
/** Corrugated sheet, painted once, rusting. */
const sheet = (f) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, f);
  for (let x = 0; x < w; x += 10) {
    box(g, x, 0, 4, h, 'rgba(255,255,255,0.2)');
    box(g, x + 5, 0, 4, h, 'rgba(0,0,0,0.26)');
  }
  for (let k = 0; k < 12; k++) {
    const x = r() * w, y = r() * h, q = 10 + r() * 46;
    g.fillStyle = rad(g, x, y, q, `rgba(124,66,30,${0.2 + r() * 0.36})`, 'rgba(124,66,30,0)');
    g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  runs(g, 0, 0, w, h, r, 16, 0.3, '90,48,24');
  box(e, 0, 0, w, h, '#000');
};

const WHITE_F = '#e6e2d6', TEAK = '#6b4327', GREEN = '#3f7f68', GREEN_D = '#2f5f4c', ALU = '#a9adab', ALU_D = '#54524c', IRON_C = '#4b504d';

function cells(add) {
  // windows, 2.9 by 1.75 m
  const w = 2.9, h = 1.75;
  for (const st of ['dark', 'warm', 'drawn']) {
    add('case_w_' + st, w, h, casement(st, WHITE_F));
    add('case_t_' + st, w, h, casement(st, TEAK));
    add('slide_' + st, w, h, slider(st === 'warm' ? 'cool' : st, st === 'drawn' ? ALU_D : ALU, st === 'drawn' ? 4 : 3));
  }
  add('case_g_dark', w, h, casement('dark', GREEN));
  add('case_g_warm', w, h, casement('warm', GREEN));
  add('louv_dark', w, h, louvres('dark', WHITE_F));
  add('louv_warm', w, h, louvres('warm', WHITE_F));
  add('louv_cool', w, h, louvres('cool', TEAK, 4));
  add('steel_dark', w, h, steel('dark', '#4f6a60'));
  add('steel_warm', w, h, steel('warm', '#5a5850'));
  add('shut_dark', w, h, shutters('dark', GREEN, WHITE_F));
  add('shut_open', w, h, shutters('dark', GREEN, WHITE_F, 1));
  add('shut_warm', w, h, shutters('warm', GREEN, WHITE_F, 0));
  add('shutd_dark', w, h, shutters('dark', GREEN_D, '#b9ad94'));
  add('shutd_warm', w, h, shutters('drawn', GREEN_D, '#b9ad94', 1));
  add('shutt_dark', w, h, shutters('dark', '#8a6a48', '#5d432c', -1, 3));
  add('shutt_open', w, h, shutters('warm', '#8a6a48', '#5d432c', 1, 3));
  add('office_dark', 3.8, 1.75, office('dark'));
  add('office_cool', 3.8, 1.75, office('cool'));
  // balcony doors, 3.7 by 2.75 m
  for (const st of ['dark', 'warm', 'drawn']) {
    add('door_w_' + st, 3.7, 2.75, balconyDoors(st, WHITE_F, st === 'dark' ? GREEN : null));
    add('door_t_' + st, 3.7, 2.75, balconyDoors(st, TEAK));
    add('door_s_' + st, 3.7, 2.75, balconySlide(st === 'warm' ? 'cool' : st, st === 'drawn' ? ALU_D : ALU));
  }
  // the shops' rooms, 3.8 by 3.2 m
  add('in_gold', 3.8, 3.2, goldShop);
  add('in_eat0', 3.8, 3.2, eatery(0));
  add('in_eat1', 3.8, 3.2, eatery(1));
  add('in_eat2', 3.8, 3.2, eatery(2));
  add('in_dry', 3.8, 3.2, shelves(['#8c4a22', '#d9a03c', '#54301c', '#c9562c', '#e8d9a8', '#a8322c', '#6b7a3a'], ['#f3dfae', '#a57a48']));
  add('in_gift', 3.8, 3.2, shelves(['#c8171c', '#e0a51f', '#f0c74a', '#9c1016', '#2f6b3c', '#e8d9b0'], ['#ffeab8', '#b98540'], { jars: 0.1, k: 0.94 }));
  add('in_med', 3.8, 3.2, medicine);
  add('in_temple', 3.8, 3.2, templeGoods);
  add('in_hard', 3.8, 3.2, hardware);
  add('in_store', 3.8, 3.2, store);
  add('side_red', 3.0, 3.2, sideWall('red'));
  add('side_white', 3.0, 3.2, sideWall('white'));
  add('side_gold', 3.0, 3.2, sideGold);
  add('side_eat0', 3.0, 3.2, sideEat(0));
  add('side_eat1', 3.0, 3.2, sideEat(1));
  add('side_dry', 3.0, 3.2, sideDry);
  add('side_temple', 3.0, 3.2, sideTemple);
  add('side_hard', 3.0, 3.2, sideHard);
  add('side_store', 3.0, 3.2, sideStore);
  add('ceil_warm', 3.0, 2.4, ceiling(false));
  add('ceil_cool', 3.0, 2.4, ceiling(true));
  add('floor', 3.0, 2.4, floor);
  // shut
  add('gate_grey', 3.8, 3.2, foldingGate('#8d9391', 0.6));
  add('gate_blue', 3.8, 3.2, foldingGate('#7d95a3', 0.7));
  add('gate_green', 3.8, 3.2, foldingGate('#6f8f7c', 0.75));
  add('gate_cream', 3.8, 3.2, foldingGate('#b7ab90', 0.8));
  add('roll_grey', 3.8, 3.2, roller('#a2a5a3'));
  add('roll_red', 3.8, 3.2, roller('#9a3a30'));
  add('timber_brown', 3.8, 3.2, timberDoors('#6a4a30'));
  add('timber_green', 3.8, 3.2, timberDoors('#5d7a68'));
  // cut out
  add('cut_balu', 2, 0.9, balusters('#e4dfd2', '#a39c8c'));
  add('cut_rail0', 2, 0.95, railing('#5c6a64', 0));
  add('cut_rail1', 2, 0.95, railing('#8a8d86', 1));
  add('cut_rail2', 2, 0.95, railing('#6e4a38', 2));
  add('cut_cage0', 2, 2.1, cage('#8d9089', 15));
  add('cut_cage1', 2, 2.1, cage('#6f5b48', 20));
  add('cut_block', 2, 0.92, blocks('#d8d2c4', '#8d867a'));
  add('cut_wash', 2.6, 1.0, washing);
  add('cut_plant0', 2.6, 0.7, plants(false));
  add('cut_plant1', 2.6, 1.2, plants(true));
  // bits
  add('aircon', 0.9, 0.62, aircon);
  add('meters', 1.1, 0.62, meters);
  const AW = { navy: ['#27425c'], green: ['#2f6a4a', '#d9d6c6'], greenp: ['#3b7a5a'], red: ['#a32a22', '#e0d6c0'], redp: ['#98302a'], orange: ['#c26a2a'], blue: ['#2f6596', '#dcdcd2'], brown: ['#6e4a34'] };
  for (const [n, [a, b]] of Object.entries(AW)) add('aw_' + n, 2, 1.5, awning(a, b));
  add('tile_white', 1.2, 1.2, mosaic(['#dcd8cc', '#e6e2d8', '#cfcabd', '#d5d8d2']));
  add('tile_green', 1.2, 1.2, mosaic(['#6f9284', '#86a698', '#5f8274', '#9ab5a8']));
  add('tile_brown', 1.2, 1.2, mosaic(['#8a5a40', '#a06a4a', '#75492f', '#b98a68']));
  add('tile_blue', 1.2, 1.2, mosaic(['#5f7d9a', '#7b97b0', '#4d6a86', '#9fb4c6']));
  add('pan_red', 1.2, 1.2, panel('#b3171c'));
  add('pan_gold', 1.2, 1.2, panel('#c9952f'));
  add('pan_grey', 1.2, 1.2, panel('#8d9296'));
  add('pan_white', 1.2, 1.2, panel('#dfdfd9'));
  add('pan_lit', 1.2, 1.2, panel('#ffe9b8', 0.85));
  add('sheet_blue', 2, 1.6, sheet('#8fa3ac'));
  add('sheet_rust', 2, 1.6, sheet('#a08d78'));
}

/** The brushes, for the other sheets (bangkokOrnament.js, bangkokSigns.js). */
export const BRUSH = { box, lin, rad, pick, flecks, runs, barOf, cloth };
