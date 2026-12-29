import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';
import { mulberry32 } from './textures.js';
import { Wrap, Stand, fillet, grow } from './bangkokShapes.js';
import { at } from './bangkok.js';
import { inRing } from './occupancy.js';
import { freeRing, take } from './gurugramGround.js';
export { freeRing, take };

/**
 * What Gurugram's buildings are put together from (world/gurugram.js): a plot found beside the
 * lap, volumes on it (Wrap: a wall right round an outline), walls of mirror glass with their
 * floors, fins and frames, slabs cut to any slope (prism), stone fronts with windows set in,
 * lit lobbies behind columns, letters, boards, and what stands on a roof.
 *
 * On a plot: u metres to the right as you face it from the road, y up, o out towards you (0 at
 * the building line, back is below 0).
 */
export const C = (h) => new THREE.Color(h);
export const WHITE = new THREE.Color(1, 1, 1);
export const DECK = 0.22; // (the footpaths' top)
export const COL = {
  white: C('#eceae4'), off: C('#ddd9cf'), grey: C('#a9acac'), dark: C('#3d4245'), steel: C('#b4b9bb'), black: C('#23272a'),
  conc: C('#b3ada2'), roof: C('#8f8b84'), sand: C('#d8c7a4'), cream: C('#e9dcc0'), green: C('#2f6a45'), red: C('#b3282a'),
};
/** Mirror glass, by its name: the tint the sky takes in it. */
export const TINT = {
  teal: C('#a9d3d2'), blue: C('#86aebb'), deep: C('#5f8fa6'), green: C('#86b39d'), bottle: C('#4d8570'), smoke: C('#7c868a'), dark: C('#535c60'), silver: C('#cdd8db'), bronze: C('#ae9474'), sea: C('#7fb9bd'),
};
const wrapS = (s, L) => ((s % L) + L) % L;
/**
 * The rooms behind the glass (gurugramMats.js, rooms: which are lit at night) are told from its uv:
 * ONE: a wall with one row of panes to a floor (elsewhere two), RAIL: glass with no room behind it.
 */
export const ONE = 128, RAIL = -400;
/** This building's own rooms: its walls of windows moved on by whole repeats, so that no two buildings light the same floors. Once it is built. */
export function ownRooms(st) {
  for (const key of ['curtain', 'bko', 'bkf']) {
    const uv = st.keep[key]?.uv, up = 16 * (1 + (st.seed % 61));
    if (uv) for (let i = st.from[key]; i < uv.length; i += 2) (uv[i] += 64), (uv[i + 1] += up);
  }
}

// ------------------------------------------------------------------ a plot

const TRIES = [];
for (let dd = 0; dd <= 27; dd += 3) for (const ds of [0, 4, -4, 8, -8, 13, -13, 19, -19]) TRIES.push([ds, dd]);
TRIES.sort((a, b) => Math.abs(a[0]) * 0.8 + a[1] - Math.abs(b[0]) * 0.8 - b[1]);

/** Where the footpath ends on that side at s: past the far carriageway, where the road is divided. */
export const walkEnd = (track, s, side) => (side > 0 && track.divided[track.indexAt(wrapS(s, track.length))] ? CROSS.farWalkEnd : CROSS.walkEnd);

/**
 * A plot beside the lap at s, its building line `set` m in from the footpath, w along the road and
 * d deep, moved along or back (a little) until all of it is free; null if there is no room.
 * shape(w, d): the outline, [[u, o]...] from its front left corner on, as its faces run.
 */
export function plot(ctx, { s, side = -1, w, d, set = 8, h = 30, seed = 1, shape = null, turn = 0, fixed = false, m = 1.2, name = '' }) {
  const { track } = ctx, L = track.length, local = shape ? shape(w, d) : [[-w / 2, 0], [w / 2, 0], [w / 2, -d], [-w / 2, -d]];
  const a = {}, b = {}, p = {};
  for (const [ds, dd] of fixed ? [[0, 0]] : TRIES) {
    const q = s + ds, out = side * (walkEnd(track, q, side) + set + dd);
    // (square to the road as it runs past its whole front, so that on a bend it stands across it)
    at(track, q, 0, p);
    at(track, q - w * 0.36, 0, a);
    at(track, q + w * 0.36, 0, b);
    const ex = b.x - a.x, ez = b.z - a.z, l = Math.hypot(ex, ez) || 1;
    // (right of the way along: -ez, ex)
    const rx = -ez / l, rz = ex / l, x = p.x + p.rx * out, z = p.z + p.rz * out;
    const c = Math.cos(turn), n = Math.sin(turn), nx = -side * rx, nz = -side * rz;
    const S0 = new Stand(x, z, nx * c + nz * n, nz * c - nx * n, 0, null);
    const ring = local.map(([u, o]) => {
      const v = S0.p(u, 0, o);
      return [v[0], v[2]];
    });
    if (!freeRing(ctx, ring, m)) continue;
    take(ctx, ring);
    return made(ctx, S0, local, ring, { s: wrapS(q, L), side, w, d, h, seed, set: set + dd, out: Math.abs(out), name });
  }
  (ctx.missed ||= []).push([name, Math.round(s), side]);
  return null;
}
/** A building at its own place (no lap to face): its middle front at (x, z), facing (nx, nz). */
export function plotAt(ctx, x, z, nx, nz, { w, d, h = 20, seed = 1, shape = null, m = 1 }) {
  const local = shape ? shape(w, d) : [[-w / 2, 0], [w / 2, 0], [w / 2, -d], [-w / 2, -d]], S0 = new Stand(x, z, nx, nz, 0, null);
  const ring = local.map(([u, o]) => {
    const v = S0.p(u, 0, o);
    return [v[0], v[2]];
  });
  if (!freeRing(ctx, ring, m)) return null;
  take(ctx, ring);
  return made(ctx, S0, local, ring, { s: 0, side: 0, w, d, h, seed, set: 0, out: 0, name: '' });
}
/** A house whose place is settled already (the gali's rows, gurugramGali.js): its middle front at (x, z), facing (nx, nz). lod: how much of it is worth making, if the lap's distance is not what counts. */
export function stand(ctx, x, z, nx, nz, { w, d, h = 12, seed = 1, lod }) {
  const local = [[-w / 2, 0], [w / 2, 0], [w / 2, -d], [-w / 2, -d]], S0 = new Stand(x, z, nx, nz, 0, null);
  const ring = local.map(([u, o]) => {
    const v = S0.p(u, 0, o);
    return [v[0], v[2]];
  });
  take(ctx, ring);
  return made(ctx, S0, local, ring, { s: 0, side: 0, w, d, h, seed, set: 0, out: 0, name: '', lod });
}
function made(ctx, S, local, ring, o) {
  let cx = 0, cz = 0;
  for (const [x, z] of ring) (cx += x / ring.length), (cz += z / ring.length);
  const keep = {}, from = {}, B = (key) => {
    if (!keep[key]) from[key] = (keep[key] = ctx.cb.get(cx, cz, key)).uv.length;
    return keep[key];
  };
  S.B = B;
  const far = Math.min(...ring.map(([x, z]) => ctx.far(x, z)), ctx.far(cx, cz));
  const st = { ctx, S, B, keep, from, local, ring, cx, cz, far, lite: ctx.lite, rnd: mulberry32(o.seed * 131 + 7), A: ctx.sheet.items, ...o };
  // (how much of it is worth making: 0 by the road, 1 behind that, 2 on the skyline)
  st.lod = o.lod ?? (far > 150 ? 2 : far > 72 ? 1 : 0);
  st.w0 = vol(st, local);
  if (o.side && far < 60) for (const e of st.w0.E) {
    const x = (e.a[0] + e.b[0]) / 2, z = (e.a[1] + e.b[1]) / 2;
    if (ctx.far(x, z) < 40 + e.L / 2) ctx.world.solids?.offer(x - e.nx * 0.3, z - e.nz * 0.3, e.L / 2, 0.3, Math.atan2(e.nx, e.nz), 0, Math.min(o.h, 30), false, 'concrete');
  }
  return st;
}
/** A volume of it on its own outline (u, o corners): a Wrap; w.ring keeps the corners. party: one of a row, flush with the ones it stands between. */
export function vol(st, local, R = 0, party = false) {
  const P = local.map(([u, o]) => {
    const v = st.S.p(u, 0, o);
    return [v[0], v[2]];
  });
  const Q = R ? fillet(P, R, st.lod ? 2.4 : 1.3) : P, w = new Wrap(Q, st.B);
  w.ring = Q;
  w.st = st;
  w.square = party ? 2 : 1;
  return w;
}
export const rect = (u0, u1, o0, o1) => [[u0, o1], [u1, o1], [u1, o0], [u0, o0]];

// ------------------------------------------------------------------ walls

/** Mirror glass, floors of S, panes `pane` wide, two to a floor. */
export function glass(w, u0, u1, y0, y1, { o = 0, tint = TINT.blue, pane = 1.35, S = 4, rows = 2, kb = 0.86, kt = 1 } = {}) {
  w.wall('curtain', u0, u1, y0, y1, o, tint, kb, kt, { tile: [pane * 8, (S * 6) / rows], from: y0, on: rows === 1 ? ONE : 0 });
}
/** Every floor's edge: a band `h` high standing `out` of the wall. */
export function floors(w, u0, u1, y0, n, S, { h = 0.35, out = 0.18, col = COL.white, key = 'flood', o = 0, from = 0, faces = 'ftb' } = {}) {
  for (let k = from; k <= n; k++) w.band(key, u0, u1, y0 + k * S - h / 2, y0 + k * S + h / 2, o, o + out, col, w.st.lod > 1 ? 'f' : faces);
}
/** Upright bars down it, `every` so far apart. */
export function fins(w, u0, u1, y0, y1, { every = 1.35, wide = 0.12, out = 0.3, col = COL.white, key = 'flood', o = 0, faces = 'flr', ends = true } = {}) {
  const e = w.st.lite || w.st.lod ? every * (w.st.lod > 1 ? 4 : 2) : every;
  w.posts(key, e, wide, y0, y1, o, o + out, col, { u0, u1, faces, ends });
}
/** Columns and beams standing out over glass set back between them: a white concrete grid. */
export function grid(w, u0, u1, y0, n, S, { every = 4.2, post = 0.6, beam = 0.7, deep = 0.55, col = COL.white, tint = TINT.green, key = 'flood', pane = 1.35 } = {}) {
  glass(w, u0, u1, y0, y0 + n * S, { o: 0, tint, S, pane });
  floors(w, u0, u1, y0, n, S, { h: beam, out: deep, col, key });
  w.posts(key, every, post, y0, y0 + n * S + beam / 2, 0, deep + 0.03, col, { u0, u1, faces: 'flr' });
}
/** Offices in bands: wall, then a strip of glass set back, floor by floor. */
export function ribbons(w, u0, u1, y0, n, S, { sill = 1.1, head = 0.35, back = 0.25, col = COL.off, key = 'stone', tint = TINT.smoke, pane = 1.35, tile = 4.8 } = {}) {
  const gh = S - sill - head, t = key === 'stone' || key === 'panel' ? tile : 0;
  for (let k = 0; k <= n; k++) {
    const y = y0 + k * S, a = k ? y - head : y, b = k === n ? y : y + sill;
    if (b - a > 0.02) w.band(key, u0, u1, a, b, -back, 0, col, w.st.lod > 1 ? 'f' : 'ftb', 1, t);
    if (k < n) w.wall('curtain', u0, u1, y + sill, y + sill + gh, -back, tint, 1, 0.84, { tile: [pane * 8, gh * 6], from: y + sill - k * gh, on: ONE });
  }
}
/**
 * A solid front with windows set into it: cells of the sheet, ww by h, about `every` apart, n
 * floors of S from y0. item(i, k): which window (its name in the sheet), or null for none.
 */
export function punched(w, u0, u1, y0, n, S, { every = 2.6, ww = 1.5, h = 1.5, sill = 0.95, deep = 0.22, col = COL.cream, key = 'wall', tile = 0, item = () => 'w_alu', hood = 0, hoodCol = null, sillCol = null } = {}) {
  const { st } = w, A = st.A, flat = st.lite || st.lod > 0, d = flat ? 0.02 : deep, m0 = tile ? { tile: [tile, tile] } : undefined;
  for (const [a, b] of w.runs) {
    const p = Math.max(a, u0), q = Math.min(b, u1);
    if (q - p < 0.3) continue;
    const top = y0 + n * S, m = Math.round((q - p) / every);
    if (q - p < ww + 0.5 || !m) {
      w.wall(key, p, q, y0, top, 0, col, 0.88, 1, m0);
      continue;
    }
    if (st.lod > 1 || (st.lod && st.lite)) {
      // (on the skyline: the wall whole, its windows laid on it)
      w.wall(key, p, q, y0, top, 0, col, 0.88, 1, m0);
    }
    const c = (q - p) / m, g = Math.min(ww, c - 0.35) / 2, whole = st.lod > 1 || (st.lod && st.lite);
    if (!whole) for (let i = 0; i <= m; i++) w.wall(key, i === 0 ? p : p + (i - 0.5) * c + g, i === m ? q : p + (i + 0.5) * c - g, y0, top, 0, col, 0.88, 1, m0);
    for (let i = 0; i < m; i++) {
      const l = p + (i + 0.5) * c - g, r = l + 2 * g;
      let last = y0;
      for (let k = 0; k < n; k++) {
        const name = item(i, k, m, n);
        if (!name) continue;
        const y = y0 + k * S + sill;
        if (!whole) w.wall(key, l, r, last, y, 0, col, 0.9, 0.98, m0);
        last = y + h;
        w.wall('gg', l, r, y, y + h, whole ? 0.03 : -d, WHITE, 1, 0.86, { uv: A[name].uv });
        if (whole) continue;
        if (d > 0.03) {
          w.ledge(key, l, r, y, -d, 0, sillCol || col, 0.96);
          w.ledge(key, l, r, y + h, -d, 0, col, 0.62, false);
          w.end(key, l, 1, y, y + h, -d, 0, col, 0.5, 0.82);
          w.end(key, r, -1, y, y + h, -d, 0, col, 0.5, 0.82);
        }
        if (hood) w.band('flood', l - 0.12, r + 0.12, y + h + 0.05, y + h + 0.13, 0, hood, hoodCol || col, 'ftb');
      }
      if (!whole) w.wall(key, l, r, last, top, 0, col, 0.92, 1, m0);
    }
  }
}
/**
 * A slab cut to any outline [[u, y]...] (anticlockwise as you face it), from o0 (its back) out to
 * o1 (its face): blades, sails, wings, leaning blocks. tile: metres to a repeat, across and up.
 */
export function prism(st, key, poly, o0, o1, col = WHITE, { tile = null, faces = 'fks', k = 1, side = null, sideKey = null, sideTile = null } = {}) {
  const { S } = st, pts = poly.map(([u, y]) => new THREE.Vector2(u, y));
  if (THREE.ShapeUtils.area(pts) < 0) pts.reverse();
  const uv = (u, y) => (tile ? [u / tile[0], y / tile[1]] : [0, 0]);
  const tri = faces.includes('f') || faces.includes('k') ? THREE.ShapeUtils.triangulateShape(pts, []) : [];
  for (const [a, b, c] of tri) {
    const T = [pts[a], pts[b], pts[c]];
    const m = [...uv(T[0].x, T[0].y), ...uv(T[1].x, T[1].y), ...uv(T[2].x, T[2].y), ...uv(T[2].x, T[2].y)];
    if (faces.includes('f')) S.quad(key, [T[0].x, T[0].y, o1], [T[1].x, T[1].y, o1], [T[2].x, T[2].y, o1], [T[2].x, T[2].y, o1], [0, 0, 1], col, k, m);
    if (faces.includes('k')) S.quad(key, [T[0].x, T[0].y, o0], [T[1].x, T[1].y, o0], [T[2].x, T[2].y, o0], [T[2].x, T[2].y, o0], [0, 0, -1], col, k * 0.9, m);
  }
  if (faces.includes('s')) for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L < 1e-3 || (p.y < 0.05 && q.y < 0.05)) continue;
    const nx = (q.y - p.y) / L, ny = -(q.x - p.x) / L, t = sideTile || tile, D = o1 - o0;
    const m = t ? [0, p.y / t[1], D / t[0], p.y / t[1], D / t[0], (p.y + L) / t[1], 0, (p.y + L) / t[1]] : undefined;
    S.quad(sideKey || key, [p.x, p.y, o1], [p.x, p.y, o0], [q.x, q.y, o0], [q.x, q.y, o1], [nx, ny, 0], side || col, k * (ny < -0.4 ? 0.62 : ny > 0.4 ? 1 : 0.92), m);
  }
}
export const PANE = (pane = 1.35, S = 4, rows = 2) => [pane * 8, (S * 6) / rows];
/** A white frame standing out round a front: its two uprights and its head (a hand proud of the walls it runs back along: flush with them it would shimmer, and 5 cm still did from 400 m down the road). */
export function portal(st, u0, u1, y0, y1, o0, o1, t, col = COL.white, key = 'flood') {
  const e = 0.12;
  st.S.box(key, u0 - e, u0 + t, y0, y1 - t, o0, o1, col, 'fklr');
  st.S.box(key, u1 - t, u1 + e, y0, y1 - t, o0, o1, col, 'fklr');
  st.S.box(key, u0 - e, u1 + e, y1 - t, y1, o0, o1, col, 'fklrtb');
}
/** A pier at one end of a front, [u0, u1] of it, from `back` behind its face to `out` before it; end: which end (-1 left, 1 right), where the side wall behind the face is its cheek already. */
export function pier(w, key, u0, u1, y0, y1, back, out, col, end, m = null) {
  w.wall(key, u0, u1, y0, y1, out, col, 0.94, 1, m || undefined);
  for (const [u, d] of [[u0, -1], [u1, 1]]) w.end(key, u, d, y0, y1, d === end ? 0 : back, out, col, 0.8, 0.94);
}

// ------------------------------------------------------------------ the street floor

/**
 * The street storey: glass `deep` back behind columns, the rooms in it lit, a floor of stone, a
 * soffit with its lights. rooms: names of the sheet's.
 */
export function lobby(w, u0, u1, y0, y1, { deep = 2.2, rooms = ['in_lobby'], every = 6, post = 0.7, postCol = COL.white, postKey = 'stone', soffit = COL.white, step = true, glow = 1 } = {}) {
  const { st } = w, A = st.A;
  w.bays(every, (u, c, k) => {
    const it = A[rooms[(k + st.seed) % rooms.length]];
    w.wall('gg', u - c / 2, u + c / 2, y0, y1, -deep, WHITE, 1, 1, { uv: it.uv });
  }, u0, u1);
  // (its ceiling a little under the wall over it, whose own underside is there)
  w.ledge('flood', u0, u1, y1 - 0.03, -deep, 0, soffit, glow, false);
  w.ledge('stone', u0, u1, y0, -deep, 0, COL.off, 0.94, true, 4.8);
  if (step) w.wall('stone', u0, u1, 0, y0, 0, COL.off, 0.7, 0.92, { tile: [4.8, 4.8] });
  // (its two ends closed)
  for (const [u, dir] of [[u0, 1], [u1, -1]]) w.end('flood', u, dir, y0, y1, -deep, 0, soffit, 0.6, 0.9);
  if (post) w.posts(postKey, every, post, 0, y1, -post, 0.02, postCol, { u0: u0 + post / 2 + 0.02, u1: u1 - post / 2 - 0.02 });
  if (!st.lite && !st.lod) w.each(2.4, (u) => {
    const p = w.at(u, -deep * 0.5);
    st.B('lamp').box(p.x, y1 - 0.06, p.z, 0.28, 0.05, 0.28, 0, C('#ffe8c0'));
  }, u0 + 1, u1 - 1);
}
/** No tree up through a porch from u0 to u1, y high, from o0 out to o1 (gurugramStreet.js trees: F.hit). */
export function keepOff(st, u0, u1, y, o0, o1) {
  const p = st.S.p((u0 + u1) / 2, y, (o0 + o1) / 2);
  st.ctx.world.clear?.markRect(p[0], p[2], u1 - u0 + 2.4, o1 - o0 + 2.4, st.S.ry, p[1] - 0.6, p[1] + 1);
}
/** A canopy over a door: a glass or sheet leaf on steel arms, hung from two rods. */
export function canopy(st, u0, u1, y, o0, o1, { col = COL.steel, leaf = 'flood', leafCol = COL.white, rods = true, lip = 0.28 } = {}) {
  const { S } = st;
  S.box(leaf, u0, u1, y, y + lip, o0, o1, leafCol, 'flrtb');
  keepOff(st, u0, u1, y, o0, o1);
  if (st.lite || st.lod) return;
  const n = Math.max(2, Math.round((u1 - u0) / 3.4));
  for (let k = 0; k <= n; k++) {
    const u = u0 + 0.2 + ((u1 - u0 - 0.4) * k) / n;
    S.box('plain', u - 0.05, u + 0.05, y - 0.14, y, o0, o1 - 0.1, col, 'flrb');
    if (rods) S.tube('plain', [[u, y + lip, o1 - 0.5], [u, y + lip + (o1 - o0) * 0.62, o0 + 0.05]], 0.035, col, 4);
  }
}
/** Letters standing off a wall at o, their middle at u, their foot at y, h high (w by their own length, or as given). */
export function name(st, key, u, y, o, h, { w = 0, k = 1 } = {}) {
  const it = st.A[key];
  if (!it) return;
  const W = w || (h * it.w) / it.h;
  st.S.cell(it, u - W / 2, u + W / 2, y, y + h, o, { key: 'ggCut', k });
}
/** Letters following a wall (a curved one too): their middle u along it, foot y, o out, h high. */
export function nameOn(w, key, u, y, o, h) {
  const it = w.st.A[key], a = (h * it.w) / it.h;
  w.wall('ggCut', u - a / 2, u + a / 2, y, y + h, o, WHITE, 1, 1, { uv: it.uv });
}
/** A sheet item flat on a wall or a board, its box behind it. */
export function sign(st, key, u0, u1, y0, y1, o, { t = 0.16, back = COL.dark, S = st.S, two = false } = {}) {
  const it = st.A[key];
  S.cell(it, u0, u1, y0, y1, o, { key: 'gg' });
  S.box('plain', u0 - 0.03, u1 + 0.03, y0 - 0.03, y1 + 0.03, o - t, o - 0.012, back, two ? 'lrtb' : 'klrtb');
  if (two) S.cell(it, u0, u1, y0, y1, o - t - 0.01, { key: 'gg', back: true });
}

// ------------------------------------------------------------------ roofs

/** A flat roof at y in its parapet, h high; the plant, stair head, tanks and masts on it. */
export function roof(w, y, { h = 1.1, col = COL.off, key = 'flood', t = 0.3, plant = 1, mast = 0, tanks = 0, dish = 0 } = {}) {
  const { st } = w, { rnd, S } = st;
  w.wall(key, 0, w.W, y, y + h, 0, col, 0.94, 1);
  if (st.lod < 2) {
    w.ledge(key, 0, w.W, y + h, -t, 0, col, 1);
    const inner = new Wrap(grow(w.ring, -t).reverse(), st.B);
    inner.wall(key, 0, inner.W, y, y + h, 0, col, 0.6, 0.8);
  }
  w.cap('flood', y, COL.roof, -0.05, 0.85);
  // where its middle is, in the plot's own frame
  let u = 0, o = 0;
  for (const [x, z] of w.ring) {
    u += ((x - S.x) * S.rx + (z - S.z) * S.rz) / w.ring.length;
    o += ((x - S.x) * S.nx + (z - S.z) * S.nz) / w.ring.length;
  }
  const flat = w.ring.flatMap((p) => p), on = (a, b, r) => [[0, 0], [r, r], [-r, r], [r, -r], [-r, -r]].every(([p, q]) => {
    const v = S.p(a + p, 0, b + q);
    return inRing(flat, v[0], v[2]);
  });
  if (plant && on(u, o, 3)) {
    S.box('flood', u - 3.4, u + 2.2, y, y + 3.1, o - 2.4, o + 2.4, col, 'fklrt', 0.92);
    S.box('flood', u - 3.7, u + 2.5, y + 3.1, y + 3.3, o - 2.7, o + 2.7, col, 'fklrtb');
    if (st.lod < 2) for (let k = 0; k < 5; k++) {
      const a = u + (rnd() - 0.5) * 22, b = o + (rnd() - 0.5) * 14;
      if (!on(a, b, 1.7) || (Math.abs(a - u) < 6 && Math.abs(b - o) < 4.6)) continue;
      S.box('plain', a - 1.2, a + 1.2, y, y + 1.5, b - 0.8, b + 0.8, C('#b9bdb8'), 'fklrt');
      if (!st.lite) S.turned('plain', a, b, [[0.5, y + 1.5], [0.5, y + 1.72], [0, y + 1.74]], 8, COL.dark);
    }
  }
  // (tanks: how many, or [on a phone, on a desktop]; the dice are thrown for all of them on both)
  const [few, all] = Array.isArray(tanks) ? tanks : [tanks, tanks];
  for (let k = 0; k < all; k++) {
    const a = u + (rnd() - 0.5) * 12, b = o + (rnd() - 0.5) * 8;
    if (!on(a, b, 1)) continue;
    const black = rnd() < 0.7;
    if (k < (st.lite ? few : all)) tank(st, a, y, b, black);
  }
  if (mast && on(u + 1, o, 0.6)) {
    S.tube('plain', [[u + 1, y, o], [u + 1, y + mast, o]], (v) => 0.16 - 0.1 * v, C('#d9dcdc'), st.lite ? 4 : 6);
    if (st.lod < 2) for (const [f, c] of [[0.3, '#c23a2a'], [0.62, '#c23a2a']]) S.tube('plain', [[u + 1, y + mast * f, o], [u + 1, y + mast * (f + 0.14), o]], 0.17, C(c), 6);
    S.box('lamp', u + 0.86, u + 1.14, y + mast, y + mast + 0.3, o - 0.14, o + 0.14, C('#ff3a2a'), 'fklrt');
  }
  void dish;
}
/** A black plastic water tank on its bricks (or a white one): every roof has some. */
export function tank(st, u, y, o, black = true) {
  const { S } = st, f = black ? C('#24262a') : C('#dfe3e4');
  S.box('wall', u - 0.62, u + 0.62, y, y + 0.55, o - 0.62, o + 0.62, COL.conc, 'fklr');
  const n = st.lite || st.lod ? 6 : 10;
  S.turned('plain', u, o, st.lite || st.lod ? [[0.6, y + 0.55], [0.6, y + 1.6], [0.2, y + 1.86], [0, y + 1.86]] : [[0.6, y + 0.55], [0.6, y + 0.86], [0.57, y + 0.9], [0.6, y + 0.94], [0.6, y + 1.24], [0.57, y + 1.28], [0.6, y + 1.32], [0.6, y + 1.58], [0.3, y + 1.8], [0.22, y + 1.9], [0, y + 1.9]], n, f);
}
/** A split AC's box on a wall: its grille painted, on two brackets. */
export function acBox(st, u, y, o, S = st.S) {
  const it = st.A.ac;
  S.cell(it, u - 0.42, u + 0.42, y, y + 0.6, o + 0.32, { key: 'gg' });
  S.box('plain', u - 0.42, u + 0.42, y, y + 0.6, o + 0.02, o + 0.316, C('#d2d1ca'), 'lrtb');
  if (!st.lite) for (const e of [-0.3, 0.3]) S.box('plain', u + e - 0.02, u + e + 0.02, y - 0.05, y, o, o + 0.34, COL.dark, 'flr');
}

const HUNG = ['ad_villa', 'ad_phone', 'ad_wed', 'ad_film', 'ad_chai'], PLASTERED = ['wp_cement', 'wp_sariya', 'wp_paint', 'wp_coach'], PIPE = ['#c4c2ba', '#8f8a80', '#6b4a3a', '#d8d5cc'].map(C);
/**
 * The bare side of a house in a row, wherever the next one doesn't hide it, from y0 up to its roof at
 * H: what gets hung on such a wall and cut into it. A bathroom's louvres floor over floor and the
 * pipes down beside them, the stair's barred windows under their slabs, split ACs, now and then an
 * advertisement painted on the plaster, the electricity meters by the corner.
 *
 * e: which side (1 the right as you face the front, -1 the left), u: where it stands, t0: how far
 * behind the front it begins, D: how deep it is; G, S0: the ground floor's height, the others'. It
 * throws dice of its own, so dressing a wall moves nothing else in the row; a phone throws the same.
 */
export function flank(st, e, u, y0, H, D, { G = 4, S0 = 3.1, t0 = 0, col = COL.off, ads = true } = {}) {
  if (st.lod > 1 || H - y0 < 2.4 || D < 3.4) return;
  const { A, lite } = st, T = st.S.sub(u, 0, -t0, (e * Math.PI) / 2), rnd = mulberry32((st.seed * 977 + Math.round(u * 16 + 9000) * 31 + (e > 0 ? 5 : 0)) >>> 0), pick = (a) => a[Math.floor(rnd() * a.length)], has = [];
  // (t: metres back from the front; whichever side it is, the wall's own right runs the other way on the left)
  const X = (t, w) => (e > 0 ? [t, t + w] : [-t - w, -t]);
  const free = (t, w, y, h) => t > 0.25 && t + w < D - 0.2 && y > y0 + 0.15 && y + h < H - 0.12 && !has.some(([a, b, c, d]) => t < b + 0.22 && t + w > a - 0.22 && y < d + 0.24 && y + h > c - 0.24);
  const hold = (t, w, y, h) => has.push([t, t + w, y, y + h]);
  const n = Math.max(1, Math.round((H - G) / S0)), floor = (k) => (k < 0 ? 0 : G + k * S0);
  const window = (key, t, w, y, h, hood) => {
    if (!free(t, w, y, h + 0.16)) return;
    const [a, b] = X(t, w);
    T.cell(A[key], a, b, y, y + h, 0.03, { key: 'gg' });
    if (hood) T.box('flood', a - 0.12, b + 0.12, y + h + 0.05, y + h + 0.13, 0, hood, col, lite ? 'fb' : 'flrtb');
    if (!lite) T.box('flood', a - 0.05, b + 0.05, y - 0.07, y, 0, 0.1, col, 'flrtb', 0.96);
    hold(t, w, y, h + 0.16);
  };
  if (rnd() < 0.8 && ads && y0 < 1.5 && D > 13.5 && H > 10) {
    // (the big ones: a printed sheet on a steel frame bolted to it)
    const w = Math.min(D - 5, 8.4), h = w / 2, t = 1 + rnd() * 0.8, y = H - h - 1.1 - rnd() * 0.8, [a, b] = X(t, w);
    sign(st, pick(HUNG), a, b, y, y + h, 0.3, { t: 0.26, S: T });
    hold(t, w, y, h);
  } else if (rnd() < 0.5 && ads && y0 < 1.5 && D > 6.4 && H > 6.4) {
    const it = A[pick(PLASTERED)], w = Math.min(D - 1.4, 4.6 + rnd() * 1.8), h = (w * it.h) / it.w, y = Math.max(2.4, Math.min(H - h - 0.9, 2.7 + rnd() * 1.6)), t = 0.6 + rnd() * Math.max(0, Math.min(1.4, D - w - 1.2)), [a, b] = X(t, w);
    T.cell(it, a, b, y, y + h, 0.025, { key: 'gg' });
    hold(t, w, y, h);
  }
  // the bathrooms, one over another, and their pipes: the stack up past the roof, a branch from each
  const wet = Math.min(D - 1.1, D * (0.62 + rnd() * 0.2)), pc = pick(PIPE), px = X(wet - 0.42, 0)[0], thin = X(wet - 0.62, 0)[0], low = Math.max(y0, 0.05);
  if (free(wet - 0.75, 0.5, Math.max(low, y0 + 0.2), 1)) {
    if (lite) T.box('plain', px - 0.05, px + 0.05, low, H + 0.6, 0.02, 0.13, pc, 'flr');
    else {
      T.tube('plain', [[px, low, 0.09], [px, H + 0.7, 0.09]], 0.055, pc, 6);
      T.tube('plain', [[thin, low, 0.06], [thin, H - 0.7, 0.06]], 0.028, PIPE[0], 5);
      for (let y = low + 1.2; y < H - 0.4; y += 2.4) T.box('plain', px - 0.075, px + 0.075, y, y + 0.05, 0, 0.16, COL.grey, 'flrtb');
    }
    has.push([wet - 0.75, wet - 0.3, y0, H]);
    for (let k = -1; k < n; k++) {
      const y = floor(k) + 1.95, [a, b] = X(wet, 0.56);
      if (!free(wet, 0.56, y, 0.7)) continue;
      T.cell(A.vent, a, b, y, y + 0.56, 0.03, { key: 'gg' });
      T.box('flood', a - 0.06, b + 0.06, y + 0.6, y + 0.66, 0, 0.24, col, lite ? 'fb' : 'flrtb');
      if (!lite) T.tube('plain', [[px, y - 1.5, 0.09], [X(wet + 0.3, 0)[0], y - 1.34, 0.09], [X(wet + 0.3, 0)[0], y - 1.3, 0]], 0.042, pc, 5);
      hold(wet, 0.56, y, 0.7);
    }
  }
  // the stair's windows, at its half landings; a room's, towards the front
  const stair = D * (0.3 + rnd() * 0.14), front = 0.9 + rnd() * 0.5, kind = pick(['w_grill', 'w_grill2', 'w_grill3', 'w_grill']);
  for (let k = 0; k < n; k++) {
    const some = rnd() < 0.72, key = pick(['w_alu', 'w_alu2', 'w_grill', 'w_grill3']);
    window(kind, stair, 0.95, floor(k) - 0.75, 1.05, 0.38);
    if (D > 7.5 && some) window(key, front, 1.35, floor(k) + 1, 1.2, 0.46);
  }
  // split ACs where there is wall left for them
  for (let k = 0; k < n; k++) for (let q = 0; q < 2; q++) {
    const go = rnd() < 0.5, t = 0.8 + rnd() * (D - 2.4), y = floor(k) + 1.75 + rnd() * 0.5;
    if (!go || !free(t, 0.9, y - 0.05, 0.7)) continue;
    acBox(st, X(t + 0.45, 0)[0], y, 0, T);
    if (!lite) T.box('plain', X(t + 0.9, 0)[0] - 0.012, X(t + 0.9, 0)[0] + 0.012, Math.max(y0, y - 1.7), y + 0.2, 0.01, 0.035, COL.white, 'flr');
    hold(t, 0.9, y - 0.05, 0.7);
  }
  if (rnd() < 0.5 && y0 < 0.3 && free(0.5, 1.2, 1.05, 1)) {
    const [a, b] = X(0.5, 1.2);
    T.box('plain', a - 0.04, b + 0.04, 1.02, 2.08, 0, 0.2, C('#7d776b'), 'lrtb');
    T.cell(A.meters, a, b, 1.05, 2.05, 0.205, { key: 'gg' });
  }
}
