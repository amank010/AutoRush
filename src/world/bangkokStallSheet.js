import { paintSheet, BRUSH } from './bangkokAtlas.js';
import { THAI, HAN } from './bangkokOrnament.js';
import { LETTERS } from './bangkokSignSheet.js';
import { streetCells } from './bangkokStreetSheet.js';

/**
 * What Yaowarat's food stalls are painted with, one sheet and its light: their boards, menus and
 * cart sides, the food itself (ducks on their hooks, cut fruit on ice, bottles of juice, prawns,
 * skewers over the coals, chestnuts, buns, steamers), awning cloth and its lettered edges, wheels.
 * Drawn after photographs of the street (Wikimedia Commons, looked at only); every stall made up.
 */
let SHEET = null;
export function stallSheet(lite = false) {
  if (SHEET && SHEET.lite === lite) return SHEET;
  return (SHEET = paintSheet(cells, lite, { W: 2048, ppm: 224, light: 0.5 }));
}

const { lin, rad, flecks, runs } = BRUSH;
const { write, LATIN } = LETTERS;
const TAU = Math.PI * 2;
const box = (c, x, y, w, h, f) => {
  c.fillStyle = f;
  c.fillRect(x, y, w, h);
};
const pill = (c, x, y, w, h, r, f) => {
  c.fillStyle = f;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
};
const oval = (c, x, y, a, b, t, f) => {
  c.fillStyle = f;
  c.beginPath();
  c.ellipse(x, y, a, b, t, 0, TAU);
  c.fill();
};
const shade = (h, k) => `rgb(${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * k)))).join(',')})`;
/** Both sheets at once: the colour, and as much of it (a) lit from the stall's own bulbs. */
const glow = (e, x, y, w, h, f) => box(e, x, y, w, h, f);

// ------------------------------------------------------------------ boards

/** A stall's board: its ground, a border, the big name, a line under it, a drawing at one end or both. */
const board = (o) => (g, e, w, h, r) => {
  const [top, low] = o.ground;
  box(g, 0, 0, w, h, lin(g, 0, 0, 0, h, [top, low]));
  // (a light box: its middle brighter than its edges)
  const L = rad(e, w / 2, h / 2, w * 0.62, o.light || shade(top, 0.8), shade(low, 0.42));
  box(e, 0, 0, w, h, L);
  if (o.rays) for (const c of [g, e]) {
    c.save();
    c.globalAlpha = c === g ? 0.35 : 0.2;
    c.fillStyle = o.rays;
    for (let k = 0; k < 28; k += 2) {
      const a = (k / 28) * TAU;
      c.beginPath();
      c.moveTo(w / 2, h / 2);
      c.arc(w / 2, h / 2, w, a, a + TAU / 28);
      c.fill();
    }
    c.restore();
  }
  for (const c of [g, e]) {
    c.strokeStyle = o.edge;
    c.lineWidth = h * 0.05;
    c.globalAlpha = c === g ? 1 : 0.75;
    c.strokeRect(h * 0.045, h * 0.045, w - h * 0.09, h - h * 0.09);
    c.globalAlpha = 1;
  }
  const l = o.pic ? h * 1.02 : h * 0.16, rr = o.pic2 ? h * 1.02 : h * 0.16;
  const cx = (l + w - rr) / 2, mw = w - l - rr;
  for (const c of [g, e]) {
    if (o.pic) o.pic(c, h * 0.55, h * 0.5, h * 0.4, r);
    if (o.pic2) o.pic2(c, w - h * 0.55, h * 0.5, h * 0.4, r);
    c.lineJoin = 'round';
    c.fillStyle = o.ink;
    write(c, o.name, cx, o.sub ? h * 0.37 : h * 0.5, h * (o.sub ? 0.49 : 0.56), o.font || THAI, 800, mw * 0.96);
    if (o.sub) {
      c.fillStyle = o.ink2 || o.ink;
      write(c, o.sub, cx, h * 0.795, h * 0.2, /[\u4e00-\u9fff]/.test(o.sub) ? HAN : /[\u0e00-\u0e7f]/.test(o.sub) ? THAI : LATIN, 700, mw * 0.94);
    }
  }
  runs(g, 0, 0, w, h, r, 10, 0.16);
  flecks(g, 0, 0, w, h, r, 130, 0.2, 0.12);
};

// ---- small drawings, each about (x, y), s big

const bowl = (soup, tops) => (c, x, y, s) => {
  oval(c, x, y + s * 0.08, s * 0.98, s * 0.72, 0, 'rgba(0,0,0,0.3)');
  oval(c, x, y, s * 0.96, s * 0.7, 0, '#f4f1ea');
  oval(c, x, y, s * 0.8, s * 0.56, 0, soup);
  c.lineWidth = s * 0.06;
  for (let k = 0; k < 7; k++) {
    c.strokeStyle = k % 2 ? '#f3dc9a' : '#e2bf6c';
    c.beginPath();
    c.arc(x - s * 0.2 + k * s * 0.07, y + s * 0.06, s * (0.18 + (k % 3) * 0.07), k, k + 3.4);
    c.stroke();
  }
  tops.forEach((t, k) => oval(c, x + Math.cos(k * 2.1) * s * 0.36, y + Math.sin(k * 2.1) * s * 0.24, s * 0.22, s * 0.13, k, t));
};
const chilli = (c, x, y, s) => {
  for (const [a, f] of [[-0.5, '#d9241c'], [0.4, '#e2572a']]) {
    c.strokeStyle = f;
    c.lineCap = 'round';
    c.lineWidth = s * 0.26;
    c.beginPath();
    c.moveTo(x - s * 0.5, y + a * s * 0.6);
    c.quadraticCurveTo(x, y + a * s * 0.2 + s * 0.3, x + s * 0.6, y + a * s * 0.5 - s * 0.3);
    c.stroke();
    c.lineCap = 'butt';
  }
};
function prawn(c, x, y, s, t = 0, f = '#ec6a2e') {
  c.save();
  c.translate(x, y);
  c.rotate(t);
  c.lineCap = 'round';
  c.strokeStyle = shade(f, 0.6);
  c.lineWidth = s * 0.05;
  for (const q of [0.2, 0.5]) {
    c.beginPath();
    c.moveTo(s * 0.5, -s * 0.3);
    c.quadraticCurveTo(s * 1.1, -s * (0.8 + q), s * 1.3, s * q);
    c.stroke();
  }
  for (let k = 0; k < 6; k++) {
    const a = -0.7 + k * 0.62, R = s * 0.52;
    oval(c, Math.cos(a) * R - s * 0.05, Math.sin(a) * R * 0.9, s * (0.36 - k * 0.035), s * (0.25 - k * 0.018), a + Math.PI / 2, k % 2 ? f : shade(f, 1.22));
  }
  oval(c, -s * 0.56, s * 0.34, s * 0.26, s * 0.1, 1, shade(f, 0.8));
  oval(c, s * 0.42, -s * 0.36, s * 0.05, s * 0.05, 0, '#150a06');
  c.restore();
}
function crab(c, x, y, s, f = '#d9441f') {
  c.strokeStyle = shade(f, 0.8);
  c.lineWidth = s * 0.13;
  c.lineCap = 'round';
  for (const m of [-1, 1]) for (let k = 0; k < 4; k++) {
    c.beginPath();
    c.moveTo(x + m * s * 0.4, y + s * (k * 0.16 - 0.1));
    c.quadraticCurveTo(x + m * s * 0.8, y + s * (k * 0.2 - 0.4), x + m * s * 0.95, y + s * (k * 0.22 + 0.05));
    c.stroke();
  }
  for (const m of [-1, 1]) oval(c, x + m * s * 0.66, y - s * 0.52, s * 0.28, s * 0.2, m * 0.6, shade(f, 1.12));
  oval(c, x, y, s * 0.62, s * 0.44, 0, f);
  oval(c, x - s * 0.14, y - s * 0.13, s * 0.3, s * 0.13, -0.2, 'rgba(255,214,170,0.45)');
}
function mango(c, x, y, s, t = 0, f = '#f7bd1f') {
  oval(c, x + s * 0.06, y + s * 0.1, s, s * 0.6, t, 'rgba(50,26,0,0.35)');
  oval(c, x, y, s, s * 0.6, t, f);
  oval(c, x - s * 0.18, y - s * 0.18, s * 0.55, s * 0.22, t, 'rgba(255,246,190,0.6)');
}
function pomegranate(c, x, y, s) {
  oval(c, x, y, s * 0.9, s * 0.86, 0, '#b3182b');
  oval(c, x + s * 0.1, y + s * 0.06, s * 0.62, s * 0.58, 0, '#f0c9a0');
  for (let k = 0; k < 22; k++) {
    const a = k * 2.4, R = s * 0.52 * Math.sqrt(k / 22);
    oval(c, x + s * 0.1 + Math.cos(a) * R, y + s * 0.06 + Math.sin(a) * R, s * 0.085, s * 0.07, a, k % 3 ? '#c8102e' : '#ef3a50');
  }
}
function orange(c, x, y, s) {
  oval(c, x, y, s * 0.86, s * 0.86, 0, '#f08a12');
  oval(c, x, y, s * 0.74, s * 0.74, 0, '#ffd27a');
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TAU;
    c.fillStyle = '#ff9f1c';
    c.beginPath();
    c.moveTo(x + Math.cos(a) * s * 0.08, y + Math.sin(a) * s * 0.08);
    c.arc(x, y, s * 0.66, a + 0.05, a + TAU / 9 - 0.05);
    c.fill();
  }
}
function nut(c, x, y, s, t) {
  oval(c, x + s * 0.12, y + s * 0.16, s, s * 0.84, t, 'rgba(0,0,0,0.4)');
  oval(c, x, y, s, s * 0.84, t, '#6a2f14');
  oval(c, x - s * 0.2, y - s * 0.22, s * 0.52, s * 0.3, t, 'rgba(236,160,96,0.65)');
  oval(c, x + s * 0.28, y + s * 0.34, s * 0.5, s * 0.24, t, '#b98a5c');
}
function bun(c, x, y, a, b) {
  oval(c, x + a * 0.06, y + b * 0.16, a, b, 0, 'rgba(40,18,0,0.35)');
  oval(c, x, y, a, b, 0, '#d98f3a');
  oval(c, x, y - b * 0.16, a * 0.82, b * 0.62, 0, '#efb35a');
  oval(c, x - a * 0.2, y - b * 0.34, a * 0.4, b * 0.2, 0, 'rgba(255,240,196,0.75)');
}
const flame = (c, x, y, s) => {
  for (const [k, f] of [[1, '#ff7a18'], [0.66, '#ffb52e'], [0.34, '#fff0a8']]) {
    c.fillStyle = f;
    c.beginPath();
    c.moveTo(x, y + s * 0.9);
    c.bezierCurveTo(x - s * 1.1 * k, y + s * 0.7, x - s * 0.5 * k, y - s * 0.1, x - s * 0.08, y + s * (0.9 - 1.9 * k));
    c.bezierCurveTo(x + s * 0.1 * k, y - s * 0.1 * k, x + s * 1.1 * k, y + s * 0.5, x, y + s * 0.9);
    c.fill();
  }
};
const steamer = (c, x, y, s) => {
  oval(c, x, y, s * 0.96, s * 0.8, 0, '#8a5a26');
  oval(c, x, y, s * 0.84, s * 0.68, 0, '#d9b071');
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU + 0.4;
    oval(c, x + Math.cos(a) * s * 0.46, y + Math.sin(a) * s * 0.36, s * 0.25, s * 0.2, 0, k % 2 ? '#f6ead0' : '#f2cf62');
    oval(c, x + Math.cos(a) * s * 0.46, y + Math.sin(a) * s * 0.36, s * 0.08, s * 0.06, 0, '#e07a2a');
  }
};
const durian = (c, x, y, s) => {
  c.fillStyle = '#7e8a2e';
  c.beginPath();
  for (let k = 0; k < 44; k++) {
    const a = (k / 44) * TAU, R = s * (k % 2 ? 0.78 : 0.98);
    c.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R * 0.86);
  }
  c.fill();
  for (let k = 0; k < 40; k++) {
    const a = k * 2.4, R = s * 0.72 * Math.sqrt(k / 40);
    oval(c, x + Math.cos(a) * R, y + Math.sin(a) * R * 0.86, s * 0.07, s * 0.05, a, k % 2 ? '#b3b552' : '#565f1a');
  }
  oval(c, x + s * 0.12, y + s * 0.05, s * 0.3, s * 0.5, 0.3, '#f6da6a');
  oval(c, x + s * 0.06, y - s * 0.02, s * 0.13, s * 0.38, 0.3, '#fff2ac');
};
const toastPic = (c, x, y, s) => {
  for (const [q, t, f] of [[-0.22, -0.16, '#6f9a3a'], [0.26, 0.1, '#c98a2a']]) {
    c.save();
    c.translate(x + q * s, y + q * s * 0.3);
    c.rotate(t);
    pill(c, -s * 0.58, -s * 0.62, s * 1.16, s * 1.24, s * 0.2, '#a8622a');
    pill(c, -s * 0.48, -s * 0.52, s * 0.96, s * 1.04, s * 0.14, '#f3dba4');
    pill(c, -s * 0.36, -s * 0.38, s * 0.7, s * 0.72, s * 0.2, f);
    oval(c, -s * 0.12, -s * 0.16, s * 0.2, s * 0.08, -0.4, 'rgba(255,255,255,0.5)');
    c.restore();
  }
};
const duckPic = (c, x, y, s) => hangDuck(c, x, y - s * 0.95, s * 1.9);
const cupPic = (c, x, y, s) => {
  c.fillStyle = '#f7f4ee';
  c.beginPath();
  c.moveTo(x - s * 0.8, y - s * 0.4);
  c.lineTo(x + s * 0.8, y - s * 0.4);
  c.lineTo(x + s * 0.5, y + s * 0.75);
  c.lineTo(x - s * 0.5, y + s * 0.75);
  c.fill();
  ['#f2a6b8', '#8ecf9a', '#f7df6e', '#c89ad8', '#f0f0ea'].forEach((f, k) => oval(c, x - s * 0.5 + k * s * 0.25, y - s * (0.46 + (k % 2) * 0.12), s * 0.24, s * 0.22, 0, f));
};

/** A roast duck on its hook, from the hook at (x, y) down, h long. */
function hangDuck(c, x, y, h, k = 1) {
  c.strokeStyle = '#b9bec2';
  c.lineWidth = h * 0.02;
  c.beginPath();
  c.moveTo(x, y - h * 0.02);
  c.lineTo(x, y + h * 0.1);
  c.stroke();
  const skin = (a, b) => {
    const l = c.createLinearGradient(x - h * 0.2, 0, x + h * 0.2, 0);
    l.addColorStop(0, shade(a, 0.55 * k));
    l.addColorStop(0.4, shade(b, k));
    l.addColorStop(0.62, shade(a, k));
    l.addColorStop(1, shade(a, 0.42 * k));
    return l;
  };
  // the neck, the body's drop, the wing
  c.fillStyle = skin('#8a3210', '#c96a26');
  c.beginPath();
  c.moveTo(x - h * 0.035, y + h * 0.06);
  c.bezierCurveTo(x - h * 0.03, y + h * 0.24, x - h * 0.17, y + h * 0.36, x - h * 0.185, y + h * 0.64);
  c.bezierCurveTo(x - h * 0.19, y + h * 0.88, x - h * 0.08, y + h * 0.98, x, y + h);
  c.bezierCurveTo(x + h * 0.08, y + h * 0.98, x + h * 0.19, y + h * 0.88, x + h * 0.185, y + h * 0.64);
  c.bezierCurveTo(x + h * 0.17, y + h * 0.36, x + h * 0.03, y + h * 0.24, x + h * 0.035, y + h * 0.06);
  c.fill();
  oval(c, x - h * 0.17, y + h * 0.5, h * 0.04, h * 0.14, 0.24, shade('#7a2a0c', k));
  oval(c, x + h * 0.17, y + h * 0.5, h * 0.04, h * 0.14, -0.24, shade('#642208', k));
  oval(c, x - h * 0.06, y + h * 0.56, h * 0.035, h * 0.17, 0.1, `rgba(255,214,150,${0.5 * k})`);
  oval(c, x + h * 0.02, y + h * 0.8, h * 0.07, h * 0.04, 0, `rgba(255,190,110,${0.3 * k})`);
}

// ------------------------------------------------------------------ menus and cart sides

const DISH = [
  bowl('#b5651d', ['#a8341c', '#6a9a3a', '#e8c26a']), bowl('#e8d9a8', ['#c9503a', '#7db04a']), bowl('#8a2a12', ['#f2e6c8', '#5e8a34']),
  (c, x, y, s) => prawn(c, x, y, s * 0.8), (c, x, y, s) => crab(c, x, y, s * 0.86), (c, x, y, s) => steamer(c, x, y, s * 0.9),
  (c, x, y, s) => {
    for (let k = 0; k < 5; k++) mango(c, x - s * 0.4 + k * s * 0.2, y + (k % 2) * s * 0.2 - s * 0.1, s * 0.34, 0.5);
  },
  (c, x, y, s) => {
    oval(c, x, y, s * 0.95, s * 0.7, 0, '#f2efe6');
    for (let k = 0; k < 9; k++) oval(c, x + Math.cos(k * 2.4) * s * 0.4, y + Math.sin(k * 2.4) * s * 0.28, s * 0.3, s * 0.09, k * 1.3, k % 3 ? '#d9822e' : '#e9b04a');
    oval(c, x + s * 0.3, y - s * 0.2, s * 0.16, s * 0.1, 0, '#5a9a3a');
  },
];
/** A menu: photographs of the dishes in a grid, their names and prices. */
const menu = (o) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, o.ground);
  box(e, 0, 0, w, h, shade(o.ground, 0.36));
  const head = h * 0.16;
  for (const c of [g, e]) {
    box(c, 0, 0, w, head, c === g ? o.head : shade(o.head, 0.7));
    c.fillStyle = o.ink;
    write(c, o.title, w / 2, head / 2, head * 0.66, THAI, 800, w * 0.92);
  }
  const cols = o.cols || 2, rows = o.rows || 3, cw = w / cols, ch = (h - head) / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = i * cw, y = head + j * ch, n = o.dishes[(j * cols + i) % o.dishes.length];
    for (const c of [g, e]) {
      c.save();
      if (c === e) c.globalAlpha = 0.6;
      pill(c, x + cw * 0.05, y + ch * 0.05, cw * 0.9, ch * 0.64, cw * 0.05, o.plate);
      c.beginPath();
      c.rect(x + cw * 0.05, y + ch * 0.05, cw * 0.9, ch * 0.64);
      c.clip();
      DISH[n](c, x + cw / 2, y + ch * 0.37, Math.min(cw * 0.42, ch * 0.34), r);
      c.restore();
      c.fillStyle = o.text;
      write(c, o.names[(j * cols + i) % o.names.length], x + cw * 0.36, y + ch * 0.83, ch * 0.2, THAI, 700, cw * 0.58);
      c.fillStyle = o.price;
      write(c, String(o.prices[(j * cols + i) % o.prices.length]), x + cw * 0.82, y + ch * 0.83, ch * 0.24, LATIN, 800, cw * 0.28);
    }
  }
  flecks(g, 0, 0, w, h, r, 90, 0.18, 0.1);
};

/** A cart's painted side: a frame, its name, flowers at the corners, knocks and rust along the foot. */
const side = (o) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, lin(g, 0, 0, 0, h, [shade(o.col, 1.1), o.col, shade(o.col, 0.76)]));
  box(e, 0, 0, w, h, '#000');
  g.strokeStyle = o.line;
  g.lineWidth = h * 0.022;
  g.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14);
  g.lineWidth = h * 0.009;
  g.strokeRect(h * 0.115, h * 0.115, w - h * 0.23, h - h * 0.23);
  for (const [x, y] of [[0.12, 0.2], [0.88, 0.2], [0.12, 0.8], [0.88, 0.8]]) for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    oval(g, x * w + Math.cos(a) * h * 0.05, y * h + Math.sin(a) * h * 0.05, h * 0.04, h * 0.024, a, o.line);
  }
  if (o.pic) o.pic(g, w * 0.24, h * 0.5, h * 0.24, r);
  if (o.pic2) o.pic2(g, w * 0.76, h * 0.5, h * 0.24, r);
  g.fillStyle = o.ink;
  write(g, o.name, w * 0.5, h * (o.sub ? 0.4 : 0.5), h * 0.3, THAI, 800, w * (o.pic ? 0.36 : 0.62));
  if (o.sub) write(g, o.sub, w * 0.5, h * 0.7, h * 0.17, /[\u4e00-\u9fff]/.test(o.sub) ? HAN : THAI, 700, w * (o.pic ? 0.36 : 0.6));
  // (scraped along the bottom, rust under it)
  for (let k = 0; k < 26; k++) {
    const x = r() * w, y = h * (0.72 + r() * r() * 0.28), q = h * (0.02 + r() * 0.1), f = r() < 0.5 ? '196,190,180' : '88,44,26';
    g.fillStyle = `rgba(${f},${0.14 + r() * 0.3})`;
    g.fillRect(x, y, q * (0.6 + r() * 2), 1 + r() * 3.4);
  }
  runs(g, 0, 0, w, h, r, 14, 0.3, '40,22,12');
  flecks(g, 0, 0, w, h, r, 260, 0.3, 0.16);
};
/** Stainless steel: brushed, rivets along its seams. */
const steelSide = (door) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, lin(g, 0, 0, w, h * 0.4, ['#a9b0b3', '#d6dadb', '#9aa1a5', '#c6cbcd', '#8f969a']));
  box(e, 0, 0, w, h, '#000');
  for (let k = 0; k < h; k += 1.6) box(g, 0, k, w, 0.7, `rgba(${r() < 0.5 ? '255,255,255' : '30,36,40'},${0.03 + r() * 0.07})`);
  g.strokeStyle = 'rgba(30,36,40,0.5)';
  g.lineWidth = 2;
  for (const u of door ? [0.02, 0.35, 0.67, 0.98] : [0.02, 0.98]) {
    g.beginPath();
    g.moveTo(u * w, 0);
    g.lineTo(u * w, h);
    g.stroke();
    for (let v = 0.08; v < 1; v += 0.17) oval(g, u * w + 5, v * h, 2, 2, 0, 'rgba(50,56,60,0.8)');
  }
  if (door) for (const u of [0.3, 0.62]) pill(g, u * w, h * 0.42, 5, h * 0.16, 2, '#5c6468');
  runs(g, 0, 0, w, h, r, 16, 0.3, '58,40,24');
  flecks(g, 0, 0, w, h, r, 220, 0.3, 0.2);
};

// ------------------------------------------------------------------ the food

/** A steel tray under it all, ice on it if asked. */
function tray(g, e, w, h, r, ice = false, k = 0.34) {
  box(g, 0, 0, w, h, lin(g, 0, 0, w, h, ['#9aa2a6', '#c9cfd1', '#8d959a']));
  if (ice) {
    for (let n = 0; n < (w * h) / 70; n++) {
      const s = 3 + r() * 9;
      pill(g, r() * w, r() * h, s, s * 0.8, 2, `rgba(${r() < 0.6 ? '236,246,250' : '168,192,204'},${0.35 + r() * 0.5})`);
    }
  }
  box(e, 0, 0, w, h, `rgb(${Math.round(255 * k)},${Math.round(236 * k)},${Math.round(200 * k)})`);
}
/** The same drawing in the light's sheet, at k. */
const both = (g, e, k, fn) => {
  fn(g);
  e.save();
  e.globalAlpha = k;
  fn(e);
  e.restore();
};

const FRUIT = [
  // cut fruit in clear bags: [flesh, its light, seeds]
  ['#e8412f', '#ff8a70', '#1a0c08'], ['#f6b41c', '#ffe07a', null], ['#f2d33a', '#fff4a0', '#b98a1a'], ['#d6ecc0', '#f6ffe8', null], ['#ee7a26', '#ffb46a', null], ['#f2f0ec', '#ffffff', '#1c1a1c'], ['#cf2f6a', '#f07aa4', '#1c0c14'], ['#9ccf4a', '#d8f09a', null],
];
const cutFruit = (g, e, w, h, r) => {
  tray(g, e, w, h, r, true, 0.3);
  const cols = 8, rows = 3, cw = w / cols, ch = h / rows;
  const S = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) S.push([i, j, FRUIT[(i + (j >> 1) * 3) % FRUIT.length], Math.floor(r() * 1e6)]);
  both(g, e, 0.62, (c) => {
    for (const [i, j, [f, hi, seed], q] of S) {
      const x = (i + 0.5) * cw, y = (j + 0.5) * ch;
      pill(c, x - cw * 0.43, y - ch * 0.42, cw * 0.86, ch * 0.84, cw * 0.14, 'rgba(255,255,255,0.4)');
      for (let k = 0; k < 7; k++) {
        const a = ((q >> k) % 7) * 0.9 + k, px = x + (((k % 3) - 1) * cw) / 4.4, py = y + ((Math.floor(k / 3) - 1) * ch) / 4;
        c.save();
        c.translate(px, py);
        c.rotate(a);
        pill(c, -cw * 0.15, -ch * 0.11, cw * 0.3, ch * 0.22, cw * 0.04, f);
        pill(c, -cw * 0.13, -ch * 0.1, cw * 0.22, ch * 0.07, cw * 0.03, hi);
        if (seed) for (let z = 0; z < 3; z++) oval(c, -cw * 0.08 + z * cw * 0.08, ch * 0.03, cw * 0.012, cw * 0.018, 0, seed);
        c.restore();
      }
      // the bag's shine and its knot
      c.strokeStyle = 'rgba(255,255,255,0.75)';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(x - cw * 0.3, y - ch * 0.3);
      c.quadraticCurveTo(x - cw * 0.38, y, x - cw * 0.28, y + ch * 0.3);
      c.stroke();
    }
  });
};
/** Whole fruit piled in rows, seen from the front. */
const heap = (kind) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, '#2a1c12');
  box(e, 0, 0, w, h, '#000');
  const P = [];
  const s = kind === 'durian' ? h * 0.3 : kind === 'mango' ? h * 0.13 : h * 0.12;
  const rows = Math.ceil(h / (s * 1.35)) + 1;
  for (let j = 0; j < rows; j++) for (let x = (j % 2) * s; x < w + s; x += s * 1.75) P.push([x + (r() - 0.5) * s * 0.3, s * 0.7 + j * s * 1.32, r()]);
  both(g, e, 0.5, (c) => {
    for (const [x, y, q] of P) {
      if (kind === 'mango') mango(c, x, y, s, -0.3 + q * 0.6, q < 0.7 ? '#f6b81c' : '#e6a214');
      else if (kind === 'durian') durian(c, x, y, s);
      else if (kind === 'pomegranate') (q < 0.24 ? pomegranate(c, x, y, s) : (oval(c, x, y, s * 0.92, s * 0.9, 0, q < 0.6 ? '#a51a2a' : '#8a1424'), oval(c, x - s * 0.3, y - s * 0.3, s * 0.3, s * 0.18, -0.6, 'rgba(255,170,150,0.6)'), oval(c, x + s * 0.1, y - s * 0.76, s * 0.2, s * 0.12, 0, '#6a1a18')));
      else (oval(c, x, y, s * 0.92, s * 0.9, 0, q < 0.6 ? '#f08a1c' : '#e87a10'), oval(c, x - s * 0.3, y - s * 0.32, s * 0.28, s * 0.18, -0.6, 'rgba(255,240,200,0.65)'));
    }
  });
};
/** Bottles in a row, cut out: juice, each with its cap and its shine. */
const bottles = (list) => (g, e, w, h, r) => {
  const n = Math.round(w / (h * 0.36)), q = w / n;
  box(e, 0, 0, w, h, '#000');
  const N = Array.from({ length: n }, (_, k) => list[(k >> 1) % list.length]);
  void r;
  both(g, e, 0.7, (c) => {
    N.forEach((f, k) => {
      const x = (k + 0.5) * q, a = q * 0.44;
      c.fillStyle = lin(c, x - a, 0, x + a, 0, [shade(f, 0.62), shade(f, 1.25), f, shade(f, 0.55)]);
      c.beginPath();
      c.moveTo(x - a, h);
      c.lineTo(x - a, h * 0.42);
      c.quadraticCurveTo(x - a, h * 0.28, x - a * 0.42, h * 0.18);
      c.lineTo(x + a * 0.42, h * 0.18);
      c.quadraticCurveTo(x + a, h * 0.28, x + a, h * 0.42);
      c.lineTo(x + a, h);
      c.fill();
      box(c, x - a * 0.46, h * 0.05, a * 0.92, h * 0.13, k % 3 ? '#f6f4f0' : '#2f9a46');
      box(c, x - a * 0.72, h * 0.36, a * 0.2, h * 0.52, 'rgba(255,255,255,0.45)');
      pill(c, x - a * 0.8, h * 0.52, a * 1.6, h * 0.24, 3, 'rgba(255,250,236,0.85)');
      oval(c, x, h * 0.64, a * 0.4, h * 0.08, 0, f);
    });
  });
};
const seafood = (g, e, w, h, r) => {
  tray(g, e, w, h, r, true, 0.3);
  const P = Array.from({ length: 46 }, (_, k) => [r(), r(), r() * TAU, k]);
  both(g, e, 0.6, (c) => {
    for (let k = 0; k < 26; k++) prawn(c, ((k % 13) + 0.5) * (w * 0.52) / 13 + w * 0.01, h * (0.22 + (k > 12 ? 0.27 : 0)), h * 0.12, 0.4, k % 4 ? '#e2662c' : '#cf4a20');
    for (let k = 0; k < 9; k++) {
      // squid: a pale mantle, its fins, its arms
      const x = w * (0.04 + k * 0.056), y = h * 0.78;
      oval(c, x, y, h * 0.055, h * 0.17, 0, '#e9d6cf');
      oval(c, x - h * 0.015, y, h * 0.018, h * 0.13, 0, '#fff8f4');
      oval(c, x, y - h * 0.13, h * 0.09, h * 0.04, 0, '#cfa79c');
      for (let m = -2; m < 3; m++) box(c, x + m * h * 0.02 - 1, y + h * 0.15, 2, h * 0.07, '#b98a80');
    }
    for (let k = 0; k < 6; k++) crab(c, w * (0.61 + (k % 3) * 0.14), h * (0.27 + (k > 2 ? 0.34 : 0)), h * 0.14, k % 2 ? '#c93a1a' : '#e0561f');
    for (const [a, b, t, k] of P.slice(0, 18)) {
      const x = w * (0.56 + a * 0.42), y = h * (0.8 + b * 0.14);
      oval(c, x, y, h * 0.06, h * 0.045, t, k % 2 ? '#7a6f66' : '#3a4038');
      oval(c, x - 1, y - 2, h * 0.035, h * 0.02, t, '#e8dccb');
    }
  });
};
/** A charcoal grill from above: red coals, the bars, skewers across it. */
const grill = (kind) => (g, e, w, h, r) => {
  box(g, 0, 0, w, h, '#1c1512');
  box(e, 0, 0, w, h, '#0a0300');
  for (let k = 0; k < 150; k++) {
    const x = r() * w, y = h * (0.08 + r() * 0.84), s = h * (0.03 + r() * 0.05), hot = r();
    oval(g, x, y, s * 1.3, s, r() * 3, hot > 0.5 ? '#b8401a' : '#4a3d36');
    if (hot > 0.35) oval(e, x, y, s * 1.4, s * 1.1, 0, hot > 0.75 ? '#ffb040' : '#e2430e');
  }
  for (let x = 0; x < w; x += h * 0.09) {
    box(g, x, 0, 2.6, h, '#6c6a66');
    box(e, x, 0, 2.6, h, '#1a0a04');
  }
  const n = Math.round(w / (h * 0.2));
  both(g, e, 0.42, (c) => {
    for (let k = 0; k < n; k++) {
      const x = (k + 0.5) * (w / n);
      if (kind === 'prawn') prawn(c, x, h * (0.3 + (k % 2) * 0.36), h * 0.16, 0.5 + (k % 3) * 0.3);
      else {
        box(c, x - 1.6, h * 0.02, 3.2, h * 0.96, '#c9a06a');
        for (let m = 0; m < 4; m++) {
          pill(c, x - h * 0.062, h * (0.12 + m * 0.155), h * 0.124, h * 0.135, h * 0.03, m % 2 ? '#8a3f18' : '#a4521f');
          pill(c, x - h * 0.045, h * (0.135 + m * 0.155), h * 0.05, h * 0.04, h * 0.02, '#e2a258');
        }
      }
    }
  });
};
const chestnuts = (g, e, w, h, r) => {
  box(g, 0, 0, w, h, '#17120e');
  box(e, 0, 0, w, h, '#000');
  flecks(g, 0, 0, w, h, r, 1600, 0.7, 0.3);
  const s = h * 0.052, P = [];
  for (let k = 0; k < 330; k++) P.push([r() * w, r() * h, r() * 6]);
  both(g, e, 0.4, (c) => P.forEach(([x, y, t]) => nut(c, x, y, s, t)));
};
const buns = (g, e, w, h, r) => {
  tray(g, e, w, h, r, false, 0.36);
  both(g, e, 0.55, (c) => {
    const n = 9, m = 4;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * (w / n), y = (j + 0.5) * (h / m);
      pill(c, x - w * 0.048, y - h * 0.105, w * 0.096, h * 0.21, 3, '#fbf7ec');
      bun(c, x, y, w * 0.04, h * 0.085);
      oval(c, x, y - h * 0.02, w * 0.02, h * 0.03, 0, ['#6a9a34', '#c4281e', '#4a1c10', '#f2dc6a'][(i + j) % 4]);
    }
  });
};
const dough = (g, e, w, h, r) => {
  tray(g, e, w, h, r, false, 0.36);
  const P = Array.from({ length: 64 }, () => [r() * w, r() * h, (r() - 0.5) * 0.9, r()]);
  both(g, e, 0.55, (c) => {
    for (const [x, y, t, q] of P) {
      const a = h * 0.17, b = h * 0.05;
      oval(c, x + 2, y + b * 0.8, a, b, t, 'rgba(50,20,0,0.4)');
      oval(c, x, y - b * 0.3, a, b, t, q < 0.5 ? '#d08a2e' : '#dd9c3c');
      oval(c, x, y + b * 0.5, a, b, t, q < 0.5 ? '#c47a22' : '#d28e30');
      oval(c, x - a * 0.2, y - b * 0.7, a * 0.6, b * 0.3, t, 'rgba(255,236,176,0.7)');
    }
  });
};
const sweets = (g, e, w, h, r) => {
  tray(g, e, w, h, r, true, 0.3);
  const F = ['#5fae5a', '#f2a0b4', '#f7e27a', '#7a3a24', '#f6f3ea', '#e2553a', '#b48ad0', '#e8b04a', '#3a2a22', '#f08a3a'];
  both(g, e, 0.62, (c) => {
    const n = 7, m = 3;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * (w / n), y = (j + 0.5) * (h / m), s = Math.min(w / n, h / m) * 0.45, f = F[(i * 3 + j * 5) % F.length];
      oval(c, x, y + s * 0.1, s * 1.04, s * 0.98, 0, 'rgba(0,0,0,0.32)');
      oval(c, x, y, s, s * 0.94, 0, '#cfd5d8');
      oval(c, x, y, s * 0.84, s * 0.78, 0, f);
      for (let k = 0; k < 10; k++) oval(c, x + Math.cos(k * 2.4) * s * 0.5 * Math.sqrt(k / 10), y + Math.sin(k * 2.4) * s * 0.46 * Math.sqrt(k / 10), s * 0.13, s * 0.1, k, k % 2 ? shade(f, 1.3) : shade(f, 0.8));
    }
  });
};
const dimsum = (g, e, w, h, r) => {
  tray(g, e, w, h, r, false, 0.34);
  both(g, e, 0.55, (c) => {
    for (let j = 0; j < 2; j++) for (let i = 0; i < 6; i++) steamer(c, (i + 0.5) * (w / 6), (j + 0.5) * (h / 2), h * 0.235);
  });
};
/** What is on a noodle stall's counter: tubs of noodles, greens, bowls stacked, the sauces. */
const counter = (g, e, w, h, r) => {
  tray(g, e, w, h, r, false, 0.34);
  both(g, e, 0.5, (c) => {
    const T = [['#f0d488', '#d9b45a'], ['#f4f0e2', '#d8d2c0'], ['#6aa83e', '#3f7a28'], ['#e4ecd8', '#b9cfa0'], ['#c9552e', '#92341a'], ['#f3e3c0', '#d9bb84']];
    T.forEach(([a, b], k) => {
      const x = w * (0.02 + k * 0.115), q = w * 0.105;
      pill(c, x, h * 0.06, q, h * 0.5, 4, '#7c8488');
      pill(c, x + 3, h * 0.08, q - 6, h * 0.46, 4, b);
      for (let m = 0; m < 26; m++) {
        c.strokeStyle = m % 2 ? a : b;
        c.lineWidth = 2.4;
        c.beginPath();
        c.arc(x + q * (0.2 + ((m * 0.37) % 0.6)), h * (0.16 + ((m * 0.23) % 0.3)), q * 0.16, m, m + 3);
        c.stroke();
      }
    });
    for (let k = 0; k < 7; k++) {
      const x = w * (0.05 + k * 0.1), y = h * 0.8;
      oval(c, x, y, w * 0.045, h * 0.14, 0, '#c4cacd');
      oval(c, x, y, w * 0.036, h * 0.11, 0, k % 2 ? '#f6f3ea' : '#dfe6ea');
      oval(c, x, y, w * 0.022, h * 0.06, 0, '#b9c2c6');
    }
    for (let k = 0; k < 8; k++) {
      const x = w * (0.76 + (k % 4) * 0.062), y = h * (0.24 + (k > 3 ? 0.42 : 0));
      oval(c, x, y, w * 0.026, h * 0.15, 0, '#e9e6de');
      oval(c, x, y, w * 0.021, h * 0.12, 0, ['#8a1c10', '#c9701e', '#2a1810', '#e8c85a', '#b3261a', '#f1efe6', '#5a8a30', '#d9b25a'][k]);
    }
  });
};
/** Jars of bird's nest, tins and red boxes on their shelf. */
const nests = (g, e, w, h, r) => {
  box(g, 0, 0, w, h, lin(g, 0, 0, 0, h, ['#7a1614', '#4a0c0c']));
  box(e, 0, 0, w, h, '#1c0504');
  void r;
  both(g, e, 0.62, (c) => {
    for (let j = 0; j < 2; j++) {
      const y = h * (0.08 + j * 0.48), q = h * 0.4, n = Math.round(w / (q * 0.52));
      box(c, 0, y + q, w, h * 0.03, '#e2b04a');
      for (let k = 0; k < n; k++) {
        const x = (k + 0.5) * (w / n), a = (w / n) * 0.42;
        if ((k + j) % 5 === 4) {
          box(c, x - a, y + q * 0.2, a * 2, q * 0.8, '#c8201c');
          box(c, x - a * 0.7, y + q * 0.42, a * 1.4, q * 0.3, '#f4d37a');
          continue;
        }
        pill(c, x - a, y + q * 0.24, a * 2, q * 0.76, 5, '#f0e2b8');
        pill(c, x - a * 0.86, y + q * 0.5, a * 1.72, q * 0.32, 2, '#c4231c');
        box(c, x - a * 0.86, y + q * 0.1, a * 1.72, q * 0.14, '#d9a93a');
        box(c, x - a * 0.74, y + q * 0.28, a * 0.24, q * 0.66, 'rgba(255,255,255,0.65)');
      }
    }
  });
};

// ------------------------------------------------------------------ cloth, edges, wheels

/** Awning cloth from above and below (it lets the bulbs' light through, most of all near them). */
const cloth = (a, b = null, n = 6) => (g, e, w, h, r) => {
  for (let k = 0; k < (b ? n : 1); k++) {
    const x = (k * w) / (b ? n : 1), q = w / (b ? n : 1), f = b && k % 2 ? b : a;
    box(g, x, 0, q + 1, h, f);
    box(e, x, 0, q + 1, h, lin(e, 0, 0, 0, h, [shade(f, 0.12), shade(f, 0.42), shade(f, 0.2)]));
  }
  for (let k = 0; k < 9; k++) {
    const y = r() * h;
    box(g, 0, y, w, 2 + r() * 8, `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.04 + r() * 0.08})`);
  }
  runs(g, 0, 0, w, h, r, 12, 0.24);
  flecks(g, 0, 0, w, h, r, 200, 0.24, 0.16);
};
/** An awning's hanging edge, cut in scallops: a name over and over, or plain. */
const edge = (f, line, name, ink) => (g, e, w, h, r) => {
  const n = Math.round(w / (h * 0.72)), q = w / n;
  box(e, 0, 0, w, h, '#000');
  for (const c of [g, e]) {
    c.fillStyle = c === g ? f : shade(f, 0.34);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(w, 0);
    c.lineTo(w, h * 0.72);
    for (let k = n; k > 0; k--) c.quadraticCurveTo((k - 0.5) * q, h * 1.22, (k - 1) * q, h * 0.72);
    c.fill();
    c.strokeStyle = c === g ? line : shade(line, 0.4);
    c.lineWidth = h * 0.05;
    c.beginPath();
    c.moveTo(w, h * 0.68);
    for (let k = n; k > 0; k--) c.quadraticCurveTo((k - 0.5) * q, h * 1.14, (k - 1) * q, h * 0.68);
    c.stroke();
    if (name) {
      c.globalAlpha = c === g ? 1 : 0.6;
      c.fillStyle = ink;
      for (let k = 0; k < 2; k++) write(c, name, w * (0.25 + k * 0.5), h * 0.4, h * 0.5, THAI, 800, w * 0.42);
      c.globalAlpha = 1;
    }
  }
  // (the g sheet's cut-out keeps the scallops' shape)
  void r;
};
const wheel = (g, e, w) => {
  const c = w / 2;
  box(e, 0, 0, w, w, '#000');
  g.strokeStyle = '#1d1c1b';
  g.lineWidth = w * 0.075;
  g.beginPath();
  g.arc(c, c, w * 0.455, 0, TAU);
  g.stroke();
  g.strokeStyle = '#b9bfc2';
  g.lineWidth = w * 0.03;
  g.beginPath();
  g.arc(c, c, w * 0.405, 0, TAU);
  g.stroke();
  g.lineWidth = w * 0.013;
  g.strokeStyle = '#8f979b';
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU, b = a + (k % 2 ? 0.7 : -0.7);
    g.beginPath();
    g.moveTo(c + Math.cos(b) * w * 0.05, c + Math.sin(b) * w * 0.05);
    g.lineTo(c + Math.cos(a) * w * 0.4, c + Math.sin(a) * w * 0.4);
    g.stroke();
  }
  oval(g, c, c, w * 0.06, w * 0.06, 0, '#6a7276');
};
/** Ducks, red pork and crisp belly hung in a row (cut out). */
const ducks = (g, e, w, h, r) => {
  box(e, 0, 0, w, h, '#000');
  const n = 9;
  both(g, e, 0.62, (c) => {
    box(c, 0, h * 0.02, w, h * 0.035, '#c9ced1');
    for (let k = 0; k < n; k++) {
      const x = (k + 0.5) * (w / n);
      if (k % 4 === 3) {
        for (const o of [-0.26, 0, 0.26]) {
          const f = o ? '#b3261a' : '#c8401e';
          c.fillStyle = lin(c, x + (o - 0.12) * (w / n), 0, x + (o + 0.12) * (w / n), 0, [shade(f, 0.6), shade(f, 1.3), shade(f, 0.5)]);
          c.beginPath();
          c.roundRect(x + (o - 0.11) * (w / n), h * (0.1 + Math.abs(o) * 0.1), (w / n) * 0.22, h * 0.6, 6);
          c.fill();
        }
      } else hangDuck(c, x, h * 0.05, h * (0.84 + (k % 3) * 0.05), 1);
    }
  });
  void r;
};
const lottery = (g, e, w, h) => {
  // a lottery seller's open case: the tickets in rows under clear sheets
  box(g, 0, 0, w, h, '#6a4526');
  box(e, 0, 0, w, h, '#100a04');
  both(g, e, 0.4, (c) => {
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
      const x = w * (0.03 + i * 0.19), y = h * (0.04 + j * 0.19);
      box(c, x, y, w * 0.18, h * 0.165, ['#f0c9d6', '#cfe4c4', '#f3e3a8', '#c8dcee'][(i * 2 + j) % 4]);
      box(c, x + w * 0.01, y + h * 0.02, w * 0.05, h * 0.12, ['#b3405a', '#3f8a4a', '#c98a1c', '#2f6aa8'][(i + j) % 4]);
      c.fillStyle = '#2a2320';
      write(c, String(((i * 7919 + j * 104729 + 381) * 37) % 900000 + 100000), x + w * 0.115, y + h * 0.05, h * 0.05, LATIN, 700, w * 0.1);
    }
  });
};

function cells(add) {
  const W = 1.7, H = 0.42;
  const R = ['#d3201c', '#8f0f10'], Y = ['#ffd23a', '#f0a315'], K = ['#241512', '#0f0706'], G = ['#1f8a45', '#0d5a2a'], B = ['#1f64ac', '#0f3a70'], P = ['#f07fa6', '#c94a78'], O = ['#f58220', '#d2560d'];
  const gold = '#ffd76a', white = '#fff8ea', red = '#c4161c';
  const add2 = (id, o) => add(id, W, H, board(o));
  add2('s_nest', { ground: R, edge: gold, ink: gold, name: 'รังนกแท้', sub: '正宗燕窩', pic: (c, x, y, s) => bowl('#f4e8c4', ['#fffbe8', '#f2dfa8'])(c, x, y, s) });
  add2('s_duck', { ground: Y, edge: red, ink: red, ink2: '#5a1408', name: 'เป็ดย่าง หมูแดง', sub: '燒鴨 叉燒飯', pic: duckPic, pic2: duckPic, light: '#ffd76a' });
  add2('s_noodle', { ground: R, edge: '#ffffff', ink: white, ink2: gold, name: 'บะหมี่เกี๊ยว', sub: '雲吞麵', pic: bowl('#c9822e', ['#b3341c', '#6fa03c', '#f0dca0']) });
  add2('s_kuay', { ground: B, edge: '#ffffff', ink: white, ink2: gold, name: 'ก๋วยเตี๋ยวเป็ด', sub: 'DUCK NOODLE SOUP', pic: bowl('#8a4a1c', ['#7a2c12', '#6fa03c', '#e8d6a0']) });
  add2('s_fruit', { ground: G, edge: white, ink: white, ink2: '#ffe56a', name: 'ผลไม้สด', sub: 'FRESH FRUIT', pic: orange, pic2: (c, x, y, s) => mango(c, x, y, s * 0.9, -0.5) });
  add2('s_juice', { ground: ['#b3142e', '#6f0a1c'], edge: '#ffb0b8', ink: white, ink2: '#ffd9a0', name: 'น้ำทับทิมคั้นสด', sub: 'POMEGRANATE JUICE', pic: pomegranate, pic2: pomegranate });
  add2('s_orange', { ground: O, edge: white, ink: white, ink2: '#fff0a0', name: 'น้ำส้มคั้น', sub: 'ORANGE JUICE', pic: orange, pic2: orange });
  add2('s_grill', { ground: K, edge: '#ff8a2a', ink: '#ffcf4a', ink2: white, name: 'กุ้งเผา ปูเผา', sub: 'GRILLED SEAFOOD', pic: flame, pic2: (c, x, y, s) => prawn(c, x, y, s * 0.85) });
  add2('s_pork', { ground: ['#f7e7c0', '#e7c67a'], edge: '#7a2c12', ink: '#8a1c10', ink2: '#5a3018', name: 'หมูปิ้ง 10 บาท', sub: 'ข้าวเหนียว', pic: chilli, light: '#f0d490' });
  add2('s_chest', { ground: R, edge: gold, ink: gold, ink2: white, name: 'เกาลัดคั่ว', sub: '糖炒栗子', rays: '#ff7a3a', pic: (c, x, y, s) => [[-0.4, 0.3], [0.4, 0.3], [0, -0.3]].forEach(([a, b], k) => nut(c, x + a * s, y + b * s, s * 0.46, k)) });
  add2('s_toast', { ground: Y, edge: '#8a3c10', ink: '#7a1e10', ink2: '#7a1e10', name: 'ขนมปังปิ้ง', sub: 'สังขยา · นมเนย · ช็อกโกแลต', pic: toastPic, light: '#ffdf7a' });
  add2('s_dough', { ground: ['#f4f0e4', '#dcd2b8'], edge: '#1f64ac', ink: '#174a8a', ink2: red, name: 'ปาท่องโก๋', sub: '油條 น้ำเต้าหู้', pic: (c, x, y, s) => [-0.3, 0, 0.3].forEach((q) => oval(c, x + q * s, y + q * s * 0.4, s * 0.8, s * 0.17, -0.5, '#dd9c3c')), light: '#f0e6c8' });
  add2('s_sweet', { ground: P, edge: white, ink: white, ink2: '#fff0b0', name: 'ขนมหวานเย็น', sub: 'THAI DESSERTS', pic: cupPic, pic2: cupPic });
  add2('s_mango', { ground: ['#ffe27a', '#f7b92e'], edge: '#2f8a3a', ink: '#1f6a2a', ink2: '#8a3c10', name: 'ข้าวเหนียวมะม่วง', sub: 'MANGO STICKY RICE', pic: (c, x, y, s) => mango(c, x, y, s * 0.95, -0.5), light: '#ffe08a' });
  add2('s_durian', { ground: G, edge: '#f7e06a', ink: '#ffe56a', ink2: white, name: 'ทุเรียนหมอนทอง', sub: 'DURIAN', pic: durian, pic2: durian });
  add2('s_dim', { ground: ['#f8f2e2', '#e8d8b4'], edge: red, ink: red, ink2: '#5a1408', name: 'ขนมจีบ ซาลาเปา', sub: '燒賣 包子', pic: steamer, pic2: steamer, light: '#f6e6c0' });
  add2('s_mussel', { ground: O, edge: '#ffe08a', ink: white, ink2: '#fff0a0', name: 'หอยทอด ผัดไทย', sub: 'PAD THAI · FRIED MUSSELS', pic: DISH[7] });
  const M = { ground: '#fbf5e6', plate: '#ffffff', text: '#3a1a10', price: '#c4161c' };
  add('m_a', 0.62, 0.92, menu({ ...M, head: '#c4161c', ink: '#ffe08a', title: 'เมนูอร่อย', dishes: [0, 1, 7, 2, 3, 5], names: ['บะหมี่', 'เกี๊ยวน้ำ', 'ผัดไทย', 'เย็นตาโฟ', 'กุ้งเผา', 'ขนมจีบ'], prices: [50, 60, 70, 50, 180, 40] }));
  add('m_b', 0.62, 0.92, menu({ ...M, ground: '#241512', plate: '#3a221a', text: '#ffe9c0', price: '#ffd23a', head: '#e2661c', ink: '#ffffff', title: 'ซีฟู้ด', dishes: [3, 4, 3, 7, 4, 1], names: ['กุ้งเผา', 'ปูเผา', 'กุ้งทอด', 'หอยทอด', 'ปูผัด', 'ต้มยำ'], prices: [200, 350, 180, 100, 420, 150] }));
  add('m_c', 0.62, 0.92, menu({ ...M, ground: '#fff2b8', head: '#1f8a45', ink: '#ffffff', title: 'ผลไม้ · ขนม', dishes: [6, 5, 6, 1, 6, 7], names: ['มะม่วง', 'ขนมจีบ', 'ข้าวเหนียว', 'บัวลอย', 'น้ำปั่น', 'ไข่ปลา'], prices: [60, 40, 100, 45, 50, 40] }));
  add('p_red', 1.7, 0.66, side({ col: '#c21f1c', line: '#ffd23a', ink: '#ffe9a8', name: 'อร่อย', sub: 'เจ้าเก่า', pic: bowl('#b5651d', ['#a8341c', '#6a9a3a']), pic2: bowl('#e8d9a8', ['#c9503a', '#7db04a']) }));
  add('p_blue', 1.7, 0.66, side({ col: '#1f5f9e', line: '#f6f2e6', ink: '#ffffff', name: 'สะอาด อร่อย', sub: '美味' }));
  add('p_yellow', 1.7, 0.66, side({ col: '#e8a81c', line: '#a8261a', ink: '#a01c14', name: 'หวาน เย็น', sub: 'ชื่นใจ' }));
  add('p_green', 1.7, 0.66, side({ col: '#1f7a48', line: '#f2e2a0', ink: '#fff2b8', name: 'สดทุกวัน', sub: '新鮮' }));
  add('p_steel', 1.7, 0.66, steelSide(true));
  add('p_plain', 0.8, 0.66, steelSide(false));
  add('f_cut', 1.6, 0.66, cutFruit);
  add('f_sea', 1.6, 0.66, seafood);
  add('f_skewer', 1.3, 0.42, grill('pork'));
  add('f_prawn', 1.3, 0.42, grill('prawn'));
  add('f_nuts', 0.95, 0.95, chestnuts);
  add('f_buns', 1.6, 0.62, buns);
  add('f_dough', 1.2, 0.56, dough);
  add('f_sweet', 1.6, 0.66, sweets);
  add('f_dim', 1.6, 0.6, dimsum);
  add('f_counter', 1.6, 0.6, counter);
  add('f_nest', 1.6, 0.6, nests);
  add('h_mango', 1.5, 0.5, heap('mango'));
  add('h_durian', 1.5, 0.6, heap('durian'));
  add('h_pom', 1.5, 0.5, heap('pomegranate'));
  add('h_orange', 1.5, 0.5, heap('orange'));
  add('b_red', 1.5, 0.26, bottles(['#c8142e', '#c8142e', '#f08a12']));
  add('b_mix', 1.5, 0.26, bottles(['#f08a12', '#7a1c4a', '#4f9a3a', '#f2c83a', '#d92a3a']));
  add('d_ducks', 1.5, 0.58, ducks);
  add('lottery', 0.7, 0.5, lottery);
  add('c_red', 0.6, 0.6, cloth('#b8201c'));
  add('c_green', 0.6, 0.6, cloth('#1d6b41'));
  add('c_orange', 0.6, 0.6, cloth('#e2701a'));
  add('c_blue', 0.6, 0.6, cloth('#1f58a0'));
  add('c_yellow', 0.6, 0.6, cloth('#eab52a'));
  add('c_cream', 0.6, 0.6, cloth('#e8e0cc'));
  add('c_rw', 1.0, 0.6, cloth('#c4231d', '#f2ece0', 8));
  add('c_bw', 1.0, 0.6, cloth('#2464a8', '#f2ece0', 8));
  add('c_gw', 1.0, 0.6, cloth('#1f7a48', '#f2ece0', 8));
  add('e_red', 1.7, 0.2, edge('#f4efe2', '#c4161c', 'อร่อย', '#c4161c'));
  add('e_white', 1.7, 0.2, edge('#b8201c', '#ffd23a', 'เยาวราช', '#ffe9a8'));
  add('e_blue', 1.7, 0.2, edge('#2464a8', '#f2ece0', '', '#fff'));
  add('e_green', 1.7, 0.2, edge('#1f7a48', '#f2e2a0', '', '#fff'));
  add('wheel', 0.66, 0.66, wheel);
  streetCells(add);
}
