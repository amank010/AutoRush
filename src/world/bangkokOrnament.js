import { paintSheet, BRUSH } from './bangkokAtlas.js';

/**
 * The painted ornament of Yaowarat's gates, temples and hoardings, one sheet (bangkokMats.js: orn,
 * ornCut): the gates' beams (gold dragons after a flaming pearl on blue, lotus, coffers), their
 * name panels, left blank; Thai gables, windows and gilt work; railings; the building sites'
 * printed hoardings, the billboards and posters. All of it drawn here; every name on it invented.
 */
let SHEET = null;
export function ornamentSheet(lite = false) {
  if (SHEET && SHEET.lite === lite) return SHEET;
  return (SHEET = paintSheet(cells, lite, { W: 2048, ppm: 128 }));
}

const { box, lin, rad, pick, flecks } = BRUSH;
const TAU = Math.PI * 2;
export const THAI = '"Sukhumvit Set", "Thonburi", "Leelawadee UI", "Noto Sans Thai", Tahoma, sans-serif';
export const HAN = '"PingFang TC", "Heiti TC", "Microsoft JhengHei", "Noto Sans TC", "Noto Sans CJK TC", "Droid Sans Fallback", sans-serif';
export const HAN_SERIF = '"Songti TC", "STSong", "PMingLiU", "Noto Serif TC", "Noto Serif CJK TC", ' + HAN;
const LATIN = '"Avenir Next", "Segoe UI", "Helvetica Neue", Roboto, Arial, sans-serif';

const GOLD = ['#fbe08a', '#d79a2a', '#8a5312'];
const goldOf = (c, y0, y1) => lin(c, 0, y0, 0, y1, GOLD);
const clear = (c, w, h) => c.clearRect(-3, -3, w + 6, h + 6);

/** Text fitted into a width, centred at (x, y). */
export function fit(c, t, x, y, maxW, px, font, weight = 700) {
  c.font = `${weight} ${px}px ${font}`;
  const w = c.measureText(t).width;
  if (w > maxW) c.font = `${weight} ${(px * maxW) / w}px ${font}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(t, x, y);
}

/** A cloud's curl, gold-edged. */
function curl(c, x, y, r, dir, f, edge = '#e9b94c') {
  c.lineCap = 'round';
  for (const [w, s] of [[r * 0.62, '#0d1a34'], [r * 0.46, f], [r * 0.12, edge]]) {
    c.strokeStyle = s;
    c.lineWidth = w;
    c.beginPath();
    for (let k = 0; k <= 22; k++) {
      const t = k / 22, a = dir * t * 5.2, q = r * (1 - t * 0.72);
      const X = x + Math.cos(a) * q * dir, Y = y - Math.sin(Math.abs(a)) * q;
      if (k) c.lineTo(X, Y);
      else c.moveTo(X, Y);
    }
    c.stroke();
  }
}

/** A dragon in gold, its head at the end it is going to (dir 1: right). */
function dragon(c, x, y, w, h, dir, turns = 1.5, body = GOLD) {
  c.save();
  if (dir < 0) {
    c.translate(2 * x + w, 0);
    c.scale(-1, 1);
  }
  const P = (t) => [x + w * (0.04 + 0.82 * t), y + h * (0.52 + 0.3 * Math.sin(TAU * turns * t + 0.6) * (0.45 + 0.55 * Math.sin(Math.PI * t)))];
  const R = (t) => h * 0.135 * Math.pow(Math.sin(Math.PI * (0.06 + 0.8 * t)), 0.65);
  const n = 70;
  // its mane along the back, red and orange
  for (let k = 2; k < n - 4; k += 2) {
    const t = k / n, [a, b] = P(t), [a2, b2] = P(t + 0.012), l = Math.hypot(a2 - a, b2 - b) || 1, r = R(t);
    const nx = (b2 - b) / l, ny = -(a2 - a) / l;
    c.fillStyle = k % 4 ? '#c8421f' : '#ee8a2c';
    c.beginPath();
    c.moveTo(a + nx * r * 0.7 - ny * r * 0.5, b + ny * r * 0.7 + nx * r * 0.5);
    c.lineTo(a + nx * r * 1.95 - (a2 - a) * 1.6, b + ny * r * 1.95 - (b2 - b) * 1.6);
    c.lineTo(a + nx * r * 0.7 + ny * r * 0.5, b + ny * r * 0.7 - nx * r * 0.5);
    c.fill();
  }
  // the legs, their claws
  for (const [t, d] of [[0.26, 1], [0.42, -1], [0.64, 1], [0.78, -1]]) {
    const [a, b] = P(t), r = R(t);
    for (const [q, f] of [[r * 0.95, '#3a1d06'], [r * 0.66, '#e2a838']]) {
      c.strokeStyle = f;
      c.lineWidth = q;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(a, b);
      c.quadraticCurveTo(a + r * 1.7, b + d * r * 1.2, a + r * 1.2, b + d * r * 2.5);
      c.stroke();
    }
    c.strokeStyle = '#f7d676';
    c.lineWidth = Math.max(1.4, r * 0.2);
    for (let v = -1; v <= 2; v++) {
      c.beginPath();
      c.moveTo(a + r * 1.2, b + d * r * 2.5);
      c.lineTo(a + r * (1.2 + v * 0.55), b + d * r * 3.2);
      c.stroke();
    }
  }
  for (const [e, f] of [[2.6, '#3a1d06'], [0, null]]) for (let k = 0; k <= n; k++) {
    const t = k / n, [a, b] = P(t), r = R(t) + e;
    c.fillStyle = f || lin(c, a, b - r, a, b + r, body);
    c.beginPath();
    c.arc(a, b, r, 0, TAU);
    c.fill();
  }
  // scales, the belly
  for (let k = 3; k < n - 2; k += 2) {
    const [a, b] = P(k / n), r = R(k / n);
    c.strokeStyle = 'rgba(110,58,8,0.75)';
    c.lineWidth = Math.max(0.8, r * 0.13);
    c.beginPath();
    c.arc(a - r * 0.3, b, r * 0.72, -1.1, 1.1);
    c.stroke();
  }
  // the tail's flame
  const [ta, tb] = P(0);
  c.strokeStyle = '#ee8a2c';
  c.lineWidth = h * 0.03;
  for (const d of [-1, 0, 1]) {
    c.beginPath();
    c.moveTo(ta, tb);
    c.quadraticCurveTo(ta - w * 0.02, tb + d * h * 0.1, ta - w * 0.045, tb + d * h * 0.2);
    c.stroke();
  }
  // the head: horns, brow, open jaw, whiskers
  const [a, b] = P(1), s = h * 0.2;
  c.strokeStyle = '#f7d676';
  c.lineWidth = s * 0.16;
  for (const q of [0, 0.28]) {
    c.beginPath();
    c.moveTo(a - s * 0.1, b - s * 0.5);
    c.quadraticCurveTo(a - s * (0.9 + q), b - s * 1.1, a - s * (1.4 + q), b - s * (1.2 - q));
    c.stroke();
  }
  for (let k = 0; k < 7; k++) {
    c.strokeStyle = k % 2 ? '#c8421f' : '#ee8a2c';
    c.lineWidth = s * 0.17;
    c.beginPath();
    c.moveTo(a - s * 0.3, b + s * (k * 0.2 - 0.6));
    c.quadraticCurveTo(a - s * 0.9, b + s * (k * 0.3 - 0.7), a - s * 1.4, b + s * (k * 0.36 - 0.8));
    c.stroke();
  }
  for (const [e, f] of [[2.4, '#3a1d06'], [0, goldOf(c, b - s, b + s)]]) {
    c.fillStyle = f;
    c.beginPath();
    c.ellipse(a, b - s * 0.08, s * 0.68 + e, s * 0.6 + e, 0, 0, TAU);
    c.fill();
    c.beginPath();
    c.moveTo(a + s * 0.2, b - s * 0.55 - e);
    c.quadraticCurveTo(a + s * 1.0, b - s * 0.6 - e, a + s * 1.5 + e, b - s * 0.45);
    c.lineTo(a + s * 1.45 + e, b - s * 0.02 + e);
    c.lineTo(a + s * 0.5, b + s * 0.1 + e);
    c.lineTo(a + s * 1.2 + e, b + s * 0.5);
    c.lineTo(a + s * 1.1, b + s * 0.72 + e);
    c.lineTo(a, b + s * 0.56 + e);
    c.fill();
  }
  c.fillStyle = '#a41414';
  c.beginPath();
  c.moveTo(a + s * 0.5, b + s * 0.06);
  c.lineTo(a + s * 1.3, b - s * 0.02);
  c.lineTo(a + s * 1.05, b + s * 0.42);
  c.fill();
  c.fillStyle = '#fff6d8';
  c.beginPath();
  c.arc(a + s * 0.34, b - s * 0.3, s * 0.17, 0, TAU);
  c.fill();
  c.fillStyle = '#200';
  c.beginPath();
  c.arc(a + s * 0.38, b - s * 0.29, s * 0.09, 0, TAU);
  c.fill();
  c.strokeStyle = '#f7d676';
  c.lineWidth = s * 0.08;
  c.beginPath();
  c.moveTo(a + s * 1.4, b - s * 0.3);
  c.bezierCurveTo(a + s * 2.1, b - s * 0.9, a + s * 2.0, b + s * 0.2, a + s * 2.6, b - s * 0.3);
  c.stroke();
  c.restore();
}

/** The pearl they are after, in its flames. */
function pearl(c, x, y, r) {
  for (let k = 0; k < 9; k++) {
    const a = -Math.PI * (0.08 + (0.84 * k) / 8);
    c.fillStyle = k % 2 ? '#f0b63c' : '#d9481f';
    c.beginPath();
    c.moveTo(x + Math.cos(a - 0.24) * r, y + Math.sin(a - 0.24) * r);
    c.lineTo(x + Math.cos(a) * r * (k % 2 ? 1.75 : 2.15), y + Math.sin(a) * r * (k % 2 ? 1.75 : 2.15));
    c.lineTo(x + Math.cos(a + 0.24) * r, y + Math.sin(a + 0.24) * r);
    c.fill();
  }
  c.fillStyle = rad(c, x - r * 0.3, y - r * 0.3, r * 1.4, '#fff4cf', '#c97d14');
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
  c.strokeStyle = '#7a3c08';
  c.lineWidth = r * 0.12;
  c.stroke();
}

/** A flower, petals n, two rings. */
function flower(c, x, y, r, n, a, b, mid = '#fbe08a') {
  for (const [q, f, o] of [[1, a, 0], [0.62, b, 0.5]]) for (let k = 0; k < n; k++) {
    const t = ((k + o) / n) * TAU;
    c.fillStyle = f;
    c.beginPath();
    c.ellipse(x + Math.cos(t) * r * q * 0.58, y + Math.sin(t) * r * q * 0.58, r * q * 0.44, r * q * 0.24, t, 0, TAU);
    c.fill();
    c.strokeStyle = 'rgba(20,10,0,0.35)';
    c.lineWidth = Math.max(0.8, r * 0.03);
    c.stroke();
  }
  c.fillStyle = mid;
  c.beginPath();
  c.arc(x, y, r * 0.2, 0, TAU);
  c.fill();
}

/** Gilt mouldings round a cell: rings of [width, colour] from the outside in. Returns how far in they came. */
function rings(c, w, h, list, at = 0) {
  let o = at;
  for (const [q, f] of list) {
    c.fillStyle = f;
    c.fillRect(o, o, w - 2 * o, q);
    c.fillRect(o, h - o - q, w - 2 * o, q);
    c.fillRect(o, o, q, h - 2 * o);
    c.fillRect(w - o - q, o, q, h - 2 * o);
    o += q;
  }
  return o;
}
/** A key fret along a line, unit s. */
function fret(c, x, y, w, s, f, vertical = false) {
  c.save();
  c.translate(x, y);
  if (vertical) {
    c.rotate(Math.PI / 2);
    c.scale(1, -1);
  }
  c.strokeStyle = f;
  c.lineWidth = s * 0.16;
  c.lineJoin = 'miter';
  c.lineCap = 'butt';
  const n = Math.max(1, Math.round(w / (s * 1.2))), q = w / n;
  for (let k = 0; k < n; k++) {
    const X = k * q;
    c.beginPath();
    c.moveTo(X, s * 0.9);
    c.lineTo(X, s * 0.1);
    c.lineTo(X + q * 0.8, s * 0.1);
    c.lineTo(X + q * 0.8, s * 0.7);
    c.lineTo(X + q * 0.34, s * 0.7);
    c.lineTo(X + q * 0.34, s * 0.4);
    c.lineTo(X + q * 0.56, s * 0.4);
    c.stroke();
  }
  c.beginPath();
  c.moveTo(0, s * 0.9);
  c.lineTo(w, s * 0.9);
  c.stroke();
  c.restore();
}

// ------------------------------------------------------------------ the gates

const beamDragon = (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, lin(g, 0, 0, 0, h, ['#1d3b8f', '#122a6b', '#1a378a']));
  for (let k = 0; k < 11; k++) curl(g, w * (0.04 + 0.092 * k), h * (k % 2 ? 0.26 : 0.8), h * 0.075, k % 2 ? 1 : -1, pick(['#2f7a4f', '#3b8fa8', '#a8322c'], r));
  dragon(g, w * 0.03, h * 0.12, w * 0.41, h * 0.76, 1);
  dragon(g, w * 0.56, h * 0.12, w * 0.41, h * 0.76, -1);
  pearl(g, w * 0.5, h * 0.56, h * 0.13);
  bandEdges(g, w, h);
};
function bandEdges(g, w, h) {
  for (const [y, q, f] of [[0, 0.05, '#7c1713'], [0.05, 0.028, '#e6b13e'], [0.92, 0.028, '#e6b13e'], [0.948, 0.06, '#7c1713']]) box(g, -3, y * h, w + 6, q * h, f);
  for (let k = 0; k < w / (h * 0.12); k++) {
    g.fillStyle = k % 2 ? '#2f7a4f' : '#f0c75a';
    for (const y of [0.105, 0.885]) {
      g.beginPath();
      g.arc((k + 0.5) * h * 0.12, y * h, h * 0.018, 0, TAU);
      g.fill();
    }
  }
}
const beamLotus = (g, e, w, h) => {
  box(g, -3, -3, w + 6, h + 6, lin(g, 0, 0, 0, h, ['#1f6a58', '#15503f']));
  for (const [q, f] of [[0.98, '#e6b13e'], [0.94, '#16307c'], [0.76, '#e6b13e'], [0.72, '#a8241f']]) {
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(w * (0.5 - 0.5 * q), h / 2);
    g.lineTo(w * 0.5 - w * 0.3 * q, h * (0.5 - 0.42 * q));
    g.lineTo(w * 0.5 + w * 0.3 * q, h * (0.5 - 0.42 * q));
    g.lineTo(w * (0.5 + 0.5 * q), h / 2);
    g.lineTo(w * 0.5 + w * 0.3 * q, h * (0.5 + 0.42 * q));
    g.lineTo(w * 0.5 - w * 0.3 * q, h * (0.5 + 0.42 * q));
    g.fill();
  }
  flower(g, w / 2, h / 2, h * 0.27, 8, '#f3c651', '#fff0c0', '#c8421f');
  for (const s of [-1, 1]) {
    g.strokeStyle = '#f3c651';
    g.lineWidth = h * 0.035;
    g.beginPath();
    g.moveTo(w / 2 + s * h * 0.28, h / 2);
    g.bezierCurveTo(w / 2 + s * h * 0.45, h * 0.24, w / 2 + s * h * 0.62, h * 0.78, w / 2 + s * h * 0.78, h * 0.5);
    g.stroke();
  }
  bandEdges(g, w, h);
};
const coffer = (g, e, w, h) => {
  box(g, -3, -3, w + 6, h + 6, '#7c1713');
  const o = rings(g, w, h, [[w * 0.035, '#e6b13e'], [w * 0.04, '#1f6a58'], [w * 0.02, '#e6b13e']]);
  box(g, o, o, w - 2 * o, h - 2 * o, rad(g, w / 2, h / 2, w * 0.6, '#2849a6', '#10245c'));
  g.strokeStyle = '#e6b13e';
  g.lineWidth = w * 0.03;
  g.beginPath();
  g.arc(w / 2, h / 2, w * 0.33, 0, TAU);
  g.stroke();
  // a phoenix, round on itself
  for (let k = 0; k < 7; k++) {
    const a = 0.6 + k * 0.42;
    g.strokeStyle = k % 2 ? '#ee8a2c' : '#f7d676';
    g.lineWidth = w * 0.042;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(w / 2 + Math.cos(a) * w * 0.04, h / 2 + Math.sin(a) * w * 0.04, w * (0.12 + k * 0.024), a, a + 2.4 - k * 0.12);
    g.stroke();
  }
  g.fillStyle = '#d9481f';
  g.beginPath();
  g.arc(w * 0.5, h * 0.43, w * 0.055, 0, TAU);
  g.fill();
  for (const [x, y] of [[0.18, 0.18], [0.82, 0.18], [0.18, 0.82], [0.82, 0.82]]) flower(g, w * x, h * y, w * 0.075, 6, '#f3c651', '#fff0c0', '#a8241f');
};
/** A name's panel, its frames of fret and scroll, the field left blank. */
const namePanel = (field, ground, line) => (g, e, w, h) => {
  const s = Math.min(w, h);
  box(g, -3, -3, w + 6, h + 6, '#7c1713');
  let o = rings(g, w, h, [[s * 0.022, '#e6b13e'], [s * 0.012, '#5a0f0c']]);
  const q = s * 0.075;
  box(g, o, o, w - 2 * o, h - 2 * o, ground);
  fret(g, o + 2, o + 1, w - 2 * o - 4, q, line);
  fret(g, o + 2, h - o - q - 1, w - 2 * o - 4, q, line);
  fret(g, o + 1, o + q, h - 2 * o - 2 * q, q, line, true);
  fret(g, w - o - q - 1, o + q, h - 2 * o - 2 * q, q, line, true);
  o = rings(g, w, h, [[s * 0.018, '#e6b13e'], [s * 0.012, '#1f6a58']], o + q + 2);
  const b = s * 0.13;
  box(g, o, o, w - 2 * o, h - 2 * o, lin(g, 0, 0, 0, h, ['#1d3b8f', '#10245c']));
  const n = Math.max(3, Math.round((w - 2 * o) / (b * 1.25))), m = Math.max(2, Math.round((h - 2 * o - 2 * b) / (b * 1.25)));
  for (let k = 0; k < n; k++) for (const y of [o + b / 2, h - o - b / 2]) flower(g, o + ((k + 0.5) * (w - 2 * o)) / n, y, b * 0.42, 8, k % 2 ? '#f3c651' : '#ee8a2c', '#fff0c0', '#a8241f');
  for (let k = 0; k < m; k++) for (const x of [o + b / 2, w - o - b / 2]) flower(g, x, o + b + ((k + 0.5) * (h - 2 * o - 2 * b)) / m, b * 0.42, 8, k % 2 ? '#ee8a2c' : '#f3c651', '#fff0c0', '#a8241f');
  o = rings(g, w, h, [[s * 0.022, '#f0c75a'], [s * 0.012, '#6a3a08'], [s * 0.012, '#f0c75a']], o + b);
  box(g, o, o, w - 2 * o, h - 2 * o, rad(g, w / 2, h / 2, w * 0.6, field[0], field[1]));
  g.strokeStyle = 'rgba(240,199,90,0.55)';
  g.lineWidth = s * 0.008;
  g.strokeRect(o + s * 0.03, o + s * 0.03, w - 2 * o - s * 0.06, h - 2 * o - s * 0.06);
};
const strip = (g, e, w, h) => {
  const n = 8, q = w / n;
  for (let k = 0; k < n; k++) {
    box(g, k * q, -3, q + 1, h + 6, k % 2 ? '#1f6a58' : '#1d3b8f');
    g.fillStyle = '#e6b13e';
    g.beginPath();
    g.moveTo(k * q, h * 0.16);
    g.quadraticCurveTo(k * q + q * 0.5, h * 1.1, k * q + q, h * 0.16);
    g.lineTo(k * q + q, h * 0.3);
    g.quadraticCurveTo(k * q + q * 0.5, h * 1.28, k * q, h * 0.3);
    g.fill();
    flower(g, k * q + q / 2, h * 0.36, h * 0.17, 6, k % 2 ? '#f3c651' : '#ee8a2c', '#fff0c0', '#a8241f');
  }
  box(g, -3, -3, w + 6, h * 0.1 + 3, '#a8241f');
  box(g, -3, h * 0.9, w + 6, h * 0.1 + 3, '#e6b13e');
};
/** The carved piece in the corner of a post and its beam (the square corner top left). */
const brace = (g, e, w, h) => {
  clear(g, w, h);
  g.fillStyle = '#0f2660';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(w, 0);
  g.lineTo(w, h * 0.2);
  g.bezierCurveTo(w * 0.86, h * 0.16, w * 0.84, h * 0.4, w * 0.7, h * 0.36);
  g.bezierCurveTo(w * 0.56, h * 0.32, w * 0.56, h * 0.62, w * 0.42, h * 0.56);
  g.bezierCurveTo(w * 0.3, h * 0.52, w * 0.34, h * 0.82, w * 0.2, h * 0.8);
  g.bezierCurveTo(w * 0.12, h * 0.78, w * 0.14, h, 0, h);
  g.fill();
  g.save();
  g.clip();
  for (const [x, y, q, d, f] of [[0.18, 0.24, 0.13, 1, '#2f7a4f'], [0.44, 0.2, 0.12, -1, '#3b8fa8'], [0.68, 0.16, 0.1, 1, '#2f7a4f'], [0.16, 0.56, 0.12, -1, '#3b8fa8'], [0.38, 0.4, 0.09, 1, '#a8322c'], [0.9, 0.1, 0.07, -1, '#a8322c'], [0.09, 0.82, 0.08, 1, '#2f7a4f']]) curl(g, w * x, h * y, w * q, d, f);
  g.restore();
  g.strokeStyle = '#f0c75a';
  g.lineWidth = w * 0.022;
  g.beginPath();
  g.moveTo(w, h * 0.19);
  g.bezierCurveTo(w * 0.86, h * 0.15, w * 0.84, h * 0.39, w * 0.7, h * 0.35);
  g.bezierCurveTo(w * 0.56, h * 0.31, w * 0.56, h * 0.61, w * 0.42, h * 0.55);
  g.bezierCurveTo(w * 0.3, h * 0.51, w * 0.34, h * 0.81, w * 0.2, h * 0.79);
  g.bezierCurveTo(w * 0.12, h * 0.77, w * 0.14, h * 0.99, 0, h * 0.985);
  g.stroke();
};

// ------------------------------------------------------------------ the shrines

const lintel = (bg, t, th) => (g, e, w, h) => {
  box(g, -3, -3, w + 6, h + 6, lin(g, 0, 0, 0, h, bg));
  rings(g, w, h, [[h * 0.05, '#e6b13e'], [h * 0.03, '#2a0d08'], [h * 0.02, '#e6b13e']]);
  g.fillStyle = goldOf(g, h * 0.15, h * 0.7);
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 3;
  g.shadowOffsetY = 2;
  if (th) {
    fit(g, t.split('').join(' '), w / 2, h * 0.38, w * 0.8, h * 0.42, HAN_SERIF, 700);
    g.fillStyle = '#fbe6a6';
    fit(g, th, w / 2, h * 0.75, w * 0.8, h * 0.2, THAI, 600);
  } else fit(g, t.split('').join(' '), w / 2, h * 0.52, w * 0.8, h * 0.56, HAN_SERIF, 700);
  g.shadowColor = 'transparent';
};
/** A festival's banner: gold clouds and lanterns on red. */
const festival = (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, lin(g, 0, 0, w, h, ['#8e1240', '#b3171c', '#8e1240']));
  for (let k = 0; k < 16; k++) {
    const d = k % 2 ? 1 : -1; // (clear of the lettering)
    curl(g, w * (0.5 + d * (0.36 + r() * 0.13)), h * (0.42 + r() * 0.55), h * (0.05 + r() * 0.05), d, '#a51a35', '#e9b94c');
  }
  for (let k = 0; k < 9; k++) {
    const x = w * (0.06 + k * 0.11), q = h * 0.09, y = h * (0.2 + (k % 2) * 0.06);
    if (k > 2 && k < 6) continue;
    box(g, x - 1, 0, 2, y - q, '#f0c75a');
    g.fillStyle = rad(g, x, y, q * 1.3, '#ff7a3c', '#c81810');
    g.beginPath();
    g.ellipse(x, y, q * 1.05, q * 0.9, 0, 0, TAU);
    g.fill();
    box(g, x - q * 0.4, y - q, q * 0.8, q * 0.2, '#f0c75a');
    box(g, x - q * 0.4, y + q * 0.8, q * 0.8, q * 0.2, '#f0c75a');
    for (let v = -1; v < 2; v++) box(g, x + v * q * 0.2, y + q, 1.4, q * 0.8, '#f0c75a');
  }
  g.fillStyle = goldOf(g, h * 0.2, h * 0.62);
  fit(g, '新 年 快 樂', w / 2, h * 0.4, w * 0.4, h * 0.34, HAN_SERIF, 700);
  g.fillStyle = '#fff3d6';
  fit(g, 'สวัสดีปีใหม่  ·  เฮง เฮง เฮง', w / 2, h * 0.76, w * 0.66, h * 0.16, THAI, 700);
};
const foliage = (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, '#e9eef0');
  for (let k = 0; k < 90; k++) {
    const x = r() * w, y = h * (0.35 + r() * 0.7), q = h * (0.1 + r() * 0.24), a = -Math.PI / 2 + (r() - 0.5) * 1.6;
    g.fillStyle = pick(['rgba(42,92,132,0.7)', 'rgba(96,148,178,0.6)', 'rgba(30,64,104,0.7)', 'rgba(150,186,204,0.6)'], r);
    g.beginPath();
    g.ellipse(x + Math.cos(a) * q * 0.5, y + Math.sin(a) * q * 0.5, q * 0.6, q * 0.16, a, 0, TAU);
    g.fill();
  }
};
const redRail = (g, e, w, h) => {
  clear(g, w, h);
  const n = 10, q = w / n;
  for (let k = 0; k < n; k++) {
    const x = (k + 0.5) * q;
    box(g, x - 4, h * 0.12, 8, h * 0.86, lin(g, x - 4, 0, x + 4, 0, ['#e03a2c', '#a5140f']));
    g.fillStyle = goldOf(g, 0, h * 0.16);
    g.beginPath();
    g.moveTo(x, 0);
    g.quadraticCurveTo(x + 9, h * 0.09, x + 3, h * 0.14);
    g.lineTo(x - 3, h * 0.14);
    g.quadraticCurveTo(x - 9, h * 0.09, x, 0);
    g.fill();
    g.strokeStyle = '#f0c75a';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(x + q / 2, h * 0.5, q * 0.32, 0, TAU);
    g.stroke();
  }
  for (const y of [0.24, 0.36, 0.64, 0.9]) box(g, -3, y * h, w + 6, h * 0.05, '#c81e16');
};
const redPanel = (g, e, w, h) => {
  box(g, -3, -3, w + 6, h + 6, '#a5140f');
  const o = rings(g, w, h, [[h * 0.05, '#e6b13e'], [h * 0.03, '#7c1713']]);
  box(g, o, o, w - 2 * o, h - 2 * o, lin(g, 0, 0, 0, h, ['#c81e16', '#8e120d']));
  const s = h * 0.2;
  g.strokeStyle = '#f3dba0';
  g.lineWidth = h * 0.028;
  g.save();
  g.beginPath();
  g.rect(o + 3, o + 3, w - 2 * o - 6, h - 2 * o - 6);
  g.clip();
  for (let x = 0; x < w + s; x += s) for (let y = 0; y < h + s; y += s) {
    g.beginPath();
    g.moveTo(x, y - s / 2);
    g.lineTo(x + s / 2, y);
    g.lineTo(x, y + s / 2);
    g.lineTo(x - s / 2, y);
    g.closePath();
    g.stroke();
  }
  g.restore();
  g.fillStyle = '#8e120d';
  g.beginPath();
  g.arc(w / 2, h / 2, h * 0.28, 0, TAU);
  g.fill();
  g.strokeStyle = '#f0c75a';
  g.lineWidth = h * 0.04;
  g.stroke();
  flower(g, w / 2, h / 2, h * 0.24, 8, '#f3c651', '#fff0c0', '#a8241f');
};
const fretRail = (g, e, w, h) => {
  clear(g, w, h);
  const s = h * 0.62;
  fret(g, 4, h * 0.2, w - 8, s, '#23292b');
  for (const [y, q] of [[0.02, 0.08], [0.88, 0.08]]) box(g, -3, y * h, w + 6, q * h, '#23292b');
  for (const x of [0, w - 9]) box(g, x, 0, 9, h, '#1a1f21');
};

// ------------------------------------------------------------------ Thai work

/** A flame of Thai scroll: its foot at (x, y), size s, leaning a. */
function kranok(c, x, y, s, a, flip, f, edge = 'rgba(70,30,4,0.7)') {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  if (flip) c.scale(-1, 1);
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(-s * 0.5, -s * 0.05, -s * 0.52, -s * 0.52, -s * 0.12, -s * 0.5);
  c.bezierCurveTo(-s * 0.3, -s * 0.36, -s * 0.12, -s * 0.24, 0.02 * s, -s * 0.36);
  c.bezierCurveTo(s * 0.18, -s * 0.52, s * 0.02, -s * 0.78, s * 0.2, -s * 1.12);
  c.bezierCurveTo(s * 0.2, -s * 0.84, s * 0.46, -s * 0.66, s * 0.4, -s * 0.34);
  c.bezierCurveTo(s * 0.36, -s * 0.1, s * 0.16, 0, 0, 0);
  c.fillStyle = f;
  c.fill();
  c.strokeStyle = edge;
  c.lineWidth = Math.max(1, s * 0.05);
  c.stroke();
  c.restore();
}
/** A gable's field: scroll in gold on glass mosaic, a flower at its heart; drawn for a triangle, apex at the top middle. */
const thaiGable = (a, b, blaze) => (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, rad(g, w / 2, h * 0.75, w * 0.6, a, b));
  // the mosaic's glint
  for (let k = 0; k < 2600; k++) {
    g.fillStyle = `rgba(255,255,255,${r() * 0.16})`;
    g.fillRect(r() * w, r() * h, 2, 2);
  }
  const G = lin(g, 0, h * 0.1, 0, h, ['#fff0b4', '#eeb83e', '#b8761a']);
  const half = (y) => (w / 2) * (y / h);
  for (let row = 0; row < 6; row++) {
    const y = h * (0.97 - row * 0.135), H = half(y) * 0.86, s = h * 0.13;
    const n = Math.max(1, Math.round(H / (s * 0.66)));
    for (let k = 0; k < n; k++) for (const d of [-1, 1]) {
      const x = w / 2 + d * (((k + 0.55) / n) * H);
      kranok(g, x, y, s * (0.95 + 0.12 * r()), d * (0.25 + 0.3 * (k / n)), d < 0, G);
    }
  }
  flower(g, w / 2, h * 0.7, h * 0.15, 12, '#fff0b4', '#eeb83e', blaze);
  g.strokeStyle = G;
  g.lineWidth = h * 0.02;
  g.beginPath();
  g.arc(w / 2, h * 0.7, h * 0.18, 0, TAU);
  g.stroke();
  // the frame along the slopes and the foot
  for (const [o, q, f] of [[0, 0.055, '#d79a2a'], [0.055, 0.016, '#7a1f16'], [0.071, 0.016, '#fbe08a']]) {
    g.strokeStyle = f;
    g.lineWidth = q * h;
    const d = (o + q / 2) * h;
    g.beginPath();
    g.moveTo(d * 2.0, h - d);
    g.lineTo(w / 2, d * 1.4);
    g.lineTo(w - d * 2.0, h - d);
    g.closePath();
    g.stroke();
  }
};
const thaiWindow = (lit) => (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, '#efece2');
  // a gilt crown of a surround
  const G = lin(g, 0, 0, 0, h, ['#fff0b4', '#e0a62f', '#a8691a']);
  g.fillStyle = G;
  g.beginPath();
  g.moveTo(w * 0.5, 0);
  g.quadraticCurveTo(w * 0.56, h * 0.13, w * 0.78, h * 0.2);
  g.quadraticCurveTo(w * 0.94, h * 0.24, w * 0.95, h * 0.34);
  g.lineTo(w * 0.95, h * 0.99);
  g.lineTo(w * 0.05, h * 0.99);
  g.lineTo(w * 0.05, h * 0.34);
  g.quadraticCurveTo(w * 0.06, h * 0.24, w * 0.22, h * 0.2);
  g.quadraticCurveTo(w * 0.44, h * 0.13, w * 0.5, 0);
  g.fill();
  for (let k = 0; k < 9; k++) kranok(g, w * (0.14 + 0.09 * k), h * 0.33, w * 0.13, (k - 4) * 0.16, k < 4, '#c98a24');
  const x = w * 0.2, y = h * 0.36, W = w * 0.6, H = h * 0.56;
  box(g, x - 4, y - 4, W + 8, H + 8, '#6a3a08');
  box(g, x, y, W, H, lit ? '#ffcf7d' : '#5a1512');
  if (lit) box(e, x, y, W, H, lin(e, 0, y, 0, y + H, ['#ffd890', '#b8772e']));
  else for (const d of [0, 1]) for (let k = 0; k < 5; k++) flower(g, x + W * (0.26 + d * 0.48), y + H * (0.1 + k * 0.2), w * 0.075, 8, '#e6b13e', '#fff0c0', '#5a1512');
  for (const c of [g, e]) box(c, x + W / 2 - 3, y, 6, H, c === g ? '#c98a24' : '#000');
  box(g, w * 0.02, h * 0.93, w * 0.96, h * 0.07, G);
  flecks(g, 0, 0, w, h, r, 60, 0.12, 0.2);
};
const marbleWindow = (g, e, w, h) => {
  box(g, -3, -3, w + 6, h + 6, '#e6e4dc');
  box(g, w * 0.1, h * 0.06, w * 0.8, h * 0.88, '#b9b6ab');
  box(g, w * 0.14, h * 0.09, w * 0.72, h * 0.82, lin(g, 0, 0, 0, h, ['#1a1c1e', '#3a3d3c']));
  for (let k = 0; k <= 5; k++) {
    const x = w * (0.14 + (0.72 * k) / 5);
    box(g, x - 3.5, h * 0.09, 7, h * 0.82, lin(g, x - 3.5, 0, x + 3.5, 0, ['#f6f4ec', '#a9a69b']));
  }
  for (const y of [0.34, 0.66]) box(g, w * 0.14, h * y, w * 0.72, 6, '#d5d2c7');
  box(e, w * 0.14, h * 0.09, w * 0.72, h * 0.82, '#3a2a14');
};
const goldCrest = (g, e, w, h) => {
  clear(g, w, h);
  const n = 5, q = w / n;
  for (let k = 0; k < n; k++) {
    const x = (k + 0.5) * q;
    g.fillStyle = lin(g, 0, 0, 0, h, ['#ffe9a4', '#d79a2a', '#8a5312']);
    g.beginPath();
    g.moveTo(x - q * 0.5, h);
    g.bezierCurveTo(x - q * 0.5, h * 0.62, x - q * 0.2, h * 0.6, x - q * 0.16, h * 0.34);
    g.quadraticCurveTo(x - q * 0.05, h * 0.2, x, 0);
    g.quadraticCurveTo(x + q * 0.05, h * 0.2, x + q * 0.16, h * 0.34);
    g.bezierCurveTo(x + q * 0.2, h * 0.6, x + q * 0.5, h * 0.62, x + q * 0.5, h);
    g.fill();
    g.strokeStyle = 'rgba(80,40,6,0.75)';
    g.lineWidth = 2.4;
    g.stroke();
    kranok(g, x, h * 0.92, h * 0.3, -0.3, true, '#a8691a');
    kranok(g, x, h * 0.92, h * 0.3, 0.3, false, '#a8691a');
  }
  box(g, -3, h * 0.93, w + 6, h * 0.07 + 3, '#c98a24');
};
const goldBand = (g, e, w, h) => {
  box(g, -3, -3, w + 6, h + 6, lin(g, 0, 0, 0, h, ['#ffe9a4', '#c98a24', '#7a4a10']));
  const n = 10, q = w / n;
  for (let k = 0; k < n; k++) {
    g.fillStyle = lin(g, 0, h * 0.2, 0, h * 0.9, ['#fff0b4', '#b8761a']);
    g.beginPath();
    g.moveTo((k + 0.5) * q, h * 0.92);
    g.quadraticCurveTo(k * q - q * 0.06, h * 0.6, (k + 0.5) * q, h * 0.16);
    g.quadraticCurveTo((k + 1) * q + q * 0.06, h * 0.6, (k + 0.5) * q, h * 0.92);
    g.fill();
    g.strokeStyle = 'rgba(80,40,6,0.8)';
    g.lineWidth = 2;
    g.stroke();
  }
  box(g, -3, -3, w + 6, h * 0.1 + 3, '#fff0b4');
  box(g, -3, h * 0.92, w + 6, h * 0.08 + 3, '#8a5312');
};

/** A tall window under a round head, its frames teal: the white corner house by Soi Mangkon. */
const tealWindow = (lit) => (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, '#f1efe6');
  const arch = (c, o) => {
    c.beginPath();
    c.moveTo(w * 0.1 + o, h * 0.96);
    c.lineTo(w * 0.1 + o, h * 0.27);
    c.quadraticCurveTo(w * 0.1 + o, h * 0.05 + o, w * 0.5, h * 0.05 + o);
    c.quadraticCurveTo(w * 0.9 - o, h * 0.05 + o, w * 0.9 - o, h * 0.27);
    c.lineTo(w * 0.9 - o, h * 0.96);
    c.closePath();
  };
  for (const [o, f] of [[-5, '#cfccbf'], [0, '#fbfaf4'], [6, '#1f6f74'], [13, lit ? '#ffd48a' : '#1c2a30']]) {
    g.fillStyle = f;
    arch(g, o);
    g.fill();
  }
  if (lit) {
    e.save();
    arch(e, 13);
    e.clip();
    box(e, 0, 0, w, h, lin(e, 0, 0, 0, h, ['#ffdf9e', '#a8692c']));
    e.restore();
  } else {
    g.save();
    arch(g, 13);
    g.clip();
    g.fillStyle = 'rgba(180,204,212,0.24)';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(w * 0.8, 0);
    g.lineTo(0, h * 0.7);
    g.fill();
    g.restore();
  }
  for (const c of [g, e]) {
    const f = c === g ? '#2c8388' : '#000';
    box(c, w * 0.5 - 4, h * 0.08, 8, h * 0.88, f);
    for (const y of [0.29, 0.52, 0.74]) box(c, w * 0.17, h * y, w * 0.66, 6, f);
    for (const x of [0.31, 0.67]) box(c, w * x, h * 0.3, 3, h * 0.66, f);
  }
  // the keystone, the sill
  box(g, w * 0.44, 0, w * 0.12, h * 0.1, '#dedacb');
  box(g, 0, h * 0.95, w, h * 0.05, '#fbfaf4');
  box(g, 0, h * 0.985, w, 3, 'rgba(70,64,52,0.4)');
  flecks(g, 0, 0, w, h, r, 30, 0.08, 0.1);
};

// ------------------------------------------------------------------ hoardings, billboards, posters

/** A developer's printed hoarding: panels, their joints, a drawn skyline, an invented scheme. */
const hoarding = (bg, ink, t1, t2, art) => (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, lin(g, 0, 0, w, h, bg));
  if (art === 'skyline') {
    for (let k = 0; k < 40; k++) {
      const x = w * (0.5 + r() * 0.5), q = w * (0.012 + r() * 0.03), H = h * (0.12 + r() * 0.5);
      box(g, x, h - H, q, H, `rgba(255,255,255,${0.05 + r() * 0.08})`);
    }
  } else if (art === 'leaves') {
    for (let k = 0; k < 70; k++) {
      const x = w * (0.76 + r() * 0.3), y = r() * h * 1.1, a = r() * TAU, q = h * (0.08 + r() * 0.2);
      g.fillStyle = pick(['rgba(30,88,58,0.75)', 'rgba(72,130,84,0.65)', 'rgba(18,58,42,0.8)', 'rgba(146,178,110,0.5)'], r);
      g.beginPath();
      g.ellipse(x, y, q, q * 0.3, a, 0, TAU);
      g.fill();
    }
  }
  g.fillStyle = ink;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  t1.split('|').forEach((t, k) => {
    g.font = `300 ${h * 0.15}px ${LATIN}`;
    g.fillText(t, w * 0.06, h * (0.26 + k * 0.17));
  });
  g.font = `600 ${h * 0.085}px ${THAI}`;
  g.fillText(t2, w * 0.06, h * 0.64);
  // the sheets' joints, their screws, the dirt splashed along the foot
  for (let k = 0; k <= 8; k++) box(g, (k * w) / 8 - 1, -3, 2, h + 6, 'rgba(0,0,0,0.28)');
  g.fillStyle = lin(g, 0, h * 0.86, 0, h, ['rgba(60,50,40,0)', 'rgba(60,50,40,0.5)']);
  g.fillRect(-3, h * 0.86, w + 6, h * 0.14 + 3);
};
const worksBoard = (g, e, w, h) => {
  box(g, -3, -3, w + 6, h + 6, '#e9e7df');
  box(g, 0, h * 0.18, w, h * 0.64, '#e4621b');
  g.fillStyle = '#f4f2ea';
  for (let k = 0; k < 3; k++) {
    const x = w * (0.2 + k * 0.26);
    g.beginPath();
    g.moveTo(x, h * 0.28);
    g.lineTo(x + w * 0.1, h * 0.28);
    g.lineTo(x + w * 0.2, h * 0.5);
    g.lineTo(x + w * 0.1, h * 0.72);
    g.lineTo(x, h * 0.72);
    g.lineTo(x + w * 0.1, h * 0.5);
    g.fill();
  }
};
/** A film's poster, eight metres by nine: a dragon boat under a big moon. */
const moonPoster = (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, lin(g, 0, 0, 0, h, ['#0d1c44', '#23407a', '#c0563a']));
  g.fillStyle = rad(g, w * 0.5, h * 0.36, w * 0.36, '#fff3c4', 'rgba(255,214,120,0)');
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffe9a8';
  g.beginPath();
  g.arc(w * 0.5, h * 0.36, w * 0.23, 0, TAU);
  g.fill();
  for (let k = 0; k < 9; k++) curl(g, r() * w, h * (0.42 + r() * 0.2), w * 0.05, r() < 0.5 ? 1 : -1, '#2d4f8e', '#9fb9e6');
  dragon(g, w * 0.08, h * 0.38, w * 0.86, h * 0.26, 1, 1.2, ['#ff9a5a', '#c8321f', '#6a0f0c']);
  // the water, the moon on it
  for (let k = 0; k < 40; k++) box(g, r() * w, h * (0.66 + r() * 0.16), w * (0.05 + r() * 0.2), 2, 'rgba(255,230,170,0.3)');
  g.fillStyle = '#fff3d6';
  g.shadowColor = 'rgba(0,0,0,0.7)';
  g.shadowBlur = 8;
  fit(g, 'พระจันทร์เหนือคลอง', w / 2, h * 0.1, w * 0.86, h * 0.075, THAI, 800);
  fit(g, 'MOON OVER THE KHLONG', w / 2, h * 0.87, w * 0.86, h * 0.07, LATIN, 800);
  fit(g, 'ฉายแล้ววันนี้  ·  NOW SHOWING', w / 2, h * 0.94, w * 0.7, h * 0.035, THAI, 600);
  g.shadowColor = 'transparent';
};
/** A cold drink, seven metres by nine and a half. */
const drinkBill = (bg, glass, t1, t2, t3) => (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, rad(g, w / 2, h * 0.55, h * 0.7, bg[0], bg[1]));
  for (let k = 0; k < 12; k++) {
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.beginPath();
    g.moveTo(w / 2, h * 0.56);
    g.arc(w / 2, h * 0.56, h, (k / 12) * TAU, (k / 12) * TAU + 0.26);
    g.fill();
  }
  const x = w / 2, y = h * 0.36, W = w * 0.4, H = h * 0.42;
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath();
  g.ellipse(x + 8, y + H + 6, W * 0.5, H * 0.05, 0, 0, TAU);
  g.fill();
  g.fillStyle = lin(g, x - W / 2, 0, x + W / 2, 0, glass);
  g.beginPath();
  g.moveTo(x - W * 0.5, y);
  g.lineTo(x + W * 0.5, y);
  g.lineTo(x + W * 0.38, y + H);
  g.lineTo(x - W * 0.38, y + H);
  g.fill();
  for (let k = 0; k < 9; k++) {
    g.save();
    g.translate(x + (r() - 0.5) * W * 0.66, y + H * (0.06 + r() * 0.34));
    g.rotate(r() * 1.5);
    box(g, -W * 0.09, -W * 0.09, W * 0.18, W * 0.18, 'rgba(255,255,255,0.4)');
    g.restore();
  }
  box(g, x - W * 0.42, y + 4, W * 0.07, H * 0.9, 'rgba(255,255,255,0.4)');
  g.strokeStyle = '#f4f0e6';
  g.lineWidth = W * 0.07;
  g.beginPath();
  g.moveTo(x + W * 0.05, y + H * 0.5);
  g.lineTo(x + W * 0.32, y - H * 0.26);
  g.stroke();
  g.fillStyle = '#ffffff';
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 5;
  fit(g, t1, w / 2, h * 0.12, w * 0.86, h * 0.1, THAI, 800);
  fit(g, t2, w / 2, h * 0.22, w * 0.8, h * 0.05, LATIN, 700);
  g.shadowColor = 'transparent';
  fit(g, t3, w / 2, h * 0.91, w * 0.86, h * 0.055, THAI, 700);
};
/** The mall's big boards: toys, games, telephones. */
const mallAd = (kind) => (g, e, w, h, r) => {
  if (kind === 0) {
    box(g, -3, -3, w + 6, h + 6, lin(g, 0, 0, w, h, ['#7a1ea8', '#d62f6d', '#f28a2a']));
    // robots of blocks
    for (let k = 0; k < 4; k++) {
      const x = w * (0.52 + k * 0.125), s = h * 0.13, y = h * (0.36 + (k % 2) * 0.05), f = ['#2fb7e8', '#ffd23c', '#5fd068', '#ff5a4a'][k];
      box(g, x - s * 0.5, y - s * 0.9, s, s * 0.8, f);
      box(g, x - s * 0.7, y, s * 1.4, s * 1.5, f);
      for (const d of [-1, 1]) {
        box(g, x + d * s * 0.78 - s * 0.16, y + s * 0.06, s * 0.32, s * 1.2, '#e9e9e9');
        box(g, x + d * s * 0.36 - s * 0.22, y + s * 1.6, s * 0.44, s * 1.2, '#3a3a4a');
        box(g, x + d * s * 0.22 - s * 0.1, y - s * 0.6, s * 0.2, s * 0.16, '#1a1a22');
      }
      box(g, x - s * 0.36, y + s * 0.4, s * 0.72, s * 0.5, 'rgba(0,0,0,0.28)');
    }
    g.fillStyle = '#fff';
    g.shadowColor = 'rgba(0,0,0,0.4)';
    g.shadowBlur = 6;
    fit(g, 'TOY CITY', w * 0.25, h * 0.36, w * 0.42, h * 0.32, LATIN, 900);
    fit(g, 'เมืองของเล่น  ชั้น 3', w * 0.25, h * 0.68, w * 0.4, h * 0.16, THAI, 700);
    g.shadowColor = 'transparent';
  } else {
    box(g, -3, -3, w + 6, h + 6, lin(g, 0, 0, w, 0, ['#0c2e8a', '#1f63d6']));
    g.fillStyle = '#ffe14a';
    fit(g, 'เกม  ·  ของเล่น  ·  มือถือ', w * 0.36, h * 0.38, w * 0.62, h * 0.4, THAI, 800);
    g.fillStyle = '#fff';
    fit(g, 'GAMES · TOYS · PHONES', w * 0.36, h * 0.76, w * 0.56, h * 0.2, LATIN, 800);
    for (let k = 0; k < 3; k++) {
      const x = w * (0.75 + k * 0.092), y = h * 0.5;
      box(g, x - h * 0.14, y - h * 0.34, h * 0.28, h * 0.68, '#10131c');
      box(g, x - h * 0.115, y - h * 0.29, h * 0.23, h * 0.54, ['#ff7a3c', '#4ad0c0', '#b46aff'][k]);
    }
  }
};
/** Wall paintings along the canal: fish, waves, big leaves. */
const mural = (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, '#efe9dc');
  const P = ['#f2b233', '#e2543a', '#2f8fa8', '#3c7d5a', '#24324f', '#f3d9b0', '#d97a9a'];
  for (let k = 0; k < 9; k++) {
    g.fillStyle = P[k % P.length];
    g.beginPath();
    g.arc(r() * w, h * (0.7 + r() * 0.5), h * (0.3 + r() * 0.4), 0, TAU);
    g.fill();
  }
  for (let k = 0; k < 5; k++) {
    const x = w * (0.1 + k * 0.2), y = h * (0.3 + (k % 2) * 0.2), s = h * 0.24, d = k % 2 ? -1 : 1;
    g.fillStyle = P[(k + 2) % P.length];
    g.beginPath();
    g.ellipse(x, y, s, s * 0.52, 0, 0, TAU);
    g.moveTo(x - d * s * 0.8, y);
    g.lineTo(x - d * s * 1.5, y - s * 0.5);
    g.lineTo(x - d * s * 1.5, y + s * 0.5);
    g.fill();
    g.strokeStyle = '#efe9dc';
    g.lineWidth = 4;
    for (let v = 0; v < 3; v++) {
      g.beginPath();
      g.arc(x - d * s * (0.1 + v * 0.26), y, s * 0.4, d > 0 ? -1 : Math.PI - 1, d > 0 ? 1 : Math.PI + 1);
      g.stroke();
    }
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(x + d * s * 0.62, y - s * 0.1, s * 0.13, 0, TAU);
    g.fill();
  }
  flecks(g, 0, 0, w, h, r, 260);
};

// ------------------------------------------------------------------ the rest

const slats = (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, '#2a1a12');
  const n = 14, q = w / n;
  for (let k = 0; k < n; k++) {
    const v = 0.8 + r() * 0.4;
    box(g, k * q, -3, q * 0.62, h + 6, lin(g, k * q, 0, k * q + q * 0.62, 0, [`rgb(${152 * v},${96 * v},${62 * v})`, `rgb(${98 * v},${58 * v},${38 * v})`]));
  }
};
const brick = (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, '#b8a488');
  const n = 5, m = 14, q = w / n, p = h / m;
  for (let j = 0; j < m; j++) for (let i = -1; i <= n; i++) {
    const v = 0.88 + r() * 0.22;
    box(g, i * q + (j % 2 ? q / 2 : 0) + 1, j * p + 1, q - 2, p - 2, `rgb(${196 * v},${140 * v},${88 * v})`);
  }
};
const medallion = (g, e, w, h) => {
  box(g, -3, -3, w + 6, h + 6, '#f1efe8');
  for (const [q, f] of [[0.48, '#cfcabc'], [0.44, '#f7f5ee'], [0.38, '#c4bfb0'], [0.35, '#2d6f74']]) {
    g.fillStyle = f;
    g.beginPath();
    g.ellipse(w / 2, h / 2, w * q, h * q * 0.94, 0, 0, TAU);
    g.fill();
  }
  g.strokeStyle = '#e9e5d8';
  g.lineWidth = w * 0.03;
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    g.ellipse(w / 2, h / 2, w * 0.35, h * 0.12, (k * Math.PI) / 4, 0, TAU);
    g.stroke();
  }
};
const clock = (g, e, w, h) => {
  box(g, -3, -3, w + 6, h + 6, '#e3c98a');
  for (const [c, f] of [[g, '#f6f2e4'], [e, '#fff1cc']]) {
    c.fillStyle = f;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.42, 0, TAU);
    c.fill();
    c.strokeStyle = c === g ? '#5a4a30' : '#000';
    c.lineWidth = w * 0.05;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.44, 0, TAU);
    c.stroke();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      c.lineWidth = w * (k % 3 ? 0.018 : 0.036);
      c.beginPath();
      c.moveTo(w / 2 + Math.sin(a) * w * 0.32, h / 2 - Math.cos(a) * w * 0.32);
      c.lineTo(w / 2 + Math.sin(a) * w * 0.385, h / 2 - Math.cos(a) * w * 0.385);
      c.stroke();
    }
    for (const [a, l, q] of [[(7.7 / 12) * TAU, 0.21, 0.042], [(41 / 60) * TAU, 0.33, 0.028]]) {
      c.lineWidth = w * q;
      c.beginPath();
      c.moveTo(w / 2, h / 2);
      c.lineTo(w / 2 + Math.sin(a) * w * l, h / 2 - Math.cos(a) * w * l);
      c.stroke();
    }
  }
};
const stationSign = (g, e, w, h) => {
  for (const c of [g, e]) {
    box(c, -3, -3, w + 6, h + 6, c === g ? '#1b2f86' : '#0c1a58');
    c.fillStyle = c === g ? '#ffffff' : '#dfe6ff';
    fit(c, 'วัดมังกร', w * 0.5, h * 0.34, w * 0.7, h * 0.36, THAI, 700);
    fit(c, 'Wat Mangkon Station', w * 0.5, h * 0.74, w * 0.84, h * 0.24, LATIN, 600);
  }
};
/** A bay of the station's arcade: a moulded arch over a panel, or over a shutter. */
const archBay = (shut) => (g, e, w, h, r) => {
  box(g, -3, -3, w + 6, h + 6, '#f1f0e9');
  const x = w * 0.1, W = w * 0.8, top = h * 0.12, sp = h * 0.42;
  const arch = (o) => {
    g.beginPath();
    g.moveTo(x + o, h);
    g.lineTo(x + o, sp);
    g.quadraticCurveTo(x + o, top + o, w / 2, top + o);
    g.quadraticCurveTo(x + W - o, top + o, x + W - o, sp);
    g.lineTo(x + W - o, h);
    g.closePath();
  };
  for (const [o, f] of [[-7, '#cfd2c0'], [0, '#bcc1ab'], [7, '#e6e8da'], [12, '#f4f3ec']]) {
    g.fillStyle = f;
    arch(o);
    g.fill();
  }
  // the lintel across the arch's springing, a carved fan in its head
  box(g, x + 4, sp - 5, W - 8, 11, '#c3c8b2');
  for (let k = 0; k < 13; k++) kranok(g, w / 2 + (k - 6) * W * 0.05, sp - 8, h * 0.13 * (1 - Math.abs(k - 6) * 0.06), (k - 6) * 0.2, k < 6, '#dfe2d0', 'rgba(130,136,112,0.8)');
  if (shut) {
    box(g, x + 14, sp + 12, W - 28, h, '#9a9d98');
    for (let y = sp + 12; y < h; y += 9) box(g, x + 14, y, W - 28, 3, 'rgba(0,0,0,0.28)');
  } else {
    box(g, x + 16, sp + 16, W - 32, h - sp - 30, '#e9e9df');
    g.strokeStyle = '#c9ccb8';
    g.lineWidth = 3;
    g.strokeRect(x + 20, sp + 20, W - 40, h - sp - 38);
  }
};
/** The emblem on the station's gable: a train's front in a ring. */
const roundel = (g, e, w, h) => {
  box(g, -3, -3, w + 6, h + 6, '#f4f3ec');
  for (const c of [g, e]) {
    const day = c === g;
    c.fillStyle = day ? '#1b2f86' : '#10206a';
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.46, 0, TAU);
    c.fill();
    c.fillStyle = day ? '#f4f3ec' : '#cfd8ff';
    c.beginPath();
    c.moveTo(w * 0.3, h * 0.68);
    c.lineTo(w * 0.3, h * 0.36);
    c.quadraticCurveTo(w * 0.5, h * 0.18, w * 0.7, h * 0.36);
    c.lineTo(w * 0.7, h * 0.68);
    c.fill();
    c.fillStyle = day ? '#1b2f86' : '#10206a';
    c.fillRect(w * 0.35, h * 0.38, w * 0.13, h * 0.14);
    c.fillRect(w * 0.52, h * 0.38, w * 0.13, h * 0.14);
    for (const x of [0.38, 0.62]) {
      c.beginPath();
      c.arc(w * x, h * 0.61, w * 0.03, 0, TAU);
      c.fill();
    }
  }
};

function cells(add) {
  // the gates
  add('beam_dragon', 6.4, 1.3, beamDragon);
  add('beam_lotus', 2.6, 1.3, beamLotus);
  add('coffer', 1.3, 1.3, coffer);
  add('panel_name', 4.0, 3.0, namePanel(['#c4231c', '#8e120d'], '#153a86', '#e6b13e'));
  add('panel_odeon', 4.8, 2.0, namePanel(['#6a3a26', '#4a2416'], '#3f5f78', '#d9b45c'));
  add('strip', 3.2, 0.45, strip);
  add('brace', 1.6, 1.2, brace);
  // the shrines
  add('lintel_hall', 3.4, 0.8, lintel(['#5a2a18', '#2e130b'], '四海會館', ''));
  add('board_hall', 4.6, 0.9, lintel(['#c81e16', '#8e120d'], '四海會館', 'ศาลเจ้าสี่สมุทร'));
  add('board_fu', 2.4, 0.6, lintel(['#1d3b8f', '#10245c'], '福祿壽', ''));
  add('festival', 5.6, 1.9, festival);
  add('foliage', 3.4, 1.6, foliage);
  add('red_rail', 2, 1.0, redRail);
  add('red_panel', 2.0, 1.0, redPanel);
  add('fret_rail', 2, 0.85, fretRail);
  // Thai work
  add('gable_glass', 5.4, 3.4, thaiGable('#2b3f9a', '#141c52', '#c8421f'));
  add('gable_gold', 3.2, 2.6, thaiGable('#c98a24', '#7a4a10', '#c8241c'));
  add('thai_win', 1.2, 2.3, thaiWindow(false));
  add('thai_win_lit', 1.2, 2.3, thaiWindow(true));
  add('marble_win', 1.3, 2.2, marbleWindow);
  add('teal_win', 1.3, 2.3, tealWindow(false));
  add('teal_win_lit', 1.3, 2.3, tealWindow(true));
  add('gold_crest', 2, 0.7, goldCrest);
  add('gold_band', 2, 0.42, goldBand);
  // hoardings and boards (painted at about half their size)
  add('hoard_navy', 5.4, 2.7, hoarding(['#0d2c44', '#14506a', '#0c2438'], '#e9f2f4', 'NEW HOMES|IN THE OLD TOWN', 'บ้านใหม่ ในย่านเก่า', 'skyline'));
  add('hoard_white', 5.4, 2.7, hoarding(['#eceae2', '#f5f4ee', '#dfe3da'], '#2f4a40', 'A GARDEN|BEHIND YAOWARAT', 'สวนหลังเยาวราช  ·  เร็ว ๆ นี้', 'leaves'));
  add('hoard_green', 5.4, 2.7, hoarding(['#12402e', '#1f6b48', '#0e3324'], '#e8f0dc', 'SLOW LIVING,|FAST FOOD', 'อยู่ช้า ๆ กินเร็ว ๆ', 'leaves'));
  add('works', 1.8, 0.9, worksBoard);
  add('poster_moon', 4.2, 4.7, moonPoster);
  add('bill_tea', 3.5, 4.7, drinkBill(['#ffb25a', '#d9562a'], ['#d9782e', '#f0a85a', '#b8561c'], 'ชาเย็นบัวทอง', 'GOLDEN LOTUS ICED TEA', 'เย็นชื่นใจ แก้วละยี่สิบ'));
  add('bill_cola', 3.0, 4.7, drinkBill(['#4ac0e8', '#135a9c'], ['#3a1410', '#7a2a1c', '#2a0d0a'], 'คลองโคล่า', 'KHLONG COLA', 'ซ่าทั้งซอย'));
  add('mall_a', 5.2, 2.4, mallAd(0));
  add('mall_b', 5.2, 1.4, mallAd(1));
  add('mural', 5.0, 1.5, mural);
  // the rest
  add('slats', 2, 2, slats);
  add('brick', 1.2, 1.2, brick);
  add('medallion', 1.2, 1.2, medallion);
  add('clock', 1.2, 1.2, clock);
  add('station_sign', 2.4, 0.64, stationSign);
  add('arch_panel', 2.2, 2.3, archBay(false));
  add('arch_shut', 2.2, 2.3, archBay(true));
  add('roundel', 1.0, 1.0, roundel);
}
