import { GALI } from '../track/Shortcut.js';
import { streetWidth } from '../track/geoData.js';
import { mulberry32 } from './textures.js';
import { pickOf, deal, setOut, along, PLASTER } from './gurugramGround.js';
import { LightPools } from './lightPools.js';
import { makeGlowPoints } from './props.js';
import { Stand } from './bangkokShapes.js';
import { C, WHITE, COL, TINT, PANE, RAIL, rect, vol, punched, tank, acBox, ownRooms, stand } from './gurugramKit.js';
import { ROOM, SHUT, shopBoard, blade } from './gurugramShops.js';
import { loose } from './gurugramStreet.js';
import { string } from './gurugramBig.js';

/**
 * Mahipalpur's gali, the shortcut through the old village (track/Shortcut.js): what stands down
 * both its sides. Builders' floors on plots one house wide, shop under home, their balconies out
 * over the paving; an old brick house or two; a guest house; one still going up. Where a lane of
 * the map meets it, that lane's own steel gate, shut; where nothing would fit, a yard's wall.
 * (No Street View goes in here: it is modelled on what stands along the main road by it, and on how
 * such villages inside Delhi are built, not on pictures of this lane.)
 *
 * The lane is as it was: an auto may drive on the asphalt and up on the drain and the paving, as
 * far as the house fronts, and knock down what stands there. So the fronts stand exactly on that
 * line, whatever comes out over it is above every roof, and all that is set on the paving breaks.
 */
// (brick as Delhi's kilns fire it, browner than the sheet's, dust on it)
const BRICK = C('#b4b9ae'), BRICK2 = C('#c6bfae');
const STEEL = C('#a9afb2'), DULL = C('#7d8386'), BLK = C('#1d1e20'), GREY = C('#a8a49a'), POLE = C('#b7b1a4');
const STOCK = ['kirana', 'chem', 'mobile', 'press', 'sweets', 'tailor', 'hard', 'tiffin', 'cyber', 'dairy', 'paan', 'clinic', 'chicken', 'print', 'clean', 'veg', 'rent', 'chai', 'bike', 'optic', 'pg', 'momo', 'elec', 'mart'];
const INSIDE = { ...ROOM, kirana: 'in_grocer', press: 'in_wear', tailor: 'in_wear', tiffin: 'in_dhaba', chicken: 'in_dhaba', paan: 'in_grocer', pg: 'in_lobby2', rent: 'in_bank', cyber: 'in_phone' };
/** What gets in the way above an auto's roof up on the paving starts here. */
const OVER = 2.62;

// ------------------------------------------------------------------ the houses

/** Raise it all (gurugram.js, before the town behind is filled in: it gives way to these). */
export function raiseGali(ctx) {
  const sc = (ctx.track.shortcuts || []).find((q) => q.gali);
  if (!sc) return;
  const plan = (ctx.gali = { sc, ...setOut(ctx, sc, (road) => streetWidth(ctx.track.layout, road)) }), stock = deal(mulberry32(77), STOCK);
  plan.hooks = { '-1': [], 1: [] }; // [t, x, y, z] on the fronts, for the cables
  plan.lots.forEach((q, k) => {
    const st = stand(ctx, q.x, q.z, q.nx, q.nz, { w: q.w, d: q.d, h: q.H, seed: q.seed % 9973, lod: 0 });
    st.kind = 'gali';
    ctx.built.push(st);
    house(st, q, stock, k);
    ownRooms(st);
    for (const e of [-0.42, 0.42]) {
      const p = st.S.p(e * q.w, q.G - 0.12, 0.16);
      plan.hooks[q.side].push([q.side > 0 ? (q.t0 + q.t1) / 2 - e * q.w : (q.t0 + q.t1) / 2 + e * q.w, ...p]);
      st.S.box('plain', e * q.w - 0.03, e * q.w + 0.03, q.G - 0.16, q.G - 0.08, 0, 0.18, DULL, 'flrtb');
    }
  });
  for (const s of [-1, 1]) plan.hooks[s].sort((a, b) => a[0] - b[0]);
  for (const [side, a, b] of plan.walls) yard(ctx, plan, side, a, b);
  plan.gates.forEach((g, k) => colonyGate(ctx, g, k));
}

const quadEnd = (S, it, u, o0, o1, y0, y1, n) => {
  const [a, b, c, d] = it.uv, f = Math.min(1, (o1 - o0) / it.w);
  S.quad('ggCut', [u, y0, o0], [u, y0, o1], [u, y1, o1], [u, y1, o0], [n, 0, 0], WHITE, 0.94, [a, b, a + (c - a) * f, b, a + (c - a) * f, d, a, d]);
};
/** A cut-out (rails, a cage) along [a, b] at o, repeated to its own width. */
const row = (S, it, a, b, y0, y1, o) => {
  const n = Math.max(1, Math.round((b - a) / it.w)), [p, q, r, s] = it.uv, f = Math.min(1, (b - a) / (n * it.w)), R = p + (r - p) * f;
  for (let k = 0; k < n; k++) S.quad('ggCut', [a + ((b - a) * k) / n, y0, o], [a + ((b - a) * (k + 1)) / n, y0, o], [a + ((b - a) * (k + 1)) / n, y1, o], [a + ((b - a) * k) / n, y1, o], [0, 0, 1], WHITE, 1, [p, q, R, q, R, s, p, s]);
};
/** A balcony over the paving: its slab, a rail of some kind, whatever is out on it. how: 0 bars, 1 a low wall with a rail on, 2 caged in, 3 glass. */
function balcony(st, a, b, y, o, how, K, S0, rnd) {
  const { S, A, lite } = st, top = y + 1.0;
  S.box('flood', a, b, y - 0.13, y + 0.02, 0, o, K, 'flrtb');
  if (how === 1) {
    S.box('wall', a, b, y + 0.02, y + 0.74, o - 0.1, o, K, 'fklrt');
    for (const [u, v] of [[a, a + 0.1], [b - 0.1, b]]) S.box('wall', u, v, y + 0.02, y + 0.74, 0, o - 0.1, K, 'lrt');
    S.box('plain', a, b, top - 0.05, top, o - 0.08, o - 0.03, STEEL, 'fktb');
    for (let k = 0; k <= 3; k++) S.box('plain', a + 0.03 + ((b - a - 0.09) * k) / 3, a + 0.06 + ((b - a - 0.09) * k) / 3, y + 0.74, top - 0.05, o - 0.07, o - 0.04, STEEL, 'flr');
  } else if (how === 2) {
    row(S, A.cage, a, b, y + 0.02, y + S0 - 0.13, o - 0.03);
    quadEnd(S, A.cage, a + 0.02, 0, o - 0.03, y + 0.02, y + S0 - 0.13, -1);
    quadEnd(S, A.cage, b - 0.02, 0, o - 0.03, y + 0.02, y + S0 - 0.13, 1);
  } else if (how === 3) {
    S.box('curtain', a + 0.04, b - 0.04, y + 0.06, top - 0.04, o - 0.06, o - 0.03, TINT.silver, 'fk', 1, [RAIL, 0, RAIL + 0.6, 0, RAIL + 0.6, 0.12, RAIL, 0.12]);
    S.box('plain', a, b, top - 0.04, top + 0.01, o - 0.09, o - 0.01, STEEL, 'fktb');
    for (const u of [a, b - 0.05]) S.box('plain', u, u + 0.05, y + 0.02, top, o - 0.08, o - 0.02, STEEL, 'fklr');
  } else {
    row(S, A.rail, a, b, y + 0.02, top, o - 0.03);
    quadEnd(S, A.rail, a + 0.02, 0, o - 0.03, y + 0.02, top, -1);
    quadEnd(S, A.rail, b - 0.02, 0, o - 0.03, y + 0.02, top, 1);
    S.box('plain', a, b, top, top + 0.045, o - 0.06, o, STEEL, 'fktb');
  }
  // (the dice thrown on a phone too, what they say not always drawn)
  const what = rnd(), w = Math.min(2.3, b - a - 0.7), u0 = a + 0.35 + rnd() * Math.max(0, b - a - 0.7 - w);
  if (what < 0.34 && how !== 2) S.cell(A.wash, u0, u0 + w, y + (how === 1 ? 0.95 : 0.55), y + (how === 1 ? 0.95 : 0.55) + w * 0.5, o - 0.2, { key: 'ggCut' });
  else if (what < 0.56 && !lite) S.cell(A.pots, u0, u0 + w, how === 1 ? y + 0.74 : y + 0.02, (how === 1 ? y + 0.74 : y + 0.02) + w / 3, o - (how === 1 ? 0.05 : 0.17), { key: 'ggCut' });
  else if (what > 0.9 && b - a > 1.6 && y < 9) {
    const p = S.p(u0 + w / 2, y + 0.02, o - 0.42);
    st.ctx.crowd.add(p[0], p[1], p[2], S.ry + (rnd() - 0.5) * 0.8, 0.95 + rnd() * 0.07, { clip: ['phone', 'idle', 'folded'][Math.floor(rnd() * 3)] });
  }
}
const M = (t) => (t ? { tile: [t, t] } : undefined);

/** One house of the lane, from the step at its door to its tank. */
function house(st, q, stock, nth) {
  const { S, A, rnd, lite } = st, w = st.w0, c = q.w, { G, n, S0, H, K, T, kind, flip } = q, X = (u) => u - c / 2, pick = pickOf(rnd);
  w.square = 2;
  // which end of it (as you face it) turns towards its neighbour: what stands out stops short there
  const bend = (a) => 0.14 + Math.max(0, Math.tan(Math.max(0, a || 0) / 2)) * 1.15, i0 = bend(q.side > 0 ? q.turn1 : q.turn0), i1 = bend(q.side > 0 ? q.turn0 : q.turn1);
  const lay = kind === 'old' || kind === 'raw' ? 'brick' : 'wall', tile = lay === 'brick' ? 1.84 : 0, W = kind === 'raw' ? BRICK2 : kind === 'old' ? BRICK : K;
  sides(st, q, w, lay, tile, W);
  floorOne(st, q, w, stock, nth);
  const WINS = pick([['w_grill', 'w_grill3', 'w_grill2'], ['w_alu', 'w_alu2', 'w_warm'], ['w_grill2', 'w_alu2', 'w_grill']]), DOORS = ['d_bal', 'd_bal3', 'd_bal2'], win = () => pick(WINS), door = () => pick(DOORS);
  const cut = c * (flip ? 0.54 : 0.46);
  if (kind === 'rail' || kind === 'cage') {
    // a door and a window to each floor, a balcony the width of it
    const D = { every: 2.6, ww: Math.min(1.9, cut - 0.6), h: 2.15, sill: 0.03, deep: 0.13, col: K, item: door }, V = { every: 2.4, ww: 1.3, h: 1.25, sill: 0.95, deep: 0.14, col: K, item: win };
    punched(w, 0, cut, G, n, S0, flip ? V : D);
    punched(w, cut, c, G, n, S0, flip ? D : V);
    const how = kind === 'cage' ? 2 : Math.floor(rnd() * 2), o = 0.86 + rnd() * 0.16;
    for (let k = 0; k < n; k++) balcony(st, X(i0), X(c - i1), G + k * S0, o, kind === 'cage' && k === 0 && n > 2 ? 0 : how, k % 2 && how === 1 ? K.clone().lerp(T, 0.35) : K, S0, rnd);
    S.box('flood', X(i0), X(c - i1), H - 0.06, H + 0.08, 0, o, K, 'flrtb');
  } else if (kind === 'hood') {
    // flat, a sunshade over each window, a line round it at every floor
    punched(w, 0, c, G, n, S0, { every: c / Math.max(2, Math.round(c / 2.3)), ww: 1.25, h: 1.3, sill: 0.95, deep: 0.16, col: K, item: win, hood: lite ? 0 : 0.42, hoodCol: K });
    for (let k = 0; k <= n; k++) S.box('flood', X(i0 - 0.14), X(c - i1 + 0.14), G + k * S0 - 0.1, G + k * S0 + 0.05, 0, 0.1, k ? COL.white : T, 'ftb');
  } else if (kind === 'tile') {
    // its front in tile, the windows in deep white frames one over another
    const m = Math.max(2, Math.round(c / 2.5));
    punched(w, 0, c, G, n, S0, { every: c / m, ww: 1.3, h: 1.45, sill: 0.8, deep: 0.1, col: T, key: 'stone', tile: 4.8, item: win });
    for (let i = 0; i < m; i++) {
      const u = X(((i + 0.5) * c) / m);
      for (const e of [-0.74, 0.66]) S.box('flood', u + e, u + e + 0.08, G + 0.55, H - 0.35, 0, 0.3, COL.white, 'flrb');
      for (let k = 0; k < n; k++) for (const y of lite ? [0.7] : [0.7, 2.3]) S.box('flood', u - 0.66, u + 0.66, G + k * S0 + y - 0.05, G + k * S0 + y + 0.03, 0, 0.28, COL.white, 'ftb');
    }
    S.box('flood', X(i0 - 0.14), X(c - i1 + 0.14), G - 0.12, G + 0.1, 0, 0.16, COL.white, 'flrtb');
  } else if (kind === 'box') {
    // the rooms built out over the lane, a hand's breadth in from each neighbour
    const a = X(i0), b = X(c - i1), o = 0.84, v = vol(st, rect(a, b, -0.4, o), 0, true), L = b - a, m = Math.max(1, Math.round(L / 2.7));
    w.wall('wall', 0, i0, G, H, 0, K, 0.88, 1);
    w.wall('wall', c - i1, c, G, H, 0, K, 0.88, 1);
    punched(v, 0, L, G, n, S0, { every: L / m, ww: Math.min(2.0, L / m - 0.7), h: 1.5, sill: 0.85, deep: 0.12, col: K, item: () => pick(['w_band', 'w_alu3', 'w_alu2', 'w_alu']) });
    S.box('wall', a, b, G, H, 0, o, K, 'lr');
    S.box('flood', a, b, G, G + 0.02, 0, o, K, 'b');
    for (let k = 0; k <= n; k++) S.box('flood', a, b, G + k * S0 + (k ? -0.09 : 0.02), G + k * S0 + (k ? 0.05 : 0.2), o, o + 0.07, k ? COL.white : T, 'flrtb');
    S.box('wall', a, b, H, H + 0.86, 0, o, K, 'flrt');
    if (!lite) for (const u of [a + 0.5, b - 0.62]) S.box('flood', u, u + 0.12, G - 0.42, G, 0.02, o * 0.72, K, 'flrb');
  } else if (kind === 'guest') {
    // rooms by the night: a strip of mirror up the middle, sheet each side, its name down the edge
    const a = c * 0.36, b = c * 0.64, V = { every: 2.3, ww: 1.15, h: 1.5, sill: 0.8, deep: 0.1, col: K, key: 'panel', tile: 4.8, item: () => pick(['w_hotel', 'w_hotel2', 'w_hotel3']) };
    punched(w, 0, a, G, n, S0, V);
    punched(w, b, c, G, n, S0, V);
    w.wall('curtain', a, b, G, H + 0.7, 0.24, TINT[pick(['blue', 'deep', 'green'])], 0.9, 1, { tile: PANE(1.2, S0) });
    for (const u of [a, b]) S.box('panel', X(u) - 0.16, X(u) + 0.16, G - 0.1, H + 1.2, 0, 0.42, T, 'flrtb', 1, [0, 0, 0.07, 0, 0.07, 2, 0, 2]);
    blade(st, pick(['u_rooms', 'u_hotel2', 'u_hotel4']), X(flip ? 0.42 : c - 0.42), G + 0.7, Math.min(4.4, n * S0 - 1), 0.02);
  } else if (kind === 'old') {
    // brick, two rooms high at most: small shuttered windows, a stone shade on brackets, a pierced parapet
    if (n) punched(w, 0, c, G, n, S0, { every: c / 2, ww: 1.05, h: 1.3, sill: 0.8, deep: 0.2, col: W, key: 'brick', tile: 1.84, item: () => pick(['w_grill2', 'w_grill3']) });
    S.box('flood', X(i0), X(c - i1), H - 0.42, H - 0.32, 0, 0.62, COL.conc, 'flrtb');
    for (let k = 0; k < 5; k++) S.box('flood', X(i0) + 0.2 + (k * (c - i0 - i1 - 0.55)) / 4, X(i0) + 0.35 + (k * (c - i0 - i1 - 0.55)) / 4, H - 0.72, H - 0.42, 0, 0.42, COL.conc, 'flrb');
  } else if (kind === 'raw') {
    // still going up: a concrete frame, brick between, the top floor open, rods left for the next
    const F = C('#a9a59b'), m = c > 5.6 ? 2 : 1;
    punched(w, 0, c, G, n, S0, { every: c / Math.max(2, m), ww: 1.2, h: 1.3, sill: 0.9, deep: 0.18, col: W, key: 'brick', tile: 1.84, item: () => 'w_void' });
    for (let k = 0; k <= m; k++) S.box('wall', X((k * c) / m) - (k === m ? 0.28 : k ? 0.14 : 0), X((k * c) / m) + (k === 0 ? 0.28 : k === m ? 0 : 0.14), G, H + 0.02, 0, 0.05, F, k === 0 ? 'fr' : k === m ? 'fl' : 'flr');
    for (let k = 0; k <= n; k++) S.box('wall', X(0), X(c), G + k * S0 - 0.3, G + k * S0 + 0.02, 0, 0.07, F, 'ftb');
    // the floor above it: columns and a slab, propped
    S.box('wall', X(0), X(c), H + 2.75, H + 2.9, -q.d + 0.1, 0.5, F, 'fklrtb');
    for (const u of [0.16, c - 0.16]) for (const o of [-0.18, -q.d * 0.5, -q.d + 0.35]) S.box('wall', X(u) - 0.15, X(u) + 0.15, H, H + 2.75, o - 0.15, o + 0.15, F, 'fklr');
    for (let k = 0; k < (lite ? 3 : 6); k++) S.tube('plain', [[X(0.7) + (k * (c - 1.4)) / (lite ? 2 : 5), H, -0.5 - (k % 2) * 1.6], [X(0.7) + (k * (c - 1.4)) / (lite ? 2 : 5) + 0.05, H + 2.75, -0.5 - (k % 2) * 1.6]], 0.05, C('#b59a68'), lite ? 3 : 5);
  }
  dress(st, q, X, i0, i1);
  top(st, q, w, W, lay, X);
}

/** Its sides and back: plain, stained, windows where they can be seen out of. */
function sides(st, q, w, lay, tile, W) {
  const { rnd, A, lite } = st, { G, n, S0, H } = q, pick = pickOf(rnd);
  const bare = lay === 'brick' || rnd() < 0.26;
  w.wall(bare ? 'brick' : 'wall', q.w, w.W, 0, H, 0, lay === 'brick' ? W : bare ? BRICK2 : W.clone().lerp(COL.conc, 0.3), 0.76, 1, { tile: [1.84, 1.84] });
  void tile;
  // (a neighbour as high as it is right up against that side: nothing to look out on)
  const [L, R] = q.side > 0 ? [q.next, q.prev] : [q.prev, q.next];
  for (const [run, by] of [[1, R], [2, null], [3, L]]) {
    const [a, b] = w.runs[run], m = Math.round((b - a) / 3.3), from = by ? Math.max(0, Math.ceil((by.H + 0.9 - G) / S0)) : 0;
    for (let k = 0; k < n; k++) for (let i = 0; i < m; i++) {
      const go = rnd() < 0.72, it = A[pick(['w_alu', 'w_grill', 'w_alu2', 'vent', 'w_warm'])], u = a + ((i + 0.5) * (b - a)) / m, y = G + k * S0 + (it.h < 1 ? 1.7 : 0.95);
      if (!go || k < from) continue;
      w.wall('gg', u - it.w * 0.36, u + it.w * 0.36, y, y + it.h * 0.84, 0.03, WHITE, 1, 0.9, { uv: it.uv });
      if (!lite) w.band('flood', u - it.w * 0.36 - 0.1, u + it.w * 0.36 + 0.1, y + it.h * 0.84 + 0.05, y + it.h * 0.84 + 0.12, 0, 0.26, W, 'ftbe');
    }
  }
}

/** The street floor: shops behind their rolled shutters, a steel door, the stair up to the flats, a yard gate. */
function floorOne(st, q, w, stock, nth) {
  const { S, A, rnd, lite, ctx } = st, c = q.w, { G, K, T, kind, flip } = q, pick = pickOf(rnd), X = (u) => u - c / 2;
  const old = kind === 'old', raw = kind === 'raw', key = old || raw ? 'brick' : kind === 'tile' || kind === 'guest' ? 'stone' : 'wall', t = key === 'brick' ? 1.84 : key === 'stone' ? 4.8 : 0;
  const col = old ? BRICK : raw ? BRICK2 : key === 'stone' ? T : K.clone().lerp(T, rnd() < 0.35 ? 0.4 : 0);
  // the openings, left to right
  const E = 0.22, list = [], way = (raw ? 'stair,shut' : old ? 'door,win' : kind === 'guest' ? 'desk,shop' : c < 5 ? pick(['shop,stair', 'shop,door', 'shop,stair', 'gate,door']) : c < 6.4 ? pick(['shop,stair,shop', 'gate,door', 'shop,win,door', 'shop,stair,shop']) : pick(['shop,shop,stair', 'gate,win,door', 'shop,shop,stair', 'shop,stair,gate'])).split(',');
  const wide = { shop: [2.1, 4.2], shut: [2.2, 3.6], stair: [0.98, 1.1], door: [1.0, 1.1], gate: [2.3, 3], win: [1.05, 1.25], desk: [2.4, 3.2] };
  const gap = 0.24, free = c - 2 * E - gap * (way.length - 1), least = way.reduce((a, k) => a + wide[k][0], 0), most = way.reduce((a, k) => a + wide[k][1], 0), f = Math.min(1, Math.max(0, (free - least) / (most - least)));
  if (free < least - 0.01) way.length = 1;
  if (flip) way.reverse();
  const W = way.map((k) => (way.length === 1 ? Math.min(free, wide[k][1]) : wide[k][0] + (wide[k][1] - wide[k][0]) * f)), used = W.reduce((a, b) => a + b, 0);
  let u = E + Math.max(0, (free - used) / 2);
  if (way.length === 1) u = (c - W[0]) / 2;
  way.forEach((k, i) => {
    list.push([k, u, u + W[i]]);
    u += W[i] + gap;
  });
  // the wall round them (their floors a step up from the paving, which runs in under the house)
  const SHAPE = { shop: [0.3, 2.86, 1.5], desk: [0.3, 2.86, 1.2], shut: [0.3, 2.8, 0.14], stair: [0.17, 2.66, 2.3], door: [0.3, 2.5, 0.16], gate: [0.17, 2.52, 0.14], win: [1.12, 2.34, 0.15] };
  let at = 0;
  for (const [k, a, b] of [...list, ['', c, c]]) {
    if (a - at > 0.01) w.wall(key, at, a, 0, G, 0, col, 0.74, 1, M(t));
    at = b;
    if (!k) break;
    const [y0, y1, deep] = SHAPE[k];
    w.wall(key, a, b, 0, y0, 0, k === 'win' ? col : COL.conc, 0.7, 0.88, k === 'win' ? M(t) : undefined);
    w.wall(key, a, b, y1, G, 0, col, 0.94, 1, M(t));
    for (const [p, d] of [[a, 1], [b, -1]]) w.end(key === 'brick' ? 'wall' : key, p, d, y0, y1, -deep, 0, col, 0.42, 0.8);
    w.ledge('wall', a, b, y1, -deep, 0, COL.cream, 0.7, false);
    w.ledge(deep > 0.5 ? 'setts' : 'flood', a, b, y0, -deep, 0, deep > 0.5 ? WHITE : COL.conc, 0.86, true, 2.4);
  }
  for (const [k, a, b] of list) {
    const m = (a + b) / 2, L = b - a, [y0, y1, deep] = SHAPE[k];
    if (k === 'shop' || k === 'desk') {
      const s = k === 'desk' ? 'pg' : stock(), shutUp = k === 'shop' && rnd() < 0.14;
      const bw = Math.min(L + 0.14, ((G - 0.24 - 2.96) * 4.6) / 1.05), bh = (bw * 1.05) / 4.6;
      shopBoard(st, s, X(m) - bw / 2, X(m) + bw / 2, 2.96, bh, 0.01, 0.1);
      const shade = rnd(), dark = rnd();
      if (shutUp) {
        w.wall('gg', a, b, y0, y1, -0.1, WHITE, 1, 1, { uv: A[SHUT[nth % 5]].uv });
        continue;
      }
      w.wall('gg', a, b, y0, y1, -deep, WHITE, 1, 1, { uv: A[INSIDE[s]].uv });
      // (its shutter rolled up in its box, the rails it runs in)
      w.band('plain', a, b, y1 - 0.26, y1, -0.34, -0.05, C(pick(['#8f9a9a', '#6f8a78', '#5f7f9c'])), 'fb');
      if (!lite) for (const e of [a, b - 0.06]) S.box('plain', X(e), X(e) + 0.06, y0, y1 - 0.26, -0.14, -0.05, DULL, 'flr');
      // the counter across half of it, jars on it, whoever keeps the shop behind it
      const cu = X(a) + (flip ? 0.08 : L * 0.4 - 0.08), cw = L * 0.6, top = pick(['#8a5a34', '#c9c2b4', '#5a6a70']);
      S.box('flood', cu, cu + cw, y0, y0 + 0.92, -0.9, -0.6, C(top), 'fklr', 0.9);
      S.box('flood', cu - 0.03, cu + cw + 0.03, y0 + 0.92, y0 + 0.97, -0.94, -0.56, COL.off, 'fklrt');
      const jars = [0, 1, 2, 3, 4].map(() => pick(['#a8743a', '#b39a5a', '#9a4a34', '#7a8a52', '#c4beb0']));
      if (!lite) jars.forEach((f, j) => S.turned('plain', cu + 0.13 + j * 0.13, -0.76, [[0.045, y0 + 0.97], [0.05, y0 + 1.09], [0.036, y0 + 1.115], [0.038, y0 + 1.135], [0, y0 + 1.135]], 6, C(f)));
      const buyer = rnd(), bu = rnd(), door = S.p(X(m), 0, -0.4);
      ctx.world.gatherings.push([door[0], door[2]]);
      if (dark < 0.62) {
        const p = S.p(cu + cw * (0.3 + rnd() * 0.4), y0, -1.2);
        ctx.crowd.add(p[0], p[1], p[2], S.ry + (rnd() - 0.5) * 0.5, 0.94 + rnd() * 0.07, { clip: ['idle', 'phone', 'folded', 'talk'][Math.floor(rnd() * 4)], work: true });
      }
      // (somebody buying: in off the paving, where no auto comes)
      if (buyer < 0.3) {
        const p = S.p(cu + cw * (0.25 + bu * 0.5), y0, -0.29);
        ctx.crowd.add(p[0], p[1], p[2], S.ry + Math.PI + (bu - 0.5) * 0.7, 0.94 + bu * 0.07, { clip: bu < 0.6 ? 'talk' : 'idle' });
      }
      S.box('lamp', X(m) - 0.5, X(m) + 0.5, y1 - 0.34, y1 - 0.3, -0.42, -0.38, C('#fff3da'), 'fb');
      // a shade of cloth or tin out over the step, high over every roof
      if (shade < 0.5) {
        const [c1, c2] = pick([['#2a5fa8', '#2a5fa8'], ['#2f7f5a', '#e8e4d8'], ['#b3402a', '#e8e0cc'], ['#8f9698', '#9aa1a3'], ['#c8642a', '#c8642a']]).map(C), o1 = 1.12, y2 = OVER + 0.08, z = 2.92, m2 = lite ? 1 : c1.equals(c2) ? 1 : 7;
        for (let j = 0; j < m2; j++) {
          const p = X(a) - 0.05 + ((L + 0.1) * j) / m2, r = X(a) - 0.05 + ((L + 0.1) * (j + 1)) / m2, k1 = j % 2 ? c2 : c1;
          S.quad('flood', [p, y2, o1], [r, y2, o1], [r, z, 0.02], [p, z, 0.02], [0, 1, 0.25], k1, 1);
          S.quad('flood', [p, y2 - 0.02, o1], [r, y2 - 0.02, o1], [r, z - 0.02, 0.02], [p, z - 0.02, 0.02], [0, -1, -0.25], k1, 0.62);
          S.quad('flood', [p, y2 - 0.13, o1 + 0.005], [r, y2 - 0.13, o1 + 0.005], [r, y2, o1 + 0.005], [p, y2, o1 + 0.005], [0, 0, 1], k1, 0.94);
        }
        for (const e of [X(a) + 0.02, X(b) - 0.05]) S.tube('plain', [[e, z - 0.36, 0.02], [e, y2 - 0.02, o1 - 0.05]], 0.018, STEEL, 3);
      }
    } else if (k === 'shut') {
      w.wall('gg', a, b, y0, y1, -deep, WHITE, 1, 1, { uv: A.sh_grey.uv });
    } else if (k === 'stair') {
      // up between two walls to the flats: the first eight steps, a bulb, the meters
      const N = lite ? 5 : 8, rise = 1.5 / N, run = 2.2 / N;
      for (let j = 0; j < N; j++) {
        w.wall('flood', a, b, y0 + j * rise, y0 + (j + 1) * rise, -0.1 - j * run, COL.conc, 0.6 - j * 0.03);
        w.ledge('flood', a, b, y0 + (j + 1) * rise, -0.1 - (j + 1) * run, -0.1 - j * run, COL.off, 0.8 - j * 0.05);
      }
      w.wall('flood', a, b, y0 + 1.5, y1, -deep, C('#6b655a'), 0.42, 0.5);
      S.box('lamp', X(m) - 0.06, X(m) + 0.06, y1 - 0.16, y1 - 0.04, -0.9, -0.78, C('#ffdf9e'), 'fkrlb');
      S.cell(A.meters, X(m) - 0.36, X(m) + 0.36, y1 + 0.12, y1 + 0.66, 0.13, { key: 'gg' });
      S.box('plain', X(m) - 0.37, X(m) + 0.37, y1 + 0.11, y1 + 0.67, 0, 0.122, COL.dark, 'lrtb');
    } else if (k === 'door') {
      w.wall('gg', a, b, y0, y1, -deep, WHITE, 1, 1, { uv: A[old ? 'door_wood' : pick(['door_red', 'door_blue', 'door_grey'])].uv });
      S.box('lamp', X(m) - 0.07, X(m) + 0.07, y1 + 0.16, y1 + 0.3, 0.02, 0.14, C('#ffe2a8'), 'flrtb');
      S.box('flood', X(a) - 0.12, X(b) + 0.12, y1 + 0.42, y1 + 0.5, 0, 0.5, COL.conc, 'flrtb');
    } else if (k === 'gate') {
      w.wall('gg', a, b, y0, y1, -deep, WHITE, 1, 1, { uv: A[pick(['gate_green', 'gate_black', 'gate_blue'])].uv });
    } else w.wall('gg', a, b, y0, y1, -deep, WHITE, 1, 1, { uv: A[old ? 'w_grill2' : 'w_grill'].uv });
  }
}

/** What has been fixed to the front since: pipes, meters, machines, bills. */
function dress(st, q, X, i0, i1) {
  const { S, A, rnd, lite } = st, { G, n, S0, H, kind, w: c } = q, pick = pickOf(rnd), e = rnd() < 0.5 ? X(0.1) : X(c - 0.1), face = kind === 'box' ? 0.84 : 0;
  void i0, i1;
  const pipe = rnd(), bill = rnd(), dish = rnd();
  if (kind !== 'guest' && pipe < 0.7) S.tube('plain', [[e, 0.3, 0.06], [e, H + 0.3, 0.06]], 0.042, pipe < 0.35 ? C('#8b6a52') : C('#c9c8c0'), lite ? 3 : 5);
  if (kind !== 'raw' && kind !== 'old') for (let k = 0; k < n; k++) {
    const go = rnd(), u = X(0.7 + rnd() * (c - 1.4));
    if (go < 0.42 && !(lite && k)) acBox(st, u, G + k * S0 + (kind === 'rail' || kind === 'cage' ? 2.2 : 0.16), kind === 'tile' ? 0.02 : face);
  }
  if (bill < 0.2 && kind === 'old') {
    const it = A[pick(['p_school', 'p_coach', 'p_paint'])];
    S.cell(it, -0.4, 0.4, 1.0, 1.0 + (0.8 * it.h) / it.w, 0.02, { key: 'gg' });
  }
  if (dish < 0.4 && !lite && n > 1) {
    const u = -e * 0.8, y = H + 1.25;
    S.tube('plain', [[u, H + 0.8, -0.1], [u, y, -0.1]], 0.025, STEEL, 4);
    S.blob('plain', [u, y + 0.12, 0.02], [0.34, 0.34, 0.07], C('#cfd2d4'), { n: 9, m: 5, tip: -0.7 });
  }
}

/** Its roof: a low wall, the stair's head, tanks, a tin room or washing, rods left up for one floor more. */
function top(st, q, w, W, lay, X) {
  const { S, A, rnd, lite } = st, { H, d, kind, w: c } = q, pick = pickOf(rnd), y = H, P = kind === 'raw' ? 0 : 0.86;
  if (P) {
    const old = kind === 'old', f = old ? w.runs[0][1] : 0;
    w.wall(lay, f, w.W, y, y + P, 0, W, 0.94, 1, { tile: [1.84, 1.84] });
    if (old) {
      row(S, A.jaali, X(0.2), X(c - 0.2), y + 0.08, y + P - 0.08, -0.02);
      S.box('flood', X(0), X(c), y + P - 0.08, y + P, -0.14, 0.05, COL.conc, 'fktb');
      S.box('flood', X(0), X(c), y, y + 0.08, -0.14, 0.04, COL.conc, 'fkt');
      for (const u of [0.012, c - 0.212]) S.box('brick', X(u), X(u) + 0.2, y + 0.08, y + P - 0.08, -0.14, 0.02, W, 'fklr');
    } else w.ledge('flood', 0, w.W, y + P, -0.14, 0, W, 1);
    if (!lite) {
      // (its inner face)
      S.box('flood', X(0.14), X(c - 0.14), y, y + P, -d + 0.14, -d + 0.15, W, 'f', 0.75);
      S.box('flood', X(0.14), X(0.15), y, y + P, -d + 0.14, -0.14, W, 'r', 0.75);
      S.box('flood', X(c - 0.15), X(c - 0.14), y, y + P, -d + 0.14, -0.14, W, 'l', 0.75);
      if (!old) S.box('flood', X(0.14), X(c - 0.14), y, y + P, -0.15, -0.14, W, 'k', 0.7);
    }
  }
  w.cap('flood', y + 0.01, COL.roof, -0.02, 0.86);
  const head = rnd(), hu = X(c * (q.flip ? 0.32 : 0.68)), what = rnd(), rods = rnd(), black = rnd() < 0.7, tu = X(c * (q.flip ? 0.7 : 0.3)), to = -d * (0.3 + rnd() * 0.4);
  const base = kind === 'raw' ? y + 2.9 : y;
  if (kind !== 'raw' && kind !== 'old' && head < 0.75 && d > 6) {
    // the stair's head, a tank up on it
    S.box('wall', hu - 1.15, hu + 1.15, y, y + 2.4, -d + 0.3, -d + 3, W, 'fklr', 0.94);
    S.box('flood', hu - 1.35, hu + 1.35, y + 2.4, y + 2.54, -d + 0.1, -d + 3.3, COL.conc, 'fklrtb');
    S.cell(A.door_grey, hu - 0.45, hu + 0.45, y + 0.05, y + 1.95, -d + 3.03, { key: 'gg' });
    tank(st, hu, y + 2.54, -d + 1.6, black);
  } else tank(st, tu, base, to, black);
  if (kind !== 'raw' && what < 0.26 && d > 7) {
    // (a room of brick under a tin sheet)
    const u0 = X(0.4), u1 = X(c * 0.52);
    S.box('brick', u0, u1, y, y + 2.1, -3.6, -0.9, BRICK, 'fklr', 0.94, [0, 0, 1.3, 0, 1.3, 1.1, 0, 1.1]);
    S.quad('flood', [u0 - 0.2, y + 2.16, -0.6], [u1 + 0.2, y + 2.16, -0.6], [u1 + 0.2, y + 2.44, -3.8], [u0 - 0.2, y + 2.44, -3.8], [0, 1, 0.1], C('#9aa7ad'), 1);
    S.quad('flood', [u0 - 0.2, y + 2.13, -0.6], [u1 + 0.2, y + 2.13, -0.6], [u1 + 0.2, y + 2.41, -3.8], [u0 - 0.2, y + 2.41, -3.8], [0, -1, 0], C('#9aa7ad'), 0.6);
    S.cell(A.w_grill, u0 + 0.5, u0 + 1.4, y + 0.85, y + 1.7, -0.87, { key: 'gg' });
  } else if (kind !== 'raw' && what < 0.62) {
    const L = Math.min(2.4, c - 1.6);
    for (const u of [-L / 2 - 0.1, L / 2 + 0.1]) S.box('plain', u - 0.03, u + 0.03, y, y + 1.95, -1.5, -1.44, DULL, 'fklr');
    S.cell(A.wash, -L / 2, L / 2, y + 0.72, y + 1.92, -1.47, { key: 'ggCut' });
  }
  if (rods < (kind === 'raw' ? 1 : 0.3) && !lite) for (const u of [X(0.16), X(c - 0.16)]) for (let k = 0; k < 4; k++) {
    const p = u + (k % 2 ? 0.07 : -0.07), o = -0.2 + (k > 1 ? 0.07 : -0.07), h = 0.75 + ((k * 7 + Math.round(rods * 90)) % 5) * 0.09;
    S.box('plain', p - 0.012, p + 0.012, base + (P ? P : 0), base + P + h, o - 0.012, o + 0.012, C('#7a4a34'), 'fklr');
  }
  void pick;
}

// ------------------------------------------------------------------ yards and side lanes

/** Along the front line from a to b, where no house would fit: a wall of brick and old plaster, its coping, a bill pasted up, a tree behind it. */
function yard(ctx, plan, side, a, b) {
  const { world } = ctx, P = plan.line[side], rnd = mulberry32(Math.round(a * 31) + side * 7 + 900), n = Math.max(1, Math.ceil((b - a) / 2.6)), A = ctx.sheet.items, col = PLASTER[Math.floor(rnd() * PLASTER.length)], bare = rnd() < 0.4, h = 2.05 + rnd() * 0.3;
  for (let k = 0; k < n; k++) {
    const p = along(P, a + ((b - a) * k) / n), q = along(P, a + ((b - a) * (k + 1)) / n), L = Math.hypot(q.x - p.x, q.z - p.z);
    if (L < 0.1) continue;
    // (its pieces meet in the front line's own points; the coping's, one a hair higher than the next: in a bend they cross at the back)
    const nx = (side * (q.z - p.z)) / L, nz = (-side * (q.x - p.x)) / L, x = (p.x + q.x) / 2, z = (p.z + q.z) / 2, S = new Stand(x, z, nx, nz, 0, (key) => ctx.cb.get(x, z, key)), e = L / 2, lift = (k % 2) * 0.007, uv = (w, y) => [0, 0, w / 1.84, 0, w / 1.84, y / 1.84, 0, y / 1.84];
    S.box('brick', -e, e, 0, bare ? h : 0.62, -0.23, 0, BRICK2, 'fk', 0.92, uv(2 * e, bare ? h : 0.62));
    if (!bare) S.box('wall', -e, e, 0.62, h, -0.22, -0.012, col, 'fk', 0.96);
    S.box('flood', -e - 0.02, e + 0.02, h + lift, h + 0.09 + lift, -0.29, 0.05 + lift, COL.conc, 'fktb');
    if (k === 0 || k === n - 1) S.box(bare ? 'brick' : 'wall', -e, e, 0, h, -0.23, 0, bare ? BRICK2 : col, 'lr', 0.9, uv(0.23, h));
    const bill = rnd();
    if (bill < 0.3 && L > 1.4) {
      const it = A[['p_school', 'p_coach', 'p_paint', 'p_home', 'p_juice'][Math.floor(bill * 16.6)]];
      S.cell(it, -0.42, 0.42, 0.78, 0.78 + (0.84 * it.h) / it.w, 0.012, { key: 'gg' });
    }
    // (a neem in the yard, if there is ground for it)
    if (k % 3 === 1) {
      const t = S.p(0, 0, -3);
      let free = true;
      for (let j = 0; j < 8 && free; j++) for (const r of [0, 1.4, 2.8]) if (world.occ.get(t[0] + Math.sin(j * 0.785) * r, t[2] + Math.cos(j * 0.785) * r) > 0) free = false;
      if (free) world.treeRequests.push({ x: t[0], z: t[2], type: 'round' });
    }
  }
}

/** A side lane's own gate, shut: two brick piers, the lane's number over them, two leaves of bars and sheet, the watchman on his chair behind. */
function colonyGate(ctx, g, nth) {
  const sc = ctx.gali.sc, P = ctx.gali.line[g.side], q = along(P, g.t), k = q.k, nx = g.side * sc.tz[k], nz = -g.side * sc.tx[k], A = ctx.sheet.items, W = g.wide / 2;
  const S = new Stand(q.x, q.z, nx, nz, 0, (key) => ctx.cb.get(q.x, q.z, key));
  for (const e of [-1, 1]) {
    const u = e * (W - 0.2);
    S.box('brick', u - 0.2, u + 0.2, 0, 2.7, -0.42, -0.02, BRICK2, 'fklr', 0.94, [0, 0, 0.22, 0, 0.22, 1.47, 0, 1.47]);
    S.box('flood', u - 0.25, u + 0.25, 2.7, 2.8, -0.47, 0.03, COL.conc, 'fklrtb');
    S.box('lamp', u - 0.09, u + 0.09, 2.8, 3.0, -0.31, -0.13, C('#ffe6b8'), 'fklrt');
  }
  const a = -W + 0.42, b = W - 0.42, m = (b - a) / 2;
  for (const [p, r] of [[a, a + m - 0.02], [a + m + 0.02, b]]) row(S, { ...A.gate_bars, w: r - p }, p, r, 0.12, 2.36, -0.2);
  for (const u of [a, a + m - 0.03, b - 0.05]) S.box('plain', u, u + 0.05, 0.1, 2.42, -0.23, -0.17, C('#244e70'), 'fklrt');
  const bw = Math.min(2.6, b - a), bh = (bw * 0.62) / 2.6;
  for (const e of [-1, 1]) S.tube('plain', [[e * (W - 0.2), 2.8, -0.22], [e * (W - 0.2), 3.25, -0.22]], 0.04, STEEL, 4);
  S.box('plain', -W + 0.2, W - 0.2, 3.22, 3.28, -0.25, -0.19, STEEL, 'fktb');
  const it = A[['gali_4', 'gali_7', 'gali_9'][nth % 3]];
  S.cell(it, -bw / 2, bw / 2, 3.32, 3.32 + bh, -0.18, { key: 'gg' });
  S.cell(it, -bw / 2, bw / 2, 3.32, 3.32 + bh, -0.26, { key: 'gg', back: true });
  S.box('plain', -bw / 2 - 0.03, bw / 2 + 0.03, 3.29, 3.35 + bh, -0.25, -0.19, COL.dark, 'lrtb');
  S.cell(A.no_way, a + m - 0.98, a + m - 0.22, 1.5, 1.5 + (0.76 * 0.8) / 1.5, -0.165, { key: 'gg' });
  // (whoever minds it)
  if (nth % 2 === 0) {
    const p = S.p(a + 0.5, 0.05, -1.5);
    ctx.world.gatherings.push([p[0], p[2]]);
    ctx.crowd.add(p[0], p[1], p[2], S.ry + 0.4, 1, { clip: 'seat', body: 'man_shirt', color: C('#39465e'), bottom: C('#22262f'), work: true });
    const Q = S.sub(a + 0.5, 0.05, -1.5);
    Q.turned('plain', 0, 0, [[0.2, 0], [0.165, 0.39], [0.18, 0.39], [0.175, 0.44], [0, 0.44]], 4, C('#2a6ac2'), { sq: 0.5 });
  }
}

// ------------------------------------------------------------------ the lane's own furniture

/** Two wheels, a flat floor between them, a seat, a shield with its bars: 1.75 m long, along u. */
function scooter(S, col, lite) {
  const n = lite ? 8 : 12, dark = C('#26282b');
  for (const u of [-0.62, 0.62]) {
    const T = S.sub(u, 0.23, 0, 0);
    for (const [r, k, f] of [[0.23, 0.055, BLK], [0.12, 0.06, STEEL]]) {
      const R = [];
      for (let j = 0; j <= n; j++) R.push([Math.sin((j / n) * 6.2832) * r, Math.cos((j / n) * 6.2832) * r]);
      for (let j = 0; j < n; j++) {
        const [a, b] = R[j], [c, d] = R[j + 1];
        for (const z of [1, -1]) T.quad('plain', [0, 0, z * k], [a, b, z * k], [c, d, z * k], [c, d, z * k], [0, 0, z], f, 0.9);
        if (r > 0.2) T.quad('plain', [a, b, k], [c, d, k], [c, d, -k], [a, b, -k], [a + c, b + d, 0], f, 0.8);
      }
    }
  }
  // the body behind (a rounded box), the seat, the floor, the shield, the lamp and the bars
  S.blob('plain', [-0.46, 0.52, 0], [0.5, 0.25, 0.17], col, { n: lite ? 8 : 12, m: lite ? 4 : 6 });
  S.blob('plain', [-0.4, 0.76, 0], [0.42, 0.085, 0.145], dark, { n: lite ? 8 : 12, m: 4 });
  S.box('plain', -0.16, 0.42, 0.27, 0.34, -0.15, 0.15, dark, 'fklrtb');
  S.quad('plain', [0.4, 0.3, 0.17], [0.52, 0.95, 0.14], [0.52, 0.95, -0.14], [0.4, 0.3, -0.17], [-1, 0.2, 0], col, 0.8);
  S.quad('plain', [0.44, 0.3, 0.17], [0.56, 0.95, 0.14], [0.56, 0.95, -0.14], [0.44, 0.3, -0.17], [1, -0.1, 0], col, 1);
  S.blob('plain', [0.64, 0.5, 0], [0.24, 0.1, 0.1], col, { n: lite ? 6 : 10, m: 4 });
  S.tube('plain', [[0.62, 0.23, 0.07], [0.52, 0.95, 0.03]], 0.02, STEEL, 4);
  S.blob('plain', [0.52, 0.99, 0], [0.11, 0.1, 0.13], col, { n: lite ? 6 : 10, m: 4 });
  S.box('plain', 0.6, 0.632, 0.95, 1.04, -0.055, 0.055, C('#e8ecec'), 'fkrtb');
  S.tube('plain', [[0.42, 1.04, 0.31], [0.5, 1.05, 0.12], [0.5, 1.05, -0.12], [0.42, 1.04, -0.31]], 0.018, dark, 4);
  if (!lite) for (const z of [-0.24, 0.24]) {
    S.tube('plain', [[0.5, 1.05, z], [0.52, 1.24, z * 1.12]], 0.008, dark, 3);
    S.blob('plain', [0.52, 1.27, z * 1.14], [0.015, 0.04, 0.062], dark, { n: 6, m: 4 });
  }
  S.box('plain', -0.98, -0.94, 0.55, 0.63, -0.07, 0.07, C('#c8201a'), 'fklrtb');
}
/** A motorcycle: spoked wheels, tank, seat, engine, pipe. */
function motorbike(S, col, lite) {
  const n = lite ? 8 : 14, dark = C('#222427');
  const wheel = (u) => {
    const P = [];
    for (let k = 0; k <= n; k++) P.push([u + Math.sin((k / n) * 6.2832) * 0.27, 0.31 + Math.cos((k / n) * 6.2832) * 0.27, 0]);
    S.tube('plain', P, 0.045, BLK, lite ? 4 : 6);
    for (let k = 0; k < (lite ? 2 : 5); k++) {
      const a = (k * Math.PI) / (lite ? 2 : 5);
      S.tube('plain', [[u - Math.sin(a) * 0.25, 0.31 - Math.cos(a) * 0.25, 0], [u + Math.sin(a) * 0.25, 0.31 + Math.cos(a) * 0.25, 0]], 0.009, STEEL, 3);
    }
  };
  wheel(-0.62);
  wheel(0.68);
  S.blob('plain', [0.02, 0.36, 0], [0.2, 0.13, 0.13], C('#5f6567'), { n: lite ? 6 : 10, m: 4 });
  for (let k = 0; k < (lite ? 1 : 4); k++) S.box('plain', 0.04, 0.2, 0.46 + k * 0.055, lite ? 0.68 : 0.49 + k * 0.055, -0.085, 0.085, C('#777d7f'), 'fklrtb');
  for (const z of [-0.07, 0.07]) S.tube('plain', [[0.4, 0.86, z * 0.4], [0.3, 0.3, z], [-0.24, 0.28, z], [-0.34, 0.7, z]], 0.018, dark, 4);
  S.blob('plain', [0.14, 0.82, 0], [0.3, 0.13, 0.13], col, { n: lite ? 8 : 12, m: lite ? 4 : 6 });
  S.blob('plain', [-0.42, 0.79, 0], [0.44, 0.07, 0.13], dark, { n: lite ? 8 : 12, m: 4 });
  S.blob('plain', [-0.5, 0.62, 0], [0.28, 0.12, 0.1], col, { n: 8, m: 4 });
  for (const z of [-0.08, 0.08]) S.tube('plain', [[0.68, 0.31, z], [0.42, 0.98, z]], 0.022, STEEL, 4);
  S.tube('plain', [[-0.62, 0.31, 0.1], [-0.05, 0.42, 0.1]], 0.03, dark, 4);
  S.tube('plain', [[0.16, 0.36, -0.14], [-0.2, 0.26, -0.16], [-0.85, 0.36, -0.16]], 0.036, STEEL, 5);
  S.blob('plain', [0.52, 0.92, 0], [0.09, 0.09, 0.09], STEEL, { n: 8, m: 4 });
  S.tube('plain', [[0.26, 1.02, 0.34], [0.4, 1.04, 0.14], [0.4, 1.04, -0.14], [0.26, 1.02, -0.34]], 0.018, dark, 4);
}
/** What is standing about on the paving, small: each its half length and depth, height, and how it is made. */
const BITS = {
  drum: [0.3, 0.3, 0.9, 'plastic', (S, r, lite) => S.turned('plain', 0, 0, [[0.27, 0], [0.29, 0.06], [0.29, 0.3], [0.275, 0.32], [0.29, 0.34], [0.29, 0.58], [0.275, 0.6], [0.29, 0.62], [0.28, 0.86], [0.24, 0.88], [0, 0.88]], lite ? 8 : 14, r < 0.7 ? C('#2458b0') : C('#3a3c40'))],
  crates: [0.5, 0.32, 1.0, 'plastic', (S, r, lite) => {
    for (const [u, y, f] of [[-0.24, 0, '#c23a2a'], [-0.22, 0.31, '#c23a2a'], [0.27, 0, '#2a62b0'], [-0.25, 0.62, '#c23a2a']]) {
      S.box('plain', u - 0.23, u + 0.23, y, y + 0.29, -0.17, 0.17, C(f), 'fklr', 0.96);
      S.box('plain', u - 0.21, u + 0.21, y + 0.2, y + 0.24, -0.15, 0.15, C(f), 't', 0.5);
      if (!lite) for (const o of [-0.1, 0, 0.1]) for (const v of [-0.13, 0, 0.13]) S.turned('plain', u + v, o, [[0.028, y + 0.24], [0.028, y + 0.33], [0.012, y + 0.36], [0, y + 0.36]], 5, r < 0.5 ? C('#5a2a16') : C('#2f7a3a'));
    }
  }],
  gas: [0.42, 0.18, 0.7, 'metal', (S, r, lite) => {
    for (const u of [-0.21, 0.21]) S.turned('plain', u, 0, [[0.13, 0], [0.16, 0.05], [0.165, 0.42], [0.12, 0.54], [0.05, 0.57], [0.05, 0.62], [0, 0.62]], lite ? 8 : 12, r < 0.8 ? C('#b8301f') : C('#2458b0'));
  }],
  sacks: [0.5, 0.34, 0.5, 'box', (S, r, lite) => {
    for (const [u, o, y] of [[-0.24, 0, 0.13], [0.26, 0.03, 0.13], [0, 0, 0.36]]) S.blob('plain', [u, y, o], [0.31, 0.145, 0.2], r < 0.5 ? C('#d8ccae') : C('#c9b184'), { n: lite ? 7 : 10, m: lite ? 4 : 6 });
  }],
  plants: [0.62, 0.2, 0.7, 'pot', (S, r, lite) => {
    for (const u of [-0.44, 0, 0.44]) {
      S.turned('plain', u, 0, [[0.11, 0], [0.16, 0.26], [0.175, 0.26], [0.175, 0.3], [0.15, 0.3], [0, 0.28]], lite ? 7 : 11, C('#b0623e'));
      S.blob(lite ? 'hedge' : 'hedge', [u, 0.47, 0], [0.17, 0.2, 0.17], C('#9ab86a'), { n: 8, m: 5, tile: 0.8 });
    }
  }],
  chairs: [0.55, 0.28, 0.85, 'plastic', (S, r) => {
    const f = r < 0.5 ? C('#b8241c') : C('#e6e2d6');
    for (const u of [-0.3, 0.3]) {
      S.box('plain', u - 0.21, u + 0.21, 0.41, 0.45, -0.2, 0.2, f, 'fklrtb');
      S.box('plain', u - 0.2, u + 0.2, 0.45, 0.84, -0.22, -0.18, f, 'fklrt');
      for (const [a, o] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) S.box('plain', u + a - 0.02, u + a + 0.02, 0, 0.41, o - 0.02, o + 0.02, f, 'fklr', 0.9);
      for (const a of [-0.21, 0.18]) S.box('plain', u + a, u + a + 0.03, 0.6, 0.63, -0.18, 0.16, f, 'flrtb');
    }
  }],
  bricks: [0.6, 0.32, 0.62, 'concrete', (S, r, lite) => {
    const c = C('#a8573a');
    for (let j = 0; j < (lite ? 3 : 6); j++) {
      const h = lite ? 0.2 : 0.1, e = 0.56 - j * h * 0.18;
      S.box('brick', -e, e, j * h, (j + 1) * h - 0.008, -0.27 + (j % 2) * 0.02, 0.27 - (j % 2) * 0.02, C('#ffffff'), 'fklrt', 1 - (j % 2) * 0.12, [0, 0, 0.62, 0, 0.62, h / 1.84, 0, h / 1.84]);
    }
    void c, r;
  }],
  bins: [0.6, 0.28, 0.95, 'plastic', (S, r, lite) => {
    for (const [u, f] of [[-0.3, '#2e8a4a'], [0.3, '#2a5fae']]) {
      S.turned('plain', u, 0, [[0.19, 0], [0.24, 0.62], [0.25, 0.64], [0.25, 0.68], [0.2, 0.76], [0, 0.8]], lite ? 8 : 12, C(f));
    }
    void r;
  }],
};
/** A flat cart of vegetables under a scale, on four bicycle wheels. */
function thela(ctx, S, rnd, lite) {
  const WOOD = C('#8a6238'), WOOD2 = C('#a67c4c');
  for (let k = 0; k < (lite ? 2 : 4); k++) S.box('plain', -0.92, 0.92, 0.74, 0.79, -0.5 + k * (lite ? 0.5 : 0.25), -0.5 + (k + 0.94) * (lite ? 0.5 : 0.25), k % 2 ? WOOD : WOOD2, 'fklrtb');
  S.box('plain', -0.94, 0.94, 0.79, 0.9, 0.48, 0.52, WOOD, 'fklrt');
  S.box('plain', -0.94, 0.94, 0.79, 0.9, -0.52, -0.48, WOOD, 'fklrt');
  for (const u of [-0.94, 0.9]) S.box('plain', u, u + 0.04, 0.79, 0.9, -0.48, 0.48, WOOD, 'fklrt');
  const n = lite ? 8 : 12;
  for (const u of [-0.6, 0.6]) for (const o of [-0.44, 0.44]) {
    const P = [];
    for (let k = 0; k <= n; k++) P.push([u + Math.sin((k / n) * 6.2832) * 0.3, 0.33 + Math.cos((k / n) * 6.2832) * 0.3, o]);
    S.tube('plain', P, 0.022, BLK, lite ? 3 : 5);
    if (!lite) for (let k = 0; k < 4; k++) S.tube('plain', [[u - Math.sin(k * 0.785) * 0.29, 0.33 - Math.cos(k * 0.785) * 0.29, o], [u + Math.sin(k * 0.785) * 0.29, 0.33 + Math.cos(k * 0.785) * 0.29, o]], 0.007, STEEL, 3);
    S.box('plain', u - 0.03, u + 0.03, 0.33, 0.74, o - 0.03, o + 0.03, WOOD, 'fklr');
  }
  const VEG = [['#c8341f', 0.055], ['#7fa53a', 0.05], ['#d8892a', 0.06], ['#5f2f5a', 0.06], ['#d9c27a', 0.055], ['#3f7a34', 0.07]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const [f, r] = VEG[Math.floor(rnd() * VEG.length)], u = -0.6 + i * 0.6, o = -0.24 + j * 0.48, col = C(f);
    if (lite) S.blob('plain', [u, 0.82, o], [0.27, 0.15, 0.21], col, { n: 7, m: 4 });
    else for (let l = 0; l < 3; l++) for (let k = 0; k < [8, 5, 1][l]; k++) {
      const a = (k / [8, 5, 1][l]) * 6.2832 + l, q = [0.19, 0.1, 0][l];
      S.blob('plain', [u + Math.cos(a) * q * 1.25, 0.84 + l * r * 1.25, o + Math.sin(a) * q], [r * 1.25, r, r * 1.1], col, { n: 6, m: 4 });
    }
  }
}

/** Everything on the lane's paving and strung over it (gurugramStreet.js, dressGurugram: before the lines are drawn). */
export function dressGali(ctx) {
  const { gali, world, lite } = ctx;
  if (!gali) return;
  const { sc, hooks } = gali, hw = sc.halfWidth, rnd = mulberry32(6060), pick = pickOf(rnd), y = GALI.paveY, taken = [];
  const P = (k, d) => [sc.x[k] - sc.tz[k] * d, sc.z[k] + sc.tx[k] * d];
  /** A frame on the paving d out from the middle at sample k, facing the lane. */
  const at = (k, side, d, turn = 0) => {
    const [x, z] = P(k, side * d), S = new Stand(x, z, side * sc.tz[k], -side * sc.tx[k], y, (key) => ctx.cb.get(x, z, key));
    return turn ? S.sub(0, 0, 0, turn) : S;
  };
  /** Is the verge whole there, r along it either way, and nothing of the race road's or a side lane's by it? */
  const open = (k, side, r) => {
    if (k * sc.ds < sc.uIn + 12 || k * sc.ds > sc.uOut - 12) return false;
    for (let j = k - r; j <= k + r; j++) if (sc.wallAt(Math.max(0, Math.min(sc.N - 1, j)), side) < hw + sc.verge - 0.02) return false;
    const [x, z] = P(k, side * (hw + 1.3));
    return !taken.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + r) && !gali.gates.some((g) => g.side === side && Math.hypot(g.x - x, g.z - z) < g.wide / 2 + r + 0.4);
  };
  // ---- the poles: concrete, a lamp out over the lane, coils of spare cable
  ctx.mats.pool ||= world.mats.lightPool;
  const pools = new LightPools(ctx.cb), heads = (gali.heads = []);
  for (let k = 14, n = 0; k < sc.N - 12; k += 17, n++) {
    const side = n % 2 ? 1 : -1, kk = [0, 2, -2, 4, -4].map((e) => k + e).find((e) => open(e, side, 1));
    if (kk === undefined) continue;
    const S = at(kk, side, hw + 0.86), arm = 1.15;
    taken.push([S.x, S.z, 0.5]);
    const head = S.p(0, 6.6, arm + 0.16), lit = heads.length / 3;
    heads.push(...head);
    loose(ctx, S, { kind: 'lamp', mat: 'pole', strength: 6.5, mass: 0.3, lamp: true, colors: [POLE, C('#9a9a9a')], onBreak: () => gali.glow?.(lit, 0), onReset: () => gali.glow?.(lit, 1) }, () => {
      S.box('flood', -0.12, 0.12, 0, 7.4, -0.1, 0.1, POLE, 'fklrt');
      S.tube('plain', [[0, 6.35, 0.08], [0, 6.62, 0.5], [0, 6.66, arm]], 0.028, DULL, lite ? 3 : 5);
      S.box('plain', -0.13, 0.13, 6.62, 6.7, arm - 0.1, arm + 0.42, C('#c9cdcd'), 'fklrt');
      S.box('lamp', -0.1, 0.1, 6.6, 6.62, arm - 0.04, arm + 0.36, C('#fff4dc'), 'fklrb');
      S.box('plain', -0.045, 0.045, 7.1, 7.19, -0.5, 0.5, DULL, 'fklrtb');
      for (const o of [-0.42, 0.42]) S.turned('plain', 0, o, [[0.05, 7.19], [0.06, 7.25], [0.03, 7.29], [0.05, 7.33], [0, 7.36]], lite ? 4 : 6, C('#e6e0d2'));
      if (rnd() < 0.7) {
        const Q = [], m = lite ? 6 : 10, h = 4.5 + rnd() * 0.6;
        for (let j = 0; j <= m; j++) Q.push([Math.sin((j / m) * 6.283) * 0.22, h + Math.cos((j / m) * 6.283) * 0.25, 0.15]);
        S.tube('plain', Q, 0.028, BLK, lite ? 3 : 4);
      }
      if (rnd() < 0.5) S.box('plain', -0.15, 0.15, 1.9, 2.35, 0.1, 0.27, C('#8c9296'), 'flrtb');
      pools.onLane(sc, head[0], head[2], 6.2);
    }, [0.13, 0.13, 7.4]);
  }
  // ---- what is parked and set down on it, by the shops mostly
  const bits = deal(rnd, ['drum', 'plants', 'crates', 'chairs', 'gas', 'sacks', 'plants', 'bins', 'drum', 'chairs']), paint = ['#b3201f', '#23262b', '#d8dadb', '#1f5a9a', '#5a5f63', '#8a1f3a', '#1f6a5a'].map(C);
  let since = 0, carts = 0;
  for (let k = 18; k < sc.N - 18; k += 3) for (const side of [-1, 1]) {
    const go = rnd(), what = rnd(), col = pick(paint), two = rnd() < 0.42, r1 = rnd(), turn = (rnd() - 0.5) * 0.24;
    since++;
    if (go > 0.36) continue;
    if (what < 0.5) {
      if (!open(k, side, 1)) continue;
      // (a scooter or a motorcycle along the wall, or two nose to tail)
      for (const e of two ? [-1, 1] : [0]) {
        if (e && !open(k + e, side, 1)) continue;
        const S = at(k + e, side, hw + 1.42, turn + (r1 < 0.5 ? Math.PI : 0)), scoot = (r1 * 7 + e) % 1 < 0.62, C1 = e > 0 ? paint[(paint.indexOf(col) + 3) % paint.length] : col;
        taken.push([S.x, S.z, 0.9]);
        loose(ctx, S, { kind: 'scooter', mat: 'metal', strength: 2.4, mass: 0.12, colors: [C1, BLK] }, () => (scoot ? scooter : motorbike)(S, C1, lite), [0.86, 0.24, 1.05]);
      }
    } else if (what < 0.6 && since > 16 && carts < 4) {
      if (!open(k, side, 2)) continue;
      const S = at(k, side, hw + 1.36);
      taken.push([S.x, S.z, 1.2]);
      since = 0;
      carts++;
      loose(ctx, S, { kind: 'cart', mat: 'wood', strength: 3.2, mass: 0.2, colors: [C('#8a6238'), C('#a67c4c'), C('#7fa53a')] }, () => thela(ctx, S, rnd, lite), [0.96, 0.52, 1.0]);
      // (whose it is, at its end by the wall)
      const p = S.p(1.34, 0, -0.3);
      ctx.crowd.add(p[0], p[1], p[2], S.ry + 0.5, 0.97, { clip: 'folded', body: 'man_shirt', work: true });
      world.gatherings.push([S.x, S.z]);
    } else {
      if (!open(k, side, 1)) continue;
      const name = bits(), [hx, hz, h, mat, make] = BITS[name], S = at(k, side, hw + GALI.front - hz - 0.12);
      taken.push([S.x, S.z, hx]);
      loose(ctx, S, { kind: name, mat: mat === 'box' || mat === 'pot' ? 'plastic' : mat, strength: 1.4, mass: 0.05, colors: [col, C('#b98d5a')] }, () => make(S, r1, lite), [hx, hz, h]);
    }
  }
  // ---- the cables: bundles from house to house along both sides, single lines across, the board's own from pole to pole
  for (const side of [-1, 1]) {
    const H = hooks[side];
    for (let k = 0; k + 1 < H.length; k++) {
      const [t0, ...a] = H[k], [t1, ...b] = H[k + 1];
      if (t1 - t0 > 13) continue;
      const sag = rnd(); // (one roll for the bundle: a phone hangs fewer of its cables)
      for (let j = 0; j < (lite ? 1 : 3); j++) string(ctx, [a[0], a[1] - j * 0.05, a[2]], [b[0], b[1] - j * 0.05, b[2]], 0.12 + ((sag + j * 0.37) % 1) * 0.3 + (t1 - t0) * 0.012, 5);
    }
  }
  for (const [t, ...a] of hooks[-1]) {
    if (rnd() > 0.34) continue;
    const b = hooks[1].map((h) => [Math.hypot(h[1] - a[0], h[3] - a[2]), h]).sort((p, q) => p[0] - q[0])[0];
    if (!b || b[0] > 15) continue;
    // (up at the first floor's ceiling, well over the lane)
    const h = 6 + rnd() * 1.4;
    string(ctx, [a[0], h, a[2]], [b[1][1], h - 0.3 + rnd() * 0.6, b[1][3]], 0.35 + rnd() * 0.3, 8);
    void t;
  }
}

/** The lane's lamps, lit (gurugramStreet.js, once its meshes are made): the glow at each head, and its light on all that is round it (World._envLamps). */
export function lightGali(ctx, group) {
  const { gali, world } = ctx, H = gali?.heads;
  // (a pool of light multiplies the ground behind it: drawn before all else that is see-through, no shadow on it)
  group.traverse((o) => {
    if (o.name !== 'pool') return;
    o.renderOrder = -1;
    o.receiveShadow = false;
  });
  if (!H?.length) return;
  const n = H.length / 3, col = C('#ffd9a0'), glows = makeGlowPoints(H, Array.from({ length: n }, () => [col.r, col.g, col.b]).flat(), 2.6, world.mats.tex.glow), a = glows.geometry.attributes.color;
  glows.name = 'galiGlow';
  group.add(glows);
  world.glowMaterials.push(glows.material);
  gali.glow = (k, on) => {
    a.setXYZ(k, col.r * on, col.g * on, col.b * on);
    a.needsUpdate = true;
  };
  const S = new Float32Array((world.lampSpots?.length || 0) + H.length);
  if (world.lampSpots) S.set(world.lampSpots);
  S.set(H, S.length - H.length);
  world.lampSpots = S;
}
