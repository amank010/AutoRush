import { C, WHITE, COL, TINT, ONE, rect, vol, glass, ribbons, punched, canopy, keepOff, name, sign, roof, tank, acBox, flank } from './gurugramKit.js';
import { shopBoard, blade, goods, listOf, ROOM, SHUT, fresh } from './gurugramShops.js';
import { pickOf } from './gurugramGround.js';

/**
 * Delhi's own buildings (delhiPlan.js says where): the ministries of the 1950s in buff plaster on red
 * sandstone, their sunshades right across and a domed kiosk over the door; the new Kartavya Bhavans;
 * Broadcasting House; the Reserve Bank with its two stone figures; the flared tower of Palika Kendra;
 * the white bungalows and the princes' domed houses of Lutyens' Delhi; the old city's houses, shops
 * below, arched and shuttered above. From photographs and the map (looked at, never used as
 * textures), December 2026.
 */
export const BLOCKS = {};
const RED = C('#a65a44'), PINK = C('#c98a6e'), BUFF = C('#dfcda8'), CREAM = C('#eadfc6'), CHALK = C('#eeebe1');
const M = { tile: [4.8, 4.8] };
const GOV = ['w_gov', 'w_gov3', 'w_gov', 'w_gov2', 'w_gov5', 'w_gov', 'w_gov4', 'w_gov3'];
const LUT = ['w_lut', 'w_lut3', 'w_lut', 'w_lut2'];
/** A curve from u0 to u1, f deep in the middle, its ends at o. */
const bow = (u0, u1, o, f, n = 14) => Array.from({ length: n + 1 }, (_, k) => {
  const t = (k / n) * 2 - 1;
  return [u0 + ((u1 - u0) * k) / n, o + f * (1 - t * t)];
});

/** A chhatri: four columns under a wide thin eave and a dome with its finial, r across from its middle. */
export function chhatri(st, u, o, y, r = 1.7, col = RED, dome = null) {
  const { S, lite } = st, h = r * 1.35, n = lite || st.lod ? 10 : 18;
  S.box('flood', u - r, u + r, y, y + 0.22, o - r, o + r, col, 'fklrt');
  for (const a of [-1, 1]) for (const b of [-1, 1]) S.box('flood', u + a * r * 0.8 - 0.13, u + a * r * 0.8 + 0.13, y + 0.22, y + h, o + b * r * 0.8 - 0.13, o + b * r * 0.8 + 0.13, col, 'fklr');
  S.box('flood', u - r * 1.36, u + r * 1.36, y + h, y + h + 0.14, o - r * 1.36, o + r * 1.36, col, 'fklrtb');
  S.box('flood', u - r * 0.96, u + r * 0.96, y + h + 0.14, y + h + 0.42, o - r * 0.96, o + r * 0.96, col, 'fklrt');
  const D = dome || col, t = y + h + 0.42;
  S.turned('flood', u, o, [[r * 0.86, t], [r * 0.95, t + r * 0.22], [r * 0.88, t + r * 0.52], [r * 0.62, t + r * 0.84], [r * 0.24, t + r * 1.02], [r * 0.07, t + r * 1.12], [r * 0.05, t + r * 1.42], [0, t + r * 1.5]], n, D);
}
/** A porch on columns, its slab carrying the name: [-U, U] wide, from o0 out to o1. */
function porch(st, U, o0, o1, y, { col = BUFF, base = RED, label = '', lh = 0.8, round = false } = {}) {
  const { S, lite } = st, n = Math.max(2, Math.round((U * 2) / 4.2));
  S.box('flood', -U, U, y, y + 1.15, o0, o1, col, 'flrtb');
  S.box('flood', -U - 0.25, U + 0.25, y + 1.15, y + 1.3, o0, o1 + 0.25, base, 'flrtb');
  for (let k = 0; k <= n; k++) {
    const u = -U + 0.45 + ((U * 2 - 0.9) * k) / n;
    if (round && !lite) S.turned('flood', u, o1 - 0.5, [[0.42, 0.45], [0.42, 0.6], [0.33, 0.7], [0.29, y - 0.45], [0.4, y - 0.25], [0.44, y]], 10, col);
    else S.box('stone', u - 0.32, u + 0.32, 0.3, y, o1 - 0.8, o1 - 0.16, col, 'fklr', 1, [0, 0, 0.14, 0, 0.14, 1, 0, 1]);
  }
  for (let k = 0; k < 3; k++) S.box('stone', -U - 0.9 + k * 0.3, U + 0.9 - k * 0.3, 0, 0.15 * (k + 1), o0, o1 + 0.9 - k * 0.3, k === 2 ? base : COL.off, 'flrt', 1, [0, 0, U / 2.4, 0, U / 2.4, 0.1, 0, 0.1]);
  keepOff(st, -U, U, y, o0, o1);
  if (label) name(st, label, 0, y + 0.17, o1 + 0.04, lh);
}

/**
 * A ministry: a stone floor, buff storeys of steel windows in pairs under a sunshade that runs the
 * whole length of each, flat pilasters, coolers and air conditioners hung out as the years went by;
 * in the middle a taller bay with a screen of pierced stone from the porch to the roof, chhatris on it.
 */
BLOCKS.bhawan = {
  w: 72, d: 22, h: 26, set: 12, crowd: 4,
  build(st, { n = 5, label = '', col = BUFF, base = RED, dome = 1, mid = 7, plain = false, shade = null } = {}) {
    const { S, A, rnd, lite } = st, W = st.w, w = st.w0, F = 4.4, S0 = 3.75, H = F + n * S0, a = W / 2 - mid, b = W / 2 + mid, K = col.isColor ? col : C(col), R = base.isColor ? base : C(base), E = shade ? C(shade) : K, pick = pickOf(rnd), item = () => pick(GOV);
    w.square = 2;
    for (const [p, q] of [[0, a], [b, w.W]]) {
      punched(w, p, q, 0.5, 1, F - 0.5, { every: 3.3, ww: 1.8, h: 1.7, sill: 1.15, deep: 0.3, key: 'stone', tile: 4.8, col: R, item });
      punched(w, p, q, F, n, S0, { every: 3.3, ww: 1.8, h: 1.7, sill: 1.0, deep: 0.3, key: 'flood', col: K, item });
    }
    w.wall('stone', 0, w.W, 0, 0.5, 0.12, C('#7d4636'), 0.8, 0.95, M);
    w.ledge('stone', 0, w.W, 0.5, 0, 0.12, C('#7d4636'), 1, true, 4.8);
    for (let k = 0; k <= n; k++) {
      const y = k ? F + (k - 1) * S0 + 2.86 : F - 0.12;
      w.band('flood', 0, w.W, y, y + (k ? 0.13 : 0.4), 0, k ? 0.72 : 0.22, k ? E : K, st.lod > 1 ? 'f' : 'ftb');
    }
    if (st.lod < 2) w.posts('flood', 9.9, 0.55, F + 0.28, H, 0, 0.3, K, { u0: 0, u1: W, faces: 'flr' });
    // what hangs out of the windows
    if (!st.lod) for (let k = 0; k < (lite ? 5 : 14); k++) {
      const u = (rnd() < 0.5 ? -1 : 1) * (mid + 1.5 + rnd() * (W / 2 - mid - 3)), f = Math.floor(rnd() * n);
      acBox(st, u, F + f * S0 + 0.28, 0.02);
    }
    // the middle: a stone bay with its screen, taller than the rest
    const T = H + 3.4, uv = [0, 0, (mid * 2) / 4.8, 0, (mid * 2) / 4.8, T / 4.8, 0, T / 4.8];
    S.box('stone', -mid, mid, 0, T, -5, 1.5, plain ? K : PINK, 'flrt', 1, uv);
    S.box('stone', -mid, mid, H, T, -5, -4.99, plain ? K : PINK, 'k', 1, uv);
    S.box('flood', -mid - 0.5, mid + 0.5, T, T + 0.28, -5.5, 2.1, R, 'fklrtb');
    const cols = Math.max(2, Math.round((mid * 2 - 3) / 3)), c = (mid * 2 - 2.4) / cols;
    for (let k = 0; k < n; k++) for (let i = 0; i < cols; i++) {
      const u0 = -mid + 1.2 + i * c + 0.16, y0 = F + 1.7 + k * S0;
      S.cell(plain ? A[pick(GOV)] : A.jali, u0, u0 + c - 0.32, y0, y0 + S0 - 0.7, 1.54, { key: 'gg' });
    }
    porch(st, Math.min(mid + 0.6, 8), 1.5, 7, F - 0.6, { col: K, base: R, label, lh: 0.78 });
    S.cell(A.in_lobby, -mid + 1, mid - 1, 0.45, F - 0.7, 1.55, { key: 'gg' });
    if (dome) for (const u of dome > 1 ? [-mid + 2, mid - 2] : [0]) chhatri(st, u, -1.4, T + 0.28, dome > 1 ? 1.5 : 2.4, R);
    roof(w, H, { h: 1.05, col: K, key: 'flood', plant: 0, tanks: [2, 6] });
    w.band('flood', 0, w.W, H + 0.98, H + 1.2, -0.3, 0.14, R, st.lod > 1 ? 'f' : 'ftb');
    // the stair heads at its ends
    if (st.lod < 2) for (const e of [-1, 1]) S.box('flood', e * (W / 2 - 5) - 2.4, e * (W / 2 - 5) + 2.4, H, H + 3, -9, -4, K, 'fklrt');
  },
};

/** The new Kartavya Bhavans and Vanijya Bhawan: stone in two reds and buff, narrow glass between deep upright fins, a wide eave, a gate as high as three floors. */
BLOCKS.ccs = {
  w: 74, d: 28, h: 32, set: 10, crowd: 4,
  build(st, { n = 6, label = 'l_kartavya', col = '#dcc39c', base = '#a55a42' } = {}) {
    const { S, A, lite } = st, W = st.w, w = st.w0, F = 5.2, S0 = 3.95, H = F + n * S0, K = C(col), R = C(base), g = 7;
    glass(w, 0, w.W, F, H, { o: -0.3, tint: TINT.dark, S: S0, pane: 1.35 });
    punched(w, 0, w.W, 0, 1, F, { every: 4.2, ww: 1.9, h: 2.6, sill: 1.3, deep: 0.5, key: 'stone', tile: 4.8, col: R, item: (i) => (i % 3 ? 'w_lut' : 'w_lut3') });
    if (st.lod < 2) w.posts('stone', lite || st.lod ? 5.6 : 2.8, 1.15, F, H, -0.3, 0.55, K, { faces: 'flr', ends: true });
    else w.posts('stone', 7, 2.6, F, H, -0.3, 0.3, K, { faces: 'f' });
    for (let k = 0; k <= n; k += 1) w.band('stone', 0, w.W, F + k * S0 - (k % 3 ? 0.35 : 0.6), F + k * S0 + (k % 3 ? 0.35 : 0.6), -0.3, k % 3 ? 0.34 : 0.75, k % 3 ? K : R, st.lod > 1 ? 'f' : 'ftb', 1, 4.8);
    // red corner blocks, the eave
    for (const e of [-1, 1]) {
      const u0 = e < 0 ? -W / 2 - 0.3 : W / 2 - 6.4, u1 = u0 + 6.7;
      S.box('stone', u0, u1, 0, H + 1, -7, 1.1, R, 'fklr', 1, [0, 0, 1.4, 0, 1.4, H / 4.8, 0, H / 4.8]);
      if (!st.lod) for (let k = 0; k < n; k++) S.cell(A.jali, u0 + 1.7, u1 - 1.7, F + k * S0 + 0.8, F + k * S0 + 3.1, 1.14, { key: 'gg' });
    }
    w.band('flood', 0, w.W, H + 1, H + 1.5, -0.3, 1.7, K, st.lod > 1 ? 'fb' : 'ftb');
    roof(w, H + 1.5, { h: 0.7, col: K, key: 'flood', plant: 1 });
    // the gate
    S.box('stone', -g - 1.6, -g + 0.6, 0, F + 3 * S0, 0, 3.4, R, 'flrt', 1, [0, 0, 0.5, 0, 0.5, 3.4, 0, 3.4]);
    S.box('stone', g - 0.6, g + 1.6, 0, F + 3 * S0, 0, 3.4, R, 'flrt', 1, [0, 0, 0.5, 0, 0.5, 3.4, 0, 3.4]);
    S.box('stone', -g - 2, g + 2, F + 2.3 * S0, F + 3 * S0 + 0.6, 0, 3.8, K, 'flrtb', 1, [0, 0, 3.6, 0, 3.6, 0.8, 0, 0.8]);
    S.box('curtain', -g + 0.6, g - 0.6, 4.6, F + 2.3 * S0, 0.6, 0.7, TINT.bronze, 'f', 1, [0, 0, (g * 2) / 10.8, 0, (g * 2) / 10.8, 0.9, 0, 0.9]);
    S.cell(A.in_lobby, -g + 0.7, 0, 0.45, 4.6, 0.72, { key: 'gg' });
    S.cell(A.in_lobby2, 0, g - 0.7, 0.45, 4.6, 0.72, { key: 'gg' });
    for (let k = 0; k < 3; k++) S.box('stone', -g - 2.4 + k * 0.3, g + 2.4 - k * 0.3, 0, 0.15 * (k + 1), 0, 5.4 - k * 0.4, COL.off, 'flrt', 1, [0, 0, 3.4, 0, 3.4, 0.1, 0, 0.1]);
    keepOff(st, -g - 2, g + 2, 12, 0, 4);
    if (label) name(st, label, 0, F + 2.3 * S0 + 1.2, 3.88, 1.35);
  },
};

/** Broadcasting House: cream, long and low, its front one slow curve between two flat wings, bands of windows running with it, a round porch, the mast. */
BLOCKS.akash = {
  w: 78, d: 26, h: 16, set: 12, crowd: 4,
  shape: (w, d) => [[-w / 2, -5], ...bow(-w * 0.3, w * 0.3, -5, 5, 16), [w / 2, -5], [w / 2, -d], [-w / 2, -d]],
  build(st, { label = 'l_akash' } = {}) {
    const { S, lite } = st, w = st.w0, F = 4.4, S0 = 3.7, n = 3, H = F + n * S0, K = CREAM, m = lite ? 14 : 28;
    w.square = 2;
    punched(w, 0, w.W, 0, 1, F, { every: 3.4, ww: 1.8, h: 1.9, sill: 1.3, deep: 0.25, key: 'stone', tile: 4.8, col: PINK, item: (i) => GOV[(i * 3) % 8] });
    ribbons(w, 0, w.W, F, n, S0, { sill: 1.15, head: 0.7, back: 0.3, col: K, key: 'flood', tint: TINT.smoke, pane: 1.1 });
    for (let k = 0; k <= n; k++) w.band('flood', 0, w.W, F + k * S0 - 0.75, F + k * S0 - 0.55, 0, 0.8, K, st.lod > 1 ? 'f' : 'ftb');
    roof(w, H, { h: 1.2, col: K, key: 'flood', plant: 1, mast: 19 });
    // the round porch, a drum of glass brick above it, its letters round the edge
    const o = -0.4, R = 6.4;
    S.turned('flood', 0, o, [[R, 3.9], [R + 0.7, 3.95], [R + 0.7, 5.2], [R, 5.25], [0, 5.3]], m, K);
    S.turned('flood', 0, o, [[R + 0.68, 3.95], [0, 3.9]], m, K);
    for (let k = 0; k < 7; k++) {
      const a = ((k - 3) / 3) * 1.25, u = Math.sin(a) * (R - 0.1), q = o + Math.cos(a) * (R - 0.1);
      S.turned('flood', u, q, [[0.36, 0.3], [0.3, 0.5], [0.27, 3.6], [0.4, 3.9]], lite ? 6 : 10, K);
    }
    S.turned('stone', 0, o, [[R + 1.6, 0], [R + 1.6, 0.15], [R + 1.2, 0.15], [R + 1.2, 0.3], [0, 0.32]], m, COL.off, { tile: [4.8, 4.8] });
    S.turned('curtain', 0, o - 1.2, [[4.4, 5.3], [4.4, H + 2.6]], lite ? 12 : 22, TINT.silver, { tile: [5, 7] });
    S.turned('flood', 0, o - 1.2, [[4.5, H + 2.5], [5.1, H + 2.6], [5.1, H + 3], [0, H + 3.2]], lite ? 12 : 22, K);
    keepOff(st, -7, 7, 5, -2, 7);
    name(st, label, 0, H + 1.3, -0.2, 1.2);
  },
};

/** The Reserve Bank: pale stone, narrow windows between long upright ribs, two great stone figures either side of the bronze doors. */
BLOCKS.rbi = {
  w: 74, d: 24, h: 24, set: 11, crowd: 3,
  build(st, { n = 5, label = 'l_bank' } = {}) {
    const { S, A, lite } = st, W = st.w, w = st.w0, F = 5, S0 = 3.7, H = F + n * S0, K = C('#d9cfb9'), D = C('#b9ab90');
    punched(w, 0, w.W, F, n, S0, { every: 2.7, ww: 1.2, h: 2.2, sill: 0.8, deep: 0.3, key: 'stone', tile: 4.8, col: K, item: (i) => GOV[(i * 5) % 8] });
    w.wall('stone', 0, w.W, 0, F, 0, K, 0.8, 0.96, M);
    if (st.lod < 2) w.posts('stone', 2.7, 0.42, F, H, 0, 0.34, K, { faces: 'flr' });
    w.band('stone', 0, w.W, F - 0.4, F + 0.2, 0, 0.4, D, st.lod > 1 ? 'f' : 'ftb', 1, 4.8);
    w.band('stone', 0, w.W, H - 0.2, H + 1.3, -0.3, 0.5, D, st.lod > 1 ? 'f' : 'ftb', 1, 4.8);
    roof(w, H + 0.2, { h: 0.9, col: K, key: 'flood', plant: 1, tanks: [0, 2] });
    // the doors in a plain stone face, the figures on their blocks
    S.box('stone', -9, 9, 0, H + 1.6, -3, 1.7, K, 'flrt', 1, [0, 0, 3.7, 0, 3.7, H / 4.8, 0, H / 4.8]);
    S.cell(A.in_lobby, -3.4, 3.4, 0.45, 4.7, 1.74, { key: 'gg' });
    S.box('flood', -4, -3.4, 0.45, 5.2, 1.7, 2.05, C('#6b4c2c'), 'flrt');
    S.box('flood', 3.4, 4, 0.45, 5.2, 1.7, 2.05, C('#6b4c2c'), 'flrt');
    S.box('flood', -4, 4, 4.7, 5.2, 1.7, 2.05, C('#6b4c2c'), 'flrtb');
    for (const e of [-1, 1]) {
      S.box('stone', e * 6.3 - 1.2, e * 6.3 + 1.2, 0, 1.7, 1.7, 3.7, D, 'flrt', 1, [0, 0, 0.5, 0, 0.5, 0.35, 0, 0.35]);
      S.turned('stone', e * 6.3, 2.7, [[0.75, 1.7], [0.6, 2.4], [0.5, 3.7], [0.66, 4.6], [0.74, 5.3], [0.86, 6.1], [0.62, 6.6], [0.3, 6.8], [0.36, 7.1], [0.42, 7.5], [0.32, 7.9], [0.12, 8.1], [0, 8.15]], lite ? 8 : 14, D);
      S.tube('stone', [[e * 6.3 + 0.8, 6.2, 2.7], [e * 6.3 + 1.05, 5.2, 2.9], [e * 6.3 + 0.7, 4.7, 3.2]], 0.2, D, lite ? 5 : 8);
      S.tube('stone', [[e * 6.3 - 0.8, 6.2, 2.7], [e * 6.3 - 1.05, 5, 2.8], [e * 6.3 - 0.95, 4, 2.9]], 0.2, D, lite ? 5 : 8);
    }
    for (let k = 0; k < 3; k++) S.box('stone', -9.6 + k * 0.3, 9.6 - k * 0.3, 0, 0.15 * (k + 1), 1.7, 5.6 - k * 0.4, COL.off, 'flrt', 1, [0, 0, 4, 0, 4, 0.1, 0, 0.1]);
    if (label) name(st, label, 0, 9.2, 1.76, 1.3);
    if (!st.lod) S.cell(A.jali, -3.2, 3.2, 11.4, H - 1.2, 1.74, { key: 'gg' });
  },
};

/** NDMC's Palika Kendra: a slab of bare concrete that sweeps out to its foot, its floors dark slots across it. */
BLOCKS.kendra = {
  w: 48, d: 26, h: 74, set: 14, crowd: 4,
  build(st, { n = 19, label = 'l_palika' } = {}) {
    const { S } = st, S0 = 3.6, F = 5, H = F + n * S0, K = C('#c3b9a7'), D = C('#a89e8c'), W1 = 12.5, X = (y) => W1 + (st.w / 2 - 0.6 - W1) * Math.pow(Math.max(0, 1 - y / (H * 0.62)), 2.3);
    const o1 = -1.5, o0 = -st.d + 5, step = st.lod > 1 ? 3 : 1;
    for (let k = 0; k < n; k += step) {
      const y = F + k * S0, e = Math.min(step, n - k) * S0, a = X(y), b = X(y + e), m = X(y + 1.7), t = [0, 0, (a * 2) / 4.8, 0, (a * 2) / 4.8, 0.36, 0, 0.36];
      for (const [o, q] of [[o1, 1], [o0, -1]]) {
        const P = (u, h, d = 0) => [u * q, h, o - d * q];
        S.quad('flood', P(-a, y), P(a, y), P(m, y + 1.7), P(-m, y + 1.7), [0, 0, q], K, 0.97, t);
        S.quad('curtain', P(-m + 1, y + 1.7, 0.4), P(m - 1, y + 1.7, 0.4), P(b - 1, y + e, 0.4), P(-b + 1, y + e, 0.4), [0, 0, q], TINT.dark, 1, [ONE, k * 0.33, ONE + m / 5.4, k * 0.33, ONE + m / 5.4, k * 0.33 + 0.16, ONE, k * 0.33 + 0.16]);
        for (const g of [-1, 1]) S.quad('flood', P(g > 0 ? m - 1 : -m, y + 1.7), P(g > 0 ? m : -m + 1, y + 1.7), P(g > 0 ? b : -b + 1, y + e), P(g > 0 ? b - 1 : -b, y + e), [0, 0, q], K, 0.94);
        S.quad('flood', P(-m, y + 1.7), P(m, y + 1.7), P(m, y + 1.7, 0.4), P(-m, y + 1.7, 0.4), [0, 1, 0], K, 1);
      }
      // its two swept edges
      for (const g of [-1, 1]) S.quad('flood', [g * a, y, o1], [g * a, y, o0], [g * b, y + e, o0], [g * b, y + e, o1], [g, 0.2, 0], D, 0.95);
    }
    const a = X(0), b = X(F);
    for (const [o, q] of [[o1, 1], [o0, -1]]) S.quad('flood', [-a * q, 0, o], [a * q, 0, o], [b * q, F, o], [-b * q, F, o], [0, 0, q], D, 0.86);
    for (const g of [-1, 1]) S.quad('flood', [g * a, 0, o1], [g * a, 0, o0], [g * b, F, o0], [g * b, F, o1], [g, 0.4, 0], D, 0.86);
    // the two shafts up its middle, the roof between them
    for (const u of [-4.6, 4.6]) S.box('flood', u - 2, u + 2, 0, H + 6.5, o0 - 1.4, o1 + 1.3, D, 'fklrt');
    S.box('flood', -W1 - 0.6, W1 + 0.6, H, H + 1.6, o0 - 0.4, o1 + 0.5, K, 'fklrtb');
    S.box('flood', -7.6, 7.6, H + 1.6, H + 5, o0 + 2, o1 - 1, D, 'fklrt');
    porch(st, 9, o1, 6, 4, { col: K, base: D, label, lh: 0.8 });
    S.cell(st.A.in_lobby, -8, 8, 0.45, 4, o1 + 1.36, { key: 'gg' });
  },
};

/** A bungalow of Lutyens' Delhi: white, one tall storey, a deep verandah of paired columns between two solid ends, chimneys, bamboo blinds half down. */
BLOCKS.bungalow = {
  w: 26, d: 15, h: 7, set: 15,
  build(st) {
    const { S, A, rnd, lite } = st, W = st.w, w = st.w0, H = 5.1, K = CHALK, e = 5.4, pick = pickOf(rnd), a = -W / 2 + e, b = W / 2 - e;
    w.square = 2;
    for (const [p, q] of [[0, e], [W - e, W], [W, w.W]]) punched(w, p, q, 0.45, 1, H - 0.45, { every: 4.6, ww: 1.75, h: 2.3, sill: 1.0, deep: 0.25, col: K, item: () => pick(LUT), hood: st.lod ? 0 : 0.5, hoodCol: K });
    w.wall('stone', 0, w.W, 0, 0.45, 0.06, C('#b98f78'), 0.8, 0.95, M);
    // the verandah: its back wall with doors, its floor, ceiling and columns
    const u0 = e, u1 = W - e, n = Math.max(2, Math.round((u1 - u0) / 3.4)), c = (u1 - u0) / n;
    w.wall('wall', u0, u1, 0.45, H, -3.2, K, 0.74, 0.86);
    for (let k = 0; k < n; k++) w.wall('gg', u0 + (k + 0.5) * c - 0.85, u0 + (k + 0.5) * c + 0.85, k % 2 ? 1.2 : 0.5, 3.4, -3.16, WHITE, 1, 1, { uv: A[LUT[(k + st.seed) % 4]].uv });
    w.ledge('stone', u0, u1, 0.45, -3.2, 0.06, C('#c79a80'), 0.96, true, 4.8);
    w.ledge('wall', u0, u1, 4.1, -3.2, 0, K, 0.72, false);
    w.wall('wall', u0, u1, 4.1, H, 0, K, 0.94, 1);
    for (const [u, d] of [[u0, 1], [u1, -1]]) w.end('wall', u, d, 0.45, H, -3.2, 0, K, 0.6, 0.9);
    for (let k = 0; k <= n; k++) for (const j of k && k < n ? [-0.34, 0.34] : [0]) S.turned('wall', a + k * c + j + (k ? (k === n ? -0.3 : 0) : 0.3), -0.42, lite ? [[0.24, 0.45], [0.19, 4.1]] : [[0.3, 0.45], [0.3, 0.6], [0.22, 0.68], [0.18, 3.78], [0.28, 3.95], [0.3, 4.1]], lite ? 6 : 10, K);
    if (!st.lod && !lite) for (let k = 0; k < n; k++) if (rnd() < 0.5) {
      const y = 2.2 + rnd() * 1.1;
      S.box('plain', a + k * c + 0.5, a + (k + 1) * c - 0.5, y, 4.08, -0.46, -0.43, C('#b9a06a'), 'fk');
    }
    w.band('wall', 0, w.W, H - 0.05, H + 0.16, 0, 0.42, K, 'ftb');
    roof(w, H + 0.1, { h: 0.75, col: K, key: 'wall', plant: 0, tanks: 1 });
    S.box('wall', -W * 0.24, W * 0.24, H, H + 2.5, -st.d + 2, -5.4, K, 'fklrt');
    S.box('flood', -W * 0.24 - 0.3, W * 0.24 + 0.3, H + 2.5, H + 2.66, -st.d + 1.7, -5.1, K, 'fklrtb');
    for (const u of [-W * 0.36, W * 0.36]) {
      S.box('wall', u - 0.5, u + 0.5, H, H + 2.2, -8.4, -7.6, K, 'fklrt');
      S.box('wall', u - 0.6, u + 0.6, H + 2.2, H + 2.4, -8.5, -7.5, C('#b98f78'), 'fklrtb');
    }
    canopy(st, -2.6, 2.6, 3.7, 0, 4.2, { leafCol: K, leaf: 'wall', rods: false, lip: 0.4 });
    if (!lite) for (const u of [-2.3, 2.3]) S.turned('wall', u, 3.9, [[0.24, 0], [0.2, 0.3], [0.17, 3.7]], 8, K);
  },
};

/** A prince's house on the hexagon: a dome over a round hall, two wings swept back from it, arches below, a red stone foot and eaves. */
BLOCKS.mansion = {
  w: 70, d: 30, h: 22, set: 14, crowd: 3,
  shape: (w, d) => [[-w / 2, -12], [-11, -1], ...bow(-9, 9, -1, 4, 8), [11, -1], [w / 2, -12], [w / 2 - 6, -d + 4], [6, -d], [-6, -d], [-w / 2 + 6, -d + 4]],
  build(st, { label = '', col = '#e2cfa8', base = '#a85f47', dome = '#d9cbb0', red = 0 } = {}) {
    const { S, A, lite } = st, w = st.w0, F = 5.4, S0 = 4.6, H = F + S0, K = C(col), R = C(base), m = lite || st.lod ? 16 : 30, L = red ? R : K;
    w.square = 2;
    punched(w, 0, w.W, 0.6, 1, F - 0.6, { every: 3.8, ww: 1.9, h: 2.9, sill: 0.8, deep: 0.45, key: 'stone', tile: 4.8, col: L, item: (i) => LUT[i % 4] });
    punched(w, 0, w.W, F, 1, S0, { every: 3.8, ww: 1.9, h: 2.3, sill: 1.1, deep: 0.35, key: 'stone', tile: 4.8, col: K, item: (i) => LUT[(i + 1) % 4] });
    w.wall('stone', 0, w.W, 0, 0.6, 0.1, R, 0.8, 0.95, M);
    w.band('stone', 0, w.W, F - 0.3, F + 0.25, 0, 0.3, R, st.lod > 1 ? 'f' : 'ftb', 1, 4.8);
    w.band('flood', 0, w.W, H - 0.1, H + 0.1, 0, 1.15, R, st.lod > 1 ? 'fb' : 'ftb');
    roof(w, H + 0.1, { h: 1, col: K, key: 'stone', plant: 0 });
    // the hall's drum and its shallow Buddhist-looking dome, a rail round it, the lantern
    const o = -8, y = H + 0.1;
    S.turned('stone', 0, o, [[8.6, y], [8.6, y + 2.6]], m, K, { tile: [4.8, 4.8] });
    S.turned('flood', 0, o, [[8.6, y + 2.5], [9.5, y + 2.6], [9.5, y + 2.85], [8, y + 2.95], [8, y + 3.9], [8.3, y + 4]], m, R);
    S.turned('flood', 0, o, [[7.9, y + 3.9], [7.7, y + 5.4], [6.9, y + 7.2], [5.2, y + 8.8], [3, y + 9.8], [1.3, y + 10.2]], m, C(dome));
    S.turned('flood', 0, o, [[1.3, y + 10.1], [1.5, y + 10.3], [1.5, y + 10.6], [0.9, y + 10.7], [0.9, y + 11.8], [1.2, y + 11.9], [0.6, y + 12.5], [0, y + 13.4]], lite ? 8 : 14, R);
    for (const e of [-1, 1]) chhatri(st, e * 17, -8.6, y, 1.6, R, C(dome));
    porch(st, 5.4, 2.4, 7.6, 4.2, { col: K, base: R, label, lh: 0.75, round: true });
    S.cell(A.in_lobby, -4, 4, 0.6, 4.2, 3.08, { key: 'gg' });
  },
};

const LIME = ['#e6d3a8', '#d9b98c', '#c9d3c6', '#e3c7ab', '#b9cbd0', '#e9dfc8', '#cfae8c', '#dfd2b8', '#c3b7a0', '#d8a98c'];
/**
 * The old city's street: narrow houses shoulder to shoulder, a shop or two under each, over them
 * cusped arches and coloured glass behind wooden shutters, balconies on stone brackets, cornices,
 * lime wash in old colours, flaking; now and then one rebuilt in concrete between them.
 */
BLOCKS.haveli = {
  w: 40, d: 13, h: 13, set: 3, court: 'setts', crowd: 5,
  build(st, { list = 'CHANDNI', unit = 6.6, tall = 2.6, now = 0.3 } = {}) {
    const { S, A, rnd, lite } = st, m = Math.max(1, Math.round(st.w / unit)), next = fresh(st, listOf(list)), pick = pickOf(rnd), cut = [0];
    for (let k = 0; k < m; k++) cut.push(cut[k] + 0.82 + rnd() * 0.36);
    const f = st.w / cut[m], tops = [];
    for (let k = 0; k < m; k++) {
      const a = -st.w / 2 + cut[k] * f, b = -st.w / 2 + cut[k + 1] * f, c = b - a, dice = [rnd(), rnd(), rnd(), rnd(), rnd(), rnd()], old = dice[0] > now, n = Math.max(1, Math.min(4, Math.round(tall - 0.7 + dice[1] * 1.5))), G = 3.9 + dice[2] * 0.4, S0 = old ? 3.6 : 3.1, H = G + n * S0, K = C(pick(LIME)), D = K.clone().multiplyScalar(0.84), back = -st.d + dice[3] * 2, w = vol(st, rect(a, b, back, 0), 0, true);
      w.wall(dice[4] < 0.5 ? 'brick' : 'wall', c, w.W, 0, H, 0, dice[4] < 0.5 ? C('#dfd0c0') : K, 0.8, 1, { tile: [1.84, 1.84] });
      tops.push([a, b, H, -back, G, K, dice[4] < 0.5]);
      // ---- the shops
      const shops = c > 6.2 ? 2 : 1, sc = c / shops;
      for (let q = 0; q < shops; q++) {
        const p0 = q * sc, p1 = p0 + sc, s = next(), it = A['b_' + s], shut = rnd() < 0.14;
        w.wall('gg', p0 + 0.2, p1 - 0.2, 0.3, 2.95, shut ? -0.1 : -1.5, WHITE, 1, 1, { uv: A[shut ? pick(SHUT) : ROOM[s]].uv });
        if (!shut) {
          w.ledge('wall', p0 + 0.2, p1 - 0.2, 2.95, -1.5, 0, D, 0.7, false);
          w.ledge('setts', p0, p1, 0.3, -1.5, 0.34, WHITE, 0.9, true, 2.4);
          for (const [u, d] of [[p0 + 0.2, 1], [p1 - 0.2, -1]]) w.end('wall', u, d, 0.3, 2.95, -1.5, 0, K, 0.55, 0.85);
          w.band('plain', p0 + 0.2, p1 - 0.2, 2.7, 2.95, -0.2, -0.02, C('#8f9a9a'), 'fb');
        }
        w.wall('wall', p0, p1, 0, 0.3, 0.34, COL.conc, 0.6, 0.8);
        w.wall('wall', p0, p0 + 0.2, 0.3, G, 0, K, 0.78, 1);
        w.wall('wall', p1 - 0.2, p1, 0.3, G, 0, K, 0.78, 1);
        w.wall('wall', p0 + 0.2, p1 - 0.2, 2.95, G, 0, K, 0.9, 1);
        shopBoard(st, s, a + p0 + 0.08, a + p1 - 0.08, 3.0, Math.min(1.05, ((sc - 0.16) * it.h) / it.w), 0.02, 0.15);
        goods(st, s, a + p0, sc, shut);
        if (!shut && rnd() < 0.5) {
          // (a striped cloth out over the step)
          const col = C(pick(['#2a5fa8', '#c8642a', '#2f7f5a', '#b8383a', '#d8b45a'])), o1 = 1.9;
          S.quad('flood', [a + p0 + 0.1, 2.56, o1], [a + p1 - 0.1, 2.56, o1], [a + p1 - 0.1, 2.96, 0.2], [a + p0 + 0.1, 2.96, 0.2], [0, 1, 0.2], col, 1);
          S.quad('flood', [a + p0 + 0.1, 2.54, o1], [a + p1 - 0.1, 2.54, o1], [a + p1 - 0.1, 2.94, 0.2], [a + p0 + 0.1, 2.94, 0.2], [0, -1, 0], col, 0.7);
          for (const u of [a + p0 + 0.14, a + p1 - 0.14]) S.box('plain', u - 0.025, u + 0.025, 0, 2.56, o1 - 0.06, o1 - 0.01, COL.steel, 'fklr');
        }
      }
      // ---- the storeys over them
      if (old) {
        const W3 = ['w_old', 'w_old2', 'w_old3', 'w_old', 'w_old3'];
        punched(w, 0, c, G, n, S0, { every: 2.05, ww: 1.36, h: 2.35, sill: 0.55, deep: 0.26, col: K, item: () => pick(W3) });
        for (let j = 0; j <= n; j++) {
          const y = G + j * S0;
          w.band('flood', 0, c, y - 0.16, y + 0.06, 0, j === n ? 0.6 : 0.26, D, st.lod > 1 ? 'f' : 'ftbe');
          if (j < n && !st.lod) w.band('flood', 0, c, y + S0 - 0.52, y + S0 - 0.4, 0, 0.14, D, 'ftb');
        }
        if (!st.lod) for (const u of [0.12, c - 0.12]) w.post('flood', u, 0.24, G, H, 0, 0.12, D, 'flr');
        if (dice[5] < 0.62 && c > 3.6) {
          // (a balcony on brackets across it, a pierced or an iron rail)
          const j = n > 1 && rnd() < 0.5 ? 1 : 0, y = G + j * S0 + 0.05, p0 = 0.35, p1 = c - 0.35, g = Math.max(1, Math.round((p1 - p0) / 2.4));
          w.band('flood', p0, p1, y - 0.14, y + 0.02, 0, 1.05, D, 'ftbe');
          for (let q = 0; q < g; q++) w.wall('ggCut', p0 + ((p1 - p0) * q) / g, p0 + ((p1 - p0) * (q + 1)) / g, y + 0.02, y + 1, 1.0, WHITE, 1, 1, { uv: A.rail.uv });
          w.band('plain', p0, p1, y + 1, y + 1.05, 0.96, 1.05, COL.dark, 'ftb');
          if (!lite) for (let u = p0 + 0.2; u < p1; u += 1.3) S.quad('flood', [a + u, y - 0.14, 0], [a + u + 0.14, y - 0.14, 0], [a + u + 0.14, y - 0.14, 0.9], [a + u, y - 0.14, 0.9], [0, -1, 0], D, 0.6), S.box('flood', a + u, a + u + 0.14, y - 0.6, y - 0.14, 0, 0.3, D, 'flrb');
          if (rnd() < 0.4) w.wall('ggCut', p0 + 0.4, Math.min(p1, p0 + 2.6), y + 0.4, y + 1.5, 0.86, WHITE, 1, 1, { uv: A.wash.uv });
        }
        // the parapet, a cresting of little merlons
        w.wall('wall', 0, w.W, H, H + 0.7, 0, K, 0.92, 1);
        w.ledge('wall', 0, w.W, H + 0.7, -0.2, 0, D, 1);
        if (!st.lod && !lite) for (let u = 0.3; u < c - 0.4; u += 0.85) S.box('wall', a + u, a + u + 0.45, H + 0.7, H + 1.05, -0.2, 0, D, 'fklrt');
        w.cap('flood', H + 0.05, COL.roof);
      } else {
        punched(w, 0, c, G, n, S0, { every: 2.4, ww: 1.4, h: 1.35, sill: 1, col: K, item: () => pick(['w_grill', 'w_alu', 'w_grill2', 'w_grill3', 'w_alu2']), hood: st.lod ? 0 : 0.5, hoodCol: K });
        if (!st.lod) for (let j = 0; j < 2; j++) if (rnd() < 0.7) acBox(st, a + 0.8 + rnd() * (c - 1.6), G + S0 * Math.floor(rnd() * n) + 0.2, 0);
        if (rnd() < 0.6) shopBoard(st, next(), a + 0.3, b - 0.3, G + S0 - 0.3, Math.min(0.95, (c - 0.6) * 0.21), 0.06, 0.04);
        w.wall('wall', 0, w.W, H, H + 0.85, 0, K, 0.9, 1);
        w.ledge('wall', 0, w.W, H + 0.85, -0.18, 0, K, 1);
        w.cap('flood', H + 0.05, COL.roof);
      }
      if (rnd() < 0.8) tank(st, a + c * 0.5, H, -4 - rnd() * 3, rnd() < 0.75);
      if (!st.lod && rnd() < 0.5) S.box('wall', a + 0.6, a + Math.min(c - 0.4, 3), H, H + 2.5, back + 1, back + 4, D, 'fklrt');
      if (k && Math.min(tops[k - 1][2], H) > 7 && rnd() < 0.5) blade(st, pick(['u_rooms', 'u_chem', 'u_cafe', 'u_hotel1']), a, 4.9, 3, 0.1);
    }
    tops.forEach(([a, b, H, D, G, K, bare], k) => {
      for (const [e, u, by] of [[-1, a, tops[k - 1]], [1, b, tops[k + 1]]]) flank(st, e, u, by ? by[2] + 1 : 0, H, D, { G, col: K, ads: !bare });
    });
  },
};

/** Government quarters and old rail offices: two or three floors of brick, white bands, a gallery along the front, arches at the foot. */
BLOCKS.quarter = {
  w: 44, d: 12, h: 12, set: 9,
  build(st, { n = 3, col = '#c98f74', label = '' } = {}) {
    const { S, A, rnd, lite } = st, W = st.w, w = st.w0, S0 = 3.5, H = 0.4 + n * S0, K = C(col), pick = pickOf(rnd), m = Math.max(3, Math.round(W / 3.3)), c = W / m;
    w.square = 2;
    punched(w, W, w.W, 0.4, n, S0, { every: 3.6, ww: 1.3, h: 1.5, sill: 1, key: 'brick', tile: 1.84, col: K, item: () => pick(['w_gov', 'w_gov3', 'w_gov5']), hood: st.lod ? 0 : 0.45, hoodCol: CHALK });
    w.wall('stone', 0, w.W, 0, 0.4, 0.05, COL.conc, 0.8, 0.95, M);
    for (let k = 0; k < n; k++) {
      const y = 0.4 + k * S0;
      w.wall('wall', 0, W, y, y + S0, -1.9, CHALK, 0.62, 0.78);
      for (let i = 0; i < m; i++) w.wall('gg', i * c + 0.9, i * c + c - 0.9, y + (i % 2 ? 0.1 : 1), y + 2.5, -1.86, WHITE, 0.8, 0.8, { uv: A[i % 2 ? 'w_lut3' : pick(['w_gov', 'w_gov3'])].uv });
      w.ledge('flood', 0, W, y + 0.02, -1.9, 0, COL.conc, 0.9, true);
      w.ledge('flood', 0, W, y + S0 - 0.02, -1.9, 0, CHALK, 0.7, false);
      w.wall('brick', 0, W, y + S0 - 0.75, y + S0, 0, K, 0.95, 1, { tile: [1.84, 1.84] });
      w.wall('brick', 0, W, y, y + 0.85, 0, K, 0.9, 1, { tile: [1.84, 1.84] });
      w.ledge('flood', 0, W, y + 0.85, -0.22, 0.05, CHALK, 1);
      w.band('flood', 0, W, y + S0 - 0.12, y + S0 + 0.08, 0, 0.3, CHALK, st.lod > 1 ? 'f' : 'ftb');
    }
    for (let i = 0; i <= m; i++) w.wall('brick', Math.max(0, i * c - 0.32), Math.min(W, i * c + 0.32), 0.4, H, 0.02, K, 0.92, 1, { tile: [1.84, 1.84] });
    // (the corner posts' outer sides are the side walls' own bricks: only the edge that stands out of them, or the two flicker)
    if (!lite && !st.lod) for (let i = 0; i <= m; i++) for (const e of [-1, 1]) {
      const out = e < 0 ? i === 0 : i === m;
      w.end('brick', out ? (e < 0 ? 0 : W) : i * c + e * 0.32, e, 0.4, H, out ? 0 : -0.4, 0.02, K, 0.6, 0.8);
    }
    for (const [u, d] of [[0.02, 1], [W - 0.02, -1]]) w.end('wall', u, d, 0.4, H, -1.9, 0, CHALK, 0.6, 0.8);
    roof(w, H, { h: 0.8, col: K, key: 'brick', plant: 0, tanks: [2, 5] });
    if (label) sign(st, label, -3.4, 3.4, H - 0.9, H + 0.36, 0.36);
  },
};
