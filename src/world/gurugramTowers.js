import { C, WHITE, COL, TINT, PANE, ONE, RAIL, rect, vol, glass, floors, fins, grid, ribbons, punched, prism, portal, lobby, canopy, keepOff, name, nameOn, sign, roof, acBox } from './gurugramKit.js';

/**
 * Cyber City's towers and their neighbours, one by one, then the families the rest belong to.
 * Shapes, floors, colours and glass are from Street View, photographs and a drive of the lap
 * (looked at, December 2026); the names on them are invented. TOWERS[kind] = { w, d, h, set,
 * shape, turn, build(st, o) }: its plot's defaults, and how it goes up (gurugramKit.js: u right,
 * y up, o out towards the road).
 */
export const TOWERS = {};

/** An arc of n steps from (u0, o) to (u1, o), bulging by f. */
const arc = (u0, u1, o, f, n = 14) => Array.from({ length: n + 1 }, (_, k) => {
  const t = (2 * k) / n - 1;
  return [u0 + ((u1 - u0) * k) / n, o + f * (1 - t * t)];
});
const front = (w) => w.runs[0];

// ------------------------------------------------------------------ the Cyber City corner

/**
 * The tower at the corner: two curved faces meeting at a prow, pale green mirror over a stone
 * front with small square windows that stops part way up, a ribbed spine, an open crown of steel
 * rings lit by night, a mast.
 */
TOWERS.gateway = {
  w: 40, d: 21, h: 70, set: 13, turn: 0.42,
  shape: () => [...arc(-20, 20, -11.5, 11.5, 16).slice(0, -1), ...arc(20, -20, -11.5, -8.5, 12).slice(0, -1)],
  build(st) {
    const { S, lite } = st, w = st.w0, S0 = 4.3, F = 5.4, n = 15, H = F + n * S0, [, L] = front(w);
    const cut = L * 0.46, up = F + 10 * S0, STONE = C('#e4d9c4'), LINE = C('#d7e6e4');
    // the stone front, its windows; the glass beside it and over it
    punched(w, 0.2, cut, F, 10, S0, { every: 2.75, ww: 1.5, h: 1.7, sill: 1.3, deep: 0.4, col: STONE, key: 'stone', tile: 4.8, item: (i, k) => ((i * 7 + k * 3) % 9 === 0 ? 'w_sq2' : 'w_sq') });
    w.band('stone', 0.2, cut, up - 0.1, up + 0.7, 0, 0.35, STONE, 'ftb');
    w.end('stone', cut, 1, F, up + 0.7, 0, 0.36, STONE, 0.9);
    glass(w, cut, L, F, H, { tint: TINT.sea, S: S0 });
    glass(w, 0, cut, up + 0.6, H, { tint: TINT.sea, S: S0, o: 0.02 });
    glass(w, L, w.W, F, H, { tint: TINT.teal, S: S0 });
    for (let k = 1; k <= n; k++) for (const [a, b] of k > 10 ? [[0, L], [L, w.W]] : [[cut + 0.3, L], [L, w.W]]) w.band('flood', a, b, F + k * S0 - 0.09, F + k * S0 + 0.09, 0, 0.12, LINE, lite ? 'f' : 'ftb');
    // the ribbed spine up the front, a slot at every floor
    w.post('flood', cut + 0.9, 1.7, 0, H + 7.4, 0, 0.75, COL.white, 'flrt');
    if (!lite) for (let k = 0; k < n * 2; k++) w.post('flood', cut + 0.9, 0.95, F + 0.7 + k * S0 * 0.5, F + 1.1 + k * S0 * 0.5, 0.74, 0.765, COL.black, 'f');
    // the street floor: dark glass behind round columns, a leaf of a canopy
    lobby(w, 1.2, L - 1.2, 0.5, F, { deep: 2.4, rooms: ['in_lobby2', 'in_lobby'], every: 6, post: 0.8, postCol: STONE, soffit: COL.off });
    w.band('flood', 0, L, F - 0.3, F + 0.5, 0, 0.9, COL.white, 'ftbe');
    for (const [a, b] of [[0, 1.2], [L - 1.2, L]]) w.wall('stone', a, b, 0, F, 0, STONE, 0.8, 1, { tile: [4.8, 4.8] });
    w.wall('stone', L, w.W, 0, F, 0, STONE, 0.76, 1, { tile: [4.8, 4.8] });
    // the crown: posts and two rings standing clear of the roof, a dark drum in it, the stair
    w.cap('flood', H, COL.roof, 0, 0.8);
    const T = [H + 3.1, H + 6.9];
    w.posts('flood', lite ? 6 : 3, 0.26, H, T[1], -0.2, 0.12, COL.white, { faces: 'fklr' });
    for (const y of T) w.band('flood', 0, w.W, y, y + 0.5, -0.45, 0.4, COL.white, 'ftb');
    const inner = vol(st, arc(-17, 17, -11.4, 9, 10).slice(0, -1).concat(arc(17, -17, -11.4, -6.4, 8).slice(0, -1)));
    inner.wall('flood', 0, inner.W, H, H + 4.4, 0, COL.dark, 0.7, 0.9);
    inner.cap('flood', H + 4.4, COL.dark, 0, 0.8);
    w.wall('lamp', 0, w.W, H + 3.0, H + 3.12, 0.1, C('#ffb45a'));
    if (!lite) S.turned('flood', 9, -10.5, Array.from({ length: 15 }, (_, k) => [1.5 + (k % 2) * 0.35, H + 1 + k * 0.62]), 10, COL.white);
    S.tube('plain', [[17.4, H - 6, -11.5], [17.4, H + 8, -11.5], [17.4, H + 25, -11.5]], (v) => 0.5 - 0.42 * v, COL.white, lite ? 5 : 8);
    S.box('lamp', 17.2, 17.6, H + 25, H + 25.5, -11.7, -11.3, C('#ff3a2a'), 'fklrt');
    nameOn(w, 'l_gate', cut * 0.52, up + 2, 0.3, 1.9);
  },
};

/** The leaning white blade with its glass lantern, long glass floors beside it, a sheet of darker glass falling across them. */
TOWERS.blade = {
  w: 56, d: 32, h: 70, set: 12,
  build(st, { flip = 1, tint = TINT.sea, label = 'l_nav' } = {}) {
    const { S, lite } = st, F = 5.2, S0 = 4, n = 12, H = F + n * S0;
    const X = (u) => u * flip, P = (poly) => poly.map(([u, y]) => [X(u), y]);
    const R = (a, b, o0, o1) => rect(Math.min(X(a), X(b)), Math.max(X(a), X(b)), o0, o1);
    const m = vol(st, R(-28, 14, -32, -3)), [a, b] = [0, 42];
    glass(m, 0, m.W, F, H, { tint, S: S0 });
    floors(m, 0, m.W, F, n, S0, { h: 0.24, out: 0.16, col: COL.white });
    // the frame of white concrete at the far end, four bays of it
    const [g0, g1] = flip > 0 ? [a, a + 15] : [b - 15, b];
    m.posts('flood', 3.75, 0.55, F, H + 1.2, 0, 0.75, COL.white, { u0: g0 + 0.28, u1: g1, faces: 'flr' });
    for (let k = 0; k <= n; k += 1) m.band('flood', g0, g1, F + k * S0 - 0.32, F + k * S0 + 0.32, 0, 0.72, COL.white, st.lod > 1 ? 'f' : 'ftb');
    lobby(m, 1, 41, 0.5, F, { deep: 2.6, rooms: ['in_lobby', 'in_lobby2'], every: 6.6, post: 0.8, soffit: COL.white });
    m.wall('stone', 42, m.W, 0, F, 0, COL.off, 0.76, 1, { tile: [4.8, 4.8] });
    // the darker sheet of glass, falling from the roof to the blade's foot, a white edge down it
    prism(st, 'curtain', P([[-9, H + 0.6], [9, H + 0.6], [20, F + 0.4], [6, F + 0.4]]), -3, -0.9, TINT.deep, { tile: PANE(1.35, S0), side: COL.white, sideKey: 'flood', faces: 'fs' });
    for (const [p, q] of [[-9.4, 5.6], [8.7, 19.7]]) prism(st, 'flood', P([[p, H + 1], [p + 0.75, H + 1], [q + 0.75, F], [q, F]]), -3, -0.55, COL.white);
    roof(m, H, { h: 1.2, col: COL.white, mast: 0 });
    // the blade: panels, one edge upright, the other leaning in
    const B0 = [[12, 0], [28, 0], [28, 61], [19, 61]];
    prism(st, 'panel', P(B0), -13, 1.2, C('#e6eae8'), { tile: [4.8, 4.8] });
    prism(st, 'flood', P([[12, 0], [12.7, 0], [19.7, 61], [19, 61]]), 1.2, 1.55, COL.white);
    prism(st, 'curtain', P([[15.6, 6], [17.6, 6], [22, 50], [20.4, 50]]), 1.2, 1.28, TINT.dark, { tile: PANE(1.35, S0), faces: 'f' });
    if (!lite && !st.lod) for (let y = 9; y < 60; y += 9.6) {
      const t = 12 + (7 * y) / 61;
      S.box('flood', Math.min(X(t), X(28)), Math.max(X(t), X(28)), y, y + 0.14, 1.2, 1.26, COL.grey, 'f');
    }
    // (its flank to the road, a stair's tall window up it and the name over that: one blank sheet of
    // panels sixty metres high, it looked unfinished to whoever drove at it)
    if (st.lod < 2) {
      const T = S.sub(X(28), 0, -5.9, (flip * Math.PI) / 2), it = st.A[label], nh = it ? Math.min(2, (11.4 * it.h) / it.w) : 0;
      T.B = st.B;
      T.quad('curtain', [-1.8, 7, 0.12], [1.8, 7, 0.12], [1.8, 54.6, 0.12], [-1.8, 54.6, 0.12], [0, 0, 1], TINT.dark, 1, [0, 0, 3.6 / 10.8, 0, 3.6 / 10.8, 47.6 / 12, 0, 47.6 / 12]);
      for (const u of [-2, 2]) T.box('flood', u - 0.24, u + 0.24, 6.6, 55, 0, 0.4, COL.white, 'flrtb');
      for (let y = 7; y < 55; y += S0) T.box('flood', -1.8, 1.8, y - 0.16, y + 0.16, 0.12, 0.3, COL.white, st.lod ? 'f' : 'ftb');
      if (it) T.cell(it, (-nh * it.w) / it.h / 2, (nh * it.w) / it.h / 2, 56.8, 56.8 + nh, 0.2, { key: 'ggCut' });
    }
    // the lantern: green glass in white ribs, its top cut on a slope
    prism(st, 'curtain', P([[19.6, 61], [27.4, 61], [27.4, 74], [19.6, 70]]), -11, -0.4, TINT.green, { tile: PANE(1.2, 3), sideTile: PANE(1.2, 3) });
    const ribs = lite || st.lod ? 3 : 6;
    for (let k = 0; k <= ribs; k++) {
      const u = 19.5 + (8 * k) / ribs, t = 70 + ((u - 19.5) / 8) * 4 + 0.8;
      S.box('flood', Math.min(X(u) - 0.14, X(u) + 0.14), X(u) + 0.14, 61, t, -11.3, -0.05, COL.white, 'fklrt');
    }
    for (const y of [64.6, 68.2]) S.box('flood', Math.min(X(19.4), X(27.6)), Math.max(X(19.4), X(27.6)), y, y + 0.28, -11.2, -0.1, COL.white, 'fklrtb');
    S.tube('plain', [[X(24), 71, -6], [X(24), 88, -6]], (v) => 0.2 - 0.14 * v, COL.white, 5);
    name(st, label, X(21.8), 53.6, 1.42, 1.5);
    canopy(st, X(-4) - 5, X(-4) + 5, 4.1, -2.8, 1.4);
  },
};

/** Blocks of blue glass going down in steps, each in its white portal. */
TOWERS.stepped = {
  w: 62, d: 30, h: 64, set: 12,
  build(st, { tint = TINT.blue, label = 'l_kavya' } = {}) {
    const S0 = 4, F = 5.4;
    [[-31, -9, 14, 0], [-9, 12, 11, -2.2], [12, 31, 8, -4.4]].forEach(([a, b, n, o], k) => {
      const w = vol(st, rect(a, b, -30, o)), H = F + n * S0, c = b - a;
      glass(w, 0, w.W, F, H, { tint: k === 1 ? TINT.deep : tint, S: S0 });
      floors(w, 0, w.W, F, n, S0, { h: 0.2, out: 0.1, col: C('#c9d6e0') });
      if (!st.lod) fins(w, 1.4, c - 1.4, F, H, { every: 4.05, wide: 0.14, out: 0.24, col: C('#dfe7ec') });
      portal(st, a, b, 0, H + 2.2, o - 1.4, o + 1.5, 1.25);
      if (n > 8) st.S.box('flood', a + 1.2, b - 1.2, F + 6 * S0 - 0.45, F + 6 * S0 + 0.45, o, o + 1.2, COL.white, 'ftb');
      lobby(w, 1.3, c - 1.3, 0.5, F, { deep: 2.2, rooms: ['in_lobby', 'in_cafe', 'in_lobby2'], every: 6, post: 0 });
      w.wall('stone', c, w.W, 0, F, 0, COL.off, 0.76, 1, { tile: [4.8, 4.8] });
      roof(w, H, { h: 1.1, col: COL.white, mast: k ? 0 : 9 });
    });
    name(st, label, -20, F + 14 * S0 - 3, 0.32, 1.7);
    canopy(st, -24, -16, 4.2, 0, 4.4);
  },
};

/** A pale stone sail rising across dark glass, a tall slot through it; a round drum; a slab behind. */
TOWERS.sail = {
  w: 54, d: 30, h: 60, set: 10,
  build(st) {
    const { S, lite } = st, F = 5, S0 = 4, GREY = C('#c3c4c0');
    const w = vol(st, rect(-27, 7, -24, -2)), H = F + 7 * S0;
    glass(w, 0, w.W, F, H, { tint: TINT.dark, S: S0 });
    floors(w, 0, w.W, F, 7, S0, { h: 0.3, out: 0.16, col: GREY });
    lobby(w, 1, 33, 0.5, F, { rooms: ['in_lobby2'], deep: 2.4, postCol: GREY });
    w.wall('stone', 34, w.W, 0, F, 0, GREY, 0.8, 1, { tile: [4.8, 4.8] });
    roof(w, H, { col: GREY });
    // the sail itself: its foot on the ground at one end, its head over the roof at the other
    const y = (u) => 14 + ((u + 27) / 27) ** 1.5 * 27;
    const top = Array.from({ length: 9 }, (_, k) => [-27 + k * 3.4, y(-27 + k * 3.4)]);
    prism(st, 'stone', [[-27, 0], [-15.5, 0], [-15.5, top[3][1] - 5], ...top.slice(0, 4).reverse()], -1.9, 0, GREY, { tile: [4.8, 4.8] });
    prism(st, 'stone', [[-15.5, top[3][1] - 5], [-9, top[5][1] - 9], ...top.slice(3, 6).reverse()], -1.9, 0, GREY, { tile: [4.8, 4.8] });
    prism(st, 'stone', [[-9, 0], [0.2, 0], [0.2, top[8][1]], ...top.slice(5, 9).reverse().slice(1)], -1.9, 0, GREY, { tile: [4.8, 4.8] });
    // the drum
    const R = 7.4, D = Array.from({ length: 22 }, (_, k) => [14.4 + Math.sin(((k - 5.5) / 22) * 6.2832) * R, -8.6 + Math.cos(((k - 5.5) / 22) * 6.2832) * R]);
    const d = vol(st, D), n = 9, HD = F + n * S0;
    ribbons(d, 0, d.W, F, n, S0, { sill: 1.5, key: 'panel', col: C('#d6d9d8'), tint: TINT.smoke });
    d.wall('stone', 0, d.W, 0, F, 0, GREY, 0.8, 1, { tile: [4.8, 4.8] });
    d.band('flood', 0, d.W, HD, HD + 1.4, -0.4, 0.5, COL.white, 'ftb');
    d.cap('flood', HD + 1.4, COL.roof);
    S.turned('flood', 14.4, -8.6, [[4.6, HD + 1.4], [4.6, HD + 4.6], [0, HD + 4.6]], lite ? 10 : 18, COL.white);
    // the slab behind, its windows in a grid
    const b = vol(st, rect(8, 27, -30, -17)), HB = F + 12 * S0;
    grid(b, 0, b.W, F, 12, S0, { every: 3.8, tint: TINT.bottle, col: C('#dcdedb'), deep: 0.4 });
    b.wall('stone', 0, b.W, 0, F, 0, GREY, 0.8, 1, { tile: [4.8, 4.8] });
    roof(b, HB, { mast: 7 });
    name(st, 'l_tri', -4.4, 30, 0.14, 1.25);
    canopy(st, -14.9, -9.6, 4.2, 0, 3);
  },
};

/** Dark curved glass between white ends, white fins the height of it. */
TOWERS.infinity = {
  w: 52, d: 24, h: 70, set: 9,
  shape: () => [...arc(-26, 26, -7, 7, 14), [26, -24], [-26, -24]],
  build(st, { n = 15, tint = TINT.smoke } = {}) {
    const w = st.w0, S0 = 4, F = 6, H = F + n * S0, [, L] = front(w);
    glass(w, 0, w.W, F, H, { tint, S: S0 });
    floors(w, 0, w.W, F, n, S0, { h: 0.26, out: 0.12, col: C('#8d979c') });
    fins(w, 3, L - 3, F + S0 * 2, H + 2.4, { every: 2.6, wide: 0.26, out: 0.85, col: COL.white });
    for (const u of [1.5, L - 1.5]) w.post('panel', u, 3, 0, H + 3, -0.2, 1.05, COL.white, 'flrt');
    w.band('flood', 0, L, F + S0 * 2 - 0.5, F + S0 * 2 + 0.3, 0, 1.0, COL.white, 'ftb');
    w.band('flood', 0, L, H + 2.2, H + 3, -0.3, 1.05, COL.white, 'ftbe');
    lobby(w, 3.2, L - 3.2, 0.5, F, { deep: 2.6, rooms: ['in_lobby', 'in_bank', 'in_cafe', 'in_lobby2'], every: 6 });
    w.wall('stone', L, w.W, 0, F, 0, COL.off, 0.76, 1, { tile: [4.8, 4.8] });
    roof(w, H, { h: 1, mast: 11 });
    name(st, 'l_lotus', 0, F + S0 * 2 - 4.6, 0.3, 1.5);
    canopy(st, -5, 5, 5, -0.4, 4.6);
  },
};

/** Long floors of blue glass on a curve, a white drum in the middle of them, a wing of a roof over it. */
TOWERS.drum = {
  w: 60, d: 26, h: 50, set: 9,
  shape: () => [...arc(-30, 30, -9, 9, 16), [30, -26], [-30, -26]],
  build(st) {
    const { S, lite } = st, w = st.w0, S0 = 4, F = 5, n = 7, H = F + n * S0, [, L] = front(w);
    for (let k = 0; k < n; k++) {
      const y = F + k * S0;
      w.wall('curtain', 0, w.W, y + 0.5, y + S0 - 0.35, -0.3, TINT.blue, 0.9, 1, { tile: PANE(1.35, S0, 1), from: y - k * S0, on: ONE });
      w.band('panel', 0, w.W, y - 0.35, y + 0.5, -0.3, 0.55, C('#dfe6ea'), 'ftb', 1, 4.8);
    }
    w.band('panel', 0, w.W, H - 0.35, H + 0.8, -0.3, 0.9, COL.white, 'ftb', 1, 4.8);
    lobby(w, 1, L - 1, 0.5, F - 0.35, { rooms: ['in_lobby2', 'in_lobby', 'in_cafe'], deep: 2.2, every: 6 });
    w.wall('stone', L, w.W, 0, F, 0, COL.off, 0.76, 1, { tile: [4.8, 4.8] });
    roof(w, H + 0.4, { h: 0.6, col: COL.white });
    const sides = lite ? 14 : 26, T = H + 9;
    S.turned('panel', 4, -8.5, [[8.2, 0], [8.2, T], [7.6, T + 0.5], [0, T + 0.5]], sides, C('#e9ecec'), { tile: [10.6, 4.8] });
    for (let k = 0; k < 6; k++) S.box('flood', 3 + (k - 2.5) * 1.5 - 0.3, 3 + (k - 2.5) * 1.5 + 0.3, 10 + (k % 2) * 3, T - 6, -0.42, -0.24, COL.dark, 'flrt');
    // the wing: a thin leaf, tipped up, on a stalk
    prism(st, 'flood', [[-12, T + 3], [23, T + 6.4], [25, T + 7.2], [-12, T + 3.7]], -19, 2.4, COL.white);
    for (const u of [-2, 10]) S.tube('plain', [[u, T, -8.5], [u, T + 4.6, -8.5]], 0.3, COL.steel, 6);
    S.tube('plain', [[28, H, -14], [28, H + 24, -14]], (v) => 0.4 - 0.3 * v, COL.white, 6);
    name(st, 'l_zen', 4, T - 4.6, -0.1, 1.6);
  },
};

/** Four slim towers on one long base: white, grey and green, stepping up and down. */
TOWERS.greens = {
  w: 74, d: 34, h: 76, set: 16,
  build(st) {
    const S0 = 3.9, F = 5.6, base = vol(st, rect(-37, 37, -34, 0));
    grid(base, 0, 74, F, 2, S0, { every: 6.2, tint: TINT.green, col: COL.white, deep: 0.7 });
    ribbons(base, 74, base.W, F, 2, S0, { col: COL.off });
    lobby(base, 1, 73, 0.5, F, { rooms: ['in_lobby', 'in_cafe', 'in_bank', 'in_lobby2'], every: 6.2 });
    base.wall('stone', 74, base.W, 0, F, 0, COL.off, 0.76, 1, { tile: [4.8, 4.8] });
    const top = F + 2 * S0;
    base.band('flood', 0, base.W, top, top + 1, -0.3, 0.3, COL.white, 'ft');
    base.cap('flood', top, COL.roof, -0.1, 0.85);
    [[-34, -18, 15, -7, TINT.green, COL.white], [-15.5, 0.5, 17, -10, TINT.smoke, C('#c5c9c8')], [3, 18, 14, -7, TINT.bottle, COL.white], [20.5, 35, 16, -10, TINT.green, C('#dfe4df')]].forEach(([a, b, n, o, tint, col], k) => {
      const w = vol(st, rect(a, b, -30, o)), H = top + n * S0;
      grid(w, 0, w.W, top, n, S0, { every: 3.7, post: 0.5, beam: 0.6, deep: 0.45, tint, col });
      // (a strip of green glass up the middle of it, past the roof)
      st.S.box('curtain', (a + b) / 2 - 1.6, (a + b) / 2 + 1.6, top, H + 3.4, o, o + 0.9, TINT.bottle, 'flrt', 1, [0, 0, 0.3, 0, 0.3, n / 3, 0, n / 3]);
      roof(w, H, { h: 1.2, col, mast: k === 1 ? 12 : 0, plant: k % 2 });
    });
    name(st, 'l_urvi', -26, F + 0.6 + S0 * 2 + 1.3, 0.2, 1.3);
    canopy(st, -6, 6, 4.4, 0, 5);
  },
};

/** The hospital: green glass in white fins, a red band, its porch. */
TOWERS.hospital = {
  w: 50, d: 26, h: 34, set: 11,
  build(st) {
    const w = st.w0, S0 = 3.8, F = 4.8, n = 7, H = F + n * S0, { S } = st;
    glass(w, 0, w.W, F, H, { tint: TINT.green, S: S0 });
    floors(w, 0, w.W, F, n, S0, { h: 0.4, out: 0.2, col: COL.white });
    fins(w, 13, 50, F, H + 1, { every: 1.55, wide: 0.12, out: 0.6, col: C('#e8f0ea') });
    // the stair tower at one end, its window strips
    S.box('panel', -25, -12.4, 0, H + 4, 0, 1.3, COL.white, 'flrt', 1, [0, 0, 2.6, 0, 2.6, 7, 0, 7]);
    for (const u of [-22.6, -18.7, -14.8]) S.box('curtain', u - 0.7, u + 0.7, 6, H + 1, 1.3, 1.36, TINT.bottle, 'f', 1, [0, 0, 0.13, 0, 0.13, 3.2, 0, 3.2]);
    S.box('flood', -12.4, 25.04, H - 0.26, H + 2.6, -0.4, 0.75, COL.white, 'flrtb');
    name(st, 'l_hosp', 6.4, H + 0.15, 0.85, 1.9);
    // the red cross, on the tower
    for (const [a, b] of [[0.55, 1.9], [1.9, 0.55]]) S.box('gg', -18.7 - a, -18.7 + a, H + 1.6 - b * 0.5 - 0.6, H + 1.6 + b * 0.5 + 0.6, 1.36, 1.5, COL.red, 'flrtb', 1, [0, 0, 0, 0, 0, 0, 0, 0]);
    lobby(w, 13, 49.4, 0.5, F, { rooms: ['in_lobby', 'in_chem', 'in_lobby'], every: 6, postCol: COL.white });
    w.wall('stone', 0, 13, 0, F, 0, COL.off, 0.8, 1, { tile: [4.8, 4.8] });
    w.wall('stone', 50, w.W, 0, F, 0, COL.off, 0.76, 1, { tile: [4.8, 4.8] });
    roof(w, H, { h: 1, col: COL.white, tanks: 2 });
    // the porch the ambulances come in under
    S.box('flood', 2, 16, 4.1, 4.75, 0, 8.4, COL.red, 'flrtb');
    keepOff(st, 2, 16, 4.1, 0, 8.4);
    for (const u of [3, 15]) S.turned('flood', u, 7.6, [[0.32, 0], [0.32, 4.1]], 10, COL.white);
  },
};

/** A silver shell, its corner rounded right over, blue strips of glass round it, a white square of a window as deep as a room. */
TOWERS.shell = {
  w: 48, d: 28, h: 32, set: 10,
  build(st) {
    const { S, lite } = st, F = 4.6, S0 = 3.9, n = 6, H = F + n * S0;
    const w = vol(st, rect(-24, 24, -st.d, 0), [11, 3, 1, 3]);
    ribbons(w, 0, w.W, F, n, S0, { sill: 1.7, head: 0.5, back: 0.3, col: C('#d3d8dc'), key: 'panel', tint: TINT.blue, pane: 1.5 });
    w.wall('stone', 0, w.W, 0, 0.7, 0.1, COL.grey, 0.7, 0.9, { tile: [4.8, 4.8] });
    w.wall('curtain', 0, w.W, 0.7, F, -0.05, TINT.dark, 0.9, 1, { tile: PANE(1.5, 3.9, 1), from: 0.7, on: ONE });
    w.band('panel', 0, w.W, H, H + 1.6, -0.6, 0.35, C('#e2e6e8'), 'ftb', 1, 4.8);
    roof(w, H + 0.6, { h: 0.5, col: C('#d3d8dc') });
    // the deep white square and the round window in it
    const u = 9, y = 15.5, q = 4.6;
    S.box('flood', u - q, u + q, y - q, y + q, 0, 2.1, COL.white, 'lrtb');
    for (const [a, b, c, d] of [[-q, q, q - 1, q], [-q, q, -q, -q + 1], [-q, -q + 1, -q + 1, q - 1], [q - 1, q, -q + 1, q - 1]]) S.box('flood', u + a, u + b, y + c, y + d, 0.4, 2.12, COL.white, 'flrtb');
    S.box('flood', u - q + 1, u + q - 1, y - q + 1, y + q - 1, 0, 0.42, C('#cfd6da'), 'f');
    const m = lite ? 14 : 28;
    for (let k = 0; k < m; k++) {
      const a = (k / m) * 6.2832, b = ((k + 1) / m) * 6.2832, r = 2.9, p = (v, s) => [u + Math.cos(v) * s, y + Math.sin(v) * s, 0.5];
      S.quad('curtain', p(a, r), p(b, r), [u, y, 0.5], [u, y, 0.5], [0, 0, 1], TINT.blue, 1, [0.3 + Math.cos(a) * 0.2, 0.3 + Math.sin(a) * 0.2, 0.3 + Math.cos(b) * 0.2, 0.3 + Math.sin(b) * 0.2, 0.3, 0.3, 0.3, 0.3]);
      const e = (v, s, z) => [u + Math.cos(v) * s, y + Math.sin(v) * s, z];
      S.quad('flood', e(a, r, 0.95), e(b, r, 0.95), e(b, r + 0.35, 0.95), e(a, r + 0.35, 0.95), [0, 0, 1], COL.steel, 1);
      S.quad('flood', e(a, r, 0.5), e(b, r, 0.5), e(b, r, 0.95), e(a, r, 0.95), [-Math.cos(a), -Math.sin(a), 0], COL.steel, 0.8);
    }
    name(st, 'l_neem', -7, H + 0.05, 0.46, 1.3);
    canopy(st, -8, -1, 3.8, 0, 3.4);
  },
};

/** One leaning block of blue mirror on a stone foot. */
TOWERS.slant = {
  w: 44, d: 24, h: 56, set: 11,
  build(st, { tint = TINT.deep, lean = 6 } = {}) {
    const H = 54, F = 4.6, a = -21, b = 15;
    prism(st, 'curtain', [[a, F], [b, F], [b + lean, H], [a + lean, H]], -24, 0, tint, { tile: PANE(1.35, 3.9), sideTile: PANE(1.35, 3.9) });
    prism(st, 'flood', [[a, H], [b, H], [b + 0.5, H + 1.5], [a + 0.5, H + 1.5]].map(([u, y]) => [u + lean, y]), -24.2, 0.25, C('#cfd9e2'));
    prism(st, 'flood', [[a - 0.35, F], [a + 0.25, F], [a + lean + 0.25, H], [a + lean - 0.35, H]], -24.1, 0.35, COL.white);
    prism(st, 'flood', [[b - 0.25, F], [b + 0.35, F], [b + lean + 0.35, H], [b + lean - 0.25, H]], -24.1, 0.35, COL.white);
    const w = vol(st, rect(-22, 17, -24, 0.8));
    lobby(w, 1, 38, 0.5, F, { rooms: ['in_lobby2', 'in_lobby'], deep: 2.8, every: 6.4, postCol: COL.grey });
    w.wall('stone', 39, w.W, 0, F, 0, COL.grey, 0.8, 1, { tile: [4.8, 4.8] });
    w.band('stone', 0, w.W, F, F + 0.8, -0.8, 0.1, COL.off, 'ft', 1, 4.8);
    if (!st.lod) for (let k = 1; k < 12; k++) prism(st, 'flood', [[a + (lean * k) / 12, F + k * 4.1], [b + (lean * k) / 12, F + k * 4.1], [b + (lean * k) / 12, F + k * 4.1 + 0.12], [a + (lean * k) / 12, F + k * 4.1 + 0.12]], 0, 0.1, C('#a9c0d6'), { faces: 'f' });
    canopy(st, -8, 2, 4, 0.8, 5);
  },
};

/** Two round towers of deep blue glass side by side, balconies cut into them, a white stair between. */
TOWERS.epitome = {
  w: 62, d: 28, h: 84, set: 20,
  build(st) {
    const { S, lite } = st, S0 = 3.5, F = 5;
    [[-16.5, 21], [16.5, 18]].forEach(([u, n], k) => {
      const R = 12.6, m = lite || st.lod ? 20 : 36, D = Array.from({ length: m }, (_, i) => [u + Math.sin(((i - m / 4) / m) * 6.2832) * R, -13.6 + Math.cos(((i - m / 4) / m) * 6.2832) * R]);
      const w = vol(st, D), H = F + n * S0;
      glass(w, 0, w.W, F, H, { tint: k ? TINT.blue : TINT.deep, S: S0 });
      for (let i = 0; i <= n; i++) {
        const y = F + i * S0;
        w.band('flood', 0, w.W, y - 0.14, y + 0.16, 0, 0.16, C('#dfe7ee'), st.lod > 1 ? 'f' : 'ftb');
        // (balconies on two sides of it, their glass rails)
        if (i < n) for (const [a, b] of [[0.06, 0.17], [0.34, 0.45]]) {
          const p = w.W * a, q = w.W * b;
          w.band('flood', p, q, y - 0.16, y + 0.14, 0, 1.5, COL.white, st.lod > 1 ? 'f' : 'ftb');
          if (st.lod < 2) w.wall('curtain', p, q, y + 0.14, y + 1.1, 1.44, TINT.silver, 1, 1, { tile: [10, 8], on: RAIL });
        }
      }
      w.band('flood', 0, w.W, H, H + 2.4, -0.4, 0.3, COL.white, 'ftb');
      w.cap('flood', H + 1, COL.roof);
      S.turned('flood', u, -13.6, [[7, H + 1], [7, H + 5.4], [7.8, H + 5.4], [7.8, H + 6], [0, H + 6]], lite ? 12 : 22, COL.white);
      w.wall('stone', 0, w.W, 0, F, 0.1, COL.off, 0.76, 1, { tile: [4.8, 4.8] });
    });
    const c = vol(st, rect(-5, 5, -22, -7)), HC = F + 23 * S0;
    c.wall('panel', 0, c.W, 0, HC, 0, COL.white, 0.86, 1, { tile: [4.8, 4.8] });
    glass(c, 3.4, 6.6, F, HC - 4, { o: 0.05, tint: TINT.smoke, S: S0 });
    roof(c, HC, { plant: 0, mast: 10 });
    name(st, 'l_epi', 0, HC - 3, -6.85, 1.5);
    S.box('flood', -9, 9, 4.2, 5, -8, 2, COL.white, 'flrtb');
    for (const u of [-8, 8]) S.turned('stone', u, 1.2, [[0.5, 0], [0.5, 4.2]], 10, COL.off);
  },
};

// ------------------------------------------------------------------ the families

/**
 * Flats: a tower of cream plaster, its bays of windows between stacks of balconies, a shaft with
 * bathroom vents, washing out, tanks and a pergola on the roof.
 */
TOWERS.flats = {
  w: 28, d: 22, h: 60, set: 20,
  build(st, { n = 17, col = '#e6d9bd', trim = '#c9a27a', crown = 1 } = {}) {
    const { S, rnd, lite } = st, w = st.w0, S0 = 3.05, F = 3.6, H = F + n * S0, WALL = C(col), TR = C(trim), A = st.A, W = st.w;
    const pick = (l) => l[Math.floor(rnd() * l.length)], WIN = ['w_alu', 'w_alu2', 'w_alu3', 'w_warm', 'w_alu', 'w_cool'];
    // the front and the back: window bays, and balconies set out from the wall
    const bays = Math.max(1, Math.round(W / 14));
    for (const u0 of [0, W + st.d]) {
      punched(w, u0, u0 + W, F, n, S0, { every: 3.4, ww: 1.6, h: 1.4, sill: 0.95, col: WALL, item: () => pick(WIN), hood: st.lod ? 0 : 0.45, hoodCol: TR });
      if (st.lod > 1) continue;
      for (let b = 0; b < bays; b++) {
        const c = u0 + (W * (b + 0.5)) / bays, a = c - 3.2, e = c + 3.2, on = st.lod && lite ? 0.12 : 0.03; // (the doors clear of the windows laid on a plain wall)
        for (let k = 0; k < n; k++) {
          const y = F + k * S0;
          w.band('flood', a, e, y - 0.16, y, 0, 1.55, WALL, st.lod ? 'fb' : 'ftbe');
          w.wall('gg', a + 0.3, c - 0.5, y, y + 2.3, on, WHITE, 1, 0.8, { uv: A[pick(['d_bal', 'd_bal2', 'd_bal3', 'd_bal'])].uv });
          w.wall('gg', c + 0.5, e - 0.3, y, y + 2.3, on, WHITE, 1, 0.8, { uv: A[pick(['d_bal', 'd_bal3', 'd_bal2'])].uv });
          // (its parapet: plaster below, a rail above)
          w.band('flood', a, e, y, y + 0.55, 1.42, 1.55, k % 2 ? TR : WALL, st.lod ? 'f' : 'fte');
          if (st.lod < 1) {
            const wash = rnd() < 0.24, pots = rnd() < 0.3;
            if (lite) continue;
            w.band('plain', a, e, y + 0.98, y + 1.03, 1.46, 1.51, COL.dark, 'ftb');
            if (wash) w.wall('ggCut', c - 2.6, c - 0.2, y + 0.5, y + 1.7, 1.2, WHITE, 1, 1, { uv: A.wash.uv });
            if (pots) w.wall('ggCut', c + 0.3, c + 2.7, y + 0.5, y + 1.3, 1.38, WHITE, 1, 1, { uv: A.pots.uv });
          }
        }
        w.post('wall', c, 0.3, F, H, 0, 1.5, WALL, 'flr');
      }
    }
    for (const u0 of [W, W * 2 + st.d]) punched(w, u0, u0 + st.d, F, n, S0, { every: 4.4, ww: 1.3, h: 1.3, sill: 1, col: WALL, item: (i, k) => ((i + k) % 3 === 0 ? 'w_warm' : 'w_alu') });
    // the foot: parking floor behind its columns, dark
    w.wall('wall', 0, w.W, 0, F, -1.6, COL.dark, 0.5, 0.7);
    w.ledge('wall', 0, w.W, F, -1.6, 0, WALL, 0.7, false);
    w.posts('wall', 4.2, 0.6, 0, F, -0.6, 0, WALL);
    w.band('flood', 0, w.W, F - 0.2, F + 0.15, 0, 0.2, TR, 'ftb');
    if (!st.lod) for (let k = 0; k < 9; k++) {
      const u = W * (0.08 + rnd() * 0.84), y = F + Math.floor(rnd() * Math.min(n, 8)) * S0 + 0.2;
      if (Math.abs(((u * bays) / W) % 1 - 0.5) * (W / bays) > 3.9) acBox(st, u - W / 2, y, 0);
    }
    roof(w, H, { h: 1.2, col: WALL, tanks: [1, 4], plant: 1 });
    // the crown: a frame of beams over the roof
    if (crown && st.lod < 2) {
      for (const u of [-W / 2 + 0.5, -W / 6, W / 6, W / 2 - 0.5]) S.box('flood', u - 0.4, u + 0.4, H, H + 5, -0.9, 0, WALL, 'fklr');
      S.box('flood', -W / 2, W / 2, H + 5, H + 5.7, -1.1, 0.25, TR, 'fklrtb');
      for (let k = 0; k < 6; k++) S.box('flood', -W / 2 + 1 + (k * (W - 2)) / 5 - 0.2, -W / 2 + 1 + (k * (W - 2)) / 5 + 0.2, H + 5.05, H + 5.45, -8, -1, WALL, 'lrtb');
      for (const u of [-W / 2 + 0.6, W / 2 - 0.6]) S.box('flood', u - 0.4, u + 0.4, H, H + 5.05, -8.4, -7.6, WALL, 'fklr');
    }
  },
};

/** Offices, by style: ribbons of stone and glass; a mirror with fins; a white grid; a round corner; two tones. */
TOWERS.office = {
  w: 38, d: 24, h: 36, set: 11,
  build(st, { n = 8, style = 'ribbon', col = null, tint = 'smoke', label = '', board = '', rooms = ['in_lobby', 'in_bank', 'in_lobby2'], round = 0, mast = 0 } = {}) {
    const { S } = st, W = st.w, F = 4.8, S0 = 3.9, H = F + n * S0, T = TINT[tint] || TINT.smoke, K = col ? C(col) : COL.off;
    const w = round ? vol(st, st.local, round) : st.w0, end = round ? w.W : W;
    if (style === 'ribbon') ribbons(w, 0, w.W, F, n, S0, { col: K, tint: T, sill: 1.35 });
    else if (style === 'panel') ribbons(w, 0, w.W, F, n, S0, { col: K, tint: T, key: 'panel', sill: 1.6 });
    else if (style === 'grid') grid(w, 0, w.W, F, n, S0, { every: 3.9, col: K, tint: T });
    else {
      glass(w, 0, w.W, F, H, { tint: T, S: S0 });
      floors(w, 0, w.W, F, n, S0, { h: 0.24, out: 0.13, col: K });
      if (style === 'fins') fins(w, 0.4, W - 0.4, F, H + 1.4, { every: 1.7, wide: 0.13, out: 0.55, col: K });
      if (style === 'frame') {
        portal(st, -W / 2, W / 2, 0, H + 1.8, -1, 1.1, 1.1, K);
        S.box('flood', -W / 6 - 0.5, -W / 6 + 0.5, F, H + 1.6, 0, 1, K, 'flr');
      }
      if (style === 'core') {
        // (a tower of stone up one side of it, past the roof)
        S.box('stone', -W / 2, -W / 2 + W * 0.26, 0, H + 4.5, 0, 1.4, K, 'flrt', 1, [0, 0, (W * 0.26) / 4.8, 0, (W * 0.26) / 4.8, H / 4.8, 0, H / 4.8]);
        for (let k = 0; k < n; k++) S.box('curtain', -W / 2 + W * 0.08, -W / 2 + W * 0.18, F + k * S0 + 0.8, F + k * S0 + 3.2, 1.4, 1.43, TINT.dark, 'f', 1, [ONE, k / 6, ONE + 0.3, k / 6, ONE + 0.3, k / 6 + 0.16, ONE, k / 6 + 0.16]);
      }
    }
    const open = round ? 0.62 : 1;
    lobby(w, 0.6, end * open - 0.6, 0.45, F, { rooms, every: 5.6, postCol: K });
    if (end * open < w.W) w.wall('stone', end * open, w.W, 0, F, 0, K, 0.78, 1, { tile: [4.8, 4.8] });
    w.wall('stone', 0, 0.6, 0, F, 0, K, 0.78, 1, { tile: [4.8, 4.8] });
    w.band('flood', 0, w.W, F - 0.35, F + 0.35, 0, 0.3, K, 'ftb');
    roof(w, H, { col: K, h: 1.3, mast, tanks: n < 7 ? 2 : 0 });
    if (label) name(st, label, style === 'core' ? W * 0.12 : 0, H - 0.55, style === 'fins' ? 0.8 : style === 'frame' ? 1.14 : 0.32, 1.5);
    if (board) {
      const it = st.A['b_' + board], bw = Math.min(W * 0.5, 8);
      S.cell(it, -bw / 2, bw / 2, F + 0.45, F + 0.45 + (bw * it.h) / it.w, 0.62, { key: 'gg' });
      S.box('plain', -bw / 2 - 0.05, bw / 2 + 0.05, F + 0.4, F + 0.5 + (bw * it.h) / it.w, 0.1, 0.6, COL.dark, 'lrtb');
    }
    canopy(st, -3.6, 3.6, 3.7, 0, 3.6);
  },
};

/** A tower on a round plan, banded: glass, stone or panels; a flat disc of a roof if `disc`. */
TOWERS.round = {
  w: 26, d: 26, h: 40, set: 10,
  build(st, { n = 8, tint = 'smoke', col = '#dcdcd6', disc = 0, label = '', bands = 0.9, F = 5.2, key = 'panel' } = {}) {
    const { S, lite } = st, R = st.w / 2, m = lite || st.lod ? 20 : 36, S0 = 3.9, H = F + n * S0, K = C(col);
    const D = Array.from({ length: m }, (_, i) => [Math.sin(((i - m / 4) / m) * 6.2832) * R, -R + Math.cos(((i - m / 4) / m) * 6.2832) * R]), w = vol(st, D);
    ribbons(w, 0, w.W, F, n, S0, { sill: bands, head: 0.3, col: K, key, tint: TINT[tint] || TINT.smoke });
    lobby(w, 0, w.W * 0.5, 0.45, F, { rooms: ['in_cafe', 'in_wear', 'in_lobby'], every: 4.6, postCol: K, deep: 1.6 });
    w.wall('stone', w.W * 0.5, w.W, 0, F, 0, K, 0.8, 1, { tile: [4.8, 4.8] });
    w.band('flood', 0, w.W, H, H + 1, -0.3, 0.4, K, 'ftb');
    w.cap('flood', H + 0.4, COL.roof);
    if (disc) {
      S.turned('flood', 0, -R, [[R * 0.5, H], [R * 0.5, H + 3.4], [R * 1.28, H + 3.6], [R * 1.3, H + 4.2], [R * 1.2, H + 4.7], [0, H + 5]], lite ? 18 : 32, COL.white);
      if (!lite) for (let k = 0; k < 12; k++) {
        const a = (k / 12) * 6.2832;
        S.tube('plain', [[Math.sin(a) * R * 0.92, H + 0.8, -R + Math.cos(a) * R * 0.92], [Math.sin(a) * R * 1.16, H + 3.7, -R + Math.cos(a) * R * 1.16]], 0.09, COL.steel, 4);
      }
    } else S.turned('flood', 0, -R, [[R * 0.55, H], [R * 0.55, H + 3], [0, H + 3]], lite ? 12 : 20, K);
    if (label) {
      const p = S.p(0, 0, 0);
      nameOn(w, label, w.near(p[0], p[2]), H - 0.25, 0.5, 1.5);
    }
  },
};

/** The hotel at the flyover: two curved slabs of pale stone and glass, one behind the other, a porch. */
TOWERS.hotel = {
  w: 62, d: 30, h: 62, set: 14,
  build(st, { label = 'l_nilaya', n = 15, col = '#d9cdb8' } = {}) {
    const { S } = st, S0 = 3.5, F = 6, K = C(col);
    [[-31, 6, n, -4, 6], [2, 31, n - 4, -12, 5]].forEach(([a, b, k, o, f], q) => {
      const w = vol(st, [...arc(a, b, o - f, f, 12), [b, o - f - 13], [a, o - f - 13]]), [, L] = front(w), H = F + k * S0;
      ribbons(w, 0, w.W, F, k, S0, { sill: 0.95, head: 0.45, col: K, tint: q ? TINT.bronze : TINT.smoke });
      if (st.lod < 2) w.posts('stone', st.lite ? 9 : 4.5, 0.55, F, H, 0, 0.35, K, { u0: 0.3, u1: L - 0.3, faces: 'flr' });
      w.band('stone', 0, w.W, H - 0.6, H + 2.2, -0.3, 0.6, K, 'ftb', 1, 4.8);
      w.wall('stone', 0, w.W, 0, F, 0, K, 0.76, 1, { tile: [4.8, 4.8] });
      roof(w, H + 1.2, { h: 0.6, col: K, mast: q ? 0 : 8 });
      if (!q) name(st, label, (a + b) / 2, H + 0.2, o + 0.85, 1.5);
    });
    const p = vol(st, rect(-25, 25, -10, 0));
    lobby(p, 0.8, 49.2, 0.5, 5.2, { rooms: ['in_lobby2', 'in_lobby'], every: 7, deep: 2.4, postCol: K });
    p.wall('stone', 50, p.W, 0, 5.2, 0, K, 0.8, 1, { tile: [4.8, 4.8] });
    p.band('stone', 0, p.W, 5.2, 6.2, -0.4, 0.4, K, 'ftb', 1, 4.8);
    p.cap('flood', 6, COL.roof);
    S.box('flood', -8, 8, 4.6, 5.3, 0, 8.6, COL.white, 'flrtb');
    keepOff(st, -8, 8, 4.6, 0, 8.6);
    for (const u of [-7, 7]) S.turned('stone', u, 7.8, [[0.55, 0], [0.55, 4.6]], 10, K);
  },
};

/** The banded curved office at IFFCO Chowk, its pylon, the dark block behind. */
TOWERS.iffco = {
  w: 58, d: 26, h: 30, set: 16,
  shape: () => [...arc(-29, 29, -10, 10, 14), [29, -26], [-29, -26]],
  build(st) {
    const { S } = st, w = st.w0, n = 6, F = 4.4, S0 = 3.8, H = F + n * S0, SAND = C('#d2bd96');
    ribbons(w, 0, w.W, F, n, S0, { sill: 1.75, head: 0.5, col: SAND, key: 'stone', tint: TINT.smoke });
    lobby(w, 1, front(w)[1] - 1, 0.45, F, { rooms: ['in_lobby'], every: 6, postCol: SAND });
    w.wall('stone', front(w)[1], w.W, 0, F, 0, SAND, 0.78, 1, { tile: [4.8, 4.8] });
    roof(w, H, { col: SAND, h: 1.4, tanks: 2 });
    S.box('stone', 12, 16, 0, H + 13, -1.4, 1.4, C('#b98f5e'), 'fklrt', 1, [0, 0, 0.83, 0, 0.83, 9, 0, 9]);
    for (const y of [4, 7.4, 10.8]) S.box('flood', 11.4, 16.6, H + y, H + y + 0.6, -1.9, 1.9, SAND, 'fklrtb');
  },
};

/**
 * A works in Udyog Vihar: bays of ribbed sheet under low gables on a brick foot, louvres high up,
 * its goods doors rolled down under their hoods, turbine vents along the ridges, two floors of
 * offices at one end.
 */
TOWERS.shed = {
  w: 74, d: 40, h: 14, set: 22,
  build(st, { col = '#a9b7bf', trim = '#3f6c8f', h = 8.6, label = 'l_vayu' } = {}) {
    const { S, A, lite, rnd } = st, W = st.w, D = st.d, K = C(col), T = C(trim), w = st.w0, ROOF = C('#c3cacd');
    const bays = Math.max(2, Math.round(W / 18.5)), b = W / bays, rise = b * 0.15, shade = K.clone().multiplyScalar(0.9);
    w.wall('brick', 0, w.W, 0, 2.3, 0.05, WHITE, 0.82, 1, { tile: [1.84, 1.84] });
    w.band('flood', 0, w.W, 2.3, 2.46, -0.05, 0.14, COL.conc, 'ftb');
    w.wall('flood', 0, w.W, 2.46, h, 0, K, 0.9, 1);
    w.posts('flood', lite || st.lod ? 3.2 : 1.15, 0.3, 2.46, h, 0, 0.07, shade, { faces: 'flr' });
    w.band('flood', 0, w.W, h - 0.12, h + 0.2, -0.1, 0.24, T, 'ftb');
    // the gables, a barge board along each, their roofs of sheet
    for (let k = 0; k < bays; k++) {
      const a = -W / 2 + k * b, e = a + b, m = (a + e) / 2;
      prism(st, 'flood', [[a, h], [e, h], [m, h + rise]], -D, 0, K, { side: ROOF });
      for (const [p, q] of [[a, m], [e, m]]) S.quad('flood', [p, h + 0.02, 0.26], [q, h + rise + 0.02, 0.26], [q, h + rise + 0.36, 0.26], [p, h + 0.36, 0.26], [0, 0, 1], T, 1);
      for (const [p, q, n] of [[a, m, -1], [e, m, 1]]) S.quad('flood', [p, h + 0.36, 0.26], [q, h + rise + 0.36, 0.26], [q, h + rise + 0.2, -0.3], [p, h + 0.2, -0.3], [n * 0.15, 1, 0], T, 0.95);
      // (a louvred opening in the gable)
      S.box('flood', m - 1.5, m + 1.5, h + 0.5, h + 0.5 + rise * 0.42, 0, 0.09, C('#59666d'), 'flrtb');
      if (!lite && !st.lod) for (let j = 0; j < 5; j++) S.box('flood', m - 1.42, m + 1.42, h + 0.56 + j * rise * 0.08, h + 0.59 + j * rise * 0.08 + 0.06, 0.09, 0.15, shade, 'ft');
      if (st.lod < 2) for (let o = -4; o > -D + 3; o -= lite ? 12 : 7.5) S.turned('plain', m, o, [[0.3, h + rise - 0.1], [0.3, h + rise + 0.22], [0.42, h + rise + 0.4], [0.34, h + rise + 0.66], [0, h + rise + 0.74]], lite ? 6 : 10, COL.steel);
    }
    // louvres under the eaves, a strip of them to each bay; the offices take the first of them
    const OF = Math.min(13, b * 0.72), x0 = -W / 2 + OF;
    for (let u = x0 + 1.6; u < W / 2 - 2; u += 5.4) {
      S.box('flood', u, u + 3.5, h - 2.15, h - 0.75, 0, 0.1, C('#6e7b82'), 'flrtb');
      if (!lite && !st.lod) for (let j = 0; j < 6; j++) S.box('flood', u + 0.06, u + 3.44, h - 2.08 + j * 0.22, h - 1.98 + j * 0.22, 0.1, 0.16, shade, 'ft');
    }
    // the goods doors: shutters down (one half up on the dark), each under its hood, a buffer either side
    const n = Math.max(1, Math.floor((W - OF) / 14)), step = (W - OF) / n;
    for (let k = 0; k < n; k++) {
      const u = x0 + step * (k + 0.5), up = k % 3 === 1 ? 1.9 : 0, it = A[['sh_blue', 'sh_grey', 'sh_green'][Math.floor(rnd() * 3)]];
      S.box('flood', u - 2.5, u + 2.5, 0, 4.75, 0.02, 0.16, COL.dark, 'flrt');
      if (up) S.box('flood', u - 2.2, u + 2.2, 0.1, 0.1 + up, 0.16, 0.18, C('#191b1d'), 'f');
      S.cell(it, u - 2.2, u + 2.2, 0.1 + up, 4.5, 0.2, { key: 'gg' });
      S.box('flood', u - 3.1, u + 3.1, 5.15, 5.27, 0, 2.3, T, 'flrtb');
      if (!lite && !st.lod) for (const e of [-2.9, 2.9]) S.tube('plain', [[u + e, 5.2, 2.2], [u + e, 6.5, 0.06]], 0.04, COL.steel, 4);
      for (const e of [-2.75, 2.75]) S.turned('flood', u + e, 0.75, [[0.14, 0], [0.14, 0.95], [0, 1.0]], lite ? 6 : 10, C('#f0b913'));
      S.box('lamp', u - 0.2, u + 0.2, 4.86, 5.0, 0.16, 0.36, C('#ffe2b0'), 'flrb');
    }
    // the offices, set out from the shed on two sides
    const v = vol(st, rect(-W / 2 - 0.3, x0, -7, 1.8)), HO = 7.9;
    v.wall('stone', 0, v.W, 0, HO, 0, COL.off, 0.86, 1, { tile: [4.8, 4.8] });
    for (const y of [1.0, 4.7]) {
      v.wall('curtain', 0.8, OF - 0.5, y, y + 2.1, 0.05, TINT.blue, 1, 0.9, { tile: PANE(1.35, 4.2, 1), from: y > 3 ? y - 4.2 : y, on: ONE });
      v.band('flood', 0.6, OF - 0.3, y + 2.1, y + 2.24, 0, 0.6, COL.white, 'ftbe');
    }
    v.band('flood', 0, v.W, HO - 0.3, HO + 0.9, -0.3, 0.12, T, 'ftb');
    v.cap('flood', HO + 0.5, COL.roof, 0, 0.85);
    name(st, label, x0 + step * 0.5, 6.1, 0.18, 1.05);
    if (st.lod < 2) S.turned('plain', -W / 2 + 3.4, -3.4, [[1.25, HO + 0.5], [1.25, HO + 2.6], [0.4, HO + 3.0], [0, HO + 3.0]], lite ? 8 : 14, C('#24262a'));
  },
};

/**
 * An exporter's factory in Udyog Vihar: a concrete frame three or four floors up, brick or plaster
 * and a strip of windows under a sunshade in every bay, shutters and a glass door at the street,
 * a stair tower with the firm's name down it, a sheet roof and tanks on top.
 */
TOWERS.factory = {
  w: 40, d: 24, h: 18, set: 10,
  build(st, { n = 3, col = '#dccdb2', trim = '#a4583a', tint = 'smoke', brick = 0, board = 'print', stair = 1, sheet = '#4b7fa6' } = {}) {
    const { S, A, rnd, lite } = st, W = st.w, F = 4.3, S0 = 3.8, H = F + n * S0, w = st.w0, K = C(col), TR = C(trim), T = TINT[tint] || TINT.smoke;
    if (brick) w.wall('brick', 0, w.W, F, H, -0.14, WHITE, 0.88, 1, { tile: [1.84, 1.84] });
    else w.wall('wall', 0, w.W, F, H, -0.14, K, 0.88, 1);
    for (let k = 0; k < n; k++) {
      const y = F + k * S0;
      w.wall('curtain', 0, w.W, y + 1.2, y + 2.75, -0.04, T, 1, 0.86, { tile: PANE(1.2, 3.1, 1), from: y + 1.2 - (k + 1) * 3.1, on: ONE });
      w.band('flood', 0, w.W, y + 1.08, y + 1.2, -0.14, 0.1, COL.conc, st.lod > 1 ? 'f' : 'ft');
      w.band('flood', 0, w.W, y + 2.75, y + 2.86, -0.14, 0.62, COL.conc, st.lod > 1 ? 'f' : 'ftb');
    }
    floors(w, 0, w.W, F, n, S0, { h: 0.5, out: 0.08, col: TR });
    w.posts('flood', 4.4, 0.48, 0, H, -0.16, 0.14, TR, { faces: 'flr' });
    // the street floor: shutters, a run of glass, the door
    const names = ['sh_grey', 'sh_blue', 'sh_green', 'sh_cream'];
    w.wall('wall', W, w.W, 0, F, -0.1, K, 0.76, 1);
    w.bays(4.4, (u, c, k) => {
      const a = u - c / 2 + 0.24, e = u + c / 2 - 0.24;
      if ((k * 7 + st.seed) % 5 < 2) {
        w.wall('gg', a, e, 0.12, 3.4, -0.3, WHITE, 1, 1, { uv: A[names[Math.floor(rnd() * 4)]].uv });
        w.wall('wall', a, e, 3.4, F, -0.1, K, 0.9, 1);
      } else {
        w.wall('wall', a, e, 0, 0.9, -0.1, K, 0.76, 0.9);
        w.wall('curtain', a, e, 0.9, 3.4, -0.14, TINT.dark, 1, 0.9, { tile: PANE(1.35, 5, 1), from: 0.9, on: ONE });
        w.wall('wall', a, e, 3.4, F, -0.1, K, 0.9, 1);
      }
      if (st.lod < 1) w.band('flood', a, e, 3.4, 3.5, -0.3, 0.75, COL.conc, 'ftb');
      if (st.lod < 1 && rnd() < 0.45) {
        const f = Math.floor(rnd() * n);
        if (!lite) acBox(st, u - W / 2, F + f * S0 + 0.35, 0.1);
      }
    }, 0, W);
    // the stair tower: a slab of brick or stone past the roof, a slot of glass up it, its board
    if (stair) {
      const u = stair > 0 ? W * 0.32 : -W * 0.32, h = H + 3.4;
      S.box(brick ? 'stone' : 'brick', u - 2.7, u + 2.7, 0, h, 0, 1.3, brick ? K : WHITE, 'flrt', 1, brick ? [0, 0, 1.12, 0, 1.12, h / 4.8, 0, h / 4.8] : [0, 0, 5.4 / 1.84, 0, 5.4 / 1.84, h / 1.84, 0, h / 1.84]);
      S.box('curtain', u - 0.85, u + 0.85, F + 0.4, H + 1.2, 1.3, 1.34, TINT.bottle, 'f', 1, [0, 0, 0.16, 0, 0.16, (H - F) / 12, 0, (H - F) / 12]);
      S.box('flood', u - 2.9, u + 2.9, h, h + 0.22, -0.2, 1.5, COL.conc, 'flrtb');
      S.box('curtain', u - 1.3, u + 1.3, 0.2, 2.7, 1.3, 1.33, TINT.dark, 'f', 1, [0, 0, 0.24, 0, 0.24, 0.2, 0, 0.2]);
      S.box('flood', u - 2.1, u + 2.1, 3.0, 3.16, 1.3, 3.3, COL.white, 'flrtb');
      sign(st, 'b_' + board, u - 2.4, u + 2.4, 3.32, 3.32 + (4.8 * A['b_' + board].h) / A['b_' + board].w, 1.62);
    }
    roof(w, H, { col: K, h: 1.0, tanks: 4, plant: 0 });
    // half the roof under blue sheet on a light steel frame
    if (st.lod < 2) {
      const a = stair > 0 ? -W / 2 + 1.2 : -W / 2 + W * 0.36, e = a + W * 0.6, f = -1.6, g = -st.d + 1.6, c = C(sheet), m = lite || st.lod ? 5 : Math.round((e - a) / 1.1);
      for (let k = 0; k < m; k++) {
        const p = a + ((e - a) * k) / m, q = a + ((e - a) * (k + 1)) / m, j = k % 2 ? 1 : 0.92;
        S.quad('plain', [p, H + 3.1, f], [q, H + 3.1, f], [q, H + 3.9, g], [p, H + 3.9, g], [0, 1, 0.1], c, j);
        S.quad('plain', [p, H + 3.05, f], [q, H + 3.05, f], [q, H + 3.85, g], [p, H + 3.85, g], [0, -1, 0], c, 0.5);
      }
      for (let u = a + 0.2; u <= e; u += (e - a - 0.4) / 4) for (const [o, y] of [[f - 0.3, 3.05], [g + 0.3, 3.85]]) S.box('plain', u - 0.06, u + 0.06, H, H + y, o - 0.06, o + 0.06, COL.steel, 'fklr');
    }
  },
};

/**
 * The low hotel of honey-coloured stone near Shankar Chowk: three floors round a court, deep
 * windows under stone hoods, a porch of columns, domed kiosks at its corners and one great dome.
 */
TOWERS.palace = {
  w: 64, d: 32, h: 24, set: 14,
  build(st, { col = '#dcb98c', trim = '#e9d2ae', label = 'l_mayura' } = {}) {
    const { S, lite } = st, K = C(col), T = C(trim), W = st.w, S0 = 3.7, F = 4.4, n = 2, H = F + n * S0, half = W / 2, side = Math.min(16, W * 0.26);
    const dome = (u, o, y, r, m) => {
      // (its drum, a ring of petals, the onion, the finial)
      const P = [[r * 1.12, y], [r * 1.12, y + r * 0.12], [r, y + r * 0.14]];
      for (let k = 0; k <= m; k++) {
        const a = (k / m) * Math.PI * 0.5;
        P.push([r * Math.cos(a) * (1 + 0.09 * Math.sin(a * 2)), y + r * 0.14 + r * 1.02 * Math.sin(a)]);
      }
      S.turned('flood', u, o, P, lite || st.lod ? 12 : 22, T);
      S.turned('plain', u, o, [[r * 0.1, y + r * 1.14], [r * 0.05, y + r * 1.24], [r * 0.09, y + r * 1.32], [r * 0.02, y + r * 1.42], [0, y + r * 1.62]], 6, C('#c99a3f'));
    };
    const kiosk = (u, o, y, r) => {
      // (four posts, a stone eave out over them, a dome on it)
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) S.turned('flood', u + i * r * 0.8, o + j * r * 0.8, [[r * 0.17, y], [r * 0.12, y + 0.3], [r * 0.12, y + r * 1.5], [r * 0.18, y + r * 1.7]], 6, T);
      S.box('flood', u - r * 1.35, u + r * 1.35, y + r * 1.7, y + r * 1.86, o - r * 1.35, o + r * 1.35, T, 'fklrtb');
      S.box('flood', u - r, u + r, y + r * 1.86, y + r * 2.1, o - r, o + r, K, 'fklr');
      dome(u, o, y + r * 2.1, r * 0.92, 5);
    };
    // two wings standing forward, the middle set back between them
    for (const [a, b, o] of [[-half, -half + side, 0], [half - side, half, 0], [-half + side, half - side, -5]]) {
      const w = vol(st, rect(a, b, -st.d, o)), c = b - a;
      if (o) w.wall('stone', 0, w.W, 0, F, 0, K, 0.82, 0.96, { tile: [4.8, 4.8] });
      else punched(w, 0, w.W, 0, 1, F, { every: 3.9, ww: 1.9, h: 2.7, sill: 0.8, deep: 0.45, col: K, key: 'stone', tile: 4.8, item: () => 'w_hotel2' });
      punched(w, 0, w.W, F, n, S0, { every: 3.9, ww: 1.7, h: 1.9, sill: 0.9, deep: 0.4, col: K, key: 'stone', tile: 4.8, hood: st.lod ? 0 : 0.5, hoodCol: T, item: (i, k) => ((i + k) % 3 ? 'w_hotel' : 'w_hotel3') });
      for (const y of [F, H]) w.band('flood', 0, w.W, y - 0.16, y + 0.16, 0, 0.42, T, 'ftb');
      // (a crest along the roof: short merlons)
      roof(w, H, { h: 1.0, col: K, plant: 0, tanks: 0 });
      if (!st.lod) w.posts('flood', 1.6, 0.8, H + 1, H + 1.5, -0.3, 0, T, { u0: 0, u1: c, faces: 'fklrt' });
    }
    for (const [u, o] of [[-half + 2.3, -2.3], [-half + side - 2.3, -2.3], [half - side + 2.3, -2.3], [half - 2.3, -2.3]]) kiosk(u, o, H + 1, 1.7);
    // the middle: a gallery of columns, the porch, the great dome behind it
    const m0 = -half + side, m1 = half - side, cols = Math.max(4, Math.round((m1 - m0) / 4.2));
    for (let k = 0; k <= cols; k++) S.turned('stone', m0 + 0.6 + ((m1 - m0 - 1.2) * k) / cols, -1.2, [[0.42, 0], [0.42, 0.35], [0.3, 0.5], [0.27, 3.5], [0.44, 3.9]], lite || st.lod ? 8 : 14, T);
    S.box('flood', m0, m1, 3.9, 4.6, -5, -0.7, T, 'flrtb');
    S.cell(st.A.in_lobby, -8, 0, 0.3, 3.6, -4.94, { key: 'gg' });
    S.cell(st.A.in_lobby2, 0, 8, 0.3, 3.6, -4.94, { key: 'gg' });
    S.box('flood', -6, 6, 4.6, 5.5, -1.4, 4.6, T, 'flrtb');
    for (const u of [-5.2, 5.2]) S.turned('stone', u, 3.9, [[0.5, 0], [0.5, 0.4], [0.36, 0.6], [0.33, 4.2], [0.55, 4.6]], lite || st.lod ? 8 : 14, T);
    name(st, label, 0, 4.68, 4.66, 0.72);
    S.turned('stone', 0, -15, [[8.2, H], [8.2, H + 3.4], [8.7, H + 3.6]], lite || st.lod ? 16 : 32, K, { tile: [4.8, 4.8] });
    dome(0, -15, H + 3.6, 7.6, 9);
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) kiosk(i * 9.4, -15 + j * 9.4 * 0.8, H + 1, 1.35);
  },
};
