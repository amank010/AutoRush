import { paintSheet, BRUSH } from './bangkokAtlas.js';
import { THAI, HAN, HAN_SERIF } from './bangkokOrnament.js';
import { makeCanvas } from './textures.js';

/**
 * Yaowarat's signs, painted on one sheet with its light beside it: the goldsmiths' towers (an
 * emblem, a name, a column of boxes with one character each), the restaurants' tall banners, the
 * boards over the shops, the small signs that stand out from the wall. By day painted tin and bare
 * glass tube; by night the tubes. Drawn after photographs of the street (Wikimedia Commons,
 * looked at only). Every shop here is made up; no real one's name, mark or colours are used.
 */
let SHEET = null;
export function signSheet(lite = false) {
  if (SHEET && SHEET.lite === lite) return SHEET;
  return (SHEET = paintSheet(cells, lite, { W: 2048, ppm: 96, light: lite ? 1 : 0.8 }));
}

const { lin, rad, flecks, runs } = BRUSH;
const TAU = Math.PI * 2;
const LATIN = '"Avenir Next", "Segoe UI", "Helvetica Neue", Roboto, Arial, sans-serif';
const num = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
const mix = (a, b, t) => {
  const p = num(a), q = num(b);
  return `rgb(${p.map((v, k) => Math.round(v + (q[k] - v) * t)).join(',')})`;
};

// ------------------------------------------------------------------ letters and tubes

/** Has this device letters for Chinese, for Thai? (Two different ones drawn the same are the box for a missing one.) */
let HAS = null;
function scripts() {
  if (HAS) return HAS;
  const c = makeCanvas(40, 40).getContext('2d', { willReadFrequently: true });
  const shot = (t, f) => {
    c.clearRect(0, 0, 40, 40);
    c.font = `600 28px ${f}`;
    c.textBaseline = 'top';
    c.fillStyle = '#000';
    c.fillText(t, 4, 4);
    return c.getImageData(0, 0, 40, 40).data.join();
  };
  HAS = { han: shot('\u91d1', HAN) !== shot('\u8336', HAN), thai: shot('\u0e01', THAI) !== shot('\u0e2b', THAI) };
  return HAS;
}
const drawable = (t) => (/[\u4e00-\u9fff]/.test(t) ? scripts().han : true) && (/[\u0e00-\u0e7f]/.test(t) ? scripts().thai : true);

const INK = new Map();
/**
 * Sets the font for a text to sit in the middle of (x, y): no wider than maxW, its ink (Thai stacks
 * its marks two high over a letter) no taller than 1.08 px. Returns { s: the size, y: its baseline }.
 */
function face(c, t, px, font, weight, maxW, y = 0) {
  const key = `${t}|${px}|${font}|${weight}|${maxW}`;
  let q = INK.get(key);
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  if (!q) {
    c.font = `${weight} ${px}px ${font}`;
    const m = c.measureText(t), up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent;
    const k = Math.min(1, maxW / Math.max(1, m.width), (px * 1.08) / Math.max(1, up + down));
    INK.set(key, (q = { s: px * k, dy: ((up - down) / 2) * k }));
  }
  c.font = `${weight} ${q.s}px ${font}`;
  return { s: q.s, y: y + q.dy };
}
/** A text filled in, centred. */
function write(c, t, x, y, px, font, weight, maxW = 1e6) {
  if (!drawable(t)) return;
  const f = face(c, t, px, font, weight, maxW, y);
  c.fillText(t, x, f.y);
}
/** A text as something to stroke: text(t, x, y, px, font, weight, maxW)(c). */
const text = (t, x, y, px, font = HAN, weight = 800, maxW = 1e6) => (c) => {
  if (!drawable(t)) return;
  const f = face(c, t, px, font, weight, maxW, y);
  c.strokeText(t, x, f.y);
};

/**
 * Glass tube along a path (path(c) builds and strokes it): by day pale glass with its shadow on
 * the board behind, by night a hot core in its own colour's glow.
 */
function tube(g, e, col, w, path, { core = 0.72, glow = 1, glass = 0.45, on = 1 } = {}) {
  g.save();
  g.lineJoin = g.lineCap = 'round';
  g.save();
  g.translate(w * 0.7, w * 1.1);
  g.strokeStyle = 'rgba(0,0,0,0.38)';
  g.lineWidth = w;
  path(g);
  g.restore();
  g.strokeStyle = mix(col, '#ffffff', glass);
  g.lineWidth = w;
  path(g);
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = w * 0.32;
  path(g);
  g.restore();
  if (!on) return;
  e.save();
  e.globalCompositeOperation = 'lighter';
  e.lineJoin = e.lineCap = 'round';
  e.strokeStyle = col;
  for (const [m, a] of [[8.5, 0.05], [5, 0.1], [3, 0.2], [1.8, 0.42]]) {
    e.globalAlpha = a * glow * on;
    e.lineWidth = w * m;
    path(e);
  }
  e.globalAlpha = on;
  e.lineWidth = w * 1.06;
  path(e);
  e.strokeStyle = mix(col, '#ffffff', core);
  e.lineWidth = w * 0.5;
  path(e);
  e.restore();
}

/** A letter cut from sheet metal, standing off the board: its side below and to the right, its face lit from above. */
function raised(g, t, x, y, px, font, weight, maxW, { top, low, side = '#3a0c08', deep = 5, line = null }) {
  if (!drawable(t)) return;
  const { s, y: b } = face(g, t, px, font, weight, maxW, y);
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.fillText(t, x + deep * 1.7, b + deep * 2);
  g.fillStyle = side;
  for (let k = Math.ceil(deep); k > 0; k--) g.fillText(t, x + k * 0.7, b + k);
  g.fillStyle = lin(g, 0, y - s * 0.55, 0, y + s * 0.55, [top, low]);
  g.fillText(t, x, b);
  if (line) {
    g.strokeStyle = line;
    g.lineWidth = Math.max(1, s * 0.018);
    g.strokeText(t, x, b);
  }
}
/** The same letters by night: their faces glow, their rims most. */
function lit(e, t, x, y, px, font, weight, maxW, col, k = 0.8, rim = null) {
  if (!drawable(t)) return;
  const { y: b } = face(e, t, px, font, weight, maxW, y);
  e.save();
  e.globalCompositeOperation = 'lighter';
  e.lineJoin = 'round';
  e.strokeStyle = col;
  for (const [m, a] of [[0.16, 0.07], [0.08, 0.14]]) {
    e.globalAlpha = a;
    e.lineWidth = px * m;
    e.strokeText(t, x, b);
  }
  e.globalAlpha = k;
  e.fillStyle = col;
  e.fillText(t, x, b);
  if (rim) {
    e.globalAlpha = 0.9;
    e.strokeStyle = rim;
    e.lineWidth = Math.max(1.5, px * 0.03);
    e.strokeText(t, x, b);
  }
  e.restore();
}

// ------------------------------------------------------------------ setting a line of type

const scriptOf = (t) => (/[\u4e00-\u9fff]/.test(t) ? 'han' : /[\u0e00-\u0e7f]/.test(t) ? 'thai' : 'latin');
/** Each script's plain letter: what its lines are centred by (marks over and under it don't count), and how tall it is set beside the others. */
const PLAIN = { han: ['\u570b', 1], thai: ['\u0e01', 0.74], latin: ['H', 0.8] };
const FONT = { han: HAN, thai: THAI, latin: LATIN };
const EM = new Map();
/** A piece's measures at 100 px: its width; how far its ink goes up and down from the middle of its script's plain letters; that middle over the baseline; the plain letter's height. */
function em(c, t, font, weight) {
  const key = `${t}|${font}|${weight}`;
  let q = EM.get(key);
  if (!q) {
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.font = `${weight} 100px ${font}`;
    const m = c.measureText(t), p = c.measureText(PLAIN[scriptOf(t)][0]);
    const mid = (p.actualBoundingBoxAscent - p.actualBoundingBoxDescent) / 2;
    EM.set(key, (q = { w: m.width, up: m.actualBoundingBoxAscent - mid, dn: m.actualBoundingBoxDescent + mid, mid, body: Math.max(20, p.actualBoundingBoxAscent + p.actualBoundingBoxDescent) }));
  }
  return q;
}
/**
 * One line set into the box [x0, y0, x1, y1]: as large as fits whole (Thai stacks its marks two high
 * over a letter and hangs others under it), its scripts on one centre line, in the middle of the
 * box, opened out (Chinese and Latin between letters, Thai between words) till it fills `fill` of
 * the width, never by stretching a letter. parts: texts, or [text, { font, weight }]. Gives the
 * pieces { t, x, y: its baseline, font, s: its size } with the line's own box on them (P.box).
 */
function set(c, parts, [x0, y0, x1, y1], { font = null, weight = 800, fill = 0.94, open = 1 } = {}) {
  const Q = [], G = []; // (the pieces; the space after each: [least, share of what's to spare, most])
  const list = parts.filter(Boolean).map((p) => (Array.isArray(p) ? p : [p, {}])).filter(([t]) => drawable(t));
  const mixed = new Set(list.map(([t]) => scriptOf(t))).size > 1;
  list.forEach(([text, o], i) => {
    if (i) G[G.length - 1] = [62, 2.4, 190];
    for (const [j, word] of text.trim().split(/\s+/).entries()) {
      const sc = scriptOf(word), f = o.font || font || FONT[sc], w = o.weight || weight;
      if (j) G[G.length - 1] = sc === 'thai' ? [34, 1.5, 110] : [34, 1.3, 80];
      const bits = sc === 'thai' || (sc === 'latin' && /[\u0300-\u036f]/.test(word)) ? [word] : [...word];
      for (const t of bits) {
        const m = em(c, t, f, w), k = mixed ? (PLAIN[sc][1] * 92) / m.body : 1;
        Q.push({ t, f, w, m, k });
        G.push(sc === 'han' ? [3, 1, 70 * open] : [0, 0.4, 20 * open]);
      }
    }
  });
  const out = [];
  out.box = [x0, y0, x0, y0];
  if (!Q.length) return out;
  G.length = Q.length - 1;
  const up = Math.max(...Q.map((q) => q.m.up * q.k)), dn = Math.max(...Q.map((q) => q.m.dn * q.k));
  const plain = Q.reduce((a, q) => a + q.m.w * q.k, 0), gaps = G.map((q) => q[0]);
  const room = x1 - x0;
  let k = (y1 - y0) / (up + dn);
  k = Math.min(k, room / (plain + gaps.reduce((a, q) => a + q, 0)));
  // what is to spare, shared out between the gaps up to what each may take
  let spare = (room * fill) / k - plain - gaps.reduce((a, q) => a + q, 0);
  for (let n = 0; n < 6 && spare > 1; n++) {
    const free = G.map((q, i) => (gaps[i] < q[2] - 0.5 ? q[1] : 0)), all = free.reduce((a, q) => a + q, 0);
    if (!all) break;
    const give = spare;
    free.forEach((q, i) => {
      const a = Math.min((give * q) / all, G[i][2] - gaps[i]);
      gaps[i] += a;
      spare -= a;
    });
  }
  const W = (plain + gaps.reduce((a, q) => a + q, 0)) * k, H = (up + dn) * k;
  const top = (y0 + y1 - H) / 2, mid = top + up * k;
  let x = (x0 + x1 - W) / 2;
  out.box = [x, top, x + W, top + H];
  Q.forEach((q, i) => {
    const w = q.m.w * q.k * k, px = 100 * q.k * k;
    out.push({ t: q.t, x: x + w / 2, y: mid + q.m.mid * q.k * k, font: `${q.w} ${px.toFixed(2)}px ${q.f}`, s: px });
    x += w + (gaps[i] || 0) * k;
  });
  return out;
}
/** The line moved along by dx. */
function moved(P, dx) {
  const out = P.map((q) => ({ ...q, x: q.x + dx }));
  out.box = [P.box[0] + dx, P.box[1], P.box[2] + dx, P.box[3]];
  return out;
}
const wide = (P) => P.box[2] - P.box[0];
const each = (c, P, fn) => {
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  for (const q of P) {
    c.font = q.font;
    fn(q);
  }
};
const fillSet = (c, P, dx = 0, dy = 0) => each(c, P, (q) => c.fillText(q.t, q.x + dx, q.y + dy));
const strokeSet = (P) => (c) => each(c, P, (q) => c.strokeText(q.t, q.x, q.y));
/** A set line cut from sheet metal (as raised). */
function raisedSet(g, P, { top, low, side = '#3a0c08', deep = 4, line = null }) {
  if (!P.length) return;
  g.fillStyle = 'rgba(0,0,0,0.28)';
  fillSet(g, P, deep * 1.7, deep * 2);
  g.fillStyle = side;
  for (let k = Math.ceil(deep); k > 0; k--) fillSet(g, P, k * 0.7, k);
  g.fillStyle = lin(g, 0, P.box[1], 0, P.box[3], [top, low]);
  fillSet(g, P);
  if (line) {
    g.strokeStyle = line;
    g.lineJoin = 'round';
    g.lineWidth = Math.max(1, P[0].s * 0.018);
    strokeSet(P)(g);
  }
}
/** Its faces by night: they glow, their rims most (as lit). */
function litSet(e, P, col, k = 0.8, rim = null) {
  if (!P.length) return;
  const s = P[0].s;
  e.save();
  e.globalCompositeOperation = 'lighter';
  e.lineJoin = 'round';
  e.strokeStyle = col;
  for (const [m, a] of [[0.16, 0.07], [0.08, 0.14]]) {
    e.globalAlpha = a;
    e.lineWidth = s * m;
    strokeSet(P)(e);
  }
  e.globalAlpha = k;
  e.fillStyle = col;
  fillSet(e, P);
  if (rim) {
    e.globalAlpha = 0.9;
    e.strokeStyle = rim;
    e.lineWidth = Math.max(1.5, s * 0.03);
    strokeSet(P)(e);
  }
  e.restore();
}
/** Letters too small to bend a tube round: one stroke of light each, pale by day. */
function glowSet(g, e, P, col) {
  if (!P.length) return;
  g.fillStyle = 'rgba(0,0,0,0.4)';
  fillSet(g, P, P[0].s * 0.05, P[0].s * 0.08);
  g.fillStyle = mix(col, '#ffffff', 0.5);
  fillSet(g, P);
  litSet(e, P, col, 0.85);
  e.fillStyle = mix(col, '#ffffff', 0.55);
  e.globalAlpha = 0.75;
  fillSet(e, P);
  e.globalAlpha = 1;
}

/** The lettering, for what else is written on in Yaowarat (the food stalls, bangkokStallSheet.js). */
export const LETTERS = { write, drawable, raised, lit, LATIN, set, fillSet };

const rect = (x, y, w, h, r = 0) => (c) => {
  c.beginPath();
  if (r) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
  c.stroke();
};
const ring = (x, y, r) => (c) => {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.stroke();
};
/** Straight lines through the points; closed if asked. */
const poly = (P, close = true) => (c) => {
  c.beginPath();
  P.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
  if (close) c.closePath();
  c.stroke();
};
const fillPoly = (c, P, f) => {
  c.fillStyle = f;
  c.beginPath();
  P.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
};
/** Small lamps along the path's points. */
function bulbs(g, e, P, r, col = '#ffd98a') {
  for (const [k, [x, y]] of P.entries()) {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath();
    g.arc(x + r * 0.3, y + r * 0.5, r * 1.1, 0, TAU);
    g.fill();
    g.fillStyle = rad(g, x - r * 0.3, y - r * 0.3, r * 1.2, '#fffbe8', '#c9a660');
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    e.save();
    e.globalCompositeOperation = 'lighter';
    e.fillStyle = rad(e, x, y, r * 3.6, col, 'rgba(0,0,0,0)');
    e.globalAlpha = k % 3 ? 0.42 : 0.7;
    e.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
    e.globalAlpha = 1;
    e.fillStyle = k % 3 ? col : '#fff6dc';
    e.beginPath();
    e.arc(x, y, r * 0.8, 0, TAU);
    e.fill();
    e.restore();
  }
}
/** Points round a rectangle, `every` apart. */
function round(x, y, w, h, every) {
  const P = [], n = Math.max(2, Math.round(w / every)), m = Math.max(2, Math.round(h / every));
  for (let k = 0; k < n; k++) P.push([x + (w * k) / n, y]);
  for (let k = 0; k < m; k++) P.push([x + w, y + (h * k) / m]);
  for (let k = 0; k < n; k++) P.push([x + w - (w * k) / n, y + h]);
  for (let k = 0; k < m; k++) P.push([x, y + h - (h * k) / m]);
  return P;
}

// ------------------------------------------------------------------ boards

/** Bare painted sheet steel, seamed and riveted, streaked with rust. */
function steel(g, w, h, r, f = ['#a3adb1', '#828d92']) {
  g.fillStyle = lin(g, 0, 0, w * 0.3, h, f);
  g.fillRect(-3, -3, w + 6, h + 6);
  flecks(g, 0, 0, w, h, r, Math.round((w * h) / 160), 0.12, 0.12);
  runs(g, 0, 0, w, h, r, Math.max(4, Math.round(w / 22)), 0.24, '92,52,28');
  g.strokeStyle = 'rgba(40,46,50,0.7)';
  g.lineWidth = 3;
  g.strokeRect(3, 3, w - 6, h - 6);
  g.strokeStyle = 'rgba(255,255,255,0.3)';
  g.lineWidth = 1.2;
  g.strokeRect(6, 6, w - 12, h - 12);
}
/** A plain board of one colour, its edge, its weather. */
function board(g, w, h, r, top, low, edge = null) {
  g.fillStyle = lin(g, 0, 0, 0, h, [top, low]);
  g.fillRect(-3, -3, w + 6, h + 6);
  flecks(g, 0, 0, w, h, r, Math.round((w * h) / 240), 0.12, 0.08);
  runs(g, 0, 0, w, h, r, Math.max(3, Math.round(w / 40)), 0.13);
  if (edge) {
    g.strokeStyle = edge;
    g.lineWidth = Math.max(3, h * 0.045);
    g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2);
  }
}
/** Lit from within by a few tubes: the painted face shines, unevenly (paint(c) puts it on both sheets). */
function lightbox(g, e, w, h, r, paint, k = 0.62) {
  paint(g);
  flecks(g, 0, 0, w, h, r, Math.round((w * h) / 260), 0.12, 0.05);
  runs(g, 0, 0, w, h, r, Math.max(2, Math.round(w / 60)), 0.1);
  paint(e);
  e.fillStyle = `rgba(0,0,0,${1 - k})`;
  e.fillRect(-3, -3, w + 6, h + 6);
  const n = Math.max(1, Math.round(w / 90));
  for (let j = 0; j < n; j++) {
    const x = ((j + 0.5) * w) / n, q = w / n;
    e.fillStyle = lin(e, x - q / 2, 0, x + q / 2, 0, ['rgba(0,0,0,0.3)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.3)']);
    e.fillRect(x - q / 2, -3, q, h + 6);
  }
  e.fillStyle = lin(e, 0, 0, 0, h, ['rgba(0,0,0,0.3)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.28)']);
  e.fillRect(-3, -3, w + 6, h + 6);
}

// ------------------------------------------------------------------ the box of one character, ten ways

const BOX = {
  /** Grey steel, a red letter on it, tubes round the letter. */
  steel(g, e, w, h, r, t) {
    steel(g, w, h, r);
    raised(g, t, w / 2, h * 0.52, h * 0.74, HAN_SERIF, 900, w * 0.9, { top: '#c8351f', low: '#8f1c12', side: '#4a0f08', deep: 5 });
    tube(g, e, '#ff2413', 3.4, text(t, w / 2, h * 0.52, h * 0.74, HAN_SERIF, 900, w * 0.9));
    lit(e, t, w / 2, h * 0.52, h * 0.74, HAN_SERIF, 900, w * 0.9, '#6a1208', 0.7);
    tube(g, e, '#ff7a1c', 2.4, rect(10, 10, w - 20, h - 20, 5), { glow: 0.7 });
  },
  /** A white box lit from within: orange and green bands, a red letter in a white disc. */
  bands(g, e, w, h, r, t) {
    lightbox(g, e, w, h, r, (c) => {
      c.fillStyle = '#f4f1e6';
      c.fillRect(-3, -3, w + 6, h + 6);
      c.fillStyle = '#e8641c';
      c.fillRect(-3, 0, w + 6, h * 0.17);
      c.fillStyle = '#14803c';
      c.fillRect(-3, h * 0.21, w * 0.19, h * 0.58);
      c.fillRect(w * 0.81, h * 0.21, w * 0.2 + 4, h * 0.58);
      c.fillStyle = '#c8152c';
      c.fillRect(-3, h * 0.83, w + 6, h * 0.2);
      c.fillStyle = '#fbf9f0';
      c.beginPath();
      c.arc(w / 2, h / 2, h * 0.38, 0, TAU);
      c.fill();
      c.fillStyle = '#c80f22';
      write(c, t, w / 2, h * 0.525, h * 0.62, HAN, 800, w);
    }, 0.6);
    g.strokeStyle = '#8c9296';
    g.lineWidth = 5;
    g.strokeRect(2, 2, w - 4, h - 4);
    tube(g, e, '#ff3a24', 2.6, ring(w / 2, h / 2, h * 0.39), { glow: 0.6 });
  },
  /** Lozenges of tube, three colours one inside another, the letter white in the middle. */
  lozenge(g, e, w, h, r, t, k) {
    board(g, w, h, r, '#1e2748', '#141a33', '#3b4572');
    const m = [w / 2, h / 2];
    const C = [['#ff2f9e', '#22d7ff', '#37ff7a'], ['#22d7ff', '#37ff7a', '#ff2f9e'], ['#ffcf2a', '#ff2f9e', '#22d7ff']][k % 3];
    [[0.47, C[0]], [0.4, C[1]], [0.33, C[2]]].forEach(([q, c]) => tube(g, e, c, 3.2, poly([[m[0], m[1] - h * q], [m[0] + w * q, m[1]], [m[0], m[1] + h * q], [m[0] - w * q, m[1]]])));
    for (const [a, b] of [[0.13, 0.13], [0.87, 0.13], [0.13, 0.87], [0.87, 0.87]]) tube(g, e, C[1], 2.4, ring(w * a, h * b, h * 0.055), { glow: 0.7 });
    raised(g, t, m[0], m[1] + h * 0.015, h * 0.44, HAN, 800, w, { top: '#ffffff', low: '#e8e2d0', side: '#5c1236', deep: 3 });
    lit(e, t, m[0], m[1] + h * 0.015, h * 0.44, HAN, 800, w, '#ffe9f4', 0.95);
  },
  /** A disc with a scalloped rim of bulbs, warm white, a red letter. */
  scallop(g, e, w, h, r, t) {
    for (const c of [g, e]) c.clearRect(-3, -3, w + 6, h + 6);
    const x = w / 2, y = h / 2, n = 14, R = h * 0.485;
    const petal = (c, q) => {
      c.beginPath();
      for (let k = 0; k <= 168; k++) {
        const a = (k / 168) * TAU, d = q * (0.93 + 0.07 * Math.abs(Math.sin((a * n) / 2)));
        c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
      }
      c.closePath();
    };
    petal(g, R);
    g.fillStyle = '#b98a2c';
    g.fill();
    petal(g, R * 0.93);
    g.fillStyle = rad(g, x, y, R, '#fff6dd', '#e9cf8e');
    g.fill();
    petal(e, R);
    e.fillStyle = '#7a5310';
    e.fill();
    petal(e, R * 0.94);
    e.fillStyle = rad(e, x, y, R, '#6b4a1e', '#b9802a');
    e.fill();
    raised(g, t, x, y + h * 0.015, h * 0.55, HAN_SERIF, 900, w, { top: '#cf2418', low: '#96130d', side: '#5b0d08', deep: 4 });
    const P = [];
    for (let k = 0; k < n * 2; k++) P.push([x + Math.cos(((k + 0.5) / (n * 2)) * TAU) * R * 0.885, y + Math.sin(((k + 0.5) / (n * 2)) * TAU) * R * 0.885]);
    bulbs(g, e, P, 3.6, '#ffc45a');
    e.fillStyle = '#3a0503';
    write(e, t, x, y + h * 0.015, h * 0.55, HAN_SERIF, 900, w);
    tube(g, e, '#ff3010', 3.4, text(t, x, y + h * 0.015, h * 0.55, HAN_SERIF, 900, w), { core: 0.5 });
  },
  /** Yellow panel, a dark red letter: floodlit, not a lamp itself. */
  yellow(g, e, w, h, r, t) {
    const paint = (c) => {
      c.fillStyle = lin(c, 0, 0, 0, h, ['#f7cf2e', '#e2a916']);
      c.fillRect(-3, -3, w + 6, h + 6);
      c.fillStyle = '#7c0f12';
      write(c, t, w / 2, h * 0.525, h * 0.72, HAN, 800, w);
      c.strokeStyle = '#7c0f12';
      c.lineWidth = 4;
      c.strokeRect(8, 8, w - 16, h - 16);
    };
    lightbox(g, e, w, h, r, paint, 0.5);
  },
  /** Rings of the rainbow round a white letter. */
  rainbow(g, e, w, h, r, t, k) {
    board(g, w, h, r, '#f3f1ec', '#dcd9d2', '#9aa0a4');
    ['#ff2a2a', '#ff9a1c', '#ffe33a', '#33ff66', '#2ab8ff', '#9a4bff'].forEach((c, j) => tube(g, e, c, 2.8, ring(w / 2, h / 2, h * (0.475 - j * 0.026)), { glow: 0.75 }));
    raised(g, t, w / 2, h * 0.515, h * 0.5, HAN, 800, w, { top: '#e0271c', low: '#a8140e', side: '#5b0d08', deep: 4 });
    tube(g, e, '#ff3a1e', 3.2, text(t, w / 2, h * 0.515, h * 0.5, HAN, 800, w));
  },
  /** Black, green tube. */
  green(g, e, w, h, r, t) {
    board(g, w, h, r, '#16231d', '#0c1511', '#2c4a3c');
    tube(g, e, '#19ff8c', 4.2, text(t, w / 2, h * 0.52, h * 0.68, HAN, 500, w));
    tube(g, e, '#ff2f6e', 2.6, rect(11, 11, w - 22, h - 22, 16), { glow: 0.8 });
  },
  /** Lacquered wood, a carved gilt letter; a spot on it. */
  gilt(g, e, w, h, r, t) {
    board(g, w, h, r, '#4a1712', '#2c0c0a', '#a87f33');
    g.strokeStyle = 'rgba(255,220,150,0.12)';
    for (let k = 0; k < 16; k++) {
      g.lineWidth = 1 + r();
      g.beginPath();
      const y = r() * h;
      g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + r() * 8, w * 0.7, y - r() * 8, w, y);
      g.stroke();
    }
    raised(g, t, w / 2, h * 0.52, h * 0.7, HAN_SERIF, 900, w, { top: '#ffe08a', low: '#b77a22', side: '#5a3410', deep: 4 });
    e.fillStyle = rad(e, w / 2, h * 0.1, h * 1.1, '#5a2412', '#160604');
    e.fillRect(-3, -3, w + 6, h + 6);
    lit(e, t, w / 2, h * 0.52, h * 0.7, HAN_SERIF, 900, w, '#ffbe54', 0.72);
  },
  /** White, lit from within, a green letter in a square of tube. */
  clinic(g, e, w, h, r, t) {
    lightbox(g, e, w, h, r, (c) => {
      c.fillStyle = '#f3f4ee';
      c.fillRect(-3, -3, w + 6, h + 6);
      c.fillStyle = '#0c7a43';
      write(c, t, w / 2, h * 0.525, h * 0.72, HAN, 800, w);
    }, 0.55);
    tube(g, e, '#25ff7a', 2.8, rect(9, 9, w - 18, h - 18, 6), { glow: 0.7 });
  },
  /** Red, lit from within, a yellow letter. */
  red(g, e, w, h, r, t) {
    lightbox(g, e, w, h, r, (c) => {
      c.fillStyle = lin(c, 0, 0, 0, h, ['#dd2119', '#b4110f']);
      c.fillRect(-3, -3, w + 6, h + 6);
      c.fillStyle = '#ffd83a';
      write(c, t, w / 2, h * 0.525, h * 0.72, HAN, 800, w);
    }, 0.72);
    g.strokeStyle = '#e9b93a';
    g.lineWidth = 5;
    g.strokeRect(5, 5, w - 10, h - 10);
    tube(g, e, '#ffc62e', 2.6, rect(8, 8, w - 16, h - 16, 4), { glow: 0.7 });
  },
};

// ------------------------------------------------------------------ the emblems, in a box of 100

/** Each: draw(line), line(colour, path, how thick) laying one tube. */
const EMBLEM = {
  elephant(L) {
    L('#ffd23a', (c) => {
      c.beginPath();
      c.moveTo(38, 34);
      c.bezierCurveTo(30, 14, 8, 16, 9, 38);
      c.bezierCurveTo(9, 56, 24, 62, 34, 55);
      c.moveTo(62, 34);
      c.bezierCurveTo(70, 14, 92, 16, 91, 38);
      c.bezierCurveTo(91, 56, 76, 62, 66, 55);
      c.stroke();
    });
    L('#ff7ab0', (c) => {
      c.beginPath();
      c.moveTo(38, 34);
      c.bezierCurveTo(40, 18, 60, 18, 62, 34);
      c.bezierCurveTo(68, 46, 64, 56, 58, 60);
      c.bezierCurveTo(57, 72, 62, 86, 72, 82);
      c.moveTo(42, 60);
      c.bezierCurveTo(42, 78, 50, 98, 72, 92);
      c.moveTo(38, 34);
      c.bezierCurveTo(32, 46, 36, 56, 42, 60);
      c.stroke();
    });
    L('#ffffff', (c) => {
      c.beginPath();
      c.arc(43, 41, 2.6, 0, TAU);
      c.moveTo(59.6, 41);
      c.arc(57, 41, 2.6, 0, TAU);
      c.moveTo(38, 60);
      c.quadraticCurveTo(28, 66, 27, 76);
      c.moveTo(62, 60);
      c.quadraticCurveTo(76, 62, 79, 71);
      c.stroke();
    }, 0.9);
  },
  tuktuk(L) {
    L('#2fd8ff', (c) => {
      c.beginPath();
      c.moveTo(14, 38);
      c.quadraticCurveTo(16, 14, 32, 13);
      c.lineTo(68, 13);
      c.quadraticCurveTo(84, 14, 86, 38);
      c.closePath();
      c.moveTo(20, 38);
      c.lineTo(20, 66);
      c.moveTo(80, 38);
      c.lineTo(80, 66);
      c.stroke();
    });
    L('#ffd52e', (c) => {
      c.beginPath();
      c.moveTo(26, 42);
      c.lineTo(74, 42);
      c.lineTo(70, 57);
      c.lineTo(30, 57);
      c.closePath();
      c.moveTo(14, 66);
      c.quadraticCurveTo(50, 58, 86, 66);
      c.lineTo(82, 80);
      c.lineTo(18, 80);
      c.closePath();
      c.stroke();
    });
    L('#ff3a8c', (c) => {
      c.beginPath();
      c.arc(50, 70, 5.4, 0, TAU);
      c.moveTo(30.5, 72);
      c.arc(27, 72, 3.5, 0, TAU);
      c.moveTo(76.5, 72);
      c.arc(73, 72, 3.5, 0, TAU);
      c.moveTo(45, 80);
      c.lineTo(45, 91);
      c.lineTo(55, 91);
      c.lineTo(55, 80);
      c.stroke();
    });
  },
  goldfish(L) {
    L('#ff8a1e', (c) => {
      c.beginPath();
      c.moveTo(60, 48);
      c.bezierCurveTo(50, 26, 22, 24, 12, 46);
      c.bezierCurveTo(20, 70, 48, 72, 60, 52);
      c.stroke();
    });
    L('#ff3b2a', (c) => {
      c.beginPath();
      c.moveTo(58, 49);
      c.bezierCurveTo(70, 26, 90, 14, 94, 22);
      c.bezierCurveTo(92, 34, 84, 42, 76, 47);
      c.bezierCurveTo(92, 54, 96, 72, 86, 82);
      c.bezierCurveTo(74, 76, 64, 62, 58, 53);
      c.moveTo(28, 31);
      c.bezierCurveTo(34, 12, 48, 12, 52, 34);
      c.moveTo(34, 68);
      c.bezierCurveTo(36, 82, 46, 84, 48, 66);
      c.stroke();
    });
    L('#ffe14a', (c) => {
      c.beginPath();
      c.arc(23, 44, 3.4, 0, TAU);
      for (const [x, y] of [[36, 42], [44, 50], [36, 57], [48, 40]]) {
        c.moveTo(x + 4, y - 5);
        c.quadraticCurveTo(x - 3, y, x + 4, y + 5);
      }
      c.stroke();
    }, 0.85);
  },
  moon(L) {
    L('#fff0a8', (c) => {
      c.beginPath();
      c.arc(50, 46, 36, 0.55, 0.55 + TAU * 0.93);
      c.stroke();
    });
    L('#ffffff', (c) => {
      c.beginPath();
      c.ellipse(52, 60, 15, 11, 0, 0, TAU);
      c.moveTo(45, 46);
      c.arc(37, 47, 8, 0, TAU);
      c.moveTo(35, 39);
      c.bezierCurveTo(28, 26, 32, 18, 38, 38);
      c.moveTo(41, 38);
      c.bezierCurveTo(42, 22, 50, 20, 45, 41);
      c.stroke();
    });
    L('#38d2ff', (c) => {
      c.beginPath();
      c.moveTo(8, 86);
      c.bezierCurveTo(14, 74, 26, 76, 28, 84);
      c.bezierCurveTo(34, 74, 48, 76, 50, 86);
      c.bezierCurveTo(56, 74, 72, 74, 74, 85);
      c.bezierCurveTo(80, 78, 90, 80, 92, 88);
      c.stroke();
    });
  },
  coin(L) {
    L('#ffcf30', (c) => {
      c.beginPath();
      c.arc(50, 50, 42, 0, TAU);
      c.moveTo(85, 50);
      c.arc(50, 50, 35, 0, TAU);
      c.stroke();
    });
    L('#ff3a1e', (c) => {
      c.beginPath();
      c.rect(38, 38, 24, 24);
      for (let k = 0; k < 4; k++) {
        const a = (k * TAU) / 4;
        c.moveTo(50 + Math.cos(a) * 20, 50 + Math.sin(a) * 20);
        c.lineTo(50 + Math.cos(a) * 31, 50 + Math.sin(a) * 31);
      }
      c.stroke();
    });
  },
  rainbow(L) {
    ['#ff2a2a', '#ff9a1c', '#ffe33a', '#33ff66', '#2ab8ff', '#9a4bff'].forEach((q, k) => L(q, (c) => {
      c.beginPath();
      c.arc(50, 72, 42 - k * 5.4, Math.PI, TAU);
      c.stroke();
    }, 0.9));
    L('#ffffff', (c) => {
      c.beginPath();
      for (const x of [2, 72]) {
        c.moveTo(x + 2, 86);
        c.bezierCurveTo(x - 4, 76, x + 6, 70, x + 10, 75);
        c.bezierCurveTo(x + 14, 66, x + 26, 72, x + 23, 80);
        c.bezierCurveTo(x + 28, 86, x + 20, 88, x + 2, 86);
      }
      c.stroke();
    });
  },
  lantern(L) {
    L('#ff2a18', (c) => {
      c.beginPath();
      c.ellipse(50, 47, 37, 29, 0, 0, TAU);
      c.moveTo(50, 18);
      c.lineTo(50, 76);
      c.moveTo(50, 18);
      c.bezierCurveTo(26, 28, 26, 66, 50, 76);
      c.moveTo(50, 18);
      c.bezierCurveTo(74, 28, 74, 66, 50, 76);
      c.stroke();
    });
    L('#ffd23a', (c) => {
      c.beginPath();
      c.rect(37, 10, 26, 8);
      c.rect(37, 76, 26, 7);
      c.moveTo(50, 3);
      c.lineTo(50, 10);
      for (const x of [42, 50, 58]) {
        c.moveTo(x, 83);
        c.lineTo(x, 97);
      }
      c.stroke();
    });
  },
  crab(L) {
    L('#ff4a1e', (c) => {
      c.beginPath();
      c.ellipse(50, 58, 27, 18, 0, 0, TAU);
      for (const d of [-1, 1]) {
        for (const [a, b, q] of [[20, 70, 84], [27, 63, 74], [24, 78, 94]]) {
          c.moveTo(50 + d * a, b);
          c.quadraticCurveTo(50 + d * (a + 15), b - 6, 50 + d * (a + 19), q);
        }
        c.moveTo(50 + d * 22, 48);
        c.quadraticCurveTo(50 + d * 38, 44, 50 + d * 35, 30);
        c.moveTo(50 + d * 35, 30);
        c.bezierCurveTo(50 + d * 20, 26, 50 + d * 22, 8, 50 + d * 36, 12);
        c.lineTo(50 + d * 35, 21);
        c.lineTo(50 + d * 44, 14);
        c.bezierCurveTo(50 + d * 52, 24, 50 + d * 44, 32, 50 + d * 35, 30);
      }
      c.stroke();
    });
    L('#ffe9b0', (c) => {
      c.beginPath();
      for (const d of [-1, 1]) {
        c.moveTo(50 + d * 8, 41);
        c.lineTo(50 + d * 9, 33);
        c.moveTo(50 + d * 9 + 3, 30);
        c.arc(50 + d * 9, 30, 3, 0, TAU);
      }
      c.moveTo(41, 62);
      c.quadraticCurveTo(50, 69, 59, 62);
      c.stroke();
    }, 0.85);
  },
  teapot(L) {
    L('#ffb84a', (c) => {
      c.beginPath();
      c.ellipse(47, 58, 27, 22, 0, 0, TAU);
      c.moveTo(72, 50);
      c.bezierCurveTo(84, 48, 82, 34, 93, 32);
      c.moveTo(73, 64);
      c.bezierCurveTo(88, 58, 90, 44, 96, 37);
      c.moveTo(22, 48);
      c.bezierCurveTo(4, 40, 4, 74, 23, 67);
      c.moveTo(33, 38);
      c.quadraticCurveTo(47, 28, 61, 38);
      c.moveTo(51, 28);
      c.arc(47, 28, 4, 0, TAU);
      c.stroke();
    });
    L('#7dffb0', (c) => {
      c.beginPath();
      for (const x of [36, 50]) {
        c.moveTo(x, 20);
        c.bezierCurveTo(x - 7, 14, x + 7, 10, x, 3);
      }
      c.moveTo(36, 60);
      c.bezierCurveTo(42, 46, 56, 48, 60, 58);
      c.bezierCurveTo(52, 66, 44, 68, 36, 60);
      c.stroke();
    });
  },
  bowl(L) {
    L('#ff3322', (c) => {
      c.beginPath();
      c.moveTo(12, 48);
      c.lineTo(88, 48);
      c.bezierCurveTo(86, 74, 70, 86, 62, 88);
      c.lineTo(38, 88);
      c.bezierCurveTo(30, 86, 14, 74, 12, 48);
      c.stroke();
    });
    L('#ffe04a', (c) => {
      c.beginPath();
      for (let k = 0; k < 4; k++) {
        const x = 26 + k * 14;
        c.moveTo(x, 47);
        c.bezierCurveTo(x - 3, 34, x + 11, 34, x + 8, 47);
      }
      c.stroke();
    });
    L('#ffffff', (c) => {
      c.beginPath();
      c.moveTo(56, 42);
      c.lineTo(86, 8);
      c.moveTo(63, 43);
      c.lineTo(94, 13);
      c.moveTo(28, 26);
      c.bezierCurveTo(20, 18, 34, 14, 28, 4);
      c.moveTo(42, 26);
      c.bezierCurveTo(34, 18, 48, 14, 42, 4);
      c.stroke();
    }, 0.85);
  },
};
/** The trades' own marks, a few lines each. */
Object.assign(EMBLEM, {
  nut(L) {
    L('#ffb84a', (c) => {
      c.beginPath();
      c.moveTo(50, 10);
      c.bezierCurveTo(62, 26, 92, 34, 88, 62);
      c.bezierCurveTo(84, 86, 16, 86, 12, 62);
      c.bezierCurveTo(8, 34, 38, 26, 50, 10);
      c.moveTo(14, 64);
      c.bezierCurveTo(30, 54, 70, 54, 86, 64);
      c.moveTo(34, 34);
      c.quadraticCurveTo(24, 42, 24, 52);
      c.stroke();
    });
  },
  leaf(L) {
    L('#5cff9a', (c) => {
      c.beginPath();
      c.moveTo(14, 88);
      c.quadraticCurveTo(34, 60, 66, 34);
      c.moveTo(26, 72);
      c.bezierCurveTo(6, 32, 50, 8, 90, 12);
      c.bezierCurveTo(92, 52, 66, 92, 26, 72);
      c.moveTo(42, 56);
      c.lineTo(42, 36);
      c.moveTo(42, 56);
      c.lineTo(62, 58);
      c.stroke();
    });
  },
  bolt(L) {
    L('#ffd23a', (c) => {
      c.beginPath();
      c.moveTo(60, 6);
      c.lineTo(24, 54);
      c.lineTo(46, 54);
      c.lineTo(38, 94);
      c.lineTo(76, 42);
      c.lineTo(53, 42);
      c.closePath();
      c.stroke();
    });
  },
  spanner(L) {
    L('#ffe9b0', (c) => {
      c.beginPath();
      c.moveTo(62, 12);
      c.bezierCurveTo(48, 18, 46, 32, 52, 42);
      c.lineTo(12, 78);
      c.bezierCurveTo(6, 90, 14, 96, 24, 90);
      c.lineTo(60, 50);
      c.bezierCurveTo(74, 56, 88, 48, 90, 34);
      c.lineTo(78, 42);
      c.lineTo(64, 38);
      c.lineTo(60, 26);
      c.closePath();
      c.stroke();
    });
  },
  gear(L) {
    L('#ffe9b0', (c) => {
      c.beginPath();
      for (let k = 0; k < 8; k++) for (const [d, a] of [[33, -0.24], [44, -0.15], [44, 0.15], [33, 0.24]]) {
        const q = (k / 8) * TAU + a;
        c.lineTo(50 + Math.cos(q) * d, 50 + Math.sin(q) * d);
      }
      c.closePath();
      c.moveTo(65, 50);
      c.arc(50, 50, 15, 0, TAU);
      c.stroke();
    });
  },
  speaker(L) {
    L('#ffd23a', (c) => {
      c.beginPath();
      c.moveTo(12, 38);
      c.lineTo(28, 38);
      c.lineTo(50, 18);
      c.lineTo(50, 82);
      c.lineTo(28, 62);
      c.lineTo(12, 62);
      c.closePath();
      for (const q of [16, 30, 44]) {
        c.moveTo(50 + q * 0.72 + 4, 50 - q * 0.72);
        c.arc(54, 50, q, -0.8, 0.8);
      }
      c.stroke();
    });
  },
});
/** An emblem drawn in one colour, s across, its middle at (x, y); flip: looking the other way. */
function mark(c, name, x, y, s, col, w, flip = false) {
  c.save();
  c.translate(x, y);
  c.scale((flip ? -s : s) / 100, s / 100);
  c.translate(-50, -50);
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = col;
  c.lineWidth = (w * 100) / s;
  EMBLEM[name]((_, path) => path(c));
  c.restore();
}
/** A round shop's mark: a disc of `ink`, a rim of `bg` in it, the emblem in `bg`. */
function medal(c, name, x, y, r, bg, ink, flip) {
  c.fillStyle = ink;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
  c.strokeStyle = bg;
  c.lineWidth = Math.max(1.5, r * 0.06);
  c.beginPath();
  c.arc(x, y, r * 0.88, 0, TAU);
  c.stroke();
  mark(c, name, x, y, r * 1.24, bg, Math.max(1.8, r * 0.085), flip);
}

/** An emblem on its plate (shape 'disc', 'square' or 'flame'), cut out round it. */
function emblem(name, shape, plate, rim) {
  return (g, e, w, h, r) => {
    for (const c of [g, e]) c.clearRect(-3, -3, w + 6, h + 6);
    const x = w / 2, y = h / 2, R = w * 0.485;
    const outline = (c, q) => {
      c.beginPath();
      if (shape === 'disc') c.arc(x, y, R * q, 0, TAU);
      else if (shape === 'square') c.rect(x - R * q, y - R * q, R * 2 * q, R * 2 * q);
      else {
        // (a flame: a point at the top)
        c.moveTo(x, y - R * q);
        c.bezierCurveTo(x + R * 0.5 * q, y - R * 0.6 * q, x + R * q, y - R * 0.2 * q, x + R * 0.86 * q, y + R * 0.45 * q);
        c.bezierCurveTo(x + R * 0.7 * q, y + R * q, x - R * 0.7 * q, y + R * q, x - R * 0.86 * q, y + R * 0.45 * q);
        c.bezierCurveTo(x - R * q, y - R * 0.2 * q, x - R * 0.5 * q, y - R * 0.6 * q, x, y - R * q);
      }
    };
    outline(g, 1);
    g.fillStyle = '#5c6469';
    g.fill();
    outline(g, 0.955);
    g.fillStyle = rad(g, x - R * 0.3, y - R * 0.4, R * 1.9, plate[0], plate[1]);
    g.fill();
    g.save();
    g.clip();
    flecks(g, 0, 0, w, h, r, 120, 0.14, 0.1);
    runs(g, 0, 0, w, h, r, 7, 0.2, '92,52,28');
    g.restore();
    outline(e, 1);
    e.fillStyle = '#050505';
    e.fill();
    tube(g, e, rim, w * 0.02, (c) => {
      outline(c, 0.9);
      c.stroke();
    });
    const s = (shape === 'square' ? 1.5 : 1.22) * R / 100, ox = x - 50 * s, oy = y - 50 * s + (shape === 'flame' ? R * 0.14 : 0);
    EMBLEM[name]((col, path, k = 1) => tube(g, e, col, w * 0.022 * k, (c) => {
      c.save();
      c.translate(ox, oy);
      c.scale(s, s);
      const lw = c.lineWidth;
      c.lineWidth = lw / s;
      path(c);
      c.restore();
    }));
  };
}

// ------------------------------------------------------------------ the names' boards on top

/** The trade's line over the name's, both whole inside [x0, y0, x1, y1]. */
const pair = (c, th, sub, [x0, y0, x1, y1], q = 0.27) => {
  const h = y1 - y0;
  return [set(c, [th], [x0, y0 + h * (q + 0.05), x1, y1], { fill: 0.9 }), set(c, [sub], [x0, y0, x1, y0 + h * q], { weight: 700, fill: 0.4 })];
};
const NAME = {
  /** The grey steel board: the name in tall red letters, the trade small above it. */
  steel: (th, sub) => (g, e, w, h, r) => {
    steel(g, w, h, r);
    const m = 24, [T, S] = pair(g, th, sub, [m, m, w - m, h - m]);
    raisedSet(g, S, { top: '#c8351f', low: '#8f1c12', side: '#4a0f08', deep: 2 });
    litSet(e, S, '#ff4a26', 0.9);
    raisedSet(g, T, { top: '#c8351f', low: '#8f1c12', side: '#4a0f08', deep: 5 });
    litSet(e, T, '#5a1006', 0.7);
    tube(g, e, '#ff2413', 3.6, strokeSet(T));
    tube(g, e, '#ff8a24', 2.6, rect(11, 11, w - 22, h - 22, 6), { glow: 0.7 });
  },
  /** White, its ends cut to points, two green rules, the name in green tube on red. */
  pointed: (th, sub) => (g, e, w, h, r) => {
    for (const c of [g, e]) c.clearRect(-3, -3, w + 6, h + 6);
    const P = (q) => [[h * 0.24 + q, q], [w - h * 0.24 - q, q], [w - q, h * 0.24 + q * 0.4], [w - q, h * 0.76 - q * 0.4], [w - h * 0.24 - q, h - q], [h * 0.24 + q, h - q], [q, h * 0.76 - q * 0.4], [q, h * 0.24 + q * 0.4]];
    fillPoly(g, P(0), '#7a8084');
    fillPoly(g, P(5), '#f3f0e6');
    fillPoly(e, P(0), '#0a0a08');
    fillPoly(e, P(5), '#8f8a78');
    for (const y of [0.1, 0.865]) for (const c of [g, e]) {
      c.fillStyle = '#e8641c';
      c.fillRect(h * 0.26, h * y, w - h * 0.52, h * 0.035);
    }
    const [T, S] = pair(g, th, sub, [w * 0.13, h * 0.18, w * 0.87, h * 0.82]);
    raisedSet(g, S, { top: '#e8641c', low: '#c04a10', side: '#6a2708', deep: 2 });
    e.fillStyle = '#c8380c';
    fillSet(e, S);
    raisedSet(g, T, { top: '#1b8c46', low: '#0c5c2c', side: '#063a1a', deep: 5 });
    e.fillStyle = '#052a12';
    fillSet(e, T);
    tube(g, e, '#22ff70', 3.2, strokeSet(T));
    tube(g, e, '#ff7a1c', 2.6, poly(P(10)), { glow: 0.7 });
  },
  /** An eight-sided board, three colours of tube round it, the name in pink. */
  octagon: (th, sub) => (g, e, w, h, r) => {
    for (const c of [g, e]) c.clearRect(-3, -3, w + 6, h + 6);
    const k = h * 0.3, P = (q) => [[k + q * 0.5, q], [w - k - q * 0.5, q], [w - q, k + q * 0.5], [w - q, h - k - q * 0.5], [w - k - q * 0.5, h - q], [k + q * 0.5, h - q], [q, h - k - q * 0.5], [q, k + q * 0.5]];
    fillPoly(g, P(0), '#4a4f72');
    fillPoly(g, P(4), '#1b2242');
    fillPoly(e, P(0), '#04040a');
    [['#ff2f9e', 8], ['#22d7ff', 16], ['#37ff7a', 24]].forEach(([c, q]) => tube(g, e, c, 3, poly(P(q))));
    const [T, S] = pair(g, th, sub, [w * 0.13, h * 0.19, w * 0.87, h * 0.82]);
    raisedSet(g, S, { top: '#ffffff', low: '#e6dfc8', side: '#3a2348', deep: 2 });
    litSet(e, S, '#fff2c0', 0.95);
    raisedSet(g, T, { top: '#ff86c4', low: '#c93a86', side: '#5c1236', deep: 4 });
    litSet(e, T, '#8a1450', 0.8);
    tube(g, e, '#ff3fa8', 3.2, strokeSet(T));
  },
  /** A red plaque curling at its ends, white name. */
  plaque: (th, sub) => (g, e, w, h, r) => {
    for (const c of [g, e]) c.clearRect(-3, -3, w + 6, h + 6);
    const path = (c, q) => {
      c.beginPath();
      c.moveTo(h * 0.2 + q, h * 0.08 + q);
      c.lineTo(w - h * 0.2 - q, h * 0.08 + q);
      c.bezierCurveTo(w - q, 0 + q, w - q, h * 0.4, w - h * 0.1 - q, h * 0.5);
      c.bezierCurveTo(w - q, h * 0.6, w - q, h - q, w - h * 0.2 - q, h * 0.92 - q);
      c.lineTo(h * 0.2 + q, h * 0.92 - q);
      c.bezierCurveTo(q, h - q, q, h * 0.6, h * 0.1 + q, h * 0.5);
      c.bezierCurveTo(q, h * 0.4, q, q, h * 0.2 + q, h * 0.08 + q);
      c.closePath();
    };
    path(g, 0);
    g.fillStyle = '#d9a83a';
    g.fill();
    path(g, 6);
    g.fillStyle = lin(g, 0, 0, 0, h, ['#d2261b', '#96100d']);
    g.fill();
    path(e, 0);
    e.fillStyle = '#5a0c08';
    e.fill();
    path(e, 7);
    e.fillStyle = lin(e, 0, 0, 0, h, ['#b01a10', '#6a0a06']);
    e.fill();
    const [T, S] = pair(g, th, sub, [w * 0.11, h * 0.2, w * 0.89, h * 0.82]);
    raisedSet(g, S, { top: '#ffe9a8', low: '#e8bb4a', side: '#5a0c08', deep: 2 });
    litSet(e, S, '#ffd46a', 0.95);
    raisedSet(g, T, { top: '#ffffff', low: '#f0e6d0', side: '#5a0c08', deep: 5 });
    litSet(e, T, '#fff4dc', 0.95);
    tube(g, e, '#ffb52e', 3, (c) => {
      path(c, 11);
      c.stroke();
    });
  },
  /** One flat colour with bulbs all round: letters of another. */
  marquee: (th, sub, bg, low, ink, glow) => (g, e, w, h, r) => {
    board(g, w, h, r, bg, low);
    e.fillStyle = mix(low, '#000000', 0.72);
    e.fillRect(-3, -3, w + 6, h + 6);
    const m = 21, [T, S] = pair(g, th, sub, [m, m, w - m, h - m]);
    raisedSet(g, S, { top: ink, low: mix(ink, '#000000', 0.2), side: 'rgba(0,0,0,0.5)', deep: 2 });
    litSet(e, S, glow, 0.95);
    raisedSet(g, T, { top: ink, low: mix(ink, '#000000', 0.25), side: 'rgba(0,0,0,0.55)', deep: 4 });
    litSet(e, T, glow, 0.55, mix(glow, '#ffffff', 0.4));
    bulbs(g, e, round(9, 9, w - 18, h - 18, 17), 3.6);
  },
};

/** The restaurants' tall banner: the whole name down one board. */
const BANNER = {
  yellow: (t) => (g, e, w, h, r) => {
    const n = [...t].length;
    lightbox(g, e, w, h, r, (c) => {
      c.fillStyle = lin(c, 0, 0, 0, h, ['#f8d63c', '#eab31c', '#f3c92c']);
      c.fillRect(-3, -3, w + 6, h + 6);
      c.strokeStyle = '#8c1214';
      c.lineWidth = 5;
      c.strokeRect(9, 9, w - 18, h - 18);
      c.fillStyle = '#8c1214';
      [...t].forEach((q, k) => {
        write(c, q, w / 2, ((k + 0.5) / n) * (h - 40) + 22, w * 0.74, HAN_SERIF, 900, w * 0.8);
      });
    }, 0.6);
    const P = round(5, 5, w - 10, h - 10, 21);
    bulbs(g, e, P, 3, '#ffb04a');
  },
  purple: (t) => (g, e, w, h, r) => {
    const n = [...t].length;
    board(g, w, h, r, '#2c1c4a', '#1b1030', '#6a56a8');
    [['#b63cff', 9], ['#5a5cff', 17]].forEach(([c, q]) => tube(g, e, c, 3.2, rect(q, q, w - q * 2, h - q * 2, 9)));
    [...t].forEach((q, k) => {
      const y = ((k + 0.5) / n) * (h - 60) + 32, px = Math.min(w * 0.62, ((h - 60) / n) * 0.86);
      raised(g, q, w / 2, y, px, HAN, 700, w * 0.7, { top: '#ffffff', low: '#e6dcff', side: '#2a1458', deep: 3 });
      lit(e, q, w / 2, y, px, HAN, 700, w * 0.7, '#f6e6ff', 0.95);
    });
  },
};

/** A dragon in tube, climbing (its head at the top, looking right): 2.2 by 4.6 m, cut out. */
function dragonUp(g, e, w, h) {
  for (const c of [g, e]) c.clearRect(-3, -3, w + 6, h + 6);
  const P = (t) => [w * (0.46 + 0.27 * Math.sin(t * TAU * 1.35 + 0.5) * (1 - t * 0.35)), h * (0.95 - 0.76 * t)];
  const R = (t) => w * (0.045 + 0.075 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)));
  const n = 90;
  // the body: painted tin, dark at the rim
  for (const [q, f] of [[4, '#5a1206'], [0, null]]) for (let k = 0; k <= n; k++) {
    const [x, y] = P(k / n);
    g.fillStyle = f || (k % 8 < 4 ? '#d8321c' : '#e8a22a');
    g.beginPath();
    g.arc(x, y, R(k / n) + q, 0, TAU);
    g.fill();
    if (f) {
      e.fillStyle = '#140302';
      e.beginPath();
      e.arc(x, y, R(k / n) + q, 0, TAU);
      e.fill();
    }
  }
  // the crest and the claws, in tin
  const flame = (x, y, a, l, q, f) => {
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(x + Math.cos(a + 1.5) * q, y + Math.sin(a + 1.5) * q);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.6, y + Math.sin(a) * l * 0.6 - q, x + Math.cos(a - 0.3) * l, y + Math.sin(a - 0.3) * l);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 + q, x + Math.cos(a - 1.5) * q, y + Math.sin(a - 1.5) * q);
    g.fill();
  };
  const crest = [];
  for (let k = 6; k < n - 6; k += 7) {
    const [x, y] = P(k / n), [x2, y2] = P((k + 1) / n), a = Math.atan2(y2 - y, x2 - x) - Math.PI / 2, q = R(k / n);
    flame(x + Math.cos(a) * q * 0.8, y + Math.sin(a) * q * 0.8, a + 0.5, q * 1.6, q * 0.5, '#2f9a4c');
    crest.push([x + Math.cos(a) * q, y + Math.sin(a) * q, x + Math.cos(a + 0.4) * q * 2.1, y + Math.sin(a + 0.4) * q * 2.1]);
  }
  const line = (f) => (c) => {
    c.beginPath();
    for (let k = 0; k <= n; k++) {
      const [x, y] = P(k / n), [x2, y2] = P(Math.min(1, (k + 1) / n)), [x0, y0] = P(Math.max(0, (k - 1) / n));
      const a = Math.atan2(y2 - y0, x2 - x0) + f * (Math.PI / 2), q = R(k / n) * 0.98;
      if (k) c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
      else c.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    c.stroke();
  };
  const W = w * 0.014;
  tube(g, e, '#ffd02e', W, line(1));
  tube(g, e, '#ffd02e', W, line(-1));
  tube(g, e, '#ff3a16', W, (c) => {
    c.beginPath();
    for (let k = 4; k < n - 3; k += 4) {
      const [x, y] = P(k / n), [x2, y2] = P((k + 1) / n), a = Math.atan2(y2 - y, x2 - x), q = R(k / n) * 0.72;
      c.moveTo(x + Math.cos(a + 1.35) * q, y + Math.sin(a + 1.35) * q);
      c.quadraticCurveTo(x + Math.cos(a) * q * 1.4, y + Math.sin(a) * q * 1.4, x + Math.cos(a - 1.35) * q, y + Math.sin(a - 1.35) * q);
    }
    c.stroke();
  }, { glow: 0.8 });
  tube(g, e, '#2aff7a', W, (c) => {
    c.beginPath();
    for (const [a, b, x, y] of crest) {
      c.moveTo(a, b);
      c.lineTo(x, y);
    }
    c.stroke();
  }, { glow: 0.8 });
  // legs
  for (const [t, d] of [[0.24, 1], [0.44, -1], [0.66, 1], [0.8, -1]]) {
    const [x, y] = P(t), q = R(t);
    g.strokeStyle = '#a8240f';
    g.lineWidth = q * 0.9;
    g.lineCap = 'round';
    const leg = (c) => {
      c.beginPath();
      c.moveTo(x + d * q * 0.6, y);
      c.quadraticCurveTo(x + d * q * 2.4, y + q * 0.4, x + d * q * 2.3, y - q * 1.3);
      for (const v of [-0.7, 0, 0.7]) {
        c.moveTo(x + d * q * 2.3, y - q * 1.3);
        c.lineTo(x + d * q * (2.3 + v), y - q * 2.1);
      }
      c.stroke();
    };
    g.beginPath();
    g.moveTo(x + d * q * 0.6, y);
    g.quadraticCurveTo(x + d * q * 2.4, y + q * 0.4, x + d * q * 2.3, y - q * 1.3);
    g.stroke();
    tube(g, e, '#ffd02e', W, leg);
  }
  // the head, in profile: brow, snout, open jaw with its fangs, antlers, a mane like flames, whiskers
  const [hx, hy] = P(1), s = w * 0.152;
  const H = (f) => (c) => {
    c.save();
    c.translate(hx, hy);
    c.scale(s, s);
    const lw = c.lineWidth;
    c.lineWidth = lw / s;
    c.beginPath();
    f(c);
    c.stroke();
    c.restore();
  };
  const top = (c) => {
    c.moveTo(-0.7, 0.15);
    c.bezierCurveTo(-0.78, -0.55, -0.35, -0.98, 0.1, -0.86);
    c.bezierCurveTo(0.35, -0.8, 0.45, -0.6, 0.64, -0.58);
    c.bezierCurveTo(0.9, -0.56, 1.02, -0.88, 1.3, -0.82);
    c.bezierCurveTo(1.64, -0.72, 1.64, -0.34, 1.4, -0.18);
    c.lineTo(1.12, -0.12);
    c.lineTo(1.02, 0.14);
    c.lineTo(0.86, -0.06);
    c.bezierCurveTo(0.6, 0.0, 0.4, 0.0, 0.2, 0.2);
  };
  const jaw = (c) => {
    c.moveTo(0.2, 0.2);
    c.bezierCurveTo(0.5, 0.36, 0.72, 0.36, 0.86, 0.36);
    c.lineTo(0.94, 0.18);
    c.lineTo(1.06, 0.4);
    c.bezierCurveTo(1.26, 0.52, 1.06, 0.74, 0.8, 0.7);
    c.bezierCurveTo(0.4, 0.76, 0, 0.78, -0.34, 0.52);
  };
  const mane = [];
  for (let k = 0; k < 7; k++) {
    const q = -2.35 + k * 0.42, r0 = 0.72, r1 = 1.5 + 0.22 * (k % 2);
    mane.push([Math.cos(-q + Math.PI) * r0 * 0.9 - 0.05, Math.sin(-q + Math.PI) * r0, Math.cos(-q + Math.PI + 0.22) * r1 - 0.05, Math.sin(-q + Math.PI + 0.22) * r1]);
  }
  for (const [c, night] of [[g, false], [e, true]]) {
    c.save();
    c.translate(hx, hy);
    c.scale(s, s);
    for (const [k, [ax, ay, bx, by]] of mane.entries()) {
      const l = Math.hypot(bx - ax, by - ay), px = (-(by - ay) / l) * 0.2, py = ((bx - ax) / l) * 0.2;
      c.fillStyle = night ? '#0c0402' : k % 2 ? '#e8821e' : '#2f9a4c';
      c.beginPath();
      c.moveTo(ax + px, ay + py);
      c.quadraticCurveTo((ax + bx) / 2 + px * 1.6, (ay + by) / 2 + py * 1.6, bx, by);
      c.quadraticCurveTo((ax + bx) / 2 - px * 0.6, (ay + by) / 2 - py * 0.6, ax - px, ay - py);
      c.fill();
    }
    c.fillStyle = night ? '#1a0402' : '#d8321c';
    c.beginPath();
    top(c);
    jaw(c);
    c.closePath();
    c.fill();
    c.restore();
  }
  tube(g, e, '#ff7a1c', W, H((c) => {
    for (const [ax, ay, bx, by] of mane) {
      const l = Math.hypot(bx - ax, by - ay), px = (-(by - ay) / l) * 0.2, py = ((bx - ax) / l) * 0.2;
      c.moveTo(ax + px, ay + py);
      c.quadraticCurveTo((ax + bx) / 2 + px * 1.6, (ay + by) / 2 + py * 1.6, bx, by);
    }
  }), { glow: 0.8 });
  tube(g, e, '#ffd02e', W * 1.1, H(top));
  tube(g, e, '#ffd02e', W * 1.1, H(jaw));
  tube(g, e, '#ffffff', W, H((c) => {
    c.arc(0.4, -0.38, 0.13, 0, TAU);
    c.moveTo(0.08, -0.6);
    c.quadraticCurveTo(0.36, -0.78, 0.62, -0.44);
    c.moveTo(1.34, -0.56);
    c.arc(1.27, -0.56, 0.07, 0, TAU);
  }));
  tube(g, e, '#2aff7a', W, H((c) => {
    for (const d of [0, 0.3]) {
      c.moveTo(-0.2 + d, -0.88);
      c.bezierCurveTo(-0.36 + d, -1.3, -0.72 + d, -1.42, -0.86 + d, -1.86);
      c.moveTo(-0.5 + d, -1.28);
      c.bezierCurveTo(-0.72 + d, -1.24, -0.9 + d, -1.3, -1.12 + d, -1.24);
    }
  }));
  tube(g, e, '#ff3a16', W, H((c) => {
    c.moveTo(1.44, -0.34);
    c.bezierCurveTo(2.0, -0.26, 1.7, 0.42, 2.24, 0.4);
    c.moveTo(1.3, -0.14);
    c.bezierCurveTo(1.62, 0.3, 1.28, 0.86, 1.7, 1.14);
    c.moveTo(0.46, 0.2);
    c.bezierCurveTo(0.8, 0.06, 1.0, 0.24, 1.3, 0.1);
  }));
  // the tail's flame
  const [a, b] = P(0);
  tube(g, e, '#2aff7a', W, (c) => {
    c.beginPath();
    for (const v of [-1, 0, 1]) {
      c.moveTo(a, b);
      c.quadraticCurveTo(a - w * 0.08, b + v * w * 0.05, a - w * (0.2 - Math.abs(v) * 0.05), b + v * w * 0.1 + w * 0.02);
    }
    c.stroke();
  });
}

// ------------------------------------------------------------------ the boards over the shops

const WHITE = '#ffffff';
/**
 * The boards over the shops, 4 m or 8, one of a few ways: every line whole inside its frame, as far
 * from one end as from the other. A wide one has its shop's mark at both ends (icon: an EMBLEM).
 */
const LONG = {
  /** Lacquer red, raised gilt letters, a gilt frame: Chinese left, Thai right (or one of them alone). */
  gilt: (han, th, sub) => (g, e, w, h, r) => {
    board(g, w, h, r, '#b3161a', '#7d0b10', '#d9a83a');
    e.fillStyle = '#26040a';
    e.fillRect(-3, -3, w + 6, h + 6);
    const x0 = h * 0.26, x1 = w - x0, y0 = h * 0.17, y1 = h * 0.83, G = { top: '#ffe38e', low: '#c4852a', side: '#4a1608' };
    const show = (P, deep, k = 0.62, rim = '#ffe7a8') => {
      raisedSet(g, P, { ...G, deep });
      litSet(e, P, '#ffb23e', k, rim);
    };
    const f = scriptOf(th) === 'latin' ? LATIN : THAI;
    if (!han || !drawable(han)) return show(set(g, [[th, { font: f }]], [x0, y0, x1, y1], { fill: 0.9 }), 3);
    // the Thai as tall as it goes in a third of the board; the Chinese in what that leaves, opened out to meet it
    const gap = h * 0.42, T = set(g, [[th, { font: f }]], [0, sub ? h * 0.42 : h * 0.2, (x1 - x0) * 0.42, sub ? h * 0.84 : h * 0.8]);
    const S = sub ? set(g, [sub], [0, h * 0.17, (x1 - x0) * 0.42, h * 0.36], { weight: 700, fill: 0.5 }) : null;
    const right = Math.max(wide(T), S ? wide(S) : 0);
    const H = set(g, [han], [0, y0, x1 - x0 - right - gap, y1], { font: HAN_SERIF, weight: 900, fill: 1 });
    const from = (w - wide(H) - gap - right) / 2, mid = from + wide(H) + gap + right / 2;
    show(moved(H, from - H.box[0]), 4);
    show(moved(T, mid - (T.box[0] + T.box[2]) / 2), 3);
    if (S) show(moved(S, mid - (S.box[0] + S.box[2]) / 2), 2, 0.8, null);
    // (a gilt rule between the two)
    const x = from + wide(H) + gap / 2;
    g.fillStyle = '#d9a83a';
    g.fillRect(x - h * 0.012, h * 0.24, h * 0.024, h * 0.52);
    e.fillStyle = '#5a3410';
    e.fillRect(x - h * 0.012, h * 0.24, h * 0.024, h * 0.52);
  },
  /** A deep colour, the Chinese in raised red with a white edge, Latin letters under it. */
  bold: (han, latin, bg, low, ink = '#d3271c', edge = '#f6f2e6', tubeCol = '#ff3420') => (g, e, w, h, r) => {
    board(g, w, h, r, bg, low, edge);
    e.fillStyle = mix(low, '#000000', 0.8);
    e.fillRect(-3, -3, w + 6, h + 6);
    const m = h * 0.3, H = set(g, [han], [m, h * 0.15, w - m, h * 0.65], { font: HAN_SERIF, weight: 900, fill: 0.9, open: 2.4 });
    raisedSet(g, H, { top: ink, low: mix(ink, '#000000', 0.25), side: '#f1ead8', deep: 3, line: '#f6f2e6' });
    tube(g, e, tubeCol, 2.4, strokeSet(H));
    const P = set(g, [latin], [m, h * 0.71, w - m, h * 0.87], { fill: 0.72, open: 1.6 });
    raisedSet(g, P, { top: WHITE, low: '#e8e2d2', side: 'rgba(0,0,0,0.5)', deep: 1.5 });
    litSet(e, P, '#fff0d0', 0.85);
  },
  /** A box lit from within: a colour, a big name, a small line. */
  glow: (big, small, bg, ink, { font = null, sfont = null, k = 0.66, band = null, rule = null, icon = null } = {}) => (g, e, w, h, r) => {
    const pic = icon && w > h * 5, m = pic ? h * 1.2 : h * 0.24;
    const [a, b, c0, c1] = small ? (rule ? [0.13, 0.63, 0.7, 0.89] : [0.1, 0.64, band ? 0.765 : 0.71, band ? 0.95 : 0.91]) : [0.17, 0.83, 0, 0];
    const B = set(g, [big].flat(), [m, h * a, w - m, h * b], { font, fill: 0.92 });
    const S = small ? set(g, [small].flat(), [m, h * c0, w - m, h * c1], { font: sfont, weight: 700, fill: 0.72, open: 1.4 }) : null;
    lightbox(g, e, w, h, r, (c) => {
      c.fillStyle = bg;
      c.fillRect(-3, -3, w + 6, h + 6);
      if (band) {
        c.fillStyle = band;
        c.fillRect(-3, h * 0.715, w + 6, h * 0.32);
      }
      if (rule) {
        c.fillStyle = rule;
        c.fillRect(-3, 0, w + 6, h * 0.06);
        c.fillRect(-3, h * 0.94, w + 6, h * 0.07);
      }
      c.fillStyle = ink;
      fillSet(c, B);
      if (S) {
        c.fillStyle = band ? bg : ink;
        fillSet(c, S);
      }
      if (pic) for (const q of [0, 1]) medal(c, icon, q ? w - h * 0.62 : h * 0.62, h * 0.5, h * 0.43, bg, ink, q === 1);
    }, k);
    g.strokeStyle = 'rgba(70,74,78,0.9)';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, w - 3, h - 3);
  },
  /** Painted letters on a painted board, a lamp or two over it. */
  paint: (big, small, bg, ink, { font = null, sfont = null, icon = null } = {}) => (g, e, w, h, r) => {
    const pic = icon && w > h * 5, m = pic ? h * 1.2 : h * 0.26;
    const B = set(g, [big].flat(), [m, h * (small ? 0.13 : 0.2), w - m, h * (small ? 0.62 : 0.8)], { font, fill: 0.92 });
    const S = small ? set(g, [small].flat(), [m, h * 0.68, w - m, h * 0.88], { font: sfont, weight: 700, fill: 0.72, open: 1.4 }) : null;
    const letter = (c) => {
      c.fillStyle = ink;
      fillSet(c, B);
      if (S) fillSet(c, S);
      if (pic) for (const q of [0, 1]) medal(c, icon, q ? w - h * 0.62 : h * 0.62, h * 0.5, h * 0.38, bg, ink, q === 1);
      c.strokeStyle = ink;
      c.lineWidth = 2;
      c.strokeRect(5, 5, w - 10, h - 10);
    };
    board(g, w, h, r, bg, mix(bg, '#000000', 0.18));
    letter(g);
    runs(g, 0, 0, w, h, r, 8, 0.24, '60,40,24');
    // (by night the same board in the light of two lamps over it)
    e.fillStyle = bg;
    e.fillRect(-3, -3, w + 6, h + 6);
    letter(e);
    e.fillStyle = 'rgba(0,0,0,0.62)';
    e.fillRect(-3, -3, w + 6, h + 6);
    e.fillStyle = lin(e, 0, 0, 0, h, ['rgba(0,0,0,0)', 'rgba(0,0,0,0.4)']);
    e.fillRect(-3, -3, w + 6, h + 6);
  },
  /** Letters bent from tube, on a dark board. */
  neon: (big, small, c1, c2, { font = null, sfont = null, bg = '#17161c', icon = null } = {}) => (g, e, w, h, r) => {
    board(g, w, h, r, bg, '#0c0b10', '#3a3942');
    const pic = icon && w > h * 5, m = pic ? h * 1.12 : h * 0.3;
    const B = set(g, [big].flat(), [m, h * (small ? 0.2 : 0.25), w - m, h * (small ? 0.615 : 0.75)], { font, weight: 500, fill: 0.92 });
    tube(g, e, c1, h * (small ? 0.032 : 0.036), strokeSet(B));
    if (small) glowSet(g, e, set(g, [small].flat(), [m, h * 0.675, w - m, h * 0.83], { font: sfont, weight: 600, fill: 0.7, open: 1.4 }), c2);
    if (pic) for (const q of [0, 1]) {
      const s = h * 0.6, x = q ? w - h * 0.64 : h * 0.64;
      EMBLEM[icon]((col, path, k = 1) => tube(g, e, col, h * 0.026 * k, (c) => {
        c.save();
        c.translate(x, h * 0.5);
        c.scale(q ? -s / 100 : s / 100, s / 100);
        c.translate(-50, -50);
        const lw = c.lineWidth;
        c.lineWidth = (lw * 100) / s;
        path(c);
        c.restore();
      }));
    }
    tube(g, e, c2, h * 0.026, rect(h * 0.09, h * 0.09, w - h * 0.18, h * 0.82, h * 0.12), { glow: 0.7 });
  },
};

/** A small upright sign standing out from a wall: characters down it, a line of Thai at its foot. */
const BLADE = {
  glow: (han, th, bg, ink) => (g, e, w, h, r) => {
    const T = [...han], n = T.length;
    lightbox(g, e, w, h, r, (c) => {
      c.fillStyle = bg;
      c.fillRect(-3, -3, w + 6, h + 6);
      c.fillStyle = ink;
      T.forEach((t, k) => {
        const s = (h * 0.8) / n;
        write(c, t, w / 2, h * 0.05 + (k + 0.5) * s, Math.min(w * 0.78, s * 0.92), HAN, 800, w);
      });
      c.fillRect(w * 0.08, h * 0.855, w * 0.84, h * 0.115);
      c.fillStyle = bg;
      write(c, th, w / 2, h * 0.914, h * 0.075, THAI, 700, w * 0.78);
    }, 0.62);
    g.strokeStyle = '#6a7074';
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
  },
  tube: (han, th, c1, c2) => (g, e, w, h, r) => {
    const T = [...han], n = T.length;
    board(g, w, h, r, '#1c1a22', '#101015', '#43424c');
    T.forEach((t, k) => {
      const s = (h * 0.8) / n;
      tube(g, e, c1, 3.2, text(t, w / 2, h * 0.05 + (k + 0.5) * s, Math.min(w * 0.7, s * 0.84), HAN, 500, w));
    });
    tube(g, e, c2, 2, text(th, w / 2, h * 0.905, h * 0.07, THAI, 500, w * 0.76), { glow: 0.7 });
    tube(g, e, c2, 2.6, rect(7, 7, w - 14, h - 14, 8), { glow: 0.8 });
  },
};

// ------------------------------------------------------------------ all of them

/** The towers: which box, which board, which emblem. han: one character to a box. */
export const TOWERS = {
  ele: { han: '笑象大金行', th: 'ช้างยิ้ม', sub: 'ห้างขายทอง', box: 'steel', name: 'steel', emblem: ['elephant', 'square', ['#a9b2b6', '#7f898e'], '#ff4a26'], light: '#ff3a1c' },
  drg: { han: '笑龍大金行', th: 'มังกรยิ้ม', sub: 'ห้างขายทอง', box: 'scallop', name: 'plaque', wings: true, light: '#ffb648' },
  tuk: { han: '嘟嘟大金行', th: 'ตุ๊กตุ๊ก', sub: 'ห้างทอง', box: 'lozenge', name: 'octagon', emblem: ['tuktuk', 'flame', ['#22305c', '#141a33'], '#ff2f9e'], light: '#ff4fc0' },
  fish: { han: '金魚大金行', th: 'ปลาทอง', sub: 'ห้างขายทอง', box: 'bands', name: 'pointed', emblem: ['goldfish', 'disc', ['#f7f3e6', '#d9cfae'], '#22ff70'], light: '#ffe2b0' },
  nine: { han: '九福大金行', th: 'เก้ามงคล', sub: 'ห้างทอง', box: 'yellow', name: 'marquee', paint: ['#c5181c', '#8a0c10', '#ffd95a', '#ffbe3a'], emblem: ['coin', 'disc', ['#8a1014', '#560609'], '#ffcf30'], double: true, light: '#ffc83a' },
  rain: { han: '彩虹大金行', th: 'สายรุ้ง', sub: 'ห้างทอง', box: 'rainbow', name: 'marquee', paint: ['#1b3f9c', '#11276a', '#ffffff', '#cfe4ff'], emblem: ['rainbow', 'disc', ['#f6f4ee', '#d9d6ce'], '#2ab8ff'], light: '#8fd0ff' },
  moon: { banner: 'yellow', han: '月光大酒樓', th: 'จันทร์ฉาย', sub: 'ภัตตาคาร', name: 'marquee', paint: ['#b3161a', '#7d0b10', '#ffe07a', '#ffc648'], emblem: ['moon', 'disc', ['#203a78', '#101f48'], '#fff0a8'], light: '#ffcf4a' },
  hotel: { banner: 'purple', han: '金燈籠大酒店', th: 'โคมทอง', sub: 'โรงแรม', name: 'marquee', paint: ['#3a2468', '#22143e', '#ffffff', '#f0dcff'], emblem: ['lantern', 'disc', ['#2c1c4a', '#160d28'], '#b63cff'], light: '#a94bff' },
  sea: { han: '海鮮酒家', th: 'ซีฟู้ด', sub: 'SEAFOOD', box: 'green', name: 'marquee', paint: ['#0f6a48', '#07402b', '#fff3c4', '#ffe08a'], emblem: ['crab', 'disc', ['#143026', '#081712'], '#19ff8c'], light: '#2cff90' },
  tea: { han: '明月茶莊', th: 'ใบชา', sub: 'TEA', box: 'gilt', small: true, name: 'marquee', paint: ['#1d4a34', '#0f2c1f', '#ffe08a', '#ffc65a'], emblem: ['teapot', 'disc', ['#4a1712', '#260a08'], '#ffb84a'], light: '#ffb050' },
  herb: { han: '百草藥行', th: 'ยาจีน', sub: 'ร้อยสมุนไพร', box: 'clinic', small: true, name: 'marquee', paint: ['#f3f4ee', '#d9dcd2', '#0c7a43', '#5cff9a'], light: '#8affb4' },
  noodle: { han: '雲吞麵', th: 'บะหมี่เกี๊ยว', sub: 'NOODLES', box: 'red', small: true, name: 'marquee', paint: ['#f2b81e', '#d08f0c', '#8c1214', '#ff5a24'], emblem: ['bowl', 'disc', ['#fbf3dc', '#e2d2a4'], '#ff3322'], light: '#ff5a30' },
};
const NAME_SIZE = [4.6, 2.05], EMB = 1.75, BOXM = 1.62, SMALL = 1.2;

/** Boards two shops wide (8 by 1.25 m) and one (4 by 0.95 m), by what the shop sells. */
export const BOARDS = { gold2: [], eat2: [], dry2: [], med2: [], gift2: [], hard2: [], gold: [], eat: [], dry: [], med: [], gift: [], store: [], temple: [], hard: [] };
/** Upright (0.95 by 2.5 m) and level (2.6 by 0.85 m) signs on brackets. */
export const BLADES = { up: [], flat: [], old: [] };

function cells(add) {
  for (const k of Object.keys(BOARDS)) BOARDS[k].length = 0;
  for (const k of Object.keys(BLADES)) BLADES[k].length = 0;
  for (const [id, T] of Object.entries(TOWERS)) {
    const q = T.small ? SMALL : BOXM;
    const N = T.small ? [2.6, 1.15] : NAME_SIZE;
    if (T.banner) add(`${id}_ban`, 1.8, [...T.han].length * 1.72, BANNER[T.banner](T.han));
    else [...T.han].forEach((t, k) => add(`${id}_c${k}`, q, q, (g, e, w, h, r) => BOX[T.box](g, e, w, h, r, t, k)));
    add(`${id}_n`, N[0], N[1], NAME[T.name](T.th, T.sub, ...(T.paint || [])));
    if (T.emblem) add(`${id}_e`, T.small ? 1.2 : EMB, T.small ? 1.2 : EMB, emblem(...T.emblem));
  }
  add('dragon', 2.3, 4.7, dragonUp);

  let n = 0;
  const two = (kind, paint) => {
    const id = `b${n++}`;
    BOARDS[kind].push(id);
    add(id, 8, 1.25, paint);
  };
  two('gold2', LONG.gilt('笑象大金行', 'ช้างยิ้ม', 'ห้างขายทอง'));
  two('gold2', LONG.bold('嘟嘟大金行', 'TUK TUK GOLDSMITHS', '#0f7f82', '#0a5a5e'));
  two('gold2', LONG.glow('ห้างทอง ปลาทอง', ['金魚大金行', 'GOLDFISH GOLDSMITHS'], '#f6f2e6', '#12743a', { band: '#c8152c', icon: 'goldfish' }));
  two('gold2', LONG.gilt('笑龍大金行', 'มังกรยิ้ม', 'ห้างขายทอง'));
  two('gold2', LONG.bold('九福大金行', 'NINE BLESSINGS GOLD', '#f0b91c', '#cf930c', '#b3161a', '#8c1214', '#ff3a14'));
  two('gold2', LONG.neon(['สายรุ้ง', '彩虹大金行'], 'RAINBOW GOLD', '#ff3fa8', '#2ad4ff', { bg: '#1b1c3a', icon: 'rainbow' }));
  two('eat2', LONG.glow('ภัตตาคาร จันทร์ฉาย', ['月光大酒樓', 'MOONLIGHT RESTAURANT'], '#f4c42a', '#9c1216', { band: '#9c1216', icon: 'moon' }));
  two('eat2', LONG.neon(['海鮮酒家', 'ซีฟู้ด'], 'CRAB · PRAWN · FISH', '#ff4a2a', '#19ff8c', { icon: 'crab' }));
  two('eat2', LONG.glow(['ติ่มซำ', '港式點心'], 'DIM SUM · STEAMED ALL DAY', '#c2161a', '#fff2cc', { rule: '#f2c02e', icon: 'teapot' }));
  two('dry2', LONG.gilt('明月茶莊', 'ใบชา ชาจีน', null));
  two('dry2', LONG.glow('เกาลัด คั่วทราย', ['糖炒栗子', 'ROASTED CHESTNUTS'], '#5a2a12', '#ffd98a', { k: 0.8, icon: 'nut' }));
  two('med2', LONG.glow('ยาจีน ร้อยสมุนไพร', ['百草中藥行', 'HERBAL MEDICINE'], '#f3f4ee', '#0c7a43', { band: '#0c7a43', icon: 'leaf' }));
  two('gift2', LONG.neon(['ของฝาก', '禮品'], 'GIFTS & SWEETS', '#ffd23a', '#ff4fae', { icon: 'lantern' }));
  two('hard2', LONG.glow('เก้าเก้า การไฟฟ้า', 'สายไฟ · ปลั๊ก · หลอดไฟ', '#f2efe4', '#1c3f96', { band: '#d3271c', icon: 'bolt' }));
  two('hard2', LONG.paint('เครื่องมือช่าง พี่ช้าง', ['五金工具', 'TOOLS'], '#16407a', '#f6e9b8', { icon: 'spanner' }));
  two('hard2', LONG.glow('อะไหล่ยนต์ ลุงชัย', 'แบริ่ง · สายพาน · โซ่', '#f4c42a', '#17171a', { band: '#17171a', icon: 'gear' }));
  two('hard2', LONG.paint(['ลำโพงดัง', '音響'], 'SOUND & SPEAKERS', '#1d1d22', '#f4c42a', { icon: 'speaker' }));

  const one = (kind, paint) => {
    const id = `b${n++}`;
    BOARDS[kind].push(id);
    add(id, 4, 0.95, paint);
  };
  one('gold', LONG.gilt(null, 'ทองคำแท้ 96.5%', null));
  one('gold', LONG.glow('รับซื้อทอง', '收買黃金', '#c2161a', '#ffe07a', { rule: '#f2c02e' }));
  one('gold', LONG.bold('大金行', 'GOLD', '#a8141a', '#7a0c10', '#f2c02e', '#f2c02e', '#ffc02e'));
  one('eat', LONG.glow('บะหมี่เกี๊ยว', '雲吞麵', '#f4c42a', '#b3161a', { band: '#b3161a' }));
  one('eat', LONG.glow('ข้าวต้มปลา', ['魚粥', 'RICE SOUP'], '#f3f1e8', '#1c4f9c', { band: '#1c4f9c' }));
  one('eat', LONG.neon('ก๋วยจั๊บ', '粿汁', '#ff8a1e', '#ffe04a'));
  one('eat', LONG.glow('เป็ดย่าง', ['燒鴨', 'ROAST DUCK'], '#b3161a', '#ffe9b0'));
  one('eat', LONG.neon('รังนก', ['燕窩', 'BIRD NEST'], '#25ff9a', '#ff4fae'));
  one('eat', LONG.glow('ทับทิมกรอบ', ['THAI DESSERTS', '甜品'], '#e8568c', '#ffffff'));
  one('eat', LONG.paint('กาแฟโบราณ ป้าแดง', 'OLD-STYLE COFFEE', '#5a2c18', '#f6dca0'));
  one('eat', LONG.neon('ซีฟู้ด', '海鮮', '#ff3a2a', '#19ff8c'));
  one('dry', LONG.glow('น้ำเต้าหู้', ['豆漿', 'SOY MILK'], '#eef4e2', '#2a7a2e', { band: '#2a7a2e' }));
  one('dry', LONG.gilt('海味', 'ของแห้ง', null));
  one('dry', LONG.paint('ใบชา', '茗茶', '#1d4a34', '#f2cf74'));
  one('med', LONG.glow('ร้านขายยา', ['PHARMACY', '藥房'], '#f3f4ee', '#0c7a43', { band: '#0c7a43' }));
  one('med', LONG.gilt('藥行', 'ยาจีน', null));
  one('gift', LONG.glow('ของฝากเยาวราช', '禮品', '#7a1f86', '#ffe9a8'));
  one('gift', LONG.neon('ผลไม้อบแห้ง', 'DRIED FRUIT', '#ffcf2a', '#ff3f7a'));
  one('store', LONG.glow('มินิมาร์ท 24 ชม.', 'COLD DRINKS · SNACKS', '#f3f3ee', '#d3271c', { rule: '#1b8c46' }));
  one('store', LONG.glow('ร้านสะดวกซื้อ', 'OPEN 24 HOURS', '#1c6fb4', '#ffffff', { rule: '#ffd23a' }));
  one('temple', LONG.gilt('香燭', 'ของไหว้เจ้า', null));
  one('temple', LONG.paint('สังฆภัณฑ์', ['佛具', '香燭'], '#8c1c14', '#ffd95a'));
  one('hard', LONG.paint('น็อตน้อย สกรู น็อต', '螺絲', '#e8e4d6', '#1c3f96'));
  one('hard', LONG.glow('ปั๊มน้ำ ใจดี', 'WATER PUMPS', '#1c6fb4', '#ffffff'));
  one('hard', LONG.paint('ซ่อมมอเตอร์', 'พันมอเตอร์ทุกชนิด', '#c9501c', '#fff3d6'));
  one('hard', LONG.glow('สายไฟ สบายใจ', ['電線', 'CABLES'], '#f4c42a', '#17171a'));
  one('hard', LONG.paint('กล้องตาไว', 'CCTV · CAMERAS', '#22262a', '#8fe0ff'));
  one('hard', LONG.glow('โคมไฟ แสงดี', ['燈飾', 'LAMPS'], '#f3f1e8', '#c8152c', { band: '#1b8c46' }));
  one('hard', LONG.paint('ลูกปืน สายพาน', 'BEARINGS & BELTS', '#1d5a3c', '#f4e7bc'));
  one('hard', LONG.paint('ตัดผมหล่อ', ['BARBER', '理髮'], '#f0ece0', '#b3161a'));

  let m = 0;
  const up = (paint, list = 'up') => {
    const id = `u${m++}`;
    BLADES[list].push(id);
    add(id, 0.95, 2.5, paint);
  };
  up(BLADE.glow('金行', 'ทองคำ', '#c2161a', '#ffd95a'));
  up(BLADE.tube('酒樓', 'ภัตตาคาร', '#ff3420', '#ffd23a'));
  up(BLADE.glow('燕窩', 'รังนก', '#f3f1e8', '#12743a'));
  up(BLADE.tube('點心', 'ติ่มซำ', '#ff4fae', '#2ad4ff'));
  up(BLADE.glow('茶莊', 'ใบชา', '#1d4a34', '#ffd98a'));
  up(BLADE.tube('旅館', 'ห้องพัก', '#2ad4ff', '#b63cff'));
  up(BLADE.glow('中藥', 'ยาจีน', '#f4c42a', '#8c1214'));
  up(BLADE.glow('海鮮', 'ซีฟู้ด', '#1c4f9c', '#ffffff'));
  up(BLADE.glow('五金', 'เครื่องมือ', '#e8e4d6', '#1c3f96'), 'old');
  up(BLADE.glow('印刷', 'โรงพิมพ์', '#f3f1e8', '#8c1214'), 'old');
  up(BLADE.glow('電器', 'ไฟฟ้า', '#f4c42a', '#17171a'), 'old');
  up(BLADE.glow('佛具', 'สังฆภัณฑ์', '#8c1c14', '#ffd95a'), 'old');
  const flat = (paint) => {
    const id = `u${m++}`;
    BLADES.flat.push(id);
    add(id, 2.6, 0.85, paint);
  };
  flat(LONG.glow('KHLONG TRAVEL', 'ทัวร์ · ตั๋ว · เรือ', '#1c3f96', '#ffffff'));
  flat(LONG.neon('นวดแผนไทย', 'THAI MASSAGE', '#2affc0', '#ff4fae'));
  flat(LONG.glow('ติ่มซำ', ['點心', 'DIM SUM'], '#c2161a', '#fff2cc'));
  flat(LONG.neon('CAFE', 'กาแฟ', '#ffb02e', '#ff3a5a'));
  flat(LONG.glow('รังนก', ['燕窩', 'BIRD NEST'], '#12613a', '#ffe9b0'));

  // ---- the names of the buildings that stand alone (bangkokMarks.js asks for them by id)
  add('w_mall', 11, 0.63, LONG.neon(['DOUBLE LUCK PLAZA', '雙喜廣場', 'ดับเบิลลัค พลาซ่า'], null, '#ff3a5a', '#ffd23a', { bg: '#2a1230' }));
  add('w_clock', 8.6, 0.73, LONG.gilt('老街鐘樓', 'CLOCK CORNER', null));
  add('w_grid', 10, 0.45, LONG.glow(['ยิ้มยิ้ม การไฟฟ้า', 'YIM YIM ELECTRIC'], null, '#1c3f96', '#ffffff'));
  add('w_white', 4.6, 0.8, LONG.glow('โรงเรียนดนตรี เสียงใส', 'MUSIC SCHOOL', '#f3f1e8', '#7a1f86'));
  add('w_bank', 9, 0.81, LONG.glow(['ROUND HOUSE STUDIOS', 'อาคารวงกลม'], null, '#16407a', '#ffffff'));
  add('w_royal', 11, 0.62, LONG.neon(['โรงแรม โคมทอง', '金燈籠大酒店', 'GOLDEN LANTERN HOTEL'], null, '#ffc83a', '#b63cff', { bg: '#241536' }));
  add('w_china', 10, 0.63, LONG.neon(['โรงแรม เก้าเมฆ', '九雲大酒店', 'NINE CLOUDS HOTEL'], null, '#ff4a2a', '#ffd23a', { bg: '#2a0f12' }));
  add('w_park', 7, 0.8, LONG.glow(['P', 'ที่จอดรถ', 'PARKING'], null, '#1c6fb4', '#ffffff'));
}
