import { paintSheet, BRUSH } from './bangkokAtlas.js';

/**
 * Everything flat on Gurugram's fronts, painted into one sheet (and its light into a second):
 * lobbies, offices and shops' rooms seen through their glass, roller shutters, aluminium windows
 * and their grilles, balcony doors, the boards over the shops in English and Hindi, the hotels'
 * upright signs, hoardings, the blue and green direction signs; and, cut out, letters, rails,
 * jaali screens, washing, the expressway's fence.
 *
 * What each looks like is from Street View, photographs and a drive of the lap (looked at,
 * December 2026); all of it is drawn here and every name on it is invented. 96 pixels to the
 * metre (48 on phones). items[name] = { uv, w, h } in metres.
 */
const { box, lin, rad, pick, flecks, runs } = BRUSH;
const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
export const COND = '"Teko", "Arial Narrow", sans-serif';
export const HINDI = '"Baloo 2", "Kohinoor Devanagari", "Devanagari Sangam MN", sans-serif';
let SHEET = null;
export function gurugramSheet(lite = false) {
  if (SHEET && SHEET.lite === lite) return SHEET;
  return (SHEET = paintSheet(cells, lite, { W: 4096, ppm: 96 }));
}

// ------------------------------------------------------------------ lettering

/** One line of text fitted into w, at most size high, its middle at (x, y). */
export function say(c, t, x, y, w, size, f, { font = SANS, weight = 800, align = 'center', track = 0, stroke = null, sw = 0.12, italic = '' } = {}) {
  c.textAlign = align;
  c.textBaseline = 'middle';
  if ('letterSpacing' in c) c.letterSpacing = `${track * size}px`;
  c.font = `${italic}${weight} ${size}px ${font}`;
  const m = c.measureText(t).width;
  if (m > w) {
    size *= w / m;
    if ('letterSpacing' in c) c.letterSpacing = `${track * size}px`;
    c.font = `${italic}${weight} ${size}px ${font}`;
  }
  if (stroke) {
    c.lineJoin = 'round';
    c.lineWidth = size * sw;
    c.strokeStyle = stroke;
    c.strokeText(t, x, y);
  }
  c.fillStyle = f;
  c.fillText(t, x, y);
  if ('letterSpacing' in c) c.letterSpacing = '0px';
  return size;
}
export const both = (g, e, fn, dim = 0.7) => {
  fn(g);
  e.globalAlpha = dim;
  fn(e);
  e.globalAlpha = 1;
};

// ------------------------------------------------------------------ rooms

/**
 * A shop's room seen from the pavement through its glass: back wall, side walls going in, floor,
 * ceiling with its lights on, whatever `fill` puts there, its doors' frame over it all.
 */
function room(g, e, w, h, r, { wall = '#e9e4d8', floor = '#b9afa0', ceil = '#f3f0e8', light = '#fff3d6', deep = 0.2, fill = null, frame = '#9aa0a3', doors = 1, glow = 0.9, sill = 0.035 }) {
  const X = w * deep, Y0 = h * 0.17, Y1 = h * 0.79; // (the back wall)
  const poly = (c, P, f) => {
    c.beginPath();
    P.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fillStyle = f;
    c.fill();
  };
  const shade = (c, k) => {
    poly(c, [[0, 0], [w, 0], [w - X, Y0], [X, Y0]], ceil);
    poly(c, [[0, h], [w, h], [w - X, Y1], [X, Y1]], floor);
    poly(c, [[0, 0], [X, Y0], [X, Y1], [0, h]], wall);
    poly(c, [[w, 0], [w - X, Y0], [w - X, Y1], [w, h]], wall);
    box(c, X, Y0, w - 2 * X, Y1 - Y0, wall);
    c.fillStyle = lin(c, 0, 0, X, 0, [`rgba(30,22,16,${0.42 * k})`, `rgba(30,22,16,${0.16 * k})`]);
    c.fillRect(0, 0, X, h);
    c.fillStyle = lin(c, w - X, 0, w, 0, [`rgba(30,22,16,${0.16 * k})`, `rgba(30,22,16,${0.42 * k})`]);
    c.fillRect(w - X, 0, X, h);
    c.fillStyle = lin(c, 0, Y1, 0, h, [`rgba(20,16,12,${0.34 * k})`, `rgba(20,16,12,${0.05 * k})`]);
    c.fillRect(0, Y1, w, h - Y1);
  };
  shade(g, 1);
  e.globalAlpha = glow * 0.6;
  shade(e, 1);
  e.globalAlpha = 1;
  // the ceiling's panels of light
  for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) {
    const t = 0.28 + j * 0.42, y = Y0 * t, a = X * t + ((w - 2 * X * t) * (i + 0.22)) / 3, b = X * t + ((w - 2 * X * t) * (i + 0.78)) / 3, d = h * 0.02;
    for (const c of [g, e]) poly(c, [[a, y], [b, y], [b - w * 0.012, y + d], [a + w * 0.012, y + d]], light);
  }
  fill?.(g, e, { X, Y0, Y1, w, h, r, iw: w - 2 * X, ih: Y1 - Y0 });
  // the glass over it: a hint of the street in it, the frame, the sill, a push bar
  g.fillStyle = lin(g, 0, 0, w, h, ['rgba(214,232,242,0.20)', 'rgba(214,232,242,0.03)', 'rgba(214,232,242,0.12)']);
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.07)';
  for (const [a, b] of [[0.1, 0.24], [0.55, 0.62]]) {
    g.beginPath();
    g.moveTo(w * a, 0);
    g.lineTo(w * b, 0);
    g.lineTo(w * (b - 0.18), h);
    g.lineTo(w * (a - 0.18), h);
    g.fill();
  }
  const T = h * 0.022, n = doors ? 4 : 3;
  for (const c of [g, e]) {
    c.fillStyle = c === g ? frame : '#0a0a0a';
    for (let i = 0; i <= n; i++) c.fillRect(Math.min(w - T, Math.max(0, (w * i) / n - T / 2)), 0, T, h);
    c.fillRect(0, h * 0.215, w, T);
    c.fillRect(0, h * (1 - sill), w, h * sill);
    c.fillRect(0, 0, w, T);
  }
  if (doors) for (const s of [-1, 1]) box(g, w / 2 + s * w * 0.03 - T * 0.3, h * 0.45, T * 0.6, h * 0.2, '#d8dcde');
}
/** Shelves across the back wall, full of small things in these colours. */
function shelves(g, e, q, cols, { rows = 5, y0 = 0, y1 = 0.8, x0 = 0, x1 = 1, tall = 0.72, wide = [5, 12], back = '#c9bfae' } = {}) {
  const { X, Y0, iw, ih, r } = q, a = X + iw * x0, b = X + iw * x1, top = Y0 + ih * y0, S = (ih * (y1 - y0)) / rows;
  box(g, a, top, b - a, ih * (y1 - y0), back);
  for (let j = 0; j < rows; j++) {
    const y = top + (j + 1) * S;
    for (let x = a + 2; x < b - 4;) {
      const w = wide[0] + r() * (wide[1] - wide[0]), h = S * tall * (0.6 + r() * 0.4), f = pick(cols, r);
      box(g, x, y - h, w - 1, h, f);
      box(g, x, y - h, 1.2, h, 'rgba(255,255,255,0.25)');
      e.globalAlpha = 0.42;
      box(e, x, y - h, w - 1, h, f);
      e.globalAlpha = 1;
      x += w;
    }
    box(g, a, y, b - a, 2.4, '#6e6353');
  }
}
/** A counter, its front panelled, things on it. */
function counter(g, e, q, { x0 = 0.1, x1 = 0.9, h = 0.3, col = '#8a5a34', top = '#e8e2d4', glass = false } = {}) {
  const { X, Y1, iw, ih } = q, a = X * 0.6 + (iw + X * 0.8) * x0, b = X * 0.6 + (iw + X * 0.8) * x1, y = Y1 + ih * 0.12, H = ih * h;
  for (const [c, k] of [[g, 1], [e, 0.4]]) {
    c.globalAlpha = k;
    box(c, a, y - H, b - a, H, lin(c, 0, y - H, 0, y, [col, col]));
    if (glass) box(c, a + 3, y - H + 6, b - a - 6, H * 0.55, 'rgba(255,240,205,0.85)');
    box(c, a - 3, y - H - 4, b - a + 6, 5, top);
    c.globalAlpha = 1;
  }
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.fillRect(a, y - H * 0.24, b - a, H * 0.24);
}
/** Somebody in there: a head, shoulders, a shirt; feet at y, height t. */
function body(g, e, x, y, t, r, { top = null, low = null } = {}) {
  const skin = pick(['#8a5a3c', '#a06a48', '#6e452e'], r), shirt = top || pick(['#e8e6df', '#3f5f8a', '#8a2f38', '#2f6f5a', '#d9b25a', '#5a4a7a', '#c26a3a'], r), pant = low || pick(['#2b2f3a', '#3b3230', '#4a4f57', '#1f2430'], r);
  t *= 0.9;
  for (const [c, k] of [[g, 0.88], [e, 0.36]]) {
    c.globalAlpha = k;
    c.fillStyle = pant;
    c.fillRect(x - t * 0.1, y - t * 0.5, t * 0.088, t * 0.5);
    c.fillRect(x + t * 0.012, y - t * 0.5, t * 0.088, t * 0.5);
    c.fillStyle = shirt;
    c.beginPath();
    c.ellipse(x, y - t * 0.66, t * 0.132, t * 0.2, 0, 0, 7);
    c.fill();
    c.fillRect(x - t * 0.17, y - t * 0.8, t * 0.058, t * 0.3);
    c.fillRect(x + t * 0.112, y - t * 0.8, t * 0.058, t * 0.3);
    c.fillStyle = skin;
    c.beginPath();
    c.ellipse(x, y - t * 0.925, t * 0.058, t * 0.074, 0, 0, 7);
    c.fill();
    c.fillStyle = '#17120f';
    c.beginPath();
    c.ellipse(x, y - t * 0.955, t * 0.062, t * 0.05, 0, Math.PI, 0);
    c.fill();
    c.globalAlpha = 1;
  }
}

const ROOMS = {
  in_phone: [{ wall: '#eef2f6', floor: '#c6ccd2', light: '#ffffff' }, (g, e, q) => {
    const { X, Y0, iw, ih, r } = q;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) both(g, e, (c) => box(c, X + iw * (0.03 + i * 0.195), Y0 + ih * (0.08 + j * 0.3), iw * 0.165, ih * 0.24, lin(c, 0, Y0, iw * 0.2, Y0 + ih, [pick(['#1d6fd0', '#e2562a', '#21a06a', '#7a3fd0', '#f0b429'], r), '#101a2a'])), 0.9);
    counter(g, e, q, { x0: 0.02, x1: 0.98, h: 0.34, col: '#f4f6f8', top: '#2a6fd6', glass: true });
    body(g, e, X + iw * 0.3, q.Y1 + ih * 0.08, ih * 0.95, r);
    body(g, e, X + iw * 0.72, q.Y1 + ih * 0.24, ih * 1.06, r);
  }],
  in_wear: [{ wall: '#efe7dc', floor: '#a48a6c', light: '#ffe9c4' }, (g, e, q) => {
    const { X, Y0, iw, ih, r, w, h } = q;
    for (let k = 0; k < 44; k++) both(g, e, (c) => box(c, X + (iw * k) / 44, Y0 + ih * 0.12, iw / 44 - 0.6, ih * (0.26 + r() * 0.07), pick(['#8a2f4a', '#d6a03a', '#2f5f7a', '#e6ddcc', '#3a2f3a', '#b8532f', '#4a7a4a', '#c88aa0'], r)), 0.4);
    box(g, X, Y0 + ih * 0.105, iw, 2.4, '#7a6a55');
    shelves(g, e, q, ['#c7a07a', '#7a8fa6', '#a63f4a', '#e8dfcf', '#4a4f63'], { rows: 2, y0: 0.5, y1: 0.92, wide: [16, 26], tall: 0.55, back: '#d9ccb6' });
    // (three dressed forms in the window)
    for (const [x, f] of [[0.17, '#a3223a'], [0.36, '#d9a441'], [0.83, '#24506e']]) for (const [c, k] of [[g, 1], [e, 0.7]]) {
      c.globalAlpha = k;
      c.fillStyle = f;
      c.beginPath();
      c.moveTo(w * x - w * 0.034, h * 0.42);
      c.lineTo(w * x + w * 0.034, h * 0.42);
      c.lineTo(w * x + w * 0.03, h * 0.56);
      c.lineTo(w * x + w * 0.07, h * 0.9);
      c.lineTo(w * x - w * 0.07, h * 0.9);
      c.lineTo(w * x - w * 0.03, h * 0.56);
      c.fill();
      c.fillStyle = '#e4d8c6';
      c.beginPath();
      c.ellipse(w * x, h * 0.365, w * 0.017, h * 0.036, 0, 0, 7);
      c.fill();
      c.globalAlpha = 1;
    }
  }],
  in_cafe: [{ wall: '#5a3d2c', floor: '#6d5440', ceil: '#3a2c24', light: '#ffd48a' }, (g, e, q) => {
    const { X, Y0, iw, ih, r, w, h } = q;
    both(g, e, (c) => {
      box(c, X + iw * 0.08, Y0 + ih * 0.06, iw * 0.84, ih * 0.24, '#1c1815');
      for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) box(c, X + iw * (0.11 + k * 0.205), Y0 + ih * (0.1 + j * 0.045), iw * (0.08 + r() * 0.07), ih * 0.014, '#f2e3c2');
    }, 0.9);
    counter(g, e, q, { x0: 0.04, x1: 0.62, h: 0.42, col: '#3d6b52', top: '#d9c19a', glass: true });
    body(g, e, X + iw * 0.2, q.Y1 - ih * 0.02, ih * 0.92, r, { top: '#2d4a3b' });
    for (const x of [0.62, 0.86]) {
      box(g, w * x - w * 0.055, h * 0.7, w * 0.11, h * 0.018, '#c79b63');
      box(g, w * x - 2, h * 0.7, 4, h * 0.2, '#2b2420');
      body(g, e, w * (x + 0.055), h * 0.89, h * 0.42, r);
    }
    for (const x of [0.3, 0.5, 0.72]) both(g, e, (c) => {
      c.fillStyle = rad(c, w * x, h * 0.26, h * 0.1, 'rgba(255,214,140,0.95)', 'rgba(255,190,100,0)');
      c.fillRect(w * x - h * 0.1, h * 0.16, h * 0.2, h * 0.2);
    }, 1);
  }],
  in_chem: [{ wall: '#f2f6f2', floor: '#cfd6d0', light: '#f6fff8' }, (g, e, q) => {
    shelves(g, e, q, ['#ffffff', '#d7e8f4', '#e24b3f', '#3f8fd6', '#f4c542', '#4bb07a', '#f0efe8'], { rows: 7, y0: 0.02, y1: 0.86, wide: [4, 9] });
    counter(g, e, q, { x0: 0.02, x1: 0.98, h: 0.36, col: '#1f8a55', top: '#f4f6f4', glass: true });
    body(g, e, q.X + q.iw * 0.64, q.Y1 + q.ih * 0.02, q.ih * 0.95, q.r, { top: '#f2f4f6' });
  }],
  in_bank: [{ wall: '#eef0f2', floor: '#c2bfb8', light: '#f6faff', frame: '#7a8086' }, (g, e, q) => {
    const { X, Y0, iw, ih, r, w, h } = q;
    both(g, e, (c) => box(c, X, Y0, iw, ih * 0.17, '#a01f3c'), 0.7);
    counter(g, e, q, { x0: 0.3, x1: 0.98, h: 0.4, col: '#7a5a42', top: '#eae6dd' });
    for (const x of [0.5, 0.72, 0.92]) body(g, e, X + iw * x, q.Y1 + ih * 0.02, ih * 0.8, r, { top: '#dfe6ee' });
    // (the cash machine by the door)
    both(g, e, (c) => {
      box(c, w * 0.05, h * 0.36, w * 0.15, h * 0.56, '#a01f3c');
      box(c, w * 0.072, h * 0.47, w * 0.106, h * 0.14, '#8fd0ea');
      box(c, w * 0.072, h * 0.65, w * 0.106, h * 0.05, '#dcdfe2');
      say(c, 'ATM', w * 0.125, h * 0.415, w * 0.12, h * 0.06, '#ffffff');
    }, 0.9);
  }],
  in_dhaba: [{ wall: '#d9c6a2', floor: '#8a7a66', light: '#ffe2ac', doors: 0 }, (g, e, q) => {
    const { X, Y0, iw, ih, r, w, h } = q;
    for (let k = 0; k < 6; k++) both(g, e, (c) => box(c, X + iw * (0.03 + k * 0.16), Y0 + ih * 0.05, iw * 0.14, ih * 0.2, pick(['#c23a22', '#e8b23a', '#f3e6c6'], r)), 0.8);
    // steel pots on the range, a tandoor's glow
    for (let k = 0; k < 7; k++) {
      const x = X + iw * (0.08 + k * 0.125), y = q.Y1 - ih * 0.12, s = iw * (0.045 + r() * 0.02);
      for (const c of [g, e]) {
        c.globalAlpha = c === g ? 1 : 0.4;
        c.fillStyle = lin(c, x - s, 0, x + s, 0, ['#6f7478', '#eef1f2', '#7d8286']);
        c.fillRect(x - s, y - s * 1.1, s * 2, s * 1.1);
        c.globalAlpha = 1;
      }
    }
    both(g, e, (c) => {
      c.fillStyle = rad(c, X + iw * 0.9, q.Y1 - ih * 0.1, iw * 0.1, '#ffb347', 'rgba(255,110,30,0)');
      c.fillRect(X + iw * 0.8, q.Y1 - ih * 0.4, iw * 0.2, ih * 0.4);
    }, 1);
    counter(g, e, q, { x0: 0, x1: 1, h: 0.34, col: '#a5b0b4', top: '#e4e8ea' });
    body(g, e, X + iw * 0.36, q.Y1 + ih * 0.0, ih * 0.92, r, { top: '#f0ede4' });
    body(g, e, X + iw * 0.7, q.Y1 + ih * 0.0, ih * 0.9, r);
    for (const x of [0.13, 0.86]) {
      box(g, w * x - w * 0.09, h * 0.74, w * 0.18, h * 0.02, '#b33a28');
      for (const s of [-1, 1]) box(g, w * (x + s * 0.075), h * 0.76, 3, h * 0.17, '#7a2318');
    }
  }],
  in_shoes: [{ wall: '#f3eee6', floor: '#b7a68f', light: '#fff1d2' }, (g, e, q) => {
    shelves(g, e, q, ['#2a2a2e', '#7a4a2c', '#e8e4da', '#b03030', '#345a8a', '#d6b48a'], { rows: 6, y0: 0.06, y1: 0.95, wide: [14, 20], tall: 0.38, back: '#efe6d6' });
    body(g, e, q.X + q.iw * 0.8, q.Y1 + q.ih * 0.14, q.ih, q.r);
    box(g, q.w * 0.2, q.h * 0.8, q.w * 0.3, q.h * 0.07, '#8a3b2e');
  }],
  in_grocer: [{ wall: '#e6e0cf', floor: '#a59a86', light: '#fffbe6', doors: 0 }, (g, e, q) => {
    shelves(g, e, q, ['#d23f31', '#f2c230', '#2f8f4a', '#2f62b0', '#f3efe4', '#e07a2a', '#8a4a9a'], { rows: 6, y0: 0, y1: 0.9, wide: [6, 14] });
    // (packets hung in strips across the front, sacks and jars below)
    for (let k = 0; k < 15; k++) for (let j = 0; j < 6; j++) {
      const f = pick(['#e2412f', '#f4c62e', '#2f9a55', '#2a6ac2', '#f08a2a', '#b43f8a'], q.r), x = q.w * (0.02 + k * 0.066), y = q.h * (0.25 + j * 0.048);
      box(g, x, y, q.w * 0.044, q.h * 0.042, f);
      e.globalAlpha = 0.3;
      box(e, x, y, q.w * 0.044, q.h * 0.042, f);
      e.globalAlpha = 1;
    }
    counter(g, e, q, { x0: 0.05, x1: 0.95, h: 0.36, col: '#6a4a2f', glass: true });
    body(g, e, q.X + q.iw * 0.5, q.Y1 + q.ih * 0.02, q.ih * 0.88, q.r);
  }],
  in_optic: [{ wall: '#f4f7f9', floor: '#c9cdd0', light: '#ffffff' }, (g, e, q) => {
    shelves(g, e, q, ['#2a2f36', '#7a5a3f', '#444a52', '#9a2f3a'], { rows: 7, y0: 0.04, y1: 0.74, wide: [13, 17], tall: 0.22, back: '#fdfdfb' });
    counter(g, e, q, { x0: 0.08, x1: 0.92, h: 0.32, col: '#dfe6ea', top: '#2f9ac2', glass: true });
    body(g, e, q.X + q.iw * 0.3, q.Y1 + q.ih * 0.02, q.ih * 0.95, q.r, { top: '#f4f4f2' });
  }],
  in_salon: [{ wall: '#2c2a33', floor: '#8f8a86', ceil: '#dcd8d4', light: '#fff2dc' }, (g, e, q) => {
    const { X, Y0, iw, ih, r } = q;
    for (let k = 0; k < 4; k++) {
      const x = X + iw * (0.03 + k * 0.245);
      both(g, e, (c) => {
        box(c, x, Y0 + ih * 0.1, iw * 0.2, ih * 0.42, '#f7ead0');
        box(c, x + iw * 0.012, Y0 + ih * 0.12, iw * 0.176, ih * 0.38, lin(c, x, Y0, x + iw * 0.2, Y0 + ih * 0.5, ['#b9cdd6', '#e8f1f4', '#9fb4be']));
      }, 0.8);
      box(g, x, Y0 + ih * 0.56, iw * 0.2, ih * 0.05, '#e9e2d6');
      g.fillStyle = '#131316';
      g.fillRect(x + iw * 0.05, Y0 + ih * 0.66, iw * 0.1, ih * 0.32);
      if (k % 2) body(g, e, x + iw * 0.1, q.Y1 + ih * 0.12, ih * 0.86, r);
    }
  }],
  in_tyre: [{ wall: '#a9a294', floor: '#5f5a52', ceil: '#8a857a', light: '#fffbe8', doors: 0 }, (g, e, q) => {
    const { X, Y0, Y1, iw, ih, r, w, h } = q;
    const tyre = (x, y, s) => {
      for (const c of [g]) {
        c.fillStyle = '#17171a';
        c.beginPath();
        c.arc(x, y, s, 0, 7);
        c.fill();
        c.fillStyle = '#3a3b3e';
        c.beginPath();
        c.arc(x, y, s * 0.62, 0, 7);
        c.fill();
        c.fillStyle = '#0d0d0f';
        c.beginPath();
        c.arc(x, y, s * 0.52, 0, 7);
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.12)';
        c.lineWidth = 1.4;
        c.beginPath();
        c.arc(x, y, s * 0.85, 0, 7);
        c.stroke();
      }
    };
    for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) tyre(X + iw * (0.06 + i * 0.11), Y0 + ih * (0.16 + j * 0.24), iw * 0.055);
    // stacks by the door
    for (const x of [0.12, 0.3, 0.86]) for (let k = 0; k < 6; k++) {
      box(g, w * x - w * 0.07, h * (0.9 - k * 0.062), w * 0.14, h * 0.056, '#1a1a1c');
      box(g, w * x - w * 0.07, h * (0.9 - k * 0.062) + 2, w * 0.14, 1.6, '#4a4b4e');
    }
    body(g, e, X + iw * 0.6, Y1 + ih * 0.26, ih * 1.05, r, { top: '#2f4f8a', low: '#2a2f3a' });
  }],
  in_tiles: [{ wall: '#d8d2c6', floor: '#8f877a', ceil: '#b7b0a4', light: '#ffffff', doors: 0 }, (g, e, q) => {
    const { X, Y0, iw, ih, r, w, h } = q;
    for (let k = 0; k < 9; k++) {
      // (slabs stood on edge, veined)
      const x = X * 0.4 + ((iw + X * 1.2) * k) / 9, sw = ((iw + X * 1.2) / 9) * 0.94, y = Y0 + ih * (0.2 + r() * 0.12), sh = h * 0.92 - y, f = pick(['#e9e4da', '#c8b8a0', '#4a4a4c', '#a98f78', '#dfe2e0', '#7a3f32'], r);
      box(g, x, y, sw, sh, f);
      e.globalAlpha = 0.4;
      box(e, x, y, sw, sh, f);
      e.globalAlpha = 1;
      g.strokeStyle = f === '#4a4a4c' ? 'rgba(230,226,216,0.5)' : 'rgba(90,76,62,0.4)';
      for (let j = 0; j < 4; j++) {
        g.lineWidth = 0.6 + r() * 1.6;
        g.beginPath();
        g.moveTo(x + r() * sw, y);
        g.bezierCurveTo(x + r() * sw, y + sh * 0.3, x + r() * sw, y + sh * 0.6, x + r() * sw, y + sh);
        g.stroke();
      }
      box(g, x + sw - 3, y, 3, sh, 'rgba(0,0,0,0.25)');
    }
    body(g, e, w * 0.62, h * 0.94, h * 0.56, r);
  }],
  in_sweet: [{ wall: '#f3dca8', floor: '#b99a6a', light: '#fff0bf' }, (g, e, q) => {
    const { X, Y0, iw, ih, r, w, h } = q;
    shelves(g, e, q, ['#c8322a', '#f0c04a', '#e8e0d0', '#2f7a4a'], { rows: 3, y0: 0.04, y1: 0.48, wide: [12, 22], tall: 0.7 });
    body(g, e, X + iw * 0.3, q.Y1, ih * 0.92, r, { top: '#f2f0ea' });
    body(g, e, X + iw * 0.7, q.Y1, ih * 0.92, r, { top: '#f2f0ea' });
    // the glass case and its trays
    const a = w * 0.08, b = w * 0.92, y = h * 0.6;
    both(g, e, (c) => box(c, a, y, b - a, h * 0.2, '#fff3cf'), 0.9);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 9; i++) {
      const f = pick(['#e8a23a', '#f3e6c8', '#c9632a', '#e8d27a', '#8fb35a', '#d94f5a'], r), x = a + ((b - a) * (i + 0.08)) / 9;
      both(g, e, (c) => box(c, x, y + h * (0.03 + j * 0.095), ((b - a) / 9) * 0.84, h * 0.055, f), 0.7);
    }
    box(g, a, h * 0.8, b - a, h * 0.13, '#a4322a');
  }],
};
function lobby(g, e, w, h, r, k) {
  const dark = k === 1;
  room(g, e, w, h, r, {
    wall: dark ? '#6a5040' : '#e8e2d6', floor: dark ? '#4a4440' : '#d3ccc0', ceil: dark ? '#2f2a28' : '#f4f1ea', light: '#ffe9c0', deep: 0.24, doors: 1, frame: '#5c6266', sill: 0.02,
    fill: (g2, e2, q) => {
      const { X, Y0, Y1, iw, ih } = q;
      // the wall behind the desk: stone or timber slats, the desk, plants, chairs, whoever waits
      for (let i = 0; i < 26; i++) box(g2, X + (iw * i) / 26, Y0, iw / 26 - 1.6, ih, dark ? `rgba(${150 + r() * 30},${104 + r() * 20},70,0.5)` : `rgba(${206 + r() * 20},${196 + r() * 18},180,0.6)`);
      both(g2, e2, (c) => box(c, X + iw * 0.36, Y0 + ih * 0.3, iw * 0.28, ih * 0.12, dark ? '#ffd48a' : '#c9a24a'), 0.9);
      counter(g2, e2, q, { x0: 0.28, x1: 0.72, h: 0.26, col: dark ? '#20201f' : '#8a6a4c', top: '#f3eee2' });
      body(g2, e2, X + iw * 0.44, Y1 + ih * 0.02, ih * 0.52, r, { top: '#23262e' });
      body(g2, e2, X + iw * 0.6, Y1 + ih * 0.02, ih * 0.5, r, { top: '#8a2f3a' });
      for (const x of [0.12, 0.88]) {
        g2.fillStyle = '#7a6a58';
        g2.fillRect(w * x - w * 0.018, h * 0.82, w * 0.036, h * 0.08);
        for (let j = 0; j < 22; j++) {
          g2.strokeStyle = pick(['#3f6a34', '#5a8a44', '#2f5428'], r);
          g2.lineWidth = 3;
          g2.beginPath();
          g2.moveTo(w * x, h * 0.82);
          g2.quadraticCurveTo(w * (x + (r() - 0.5) * 0.05), h * 0.68, w * (x + (r() - 0.5) * 0.12), h * (0.6 + r() * 0.18));
          g2.stroke();
        }
      }
      for (const x of [0.25, 0.74]) {
        box(g2, w * x - w * 0.06, h * 0.82, w * 0.12, h * 0.045, '#3f444a');
        box(g2, w * x - w * 0.06, h * 0.76, w * 0.12, h * 0.06, '#565c63');
      }
      body(g2, e2, w * 0.33, h * 0.94, h * 0.42, r);
    },
  });
}

// ------------------------------------------------------------------ shutters, windows

function shutter(g, e, w, h, r, f, word) {
  box(g, 0, 0, w, h, f);
  const n = 26, s = h / n;
  for (let k = 0; k < n; k++) {
    g.fillStyle = lin(g, 0, k * s, 0, (k + 1) * s, ['rgba(255,255,255,0.24)', 'rgba(255,255,255,0.02)', 'rgba(0,0,0,0.34)']);
    g.fillRect(0, k * s, w, s);
  }
  runs(g, 0, 0, w, h, r, 14, 0.24, '92,52,28');
  flecks(g, 0, h * 0.7, w, h * 0.3, r, 260, 0.3, 0.1);
  if (word) {
    g.globalAlpha = 0.82;
    say(g, word, w / 2, h * 0.45, w * 0.86, h * 0.14, '#f3ecd8', { font: HINDI, weight: 700 });
    g.globalAlpha = 1;
  }
  box(g, 0, h - s * 1.2, w, s * 1.2, 'rgba(0,0,0,0.35)');
  box(g, w * 0.46, h - s * 1.5, w * 0.08, s * 0.9, '#c9ccc9');
}
/** A frame round it (or a bar in it), lit along its top and left, dark in the light's sheet. */
function framed(g, e, x, y, w, h, t, f) {
  for (const [a, b, c, d] of [[x, y, w, t], [x, y + h - t, w, t], [x, y, t, h], [x + w - t, y, t, h]]) {
    box(g, a, b, c, d, f);
    box(e, a, b, c, d, '#000');
  }
  box(g, x, y, w, 1.4, 'rgba(255,255,255,0.35)');
  box(g, x + t, y + t, w - 2 * t, 2.4, 'rgba(0,0,0,0.45)');
  box(g, x + t, y + t, 2, h - 2 * t, 'rgba(0,0,0,0.35)');
}
const mullion = (g, e, x, h, t, f) => (box(g, x - t / 2, 0, t, h, f), box(g, x + t / 2, 0, 1.6, h, 'rgba(0,0,0,0.4)'), box(e, x - t / 2, 0, t, h, '#000'));
/** An aluminium slider: dark panes the sky shows in (near black, cooler than grey: glassy()), a curtain, or a lit room. */
function slider(g, e, w, h, r, { leaves = 2, state = 'dark', bars = 0, frame = '#8d9396', curtain = '#c9b48a', top = 0 } = {}) {
  box(g, 0, 0, w, h, '#0a0d10');
  const lit = state === 'warm' ? ['#ffdf9e', '#b87a3e'] : state === 'cool' ? ['#eaf6f2', '#8fa9ac'] : null;
  if (lit) {
    for (const [c, k] of [[g, 0.5], [e, 1]]) {
      c.globalAlpha = k;
      c.fillStyle = lin(c, 0, 0, 0, h, lit);
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
  }
  if (state === 'drawn' || (lit && r() < 0.6)) {
    const a = r() < 0.5 ? 0 : w * (0.3 + r() * 0.3), b = a ? w : w * (0.45 + r() * 0.3);
    for (let x = a; x < b; x += 5) box(g, x, 0, 5, h, `rgba(${parseInt(curtain.slice(1, 3), 16)},${parseInt(curtain.slice(3, 5), 16)},${parseInt(curtain.slice(5, 7), 16)},${0.42 + 0.3 * r()})`);
  }
  if (top) {
    box(g, 0, h * top - 2, w, 5, frame);
    box(e, 0, h * top - 2, w, 5, '#000');
  }
  framed(g, e, 0, 0, w, h, 6, frame);
  for (let i = 1; i < leaves; i++) mullion(g, e, (w * i) / leaves, h, 5, frame);
  if (bars) {
    for (let k = 1; k < bars; k++) {
      box(g, 0, (h * k) / bars, w, 2, '#e3e1da');
      box(e, 0, (h * k) / bars, w, 2, '#000');
    }
    for (let k = 1; k < 4; k++) box(g, (w * k) / 4, 0, 1.6, h, '#cfccc4');
  }
}
function acUnit(g, e, w, h, r) {
  box(g, 0, 0, w, h, '#d9d8d1');
  box(g, 0, 0, w, h * 0.05, '#f1f0ea');
  const x = w * 0.38, y = h * 0.52, q = h * 0.4;
  g.fillStyle = '#34383a';
  g.beginPath();
  g.arc(x, y, q, 0, 7);
  g.fill();
  g.strokeStyle = '#b9bab4';
  g.lineWidth = 1.2;
  for (let k = 1; k < 7; k++) {
    g.beginPath();
    g.arc(x, y, (q * k) / 7, 0, 7);
    g.stroke();
  }
  for (let k = 0; k < 8; k++) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(k * 0.785) * q, y + Math.sin(k * 0.785) * q);
    g.stroke();
  }
  for (let k = 0; k < 9; k++) box(g, w * 0.78, h * (0.14 + k * 0.08), w * 0.17, 1.6, '#8f918c');
  runs(g, 0, h * 0.1, w, h * 0.9, r, 6, 0.4, '104,62,34');
}
/** Glass louvres in a bathroom. */
function vent(g, e, w, h) {
  box(g, 0, 0, w, h, '#6b7274');
  for (let k = 0; k < 6; k++) box(g, 3, 3 + (k * (h - 6)) / 6, w - 6, (h - 6) / 6 - 1.6, lin(g, 0, 0, w, 0, ['#9fb0b4', '#cfdadc', '#8e9ea2']));
  framed(g, e, 0, 0, w, h, 4, '#c9ccc8');
}

// ------------------------------------------------------------------ boards

/** A shop's board: its colours, its picture at one end, its name, a line under it. Backlit: it glows by night. */
export function board(g, e, w, h, r, [en, hi, bg, fg, o = {}]) {
  const [b0, b1 = b0] = Array.isArray(bg) ? bg : [bg];
  const draw = (c) => {
    c.fillStyle = lin(c, 0, 0, o.across ? w : 0, o.across ? 0 : h, [b0, b1]);
    c.fillRect(0, 0, w, h);
    if (o.band) box(c, 0, h * 0.8, w, h * 0.2, o.band);
    if (o.edge) {
      c.strokeStyle = o.edge;
      c.lineWidth = h * 0.05;
      c.strokeRect(h * 0.04, h * 0.04, w - h * 0.08, h - h * 0.08);
    }
    let x0 = h * 0.16;
    if (o.mark) {
      c.save();
      c.translate(h * 0.52, h * 0.5);
      MARK[o.mark](c, h * 0.36, o.ink || fg, b0);
      c.restore();
      x0 = h * 1.0;
    }
    const W = w - x0 - h * 0.16, X = x0 + W / 2;
    const under = o.sub || hi;
    if (under) {
      say(c, o.hiFirst ? hi : en, X, h * 0.36, W, h * (o.hiFirst ? 0.56 : 0.5), fg, { font: o.hiFirst ? HINDI : o.font || SANS, weight: o.weight || 800, stroke: o.stroke, italic: o.italic });
      say(c, o.hiFirst ? en : under, X, h * (o.band ? 0.72 : 0.75), W * 0.94, h * 0.27, o.ink || fg, { font: HINDI, weight: 700 });
    } else say(c, en, X, h * 0.53, W, h * 0.62, fg, { font: o.font || SANS, weight: o.weight || 800, stroke: o.stroke, italic: o.italic });
  };
  draw(g);
  e.globalAlpha = o.glow ?? 0.62;
  draw(e);
  e.globalAlpha = 1;
  // (sun-bleached at the top, dust along the foot, its frame)
  g.fillStyle = lin(g, 0, 0, 0, h, ['rgba(255,255,255,0.10)', 'rgba(255,255,255,0)', 'rgba(70,52,34,0.16)']);
  g.fillRect(0, 0, w, h);
  flecks(g, 0, 0, w, h, r, Math.round((w * h) / 700), 0.16, 0.1);
}
const ring = (c, q, f) => {
  c.fillStyle = f;
  c.beginPath();
  c.arc(0, 0, q, 0, 7);
  c.fill();
};
const MARK = {
  plus: (c, q, f, b) => (ring(c, q, f), box(c, -q * 0.18, -q * 0.62, q * 0.36, q * 1.24, b), box(c, -q * 0.62, -q * 0.18, q * 1.24, q * 0.36, b)),
  cup: (c, q, f, b) => {
    ring(c, q, f);
    c.fillStyle = b;
    c.beginPath();
    c.moveTo(-q * 0.5, -q * 0.36);
    c.lineTo(q * 0.4, -q * 0.36);
    c.lineTo(q * 0.26, q * 0.5);
    c.lineTo(-q * 0.36, q * 0.5);
    c.fill();
    c.strokeStyle = b;
    c.lineWidth = q * 0.12;
    c.beginPath();
    c.arc(q * 0.42, 0, q * 0.2, -1.4, 1.6);
    c.stroke();
  },
  sun: (c, q, f, b) => {
    for (let k = 0; k < 12; k++) {
      c.save();
      c.rotate((k * Math.PI) / 6);
      box(c, -q * 0.06, -q, q * 0.12, q * 0.4, f);
      c.restore();
    }
    ring(c, q * 0.5, f);
    ring(c, q * 0.28, b);
  },
  tyre: (c, q, f, b) => (ring(c, q, '#141416'), ring(c, q * 0.6, f), ring(c, q * 0.26, b)),
  leaf: (c, q, f) => {
    c.fillStyle = f;
    for (const s of [-1, 0, 1]) {
      c.save();
      c.rotate(s * 0.7);
      c.beginPath();
      c.ellipse(0, -q * 0.36, q * 0.24, q * 0.62, 0, 0, 7);
      c.fill();
      c.restore();
    }
  },
  gem: (c, q, f, b) => {
    c.fillStyle = f;
    c.beginPath();
    c.moveTo(-q, -q * 0.2);
    c.lineTo(-q * 0.55, -q * 0.75);
    c.lineTo(q * 0.55, -q * 0.75);
    c.lineTo(q, -q * 0.2);
    c.lineTo(0, q * 0.9);
    c.fill();
    c.strokeStyle = b;
    c.lineWidth = q * 0.07;
    c.beginPath();
    c.moveTo(-q, -q * 0.2);
    c.lineTo(q, -q * 0.2);
    c.moveTo(-q * 0.4, -q * 0.2);
    c.lineTo(0, q * 0.9);
    c.lineTo(q * 0.4, -q * 0.2);
    c.stroke();
  },
  eye: (c, q, f, b) => {
    c.fillStyle = f;
    c.beginPath();
    c.ellipse(0, 0, q, q * 0.56, 0, 0, 7);
    c.fill();
    ring(c, q * 0.36, b);
    ring(c, q * 0.16, f);
  },
  bolt: (c, q, f) => {
    c.fillStyle = f;
    c.beginPath();
    c.moveTo(q * 0.25, -q);
    c.lineTo(-q * 0.6, q * 0.15);
    c.lineTo(-q * 0.05, q * 0.15);
    c.lineTo(-q * 0.25, q);
    c.lineTo(q * 0.6, -q * 0.2);
    c.lineTo(q * 0.08, -q * 0.2);
    c.fill();
  },
  bank: (c, q, f, b) => (ring(c, q, f), box(c, -q * 0.5, q * 0.28, q, q * 0.16, b), [-0.4, -0.08, 0.24].forEach((x) => box(c, q * x, -q * 0.2, q * 0.16, q * 0.44, b)), (c.fillStyle = b), c.beginPath(), c.moveTo(-q * 0.56, -q * 0.26), c.lineTo(0, -q * 0.62), c.lineTo(q * 0.56, -q * 0.26), c.fill()),
  plane: (c, q, f) => {
    c.save();
    c.rotate(0.6);
    c.fillStyle = f;
    c.beginPath();
    c.ellipse(0, 0, q * 0.14, q, 0, 0, 7);
    c.fill();
    c.beginPath();
    c.moveTo(0, -q * 0.3);
    c.lineTo(q, q * 0.35);
    c.lineTo(q, q * 0.55);
    c.lineTo(0, q * 0.25);
    c.lineTo(-q, q * 0.55);
    c.lineTo(-q, q * 0.35);
    c.fill();
    c.beginPath();
    c.moveTo(0, q * 0.6);
    c.lineTo(q * 0.4, q * 0.95);
    c.lineTo(-q * 0.4, q * 0.95);
    c.fill();
    c.restore();
  },
};
/** The boards over the shops: [English, Hindi, ground, letters, more]. Every name invented. */
export const BOARDS = {
  sweets: ['MITHAAS SWEETS', 'मिठास स्वीट्स एंड नमकीन', ['#b3201f', '#7e1218'], '#ffd84a', { mark: 'sun', stroke: '#5a0c10' }],
  chem: ['SEHAT MEDICOS', 'सेहत मेडिकोज़ · 24 घंटे', ['#ffffff', '#e9f5ec'], '#0c7a44', { mark: 'plus' }],
  mobile: ['MOBILE MELA', 'SALE · REPAIR · RECHARGE', ['#1446a8', '#0b2c74'], '#ffffff', { across: 1, ink: '#ffb52e', mark: 'bolt', sub: 'SALE · REPAIR · RECHARGE' }],
  chai: ['KULHAD CHAI ADDA', 'कुल्हड़ चाय अड्डा', ['#5a2f1a', '#3a1c10'], '#ffe3b0', { mark: 'cup', font: COND, weight: 700 }],
  burger: ['BURGER BAAZ', '', ['#ffc423', '#f7a90d'], '#a31515', { mark: 'sun', font: COND, weight: 700 }],
  pizza: ['PIZZA PATAKA', '', ['#14693a', '#0d4a28'], '#ffffff', { ink: '#ff4a32', mark: 'sun', font: COND, weight: 700 }],
  bout: ['NOOR BOUTIQUE', 'LEHENGA · SUITS · SAREES', ['#1c1518', '#1c1518'], '#e8c06a', { weight: 500, sub: 'LEHENGA · SUITS · SAREES', edge: '#a8823c' }],
  tyre: ['JAI BALAJI TYRES', 'टायर · बैटरी · एलाइनमेंट', ['#ffd21f', '#f2b600'], '#141414', { mark: 'tyre', band: 'rgba(20,20,20,0.12)' }],
  marble: ['RADHE MARBLE & GRANITE', 'राधे मार्बल एंड ग्रेनाइट', ['#e9e6de', '#cfc9bd'], '#1d3a6b', { ink: '#a3231d', stroke: '#ffffff' }],
  glass: ['KRISHNA GLASS HOUSE', 'कृष्णा ग्लास हाउस', ['#0f7ea0', '#0a5a78'], '#ffffff', { ink: '#ffe25a' }],
  hard: ['HARYANA HARDWARE STORE', 'हरियाणा हार्डवेयर · पेंट · सैनिटरी', ['#e24a1f', '#b5330f'], '#ffffff', { ink: '#ffe25a', stroke: '#5a1606' }],
  prop: ['DHANI PROPERTIES', 'BUY · SELL · RENT', ['#ffffff', '#f0ece2'], '#b0161c', { sub: 'BUY · SELL · RENT · फ्लैट · प्लॉट', band: 'rgba(23,63,130,0.16)', ink: '#173f82' }],
  dairy: ['GAU DHARA DAIRY', 'गौ धारा डेयरी', ['#e9f4ff', '#bfe0fa'], '#14529a', { mark: 'leaf', ink: '#14529a' }],
  salon: ['KESH KALA', 'UNISEX SALON & SPA', ['#2a1430', '#451c4c'], '#f7c8e0', { sub: 'UNISEX SALON & SPA', weight: 500 }],
  bank1: ['AAROHI BANK', 'आरोही बैंक', ['#8f1734', '#6d0e26'], '#ffffff', { mark: 'bank' }],
  bank2: ['SETU BANK', 'सेतु बैंक · ATM', ['#ffffff', '#eef2f8'], '#17408f', { mark: 'bank', band: 'rgba(240,130,30,0.9)', ink: '#17408f' }],
  gym: ['DUM HAI GYM', '', ['#121316', '#26282d'], '#d8ff3a', { mark: 'bolt', font: COND, weight: 700, italic: 'italic ' }],
  dental: ['MUSKAAN DENTAL CLINIC', 'मुस्कान डेंटल क्लिनिक', ['#ffffff', '#dff3f6'], '#0a7f90', { mark: 'plus' }],
  coach: ['SAPNA COACHING', 'IAS · SSC · BANK · IELTS', ['#1a2f7a', '#101d50'], '#ffd23a', { sub: 'IAS · SSC · BANK · IELTS', ink: '#ffffff' }],
  fish: ['TAZA FISH MARKET', 'ताज़ा मछली · चिकन · अंडे', ['#0b5fa5', '#083f70'], '#ffffff', { ink: '#ffe25a' }],
  rest: ['DILLI HANDI RESTAURANT', 'दिल्ली हांडी · वेज · नॉन-वेज', ['#c2281c', '#8c140e'], '#fff2c9', { stroke: '#4c0805' }],
  momo: ['MOMO MOHALLA', 'मोमो मोहल्ला', ['#ffdc3a', '#ffc400'], '#b01818', { font: COND, weight: 700, mark: 'cup' }],
  print: ['CHHAYA PRINT & COPY', 'फोटोकॉपी · प्रिंट · लैमिनेशन', ['#f4f4f4', '#dcdcdc'], '#c4161c', { ink: '#1c1c1c' }],
  cloth: ['RANGRAGA', 'ETHNIC WEAR', ['#7a1f4a', '#4c1030'], '#ffe2b8', { sub: 'ETHNIC WEAR', weight: 500 }],
  shoes: ['KADAM SHOES', 'कदम शूज़', ['#1c1c20', '#34343c'], '#ff9d2e', { font: COND, weight: 700 }],
  optic: ['NAYAN OPTICALS', 'नयन ऑप्टिकल्स', ['#ffffff', '#e6eef6'], '#143f7a', { mark: 'eye', ink: '#c5161d' }],
  jewel: ['SONA CHAANDI JEWELLERS', 'सोना चांदी ज्वैलर्स', ['#4a0f1c', '#2c0810'], '#f0cc78', { mark: 'gem', weight: 600 }],
  elec: ['BIJLI ELECTRONICS', 'TV · FRIDGE · AC · COOLER', ['#0a57c4', '#083a86'], '#ffffff', { mark: 'bolt', sub: 'TV · FRIDGE · AC · COOLER', ink: '#ffe14a' }],
  book: ['KITAB GHAR', 'किताब घर · स्टेशनरी', ['#f7efdc', '#ecdcb6'], '#6a2a12', { ink: '#14613c' }],
  cafe: ['COFFEE CHABUTRA', '', ['#21352c', '#16251e'], '#f4e7cc', { mark: 'cup', weight: 500 }],
  dosa: ['DOSA DARBAR', 'डोसा दरबार · शुद्ध शाकाहारी', ['#0f6b35', '#0a4a24'], '#fff3c4', { mark: 'leaf' }],
  bike: ['PAWAN MOTORS', 'पवन मोटर्स · SALES & SERVICE', ['#d11f26', '#a01218'], '#ffffff', { mark: 'bolt' }],
  bakery: ['BAKERY BAGICHA', 'CAKES · PATTIES · COOKIES', ['#f3b7c4', '#ea98ab'], '#6b1f33', { sub: 'CAKES · PATTIES · COOKIES' }],
  travel: ['UDAAN TRAVELS', 'FOREX · TICKETS · VISA', ['#0a3a7a', '#062551'], '#ffffff', { mark: 'plane', sub: 'FOREX · TICKETS · VISA', ink: '#ffcf3a' }],
  taxi: ['AIRPORT TAXI 24 HRS', 'एयरपोर्ट टैक्सी सेवा', ['#ffd21a', '#f5b800'], '#121212', { mark: 'plane' }],
  clean: ['CHAMAK DRY CLEAN', 'चमक ड्राई क्लीन', ['#d8f0f8', '#aadcec'], '#0a4a7c', {}],
  paint: ['RANG BHAWAN PAINTS', 'रंग भवन पेंट्स', ['#d42a4a', '#2a5ac8'], '#ffffff', { across: 1 }],
  clinic: ['JEEVAN CLINIC', 'जीवन क्लिनिक · LAB · X-RAY', ['#ffffff', '#eaf1f4'], '#b5161c', { mark: 'plus', ink: '#143a72' }],
  car: ['GADI SEVA CAR CARE', 'WASH · POLISH · ACCESSORIES', ['#17181c', '#2b2d34'], '#ff4438', { sub: 'WASH · POLISH · ACCESSORIES', ink: '#e8e8ea', italic: 'italic ' }],
  veg: ['HARI SABZI BHANDAR', 'हरि सब्ज़ी भंडार', ['#2f8f3a', '#1f6a2a'], '#ffffff', { mark: 'leaf', ink: '#ffe25a' }],
  furn: ['LAKDI GHAR FURNITURE', 'लकड़ी घर · SOFA · BEDS', ['#6b3f22', '#4a2914'], '#ffe6c0', {}],
  mart: ['ROZANA MART', 'रोज़ाना मार्ट', ['#ff7a1a', '#ee5a00'], '#ffffff', { font: COND, weight: 700, stroke: '#7a2a00' }],
  h_udaan: ['HOTEL UDAAN VIEW', 'होटल उड़ान व्यू', ['#7a1420', '#4f0a12'], '#ffd98a', { mark: 'plane', weight: 700 }],
  h_runway: ['HOTEL RUNWAY INN', '3 MIN FROM IGI AIRPORT', ['#0d2f66', '#081f45'], '#ffffff', { mark: 'plane', sub: '3 MIN FROM IGI AIRPORT', ink: '#8fd0ff' }],
  h_chandra: ['HOTEL CHANDRALOK', 'होटल चंद्रलोक', ['#1a1a1f', '#33333c'], '#f2c45a', { weight: 600 }],
  h_safar: ['HOTEL SAFAR', 'ROOMS · AC · WIFI', ['#0f6a5a', '#0a4a3f'], '#ffffff', { sub: 'ROOMS · AC · WIFI', ink: '#ffe49a' }],
  h_neel: ['HOTEL NEEL GAGAN', 'होटल नील गगन', ['#1a56b8', '#0f3a82'], '#ffffff', { ink: '#ffe14a' }],
  h_shiv: ['SHIVALIK ORBIT', 'LUXURY ROOMS · BANQUET', ['#3a0f2e', '#24081c'], '#f7d38a', { sub: 'LUXURY ROOMS · BANQUET' }],
  h_mor: ['HOTEL MOR MAHAL', 'होटल मोर महल', ['#0a5a6a', '#063e4a'], '#ffe7a8', { mark: 'leaf' }],
  h_aram: ['AARAM RESIDENCY', 'GUEST HOUSE · DORMITORY', ['#e8e2d2', '#cfc6b0'], '#7a1f1a', { sub: 'GUEST HOUSE · DORMITORY', ink: '#1f3f6a' }],
};
/** A hotel's upright sign: HOTEL down it a letter at a time, its name across the foot. */
export function upright(g, e, w, h, r, [word, name, b0, b1, f, f2]) {
  both(g, e, (c) => {
    c.fillStyle = lin(c, 0, 0, 0, h, [b0, b1]);
    c.fillRect(0, 0, w, h);
    c.strokeStyle = f2;
    c.lineWidth = w * 0.05;
    c.strokeRect(w * 0.05, w * 0.05, w * 0.9, h - w * 0.1);
    const L = [...word], top = w * 0.18, H = h * 0.76 - top;
    L.forEach((t, i) => say(c, t, w / 2, top + (H * (i + 0.5)) / L.length, w * 0.78, Math.min(w * 0.86, (H / L.length) * 0.98), f, { weight: 900 }));
    const N = name.split('|');
    N.forEach((t, i) => say(c, t, w / 2, h * (0.815 + (i * 0.15) / N.length), w * 0.82, h * 0.05, f2, { font: /[\u0900-\u097f]/.test(t) ? HINDI : SANS, weight: 800 }));
  }, 0.8);
  flecks(g, 0, 0, w, h, r, 160, 0.14, 0.08);
}
const UPRIGHT = {
  u_hotel1: ['HOTEL', 'UDAAN|VIEW', '#a3121c', '#6d0a12', '#ffffff', '#ffd45a'],
  u_hotel2: ['HOTEL', 'RUNWAY|INN', '#0b3d8c', '#07265a', '#ffffff', '#8fd8ff'],
  u_hotel3: ['HOTEL', 'SAFAR', '#0d6b52', '#084636', '#ffffff', '#ffe08a'],
  u_hotel4: ['HOTEL', 'नील|गगन', '#17181c', '#2c2e36', '#ffc83a', '#ffffff'],
  u_hotel5: ['HOTEL', 'MOR|MAHAL', '#6a1450', '#430b33', '#ffe9b0', '#ff9ad0'],
  u_rooms: ['ROOMS', 'AC · WIFI|24 HRS', '#ffcb1a', '#f2a900', '#8a0f12', '#1a1a1a'],
  u_bar: ['DHABA', 'शुद्ध|शाकाहारी', '#14713a', '#0c4c26', '#ffffff', '#ffe14a'],
  u_forex: ['FOREX', 'TRAVEL|TICKETS', '#f4f1e8', '#ded7c4', '#0c3c8a', '#c4161c'],
  u_chem: ['CHEMIST', '24|HRS', '#ffffff', '#e6f3ea', '#0b7a3f', '#c4161c'],
  u_bank: ['BANK', 'ATM', '#ffffff', '#eef1f6', '#8f1734', '#17408f'],
  u_gym: ['GYM', 'DUM|HAI', '#101114', '#24262b', '#d8ff3a', '#ffffff'],
  u_cafe: ['CAFE', 'ROOF|TOP', '#2a1c14', '#4a3020', '#ffd98a', '#ffffff'],
};

// ------------------------------------------------------------------ hoardings

/** A tower's picture: slabs of flats going away, lit windows, sky behind. */
function towers(c, w, h, r, [s0, s1], f, lit) {
  c.fillStyle = lin(c, 0, 0, 0, h, [s0, s1]);
  c.fillRect(0, 0, w, h);
  for (let k = 0; k < 7; k++) {
    const bw = w * (0.05 + r() * 0.04), x = w * (0.53 + k * 0.066), t = h * (0.18 + r() * 0.34);
    box(c, x, t, bw, h - t, f);
    box(c, x, t, bw * 0.3, h - t, 'rgba(255,255,255,0.16)');
    for (let y = t + 6; y < h - 6; y += 8) for (let i = 0; i < 4; i++) if (r() < 0.6) box(c, x + bw * (0.12 + i * 0.22), y, bw * 0.12, 4, lit);
  }
}
const ADS = {
  ad_villa: (c, w, h, r) => {
    towers(c, w, h, r, ['#12345f', '#f0a35a'], '#24324a', '#ffe0a0');
    say(c, 'NEEM HEIGHTS', w * 0.26, h * 0.3, w * 0.46, h * 0.2, '#ffffff', { weight: 700 });
    say(c, '3 & 4 BHK HOMES', w * 0.26, h * 0.5, w * 0.42, h * 0.11, '#ffd98a');
    say(c, 'अपना घर, अपना आसमान', w * 0.26, h * 0.67, w * 0.44, h * 0.12, '#ffffff', { font: HINDI, weight: 700 });
    box(c, w * 0.05, h * 0.8, w * 0.42, h * 0.11, '#c2281c');
    say(c, 'SAMPLE FLAT READY', w * 0.26, h * 0.857, w * 0.38, h * 0.075, '#ffffff');
  },
  ad_chai: (c, w, h, r) => {
    c.fillStyle = lin(c, 0, 0, w, h, ['#f7b733', '#fc4a1a']);
    c.fillRect(0, 0, w, h);
    say(c, 'चाय हो जाए?', w * 0.36, h * 0.36, w * 0.62, h * 0.34, '#ffffff', { font: HINDI, stroke: '#8a1c06', sw: 0.1 });
    say(c, 'KULHAD CHAI ADDA', w * 0.36, h * 0.7, w * 0.58, h * 0.15, '#4a1406');
    // a clay cup, steam
    const x = w * 0.82, y = h * 0.84;
    c.fillStyle = lin(c, x - h * 0.2, 0, x + h * 0.2, 0, ['#8f4a26', '#d0824c', '#7a3a1c']);
    c.beginPath();
    c.moveTo(x - h * 0.23, y - h * 0.42);
    c.lineTo(x + h * 0.23, y - h * 0.42);
    c.lineTo(x + h * 0.15, y);
    c.lineTo(x - h * 0.15, y);
    c.fill();
    c.fillStyle = '#5a2c12';
    c.beginPath();
    c.ellipse(x, y - h * 0.42, h * 0.23, h * 0.05, 0, 0, 7);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.75)';
    c.lineWidth = h * 0.02;
    for (const d of [-0.08, 0.02, 0.11]) {
      c.beginPath();
      c.moveTo(x + h * d, y - h * 0.5);
      c.bezierCurveTo(x + h * (d + 0.08), y - h * 0.58, x + h * (d - 0.08), y - h * 0.66, x + h * d, y - h * 0.76);
      c.stroke();
    }
    void r;
  },
  ad_film: (c, w, h, r) => {
    c.fillStyle = lin(c, 0, 0, 0, h, ['#1b0b2e', '#a3233f', '#ff9d3c']);
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffe0a0';
    c.beginPath();
    c.arc(w * 0.72, h * 0.6, h * 0.26, 0, 7);
    c.fill();
    // an auto against the sun
    c.fillStyle = '#120812';
    c.beginPath();
    c.moveTo(w * 0.58, h * 0.88);
    c.lineTo(w * 0.585, h * 0.55);
    c.quadraticCurveTo(w * 0.6, h * 0.42, w * 0.68, h * 0.41);
    c.lineTo(w * 0.79, h * 0.42);
    c.lineTo(w * 0.85, h * 0.66);
    c.lineTo(w * 0.87, h * 0.88);
    c.fill();
    box(c, w * 0.705, h * 0.48, w * 0.06, h * 0.17, '#ff9d3c');
    for (const x of [0.62, 0.84]) {
      c.fillStyle = '#0a050a';
      c.beginPath();
      c.arc(w * x, h * 0.88, h * 0.08, 0, 7);
      c.fill();
    }
    box(c, 0, h * 0.94, w, h * 0.06, '#0a050a');
    say(c, 'TOOFANI TEMPO', w * 0.3, h * 0.36, w * 0.5, h * 0.27, '#ffffff', { font: COND, weight: 700, stroke: '#a3121c', sw: 0.08 });
    say(c, 'तूफ़ानी टेम्पो', w * 0.3, h * 0.62, w * 0.4, h * 0.17, '#ffd84a', { font: HINDI });
    say(c, 'IN CINEMAS THIS FRIDAY', w * 0.3, h * 0.82, w * 0.4, h * 0.07, '#ffffff');
    void r;
  },
  ad_rush: (c, w, h) => {
    c.fillStyle = lin(c, 0, 0, w, h, ['#0b2a6b', '#12103a']);
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,196,0,0.9)';
    for (let k = 0; k < 6; k++) {
      c.save();
      c.translate(w * (0.72 + k * 0.06), 0);
      c.transform(1, 0, -0.5, 1, 0, 0);
      c.fillRect(0, 0, w * 0.03, h);
      c.restore();
    }
    say(c, 'AUTO RUSH', w * 0.31, h * 0.43, w * 0.52, h * 0.42, '#ffcf1a', { font: COND, weight: 700, italic: 'italic ' });
    say(c, 'हॉर्न ओके प्लीज़', w * 0.27, h * 0.76, w * 0.42, h * 0.19, '#ffffff', { font: HINDI });
  },
  ad_wed: (c, w, h, r) => {
    c.fillStyle = lin(c, 0, 0, w, 0, ['#5a0f2a', '#8f1c44']);
    c.fillRect(0, 0, w, h);
    for (let k = 0; k < 70; k++) {
      c.fillStyle = `rgba(255,214,140,${0.08 + r() * 0.3})`;
      c.beginPath();
      c.arc(r() * w, r() * h, 1 + r() * h * 0.018, 0, 7);
      c.fill();
    }
    // (a mandala half off its edge)
    c.save();
    c.translate(w * 0.86, h * 0.5);
    for (let q = 5; q > 0; q--) for (let k = 0; k < 8 + q * 4; k++) {
      c.save();
      c.rotate((k * Math.PI * 2) / (8 + q * 4));
      c.fillStyle = q % 2 ? '#e8b85a' : '#c2355a';
      c.beginPath();
      c.ellipse(0, -h * 0.095 * q, h * 0.03, h * 0.06, 0, 0, 7);
      c.fill();
      c.restore();
    }
    c.restore();
    say(c, 'RANGRAGA', w * 0.32, h * 0.36, w * 0.46, h * 0.26, '#ffe2b0', { weight: 500, track: 0.06 });
    say(c, 'THE WEDDING EDIT', w * 0.34, h * 0.6, w * 0.46, h * 0.1, '#ffffff', { weight: 500, track: 0.12 });
    say(c, 'शादी का मौसम', w * 0.34, h * 0.79, w * 0.4, h * 0.14, '#ffd48a', { font: HINDI });
  },
  ad_phone: (c, w, h, r) => {
    c.fillStyle = lin(c, 0, 0, w, h, ['#0aa0a8', '#0a3f8a']);
    c.fillRect(0, 0, w, h);
    for (const [x, a] of [[0.72, -0.16], [0.86, 0.1]]) {
      c.save();
      c.translate(w * x, h * 0.52);
      c.rotate(a);
      box(c, -h * 0.17, -h * 0.38, h * 0.34, h * 0.76, '#0c0e14');
      c.fillStyle = lin(c, -h * 0.1, -h * 0.3, h * 0.1, h * 0.3, [pick(['#ff8a3a', '#ff4a8a'], r), '#6a3aff']);
      c.fillRect(-h * 0.15, -h * 0.35, h * 0.3, h * 0.7);
      c.restore();
    }
    say(c, 'MOBILE MELA', w * 0.31, h * 0.32, w * 0.54, h * 0.25, '#ffffff');
    say(c, 'EXCHANGE BONUS', w * 0.31, h * 0.56, w * 0.46, h * 0.14, '#ffe25a');
    say(c, 'पुराना दो, नया लो', w * 0.31, h * 0.78, w * 0.46, h * 0.16, '#ffffff', { font: HINDI });
  },
};
const PORTRAIT = {
  p_school: ['#ffffff', '#1a4aa8', 'ADMISSIONS|OPEN', 'नर्सरी से 12वीं', 'GYAN DEEP|SCHOOL', '#f2b01e'],
  p_coach: ['#12245e', '#ffd23a', 'SAPNA|COACHING', 'सपने सच होंगे', 'BATCHES FROM|MONDAY', '#e2382a'],
  p_paint: ['#e0355a', '#ffffff', 'RANG|BHAWAN', 'रंगों का घर', 'PAINTS', '#2a5ac8'],
  p_juice: ['#ff8a1a', '#ffffff', 'NIMBU|MASTI', 'गर्मी? भगाओ!', 'REAL LEMON|REAL FIZZ', '#2f8f3a'],
  p_home: ['#0f5a4a', '#ffe6a8', 'HOME|LOANS', 'सेतु बैंक', 'FROM|SETU BANK', '#f0821e'],
};
const TALL = {
  t_sale: ['#c2121c', '#ffffff', 'SALE', 'FLAT 50% OFF', '#ffd84a'],
  t_wear: ['#1c1518', '#f0cc78', 'RANG|RAGA', 'NEW ARRIVALS', '#c2355a'],
  t_watch: ['#0d2036', '#dfe8f0', 'SAMAY', 'WATCHES', '#c9a24a'],
};
function portrait(g, e, w, h, r, [b, f, head, hi, foot, f2]) {
  both(g, e, (c) => {
    c.fillStyle = lin(c, 0, 0, w * 0.4, h, [b, b]);
    c.fillRect(0, 0, w, h);
    c.fillStyle = f2;
    c.beginPath();
    c.moveTo(0, h * 0.62);
    c.lineTo(w, h * 0.5);
    c.lineTo(w, h * 0.72);
    c.lineTo(0, h * 0.82);
    c.fill();
    head.split('|').forEach((t, i) => say(c, t, w / 2, h * (0.17 + i * 0.16), w * 0.84, h * 0.15, f));
    say(c, hi, w / 2, h * 0.49, w * 0.84, h * 0.09, f, { font: HINDI, weight: 700 });
    foot.split('|').forEach((t, i) => say(c, t, w / 2, h * (0.87 + i * 0.07), w * 0.8, h * 0.065, f));
  }, 0.5);
  flecks(g, 0, 0, w, h, r, 200, 0.14, 0.08);
}
/**
 * Advertisements a signwriter has painted straight on a house's bare side: [English, Hindi, ground,
 * letters, their edge, the strip at the foot, its letters, its words]. Two flat coats laid on with a
 * wide brush, rubbed through to the plaster here and there, streaked by a few monsoons.
 */
const PAINTED = {
  wp_cement: ['MAZBOOT CEMENT', 'मज़बूत सीमेंट', '#e6ad1b', '#a81d18', '#fff3cf', '#a81d18', '#ffe9a8', 'घर बने तो ऐसा'],
  wp_sariya: ['FAULADI SARIYA', 'फ़ौलादी सरिया', '#1b4b9c', '#ffffff', '#0b2350', '#d23a2a', '#ffffff', 'बेजोड़ पकड़ · 550 D'],
  wp_paint: ['RANG BHAWAN PAINTS', 'रंग भवन पेंट्स', '#b32a52', '#fff0c4', '#4a0c22', '#f0a81e', '#4a0c22', 'दस साल चमक'],
  wp_coach: ['SAPNA COACHING', 'सपना कोचिंग', '#efeadb', '#1b3a86', '#ffffff', '#1b3a86', '#ffd64a', 'SSC · BANK · POLICE · 10+2'],
};
function painted(g, e, w, h, r, [en, hi, bg, fg, edge, foot, ff, line]) {
  box(g, 0, 0, w, h, bg);
  box(g, 0, h * 0.8, w, h * 0.2, foot);
  // (the brush: broad strokes, each a little thicker or thinner than the last)
  for (let k = 0; k < 46; k++) box(g, r() * w, r() * h, w * (0.1 + r() * 0.3), 3 + r() * 9, r() < 0.5 ? `rgba(255,255,255,${0.02 + r() * 0.06})` : `rgba(40,20,10,${0.02 + r() * 0.06})`);
  g.strokeStyle = fg;
  g.lineWidth = h * 0.018;
  g.strokeRect(h * 0.04, h * 0.04, w - h * 0.08, h * 0.72);
  say(g, hi, w / 2, h * 0.31, w * 0.88, h * 0.42, fg, { font: HINDI, stroke: edge, sw: 0.09 });
  say(g, en, w / 2, h * 0.64, w * 0.84, h * 0.19, fg);
  say(g, line, w / 2, h * 0.905, w * 0.86, h * 0.14, ff, { font: HINDI, weight: 700 });
  // rubbed through to the wall
  for (let k = 0; k < 60; k++) {
    g.fillStyle = `rgba(206,196,176,${0.25 + r() * 0.5})`;
    g.beginPath();
    g.ellipse(r() * w, r() < 0.5 ? h * (0.86 + r() * 0.14) : r() * h, 1 + r() * 7, 1 + r() * 3.4, r() * 3, 0, 7);
    g.fill();
  }
  flecks(g, 0, 0, w, h, r, 320, 0.2, 0.12);
  runs(g, 0, 0, w, h, r, 14, 0.26, '58,48,38');
  void e;
}
function tall(g, e, w, h, r, [b, f, head, foot, f2]) {
  both(g, e, (c) => {
    c.fillStyle = lin(c, 0, 0, 0, h, [b, b]);
    c.fillRect(0, 0, w, h);
    // a figure in cloth, only its folds: drapes falling the height of it
    for (let k = 0; k < 9; k++) {
      c.fillStyle = k % 2 ? f2 : 'rgba(255,255,255,0.14)';
      c.globalAlpha = 0.5;
      c.beginPath();
      c.moveTo(w * (0.2 + k * 0.08), h * 0.3);
      c.bezierCurveTo(w * (0.1 + k * 0.1), h * 0.45, w * (0.32 + k * 0.06), h * 0.6, w * (0.05 + k * 0.12), h * 0.8);
      c.lineTo(w * (0.1 + k * 0.12), h * 0.8);
      c.bezierCurveTo(w * (0.38 + k * 0.06), h * 0.6, w * (0.16 + k * 0.1), h * 0.45, w * (0.23 + k * 0.08), h * 0.3);
      c.fill();
      c.globalAlpha = c === e ? 0.7 : 1;
    }
    head.split('|').forEach((t, i) => say(c, t, w / 2, h * (0.13 + i * 0.12), w * 0.86, h * 0.13, f, { weight: 700 }));
    say(c, foot, w / 2, h * 0.9, w * 0.84, h * 0.055, f, { weight: 600 });
  }, 0.7);
  void r;
}

// ------------------------------------------------------------------ direction signs

/**
 * An arrow as the road ministry draws them, its middle at (x, y), q half its height: straight on, to a
 * side or slanting to it; `turnr`, `turnl` go up and round the corner, `uturn` up, over and down again
 * on the right (they drive on the left here).
 */
const TURNS = { up: 0, left: -Math.PI / 2, right: Math.PI / 2, upleft: -Math.PI / 4, upright: Math.PI / 4 };
function arrow(c, x, y, q, kind, f) {
  const head = (px, py, a) => {
    c.save();
    c.translate(px, py);
    c.rotate(a);
    c.beginPath();
    c.moveTo(0, -q * 0.62);
    c.lineTo(q * 0.6, q * 0.12);
    c.lineTo(-q * 0.6, q * 0.12);
    c.fill();
    c.restore();
  };
  c.save();
  c.translate(x, y);
  c.fillStyle = c.strokeStyle = f;
  c.lineWidth = q * 0.36;
  c.lineCap = 'butt';
  c.lineJoin = 'round';
  c.beginPath();
  if (kind in TURNS) {
    c.rotate(TURNS[kind]);
    c.moveTo(0, q);
    c.lineTo(0, -q * 0.3);
    c.stroke();
    head(0, -q * 0.38, 0);
  } else if (kind === 'uturn') {
    c.moveTo(-q * 0.46, q);
    c.lineTo(-q * 0.46, -q * 0.36);
    c.arc(0, -q * 0.36, q * 0.46, Math.PI, 0);
    c.lineTo(q * 0.46, q * 0.34);
    c.stroke();
    head(q * 0.46, q * 0.4, Math.PI);
  } else {
    if (kind === 'turnl') c.scale(-1, 1);
    c.moveTo(-q * 0.5, q);
    c.lineTo(-q * 0.5, -q * 0.12);
    c.quadraticCurveTo(-q * 0.5, -q * 0.44, -q * 0.18, -q * 0.44);
    c.lineTo(q * 0.3, -q * 0.44);
    c.stroke();
    head(q * 0.36, -q * 0.44, Math.PI / 2);
  }
  c.restore();
}
/**
 * A board's paint, by day (its picture) and by night (its light: its sheeting throws the lamps' and
 * the headlights' light back, so the blue stays a blue then and the white stands out of it).
 * Each laid on full, never let through: white under a blue washes it out.
 */
const BLUE = ['#0d3e9c', '#0a49c4'];
export const GREEN = ['#075c37', '#056a3d'];
const PAINT = [
  { line: '#eef1f2', say: '#ffffff', head: '#f3b416', ink: '#15161a', road: '#1c2126' },
  { line: '#8d9296', say: '#b4b9bd', head: '#86620c', ink: '#040404', road: '#050607' },
];
const twice = (g, e, fn) => [g, e].forEach((c, k) => fn(c, PAINT[k], k));
/**
 * A direction board: blue (the city's roads) or green (the highway's), a white line round inside its
 * edge, each place in Hindi over English beside its arrow, the road's own name on the white strip
 * along the foot; over a panel, a yellow band where the way to it is to keep left.
 */
export function guide(g, e, w, h, r, { on = BLUE, road = null, to }) {
  const b = h * 0.028, foot = road ? h * 0.17 : 0, top = to.some((t) => t[3]) ? h * 0.17 : 0, H = h - foot - 2 * b;
  twice(g, e, (c, P, night) => {
    box(c, 0, 0, w, h, on[night]);
    box(c, b, b, w - 2 * b, h - 2 * b, P.line);
    box(c, 2 * b, 2 * b, w - 4 * b, H - b, on[night]);
    const W = (w - 4 * b) / to.length;
    to.forEach(([hi, en, a, head], k) => {
      const x = 2 * b + k * W, right = a === 'right' || a === 'turnr' || a === 'uturn' || a === 'upright', y0 = 2 * b + top, hh = H - b - top;
      if (k) box(c, x - b / 2, 2 * b, b, H - b, P.line);
      if (head) {
        box(c, x + (k ? b / 2 : 0), 2 * b, W - (k ? b / 2 : 0), top - b * 0.6, P.head);
        say(c, head, x + W / 2, 2 * b + top * 0.45, W * 0.86, top * 0.66, P.ink, { weight: 700 });
      }
      const q = hh * 0.31, cell = q * 2.5, X = right ? x + W - cell : x + cell, tw = W - cell - h * 0.12;
      arrow(c, right ? x + W - cell / 2 - b : x + cell / 2 + b, y0 + hh * 0.5, q, a, P.say);
      say(c, hi, X, y0 + hh * 0.3, tw, hh * 0.36, P.say, { font: HINDI, weight: 700, align: right ? 'right' : 'left' });
      say(c, en, X, y0 + hh * 0.72, tw, hh * 0.3, P.say, { weight: 700, align: right ? 'right' : 'left' });
    });
    if (road) say(c, road, w / 2, h - b - foot * 0.46, w * 0.6, foot * 0.62, P.road, { weight: 600 });
  });
  flecks(g, 0, 0, w, h, r, 160, 0.1, 0.05);
}
/** The small one on a post at a fork: a yellow head, then a panel to each way, one over another. */
function stack(g, e, w, h, r, { on = BLUE, head = 'KEEP LEFT FOR', to }) {
  const b = w * 0.03, t = w * 0.2, H = (h - t - b) / to.length;
  twice(g, e, (c, P, night) => {
    box(c, 0, 0, w, h, P.line);
    box(c, b, b, w - 2 * b, t - b, P.head);
    say(c, head, w / 2, b + (t - b) * 0.54, w * 0.86, t * 0.56, P.ink);
    to.forEach(([hi, en, a], k) => {
      const y = t + b * 0.6 + k * H, hh = H - b * 0.6;
      box(c, b, y, w - 2 * b, hh, on[night]);
      arrow(c, w / 2, y + hh * 0.24, Math.min(w * 0.17, hh * 0.18), a, P.say);
      say(c, hi, w / 2, y + hh * 0.58, w * 0.86, hh * 0.19, P.say, { font: HINDI, weight: 700 });
      say(c, en, w / 2, y + hh * 0.81, w * 0.86, hh * 0.15, P.say, { weight: 700 });
    });
  });
  flecks(g, 0, 0, w, h, r, 60, 0.12, 0.05);
}
const RM = 'Raghvendra Marg', MG = 'Mehrauli - Gurgaon Road', NH = 'NH 48', AGK = 'Abdul Gaffar Khan Marg';
/**
 * Every direction board of the three laps. Each names what a driver there comes to, and each arrow
 * points the way a road really leaves the lap (closed by the race's barriers, but there): gurugramPlan.js
 * SIGNS says where each stands.
 */
export const GUIDES = {
  // ---- Cyber City's lap
  g_welcome: [7, { road: RM, to: [['साइबर सिटी में आपका स्वागत है', 'Welcome to Cyber City', 'up']] }],
  g_sikander: [7.2, { road: RM, to: [['सिकंदरपुर', 'Sikanderpur', 'up'], ['एम. जी. रोड', 'M.G. Road', 'up']] }],
  g_tonh: [5.6, { road: RM, to: [['दिल्ली, एन.एच. 48', 'Delhi, NH 48', 'up']] }],
  g_mehrauli: [6.6, { road: RM, to: [['महरौली, सिकंदरपुर, फरीदाबाद', 'Mehrauli, Sikanderpur, Faridabad', 'up']] }],
  g_golf: [8.6, { road: RM, to: [['गोल्फ कोर्स रोड', 'Golf Course Road', 'upleft'], ['एम. जी. रोड, इफको चौक', 'M.G. Road, IFFCO Chowk', 'turnr']] }],
  g_iffco: [7.4, { road: MG, to: [['इफको चौक', 'IFFCO Chowk', 'up'], ['जयपुर, एन.एच. 48', 'Jaipur, NH 48', 'up']] }],
  g_phase1: [6.8, { road: MG, to: [['फेज़ 1', 'Phase 1', 'left'], ['इफको चौक', 'IFFCO Chowk', 'up']] }],
  g_flyover: [6.6, { road: MG, to: [['दिल्ली, हवाई अड्डा', 'Delhi, IGI Airport', 'turnr']] }],
  g_delhi: [7, { on: GREEN, road: NH, to: [['दिल्ली', 'Delhi', 'up'], ['हवाई अड्डा', 'IGI Airport', 'up']] }],
  g_vihar: [7, { road: NH, to: [['उद्योग विहार, हवाई अड्डा, दिल्ली', 'Udyog Vihar, IGI Airport, Delhi', 'up']] }],
  g_exit1: [4.6, { on: GREEN, road: NH, to: [['उद्योग विहार', 'Udyog Vihar', 'left']] }],
  g_exit2: [3.8, { on: GREEN, road: NH, to: [['दिल्ली', 'Delhi', 'up']] }],
  g_exit3: [4.6, { on: GREEN, road: NH, to: [['साइबर सिटी', 'Cyber City', 'turnr']] }],
  g_cyber: [6, { road: RM, to: [['साइबर सिटी, सिकंदरपुर', 'Cyber City, Sikanderpur', 'turnr']] }],
  // ---- the expressway's
  g_shankar: [8.4, { on: GREEN, road: NH, to: [['शंकर चौक, उद्योग विहार', 'Shankar Chowk, Udyog Vihar', 'up'], ['दिल्ली, हवाई अड्डा', 'Delhi, IGI Airport', 'up']] }],
  g_udyog: [5.4, { road: NH, to: [['उद्योग विहार', 'Udyog Vihar', 'left']] }],
  g_uturn: [7, { on: GREEN, road: NH, to: [['गुरुग्राम, जयपुर', 'Gurugram, Jaipur', 'uturn']] }],
  g_jaipur: [7, { on: GREEN, road: NH, to: [['गुरुग्राम', 'Gurugram', 'up'], ['जयपुर', 'Jaipur', 'up']] }],
  g_moulsari: [8.2, { road: NH, to: [['मौलसरी एवेन्यू', 'Moulsari Avenue', 'left'], ['इफको चौक, जयपुर', 'IFFCO Chowk, Jaipur', 'up']] }],
  g_cybercity: [6.6, { road: NH, to: [['साइबर सिटी, गोल्फ कोर्स रोड', 'Cyber City, Golf Course Road', 'left']] }],
  g_phase2: [8.2, { road: NH, to: [['फेज़ 2', 'Phase 2', 'left'], ['इफको चौक, जयपुर', 'IFFCO Chowk, Jaipur', 'up']] }],
  g_uturn2: [7, { on: GREEN, road: NH, to: [['शंकर चौक, दिल्ली', 'Shankar Chowk, Delhi', 'uturn']] }],
  // ---- Mahipalpur's
  g_rangpuri: [8.4, { to: [['गुरुग्राम, जयपुर', 'Gurugram, Jaipur', 'left'], ['दिल्ली, हवाई अड्डा', 'Delhi, IGI Airport', 'turnr']] }],
  g_aero: [8.6, { on: GREEN, road: NH, to: [['एयरोसिटी, टर्मिनल 3', 'Aerocity, Terminal 3', 'upleft'], ['महिपालपुर, वसंत कुंज', 'Mahipalpur, Vasant Kunj', 'up']] }],
  g_chowk: [7.8, { on: GREEN, road: NH, to: [['दिल्ली', 'Delhi', 'up'], ['वसंत कुंज, महरौली', 'Vasant Kunj, Mehrauli', 'turnr']] }],
  g_kunj: [6.4, { road: AGK, to: [['वसंत कुंज, महरौली', 'Vasant Kunj, Mehrauli', 'turnr']] }],
  g_vasant: [8.2, { road: AGK, to: [['वसंत कुंज, महरौली', 'Vasant Kunj, Mehrauli', 'up'], ['महिपालपुर गाँव', 'Mahipalpur Village', 'turnr']] }],
};
export const STACKS = {
  s_vasant: [1.25, 1.85, { on: GREEN, to: [['वसंत कुंज', 'Vasant Kunj', 'upleft']] }],
};

// ------------------------------------------------------------------ cut out: letters, rails

/** Names that stand on a building in letters: [text, colour, edge or none, font]. */
export const LETTERS = {
  l_sitara: ['SITARA MALL', '#d7342a', '#ffffff'],
  l_metro: ['THE METROPOLIS', '#f7f5ee', null],
  l_grand: ['GRAND ARCADE', '#f3e3b8', null],
  l_square: ['MEGA SQUARE', '#ffffff', '#c22a2a'],
  l_regent: ['REGENT PLAZA', '#f4f4f2', null],
  l_centre: ['CITY CENTRE', '#ffffff', '#1a5aa8'],
  l_ambar: ['AMBAR MALL', '#cf2118', null],
  l_vip: ['VIPASHA', '#ffffff', null],
  l_samay: ['SAMAY TOWER', '#ffffff', null],
  l_gate: ['GATEWAY', '#ffffff', null],
  l_hosp: ['AAROGYA HOSPITAL', '#c8161c', '#ffffff'],
  l_nav: ['NAVORIX', '#ffffff', null],
  l_kavya: ['KAVYA SYSTEMS', '#1a62c4', '#ffffff'],
  l_zen: ['ZENVORA', '#e0601a', null],
  l_tri: ['TRINETRA', '#ffffff', null],
  l_lotus: ['LOTUSGRID', '#d8f0e0', null],
  l_urvi: ['URVI LABS', '#0f9a8a', '#ffffff'],
  l_neem: ['SKYNEEM', '#8fd44a', null],
  l_mayura: ['THE ROYAL MAYURA', '#ffe2a0', null],
  l_vayu: ['VAYU HOUSE', '#ffffff', null],
  l_nilaya: ['NILAYA GRAND', '#fff0c8', null],
  l_epi: ['EPITOME', '#ffffff', null],
  l_varenya: ['VARENYA', '#ffffff', null],
  l_kesar: ['THE KESAR COURT', '#ffe2a0', null],
  l_samira: ['SAMIRA SKY', '#ffffff', null],
  l_skyport: ['SKYPORT GRAND', '#fff0c8', null],
  l_radiant: ['RADIANT PLAZA', '#ffffff', null],
};
export function letters(g, e, w, h, r, [t, f, edge]) {
  g.clearRect(-4, -4, w + 8, h + 8);
  both(g, e, (c) => say(c, t, w / 2, h * 0.53, w * 0.95, h * 0.86, f, { weight: 800, stroke: edge, sw: 0.2 }), 1);
  void r;
}

/** Every cell of it, asked for one by one: another city's sheet takes the ones it wants (delhiSheet.js). */
export function cells(add) {
  for (const [k, [o, fill]] of Object.entries(ROOMS)) add(k, 4, 3, (g, e, w, h, r) => room(g, e, w, h, r, { ...o, fill }));
  add('in_lobby', 6, 4, (g, e, w, h, r) => lobby(g, e, w, h, r, 0));
  add('in_lobby2', 6, 4, (g, e, w, h, r) => lobby(g, e, w, h, r, 1));
  [['sh_green', '#4f8a62', 'सत्यम'], ['sh_blue', '#4a7fae', ''], ['sh_grey', '#9a9d9a', ''], ['sh_red', '#a8483a', 'गुप्ता'], ['sh_cream', '#c9bd9c', '']].forEach(([k, f, t]) => add(k, 3, 2.8, (g, e, w, h, r) => shutter(g, e, w, h, r, f, t)));
  // windows
  for (const [k, w, h, o] of [
    ['w_alu', 1.6, 1.4, {}], ['w_alu2', 1.6, 1.4, { state: 'drawn', curtain: '#d8c7a4' }], ['w_alu3', 1.6, 1.4, { state: 'drawn', curtain: '#8fa7b8', leaves: 3 }],
    ['w_warm', 1.6, 1.4, { state: 'warm' }], ['w_cool', 1.6, 1.4, { state: 'cool' }],
    ['w_grill', 1.4, 1.4, { bars: 7 }], ['w_grill2', 1.4, 1.4, { bars: 7, state: 'warm', frame: '#7a5a3c' }], ['w_grill3', 1.4, 1.4, { bars: 7, state: 'drawn', curtain: '#b8685a', frame: '#7a5a3c' }],
    ['w_hotel', 1.5, 1.7, { state: 'warm', leaves: 1, curtain: '#caa978', frame: '#4a4f52' }], ['w_hotel2', 1.5, 1.7, { state: 'drawn', leaves: 1, curtain: '#cdb48c', frame: '#4a4f52' }], ['w_hotel3', 1.5, 1.7, { leaves: 1, frame: '#4a4f52' }],
    ['w_band', 3, 1.4, { leaves: 4 }], ['w_band2', 3, 1.4, { leaves: 4, state: 'cool' }],
    ['w_sq', 1.3, 1.3, { leaves: 1, frame: '#6d7376' }], ['w_sq2', 1.3, 1.3, { leaves: 1, state: 'cool', frame: '#6d7376' }],
    ['d_bal', 2.4, 2.3, { leaves: 2, top: 0.16 }], ['d_bal2', 2.4, 2.3, { leaves: 2, state: 'warm', top: 0.16 }], ['d_bal3', 2.4, 2.3, { leaves: 2, state: 'drawn', curtain: '#c9b08a', top: 0.16 }],
  ]) add(k, w, h, (g, e, W, H, r) => slider(g, e, W, H, r, o));
  add('ac', 0.9, 0.66, acUnit);
  add('vent', 0.6, 0.6, vent);
  add('meters', 1.2, 1.0, (g, e, w, h, r) => {
    box(g, 0, 0, w, h, '#8a8478');
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) {
      box(g, w * (0.03 + i * 0.245), h * (0.03 + j * 0.325), w * 0.205, h * 0.29, pick(['#d9d6cc', '#c9c4b6', '#e6e4dc'], r));
      box(g, w * (0.055 + i * 0.245), h * (0.08 + j * 0.325), w * 0.15, h * 0.1, '#2a3230');
    }
  });
  for (const [k, v] of Object.entries(BOARDS)) add('b_' + k, k.startsWith('h_') ? 6 : 4.6, k.startsWith('h_') ? 1.2 : 1.05, (g, e, w, h, r) => board(g, e, w, h, r, v));
  for (const [k, v] of Object.entries(UPRIGHT)) add(k, 1.15, 5, (g, e, w, h, r) => upright(g, e, w, h, r, v));
  for (const [k, fn] of Object.entries(ADS)) add(k, 6, 3, (g, e, w, h, r) => {
    const d = Math.floor(r() * 1e6);
    const dice = () => {
      let a = d;
      return () => ((a = (a * 16807 + 11) % 2147483647), a / 2147483647);
    };
    fn(g, w, h, dice());
    e.globalAlpha = 0.5;
    fn(e, w, h, dice());
    e.globalAlpha = 1;
  });
  for (const [k, v] of Object.entries(PORTRAIT)) add(k, 1.7, 2.6, (g, e, w, h, r) => portrait(g, e, w, h, r, v));
  for (const [k, v] of Object.entries(TALL)) add(k, 2.6, 5.2, (g, e, w, h, r) => tall(g, e, w, h, r, v));
  for (const [k, v] of Object.entries(PAINTED)) add(k, 4.4, 2.1, (g, e, w, h, r) => painted(g, e, w, h, r, v));
  for (const [k, [w0, v]] of Object.entries(GUIDES)) add(k, w0, v.road ? 1.75 : 1.5, (g, e, w, h, r) => guide(g, e, w, h, r, v));
  for (const [k, [w0, h0, v]] of Object.entries(STACKS)) add(k, w0, h0, (g, e, w, h, r) => stack(g, e, w, h, r, v));
  for (const [k, v] of Object.entries(LETTERS)) add(k, 0.62 * v[0].length, 0.9, (g, e, w, h, r) => letters(g, e, w, h, r, v));
  // the works' yellow barricades, the chevrons on a bend
  add('bar_work', 2.4, 1.1, (g, e, w, h, r) => {
    box(g, 0, 0, w, h, '#f0b913');
    for (let k = -2; k < 14; k++) {
      g.fillStyle = '#17171a';
      g.beginPath();
      g.moveTo(k * w * 0.09, h);
      g.lineTo(k * w * 0.09 + w * 0.045, h);
      g.lineTo(k * w * 0.09 + w * 0.085, h * 0.84);
      g.lineTo(k * w * 0.09 + w * 0.04, h * 0.84);
      g.fill();
    }
    say(g, 'WORK IN PROGRESS', w / 2, h * 0.3, w * 0.86, h * 0.24, '#17171a');
    say(g, 'कृपया धीरे चलें', w / 2, h * 0.6, w * 0.8, h * 0.26, '#17171a', { font: HINDI });
    runs(g, 0, 0, w, h, r, 12, 0.24, '90,60,30');
    void e;
  });
  add('chev', 0.8, 0.95, (g, e, w, h) => {
    box(g, 0, 0, w, h, '#f2b90f');
    g.fillStyle = '#141416';
    g.beginPath();
    g.moveTo(w * 0.72, h * 0.08);
    g.lineTo(w * 0.3, h * 0.5);
    g.lineTo(w * 0.72, h * 0.92);
    g.lineTo(w * 0.94, h * 0.92);
    g.lineTo(w * 0.52, h * 0.5);
    g.lineTo(w * 0.94, h * 0.08);
    g.fill();
    void e;
  });
  add('police', 3.2, 1.0, (g, e, w, h) => both(g, e, (c) => {
    box(c, 0, 0, w, h, '#1a3f8f');
    box(c, 0, h * 0.78, w, h * 0.22, '#c4161c');
    say(c, 'GURUGRAM POLICE', w / 2, h * 0.3, w * 0.9, h * 0.36, '#ffffff');
    say(c, 'गुरुग्राम पुलिस · आपकी सेवा में', w / 2, h * 0.61, w * 0.86, h * 0.24, '#ffffff', { font: HINDI, weight: 700 });
  }, 0.4));
  add('menu', 1.2, 0.9, (g, e, w, h, r) => {
    box(g, 0, 0, w, h, '#c8241c');
    say(g, 'चाय ₹15', w / 2, h * 0.2, w * 0.9, h * 0.24, '#ffe25a', { font: HINDI });
    ['BREAD OMELETTE', 'MAGGI · SAMOSA', 'COLD DRINK'].forEach((t, i) => say(g, t, w / 2, h * (0.46 + i * 0.19), w * 0.86, h * 0.14, '#ffffff'));
    flecks(g, 0, 0, w, h, r, 60, 0.2, 0.1);
    void e;
  });
  // ---- cut out
  add('rail', 2.4, 1.0, (g, e, w, h) => {
    g.clearRect(-4, -4, w + 8, h + 8);
    for (let k = 0; k <= 20; k++) box(g, Math.min(w - 4, (w * k) / 20), 0, 4, h, '#3a3f42');
    box(g, 0, 0, w, 7, '#4a5054');
    box(g, 0, h - 8, w, 7, '#4a5054');
    void e;
  });
  add('fence', 2.4, 1.5, (g, e, w, h) => {
    g.clearRect(-4, -4, w + 8, h + 8);
    for (let k = 0; k <= 16; k++) box(g, Math.min(w - 4.5, (w * k) / 16), h * 0.04, 4.5, h * 0.96, '#1f7a4c');
    for (const y of [0.1, 0.5, 0.88]) box(g, 0, h * y, w, 6, '#25905a');
    void e;
  });
  add('jaali', 2.4, 2.4, (g, e, w, h) => {
    box(g, 0, 0, w, h, '#efe9dc');
    g.globalCompositeOperation = 'destination-out';
    const n = 6, q = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * q, y = (j + 0.5) * q;
      g.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4, s = q * (k % 2 ? 0.26 : 0.44);
        k ? g.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s) : g.moveTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
      }
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    void e;
  });
  add('wash', 2.4, 1.2, (g, e, w, h, r) => {
    g.clearRect(-4, -4, w + 8, h + 8);
    box(g, 0, 2, w, 2.4, '#d8d8d2');
    for (let x = 6; x < w - 24;) {
      const q = 20 + r() * 26, l = h * (0.4 + r() * 0.5), f = pick(['#b83a3a', '#e8e2d2', '#3a6aa8', '#d9a03a', '#4a8a5a', '#8a4a8a', '#f0efe8', '#2f3f5a'], r);
      box(g, x, 4, q, l, f);
      g.fillStyle = lin(g, x, 0, x + q, 0, ['rgba(0,0,0,0.2)', 'rgba(255,255,255,0.15)', 'rgba(0,0,0,0.18)']);
      g.fillRect(x, 4, q, l);
      x += q + 4 + r() * 12;
    }
    void e;
  });
  add('pots', 2.4, 0.8, (g, e, w, h, r) => {
    g.clearRect(-4, -4, w + 8, h + 8);
    for (let k = 0; k < 7; k++) {
      const x = w * (0.08 + k * 0.14), q = h * 0.17;
      g.fillStyle = pick(['#b5603a', '#9a4a2c', '#d8d2c4'], r);
      g.beginPath();
      g.moveTo(x - q, h * 0.66);
      g.lineTo(x + q, h * 0.66);
      g.lineTo(x + q * 0.72, h);
      g.lineTo(x - q * 0.72, h);
      g.fill();
      for (let j = 0; j < 26; j++) {
        g.fillStyle = pick(['#3f6a30', '#57883e', '#2f5426', '#7aa04a'], r);
        g.beginPath();
        g.ellipse(x + (r() - 0.5) * q * 2.4, h * (0.66 - r() * 0.56), 5 + r() * 5, 2.6 + r() * 3, r() * 3, 0, 7);
        g.fill();
      }
      if (r() < 0.4) for (let j = 0; j < 7; j++) {
        g.fillStyle = pick(['#d8306a', '#f0b030', '#e84a2a'], r);
        g.beginPath();
        g.arc(x + (r() - 0.5) * q * 2, h * (0.6 - r() * 0.5), 3.4, 0, 7);
        g.fill();
      }
    }
    void e;
  });
  gali(add);
}

// ------------------------------------------------------------------ the village lane

/** The boards in Mahipalpur's gali (gurugramGali.js), as BOARDS. */
const LANE = {
  kirana: ['APNA KIRANA', 'अपना किराना · दूध · ब्रेड · अंडे', ['#ffffff', '#f3efe2'], '#c4161c', { ink: '#14613c', band: 'rgba(240,180,30,0.55)' }],
  press: ['DHOBI GHAT PRESS', 'धोबी घाट · कपड़े प्रेस ₹8', ['#1f5fa8', '#143f78'], '#ffffff', { ink: '#ffe25a' }],
  tailor: ['SILAI GHAR TAILORS', 'सिलाई घर · लेडीज़ · जेंट्स', ['#f6e8c8', '#e8d29c'], '#7a1f4a', { ink: '#23408f' }],
  tiffin: ['MAA KA TIFFIN', 'माँ का टिफ़िन · घर का खाना', ['#ff9a1f', '#f07a08'], '#ffffff', { stroke: '#8a3a00', mark: 'leaf' }],
  chicken: ['DESI MURGA CORNER', 'देसी मुर्गा · चिकन · मटन', ['#c4161c', '#8c0d12'], '#ffe25a', { ink: '#ffffff' }],
  paan: ['PAAN PURAN', 'पान पुराण · कोल्ड ड्रिंक', ['#0f7a3c', '#0a552a'], '#ffe25a', { ink: '#ffffff', mark: 'leaf' }],
  pg: ['CHIDIYA GHAR PG', 'BOYS · GIRLS · AC · MEALS', ['#fff3d0', '#ffe29a'], '#8c1420', { sub: 'BOYS · GIRLS · AC · MEALS', ink: '#1f3f7a' }],
  rent: ['ROOM KIRAYE PAR', 'कमरा किराये पर उपलब्ध है', ['#ffd21a', '#f5b800'], '#141414', { hiFirst: 1, ink: '#141414' }],
  cyber: ['PATANG CYBER CAFE', 'आधार · पैन · टिकट · प्रिंट', ['#0a3a7a', '#062551'], '#ffffff', { ink: '#8fe0ff', mark: 'bolt' }],
};
/** What the gali's houses need besides: steel doors and gates, a balcony's cage, an empty window, the lane's own name. */
function gali(add) {
  for (const [k, v] of Object.entries(LANE)) add('b_' + k, 4.6, 1.05, (g, e, w, h, r) => board(g, e, w, h, r, v));
  const panel = (g, x, y, w, h) => {
    box(g, x, y, w, h, 'rgba(0,0,0,0.26)');
    box(g, x + 2, y + 2, w - 2, h - 2, 'rgba(255,255,255,0.13)');
    box(g, x + 3, y + 3, w - 6, h - 6, 'rgba(0,0,0,0.05)');
  };
  // a house's steel door: one leaf and a half, pressed panels, a barred light over them, its bolt and lock
  for (const [k, f, f2] of [['door_red', '#7a2b24', '#5e1f1a'], ['door_blue', '#2f5a74', '#234458'], ['door_grey', '#5e6668', '#474e50']]) add(k, 1.1, 2.3, (g, e, w, h, r) => {
    box(g, 0, 0, w, h, f2);
    box(g, 5, 5, w - 10, h - 5, f);
    box(g, 9, 9, w - 18, h * 0.16, '#15181a');
    for (let q = 0; q < 9; q++) box(g, 9 + (q * (w - 18)) / 8 - 1, 9, 2.4, h * 0.16, f2);
    for (const [a, b] of [[0.09, 0.6], [0.65, 0.91]]) for (const [c, d] of [[0.21, 0.5], [0.54, 0.72], [0.76, 0.95]]) panel(g, w * a, h * c, w * (b - a), h * (d - c));
    box(g, w * 0.62, h * 0.18, 2.2, h * 0.82, 'rgba(0,0,0,0.55)');
    box(g, w * 0.55, h * 0.51, w * 0.16, 5, '#c9ccca');
    box(g, w * 0.585, h * 0.53, 8, 11, '#c8a24a');
    runs(g, 0, 0, w, h, r, 9, 0.26, '70,44,26');
    g.fillStyle = lin(g, 0, h * 0.8, 0, h, ['rgba(120,96,70,0)', 'rgba(120,96,70,0.42)']);
    g.fillRect(0, h * 0.8, w, h * 0.2);
    void e;
  });
  // an old wooden one, its two leaves in squares, a chain across
  add('door_wood', 1.3, 2.2, (g, e, w, h, r) => {
    box(g, 0, 0, w, h, '#3e2716');
    for (const x of [0.06, 0.52]) {
      box(g, w * x, h * 0.04, w * 0.42, h * 0.96, '#6e4726');
      for (let j = 0; j < 5; j++) for (let i = 0; i < 2; i++) panel(g, w * (x + 0.03 + i * 0.19), h * (0.07 + j * 0.185), w * 0.17, h * 0.15);
    }
    box(g, w * 0.4, h * 0.47, w * 0.2, 4, '#b9a26a');
    runs(g, 0, 0, w, h, r, 16, 0.24, '40,24,12');
    void e;
  });
  // a yard's gate: two leaves of sheet steel under a barred top
  for (const [k, f, f2] of [['gate_green', '#2f5a44', '#c8a24a'], ['gate_black', '#2a2d30', '#c8a24a'], ['gate_blue', '#2a5f94', '#dfe3e4']]) add(k, 3, 2.3, (g, e, w, h, r) => {
    box(g, 0, 0, w, h, '#14181a');
    for (let q = 0; q <= 26; q++) box(g, (q * (w - 4)) / 26, 0, 4, h * 0.36, f);
    for (let q = 0; q < 26; q++) box(g, ((q + 0.5) * (w - 4)) / 26 + 0.4, h * 0.08, 3.4, 9, f2);
    for (const y of [0, 0.17, 0.33]) box(g, 0, h * y, w, 7, f);
    box(g, 0, h * 0.35, w, h * 0.65, f);
    for (const x of [0.02, 0.27, 0.52, 0.77]) for (const [c, d] of [[0.39, 0.64], [0.67, 0.93]]) {
      panel(g, w * x, h * c, w * 0.21, h * (d - c));
      ring2(g, w * (x + 0.105), h * (c + d) * 0.5, h * 0.05, f2);
    }
    box(g, w * 0.5 - 2, 0, 4, h, 'rgba(0,0,0,0.6)');
    box(g, w * 0.44, h * 0.61, w * 0.12, 6, '#c9ccca');
    runs(g, 0, 0, w, h, r, 22, 0.24, '80,50,28');
    g.fillStyle = lin(g, 0, h * 0.82, 0, h, ['rgba(126,102,74,0)', 'rgba(126,102,74,0.46)']);
    g.fillRect(0, h * 0.82, w, h * 0.18);
    void e;
  });
  // an opening with no window in it yet: block walls in the dark
  add('w_void', 1.4, 1.4, (g, e, w, h) => {
    box(g, 0, 0, w, h, '#1b1a19');
    for (let j = 0; j < 7; j++) for (let i = -1; i < 4; i++) box(g, (i + (j % 2) * 0.5) * w * 0.28 + 1, j * h * 0.145 + 1, w * 0.28 - 2, h * 0.145 - 2, j < 5 ? '#2b2826' : '#33302c');
    g.fillStyle = lin(g, 0, 0, 0, h, ['rgba(0,0,0,0.6)', 'rgba(0,0,0,0.1)']);
    g.fillRect(0, 0, w, h);
    void e;
  });
  // the lane's name on its arch, what is painted on a side lane's gate
  [['gali_4', 'गली नं. 4', 'GALI NO. 4 · MAHIPALPUR'], ['gali_7', 'गली नं. 7', 'GALI NO. 7 · MAHIPALPUR'], ['gali_9', 'गली नं. 9', 'GALI NO. 9 · MAHIPALPUR']].forEach(([k, a, b]) => add(k, 2.6, 0.62, (g, e, w, h, r) => {
    both(g, e, (c) => {
      box(c, 0, 0, w, h, '#14509a');
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.4;
      c.strokeRect(4, 4, w - 8, h - 8);
      say(c, a, w / 2, h * 0.36, w * 0.8, h * 0.42, '#ffffff', { font: HINDI });
      say(c, b, w / 2, h * 0.74, w * 0.84, h * 0.24, '#ffffff', { weight: 700 });
    }, 0.12);
    runs(g, 0, 0, w, h, r, 9, 0.2, '90,60,30');
  }));
  add('no_way', 1.5, 0.8, (g, e, w, h, r) => {
    box(g, 0, 0, w, h, '#f1ede2');
    say(g, 'यह आम रास्ता', w / 2, h * 0.24, w * 0.86, h * 0.27, '#b5161c', { font: HINDI });
    say(g, 'नहीं है', w / 2, h * 0.52, w * 0.86, h * 0.27, '#b5161c', { font: HINDI });
    say(g, 'NO THOROUGHFARE', w / 2, h * 0.82, w * 0.86, h * 0.17, '#1c1c1e');
    runs(g, 0, 0, w, h, r, 8, 0.3, '90,60,30');
    void e;
  });
  // ---- cut out
  add('gate_bars', 2.4, 2.3, (g, e, w, h) => {
    g.clearRect(-4, -4, w + 8, h + 8);
    const f = '#2c5f86', f2 = '#3a739c';
    for (let q = 0; q <= 15; q++) box(g, (q * (w - 5)) / 15, h * (q % 2 ? 0.02 : 0.06), 5, h, f);
    for (const y of [0.09, 0.3, 0.62, 0.95]) box(g, 0, h * y, w, 8, f2);
    box(g, 0, h * 0.64, w, h * 0.32, f);
    for (const x of [0.03, 0.52]) box(g, w * x, h * 0.67, w * 0.45, h * 0.26, f2);
    void e;
  });
  add('cage', 2.4, 2.6, (g, e, w, h) => {
    g.clearRect(-4, -4, w + 8, h + 8);
    for (let q = 0; q <= 18; q++) box(g, (q * (w - 3.4)) / 18, 0, 3.4, h, '#4b5154');
    for (const y of [0, 0.2, 0.4, 0.6, 0.8, 0.985]) box(g, 0, h * y, w, 4.4, '#565d60');
    void e;
  });
  stops(add, STOPS);
}
/** The bus shelters': a name along the front (names: { key: [Hindi, English] }), the flag at the near end, the routes on the back. */
export function stops(add, names) {
  for (const [k, [hi, en]] of Object.entries(names)) add(k, 4.2, 0.44, (g, e, w, h, r) => {
    both(g, e, (c) => {
      box(c, 0, 0, w, h, BUS_BLUE);
      box(c, h * 0.16, h * 0.13, h * 1.02, h * 0.74, '#ffffff');
      bus(c, h * 0.24, h * 0.2, h * 0.86, '#14181f', '#ffffff');
      say(c, hi, h * 1.45 + (w - h * 1.6) * 0.25, h * 0.52, (w - h * 1.6) * 0.46, h * 0.62, '#ffffff', { font: HINDI, weight: 700 });
      say(c, en, h * 1.45 + (w - h * 1.6) * 0.75, h * 0.53, (w - h * 1.6) * 0.46, h * 0.5, '#ffffff', { weight: 700 });
    }, 0.55);
    flecks(g, 0, 0, w, h, r, 60, 0.14, 0.06);
  });
  add('bus_flag', 0.62, 0.9, (g, e, w, h) => both(g, e, (c) => {
    box(c, 0, 0, w, h, '#ffffff');
    box(c, w * 0.04, w * 0.04, w * 0.92, h - w * 0.08, BUS_BLUE);
    box(c, w * 0.15, h * 0.09, w * 0.7, h * 0.42, '#ffffff');
    bus(c, w * 0.21, h * 0.15, w * 0.58, '#14181f', '#ffffff');
    say(c, 'बस स्टॉप', w / 2, h * 0.67, w * 0.8, h * 0.17, '#ffffff', { font: HINDI });
    say(c, 'BUS STOP', w / 2, h * 0.85, w * 0.8, h * 0.13, '#ffffff');
  }, 0.4));
  add('bus_map', 1.5, 1.15, (g, e, w, h, r) => {
    both(g, e, (c) => {
      box(c, 0, 0, w, h, '#f6f5ef');
      box(c, 0, 0, w, h * 0.17, BUS_BLUE);
      say(c, 'बस मार्ग', w * 0.24, h * 0.09, w * 0.36, h * 0.12, '#ffffff', { font: HINDI });
      say(c, 'BUS ROUTES', w * 0.68, h * 0.095, w * 0.5, h * 0.1, '#ffffff');
      [['112', '#d7352a'], ['212', '#1f8a4c'], ['215', '#e08a12'], ['321', '#7a3fa0'], ['111A', '#1a62c4']].forEach(([n, f], i) => {
        const y = h * (0.28 + i * 0.145);
        box(c, w * 0.04, y - h * 0.045, w * 0.14, h * 0.09, f);
        say(c, n, w * 0.11, y + h * 0.004, w * 0.12, h * 0.07, '#ffffff');
        box(c, w * 0.21, y - h * 0.009, w * 0.74, h * 0.018, f);
        for (let q = 0; q < 9; q++) {
          box(c, w * (0.215 + q * 0.09), y - h * 0.02, h * 0.04, h * 0.04, '#ffffff');
          box(c, w * (0.215 + q * 0.09) + h * 0.008, y - h * 0.012, h * 0.024, h * 0.024, f);
        }
      });
    }, 0.4);
    flecks(g, 0, 0, w, h, r, 60, 0.14, 0.06);
  });
}
/** The stops' names as the map has them, [Hindi, English]: gurugramPlan.js SHELTERS says which is whose. */
const STOPS = {
  n_phase3: ['फेज़ 3', 'Phase 3'],
  n_mgroad: ['एम.जी. रोड', 'M.G. Road'],
  n_cyber: ['साइबर सिटी', 'Cyber City'],
  n_sirhaul: ['सरहौल बॉर्डर', 'Sirhaul Border'],
  n_village: ['महिपालपुर गाँव', 'Mahipalpur Village'],
  n_cross: ['महिपालपुर क्रॉसिंग', 'Mahipalpur Crossing'],
};
const BUS_BLUE = '#14509e';
/** A bus from the side, w wide: its body, windows and door cut out in `paper`, two wheels. */
function bus(c, x, y, w, ink, paper) {
  const h = w * 0.56, q = w * 0.07;
  c.fillStyle = ink;
  c.beginPath();
  c.moveTo(x + q, y);
  c.lineTo(x + w - q, y);
  c.quadraticCurveTo(x + w, y, x + w, y + q);
  c.lineTo(x + w, y + h);
  c.lineTo(x, y + h);
  c.lineTo(x, y + q);
  c.quadraticCurveTo(x, y, x + q, y);
  c.fill();
  for (let i = 0; i < 4; i++) box(c, x + w * (0.07 + i * 0.19), y + h * 0.18, w * 0.15, h * 0.32, paper);
  box(c, x + w * 0.83, y + h * 0.18, w * 0.11, h * 0.66, paper);
  for (const u of [0.24, 0.7]) {
    c.fillStyle = paper;
    c.beginPath();
    c.arc(x + w * u, y + h, w * 0.115, 0, 7);
    c.fill();
    c.fillStyle = ink;
    c.beginPath();
    c.arc(x + w * u, y + h, w * 0.085, 0, 7);
    c.fill();
  }
}
const ring2 = (c, x, y, q, f) => {
  c.strokeStyle = f;
  c.lineWidth = 2;
  c.beginPath();
  c.arc(x, y, q, 0, 7);
  c.stroke();
};
