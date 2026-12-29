import * as THREE from 'three';
import { mulberry32 } from './textures.js';
import { KIT, Face } from './bangkokFronts.js';
import { bar } from './bangkokKit.js';
import { outline, fillet, grow, Wrap, Stand } from './bangkokShapes.js';
import { PANES, SLAB } from './bangkokMats.js';
import { at } from './bangkok.js';
import { inRing } from './occupancy.js';

/**
 * The buildings Yaowarat has one of, each on its own outline from the map (OpenStreetMap), its
 * floors, bays, colours and what it is built of from the street itself (looked at, December
 * 2026); every name on them invented. In lap order, as the driver meets them, by what
 * bangkokPlan.js calls their stretch. (Gates, shrines and temples: bangkokTemples.js; signs:
 * bangkokSigns.js.)
 */
const C = (h) => new THREE.Color(h);
const WHITE = new THREE.Color(1, 1, 1);
const DECK = 0.22; // (the footpaths' top)
const { pick } = KIT;
const DARK = C('#2a2c2e'), IRON = C('#24292c'), GLASS = C('#9fb4bd'), CONC = KIT.CONC, STEEL = KIT.STEEL;

const MARKS = {};
/** Put them all up. (Before the rows: what they stand on is theirs.) */
export function buildMarks(ctx) {
  ctx.own ||= new Set();
  ctx.skipBuildings = (b, k) => ctx.own.has(k);
  const run = () => {
    const up = new Set();
    for (const lot of ctx.lots) {
      const fn = MARKS[lot.kind];
      // (one that is built on its own outline, not on the lot, goes up once, however many lanes cut its stretch)
      if (!fn || (fn.length < 2 && up.has(lot.kind))) continue;
      up.add(lot.kind);
      fn(ctx, lot);
    }
  };
  if (ctx.world.solids) ctx.world.solids.quiet(run);
  else run();
}
export const addMarks = (o) => Object.assign(MARKS, o);

// ------------------------------------------------------------------ what they are built with

/** The point s metres along the lap, d metres out on side sg (-1 left, 1 right). */
export const spot = (ctx, s, d, sg = 1) => {
  const p = at(ctx.track, s, d * sg, {});
  return [p.x, p.z];
};
/** The map's building standing at (s, d), marked as ours: its number. */
export function find(ctx, s, d, sg) {
  const [x, z] = spot(ctx, s, d, sg);
  const k = ctx.geo.buildings.findIndex((b) => inRing(b.pts, x, z));
  if (k >= 0) ctx.own.add(k);
  return k;
}
/** Every map building whose middle is within these corners ([s, d]): ours too. */
export function clear(ctx, pts, sg) {
  const P = pts.flatMap(([s, d]) => spot(ctx, s, d, sg));
  ctx.geo.buildings.forEach((b, k) => {
    let x = 0, z = 0;
    const n = b.pts.length / 2;
    for (let i = 0; i < n; i++) (x += b.pts[i * 2] / n), (z += b.pts[i * 2 + 1] / n);
    if (inRing(P, x, z)) ctx.own.add(k);
  });
}
/** A ring from lap corners [s, d], in face order (seen from outside, left to right). */
export function ringOf(ctx, pts, sg) {
  const P = pts.map(([s, d]) => spot(ctx, s, d, sg));
  let A = 0;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    A += p[0] * q[1] - q[0] * p[1];
  });
  return A > 0 ? P.reverse() : P;
}
/** The same ring, starting at the corner furthest from the lap (so no street front is cut by where it starts). */
function fromBack(ctx, P) {
  let k = 0, b = -1;
  P.forEach((p, i) => {
    const d = ctx.far(p[0], p[1]);
    if (d > b) [b, k] = [d, i];
  });
  return [...P.slice(k), ...P.slice(0, k)];
}

/** One building: its wall right round (w), its builders, colours and dice; the ground it stands on is taken. */
export function job(ctx, ring, { H = 12, seed = 1, wall = '#d8d2c4', trim = null, night = 0.3, kind = 'trade', solid = true, take = true } = {}) {
  const P = fromBack(ctx, ring);
  let cx = 0, cz = 0;
  for (const p of P) (cx += p[0] / P.length), (cz += p[1] / P.length);
  const keep = {};
  const B = (key) => (keep[key] ||= ctx.cb.get(cx, cz, key));
  const w = new Wrap(P, B), rnd = mulberry32(seed * 97 + 11);
  const W = C(wall);
  const st = { ctx, w, B, P, H, wall: W, trim: trim ? C(trim) : W.clone().lerp(WHITE, 0.35), rnd, night, kind, seed, lite: ctx.lite, cx, cz, W: w.W, A: ctx.bk.items, O: ctx.orn.items, frame: 'w', design: 'own', accent: pick(KIT.ACCENT, rnd), lot: { f: 0, reach: 1.3, s0: 0 } };
  if (take) {
    const flat = P.flatMap((p) => p);
    KIT.markPoly(ctx.world, flat, P.length);
  }
  if (solid) for (const e of w.E) {
    const x = (e.a[0] + e.b[0]) / 2, z = (e.a[1] + e.b[1]) / 2;
    if (ctx.far(x, z) > 40 + e.L / 2) continue;
    ctx.world.solids?.offer(x - e.nx * 0.3, z - e.nz * 0.3, e.L / 2, 0.3, Math.atan2(e.nx, e.nz), 0, H, false, 'concrete');
  }
  return st;
}
/** The stretch of its wall that faces the lap from s0 to s1 (d out, side sg): [u0, u1]. */
export function along(st, s0, s1, d0, sg, d1 = d0) {
  const a = st.w.near(...spot(st.ctx, s0, d0, sg)), b = st.w.near(...spot(st.ctx, s1, d1, sg));
  return a < b ? [a, b] : [b, a];
}
/** A straight piece of its wall as a Face of the shophouse kit, o out. */
export function faceOn(st, u0, u1, o = 0) {
  const a = st.w.at(u0 + 1e-3, o), b = st.w.at(u1 - 1e-3, o);
  return new Face([a.x, a.z], [b.x, b.z], st.B);
}
/** Its flat roof: the slab, a parapet with an inside, what stands up there. */
export function flatRoof(st, y, h = 0.95, { col = st.trim, t = 0.22, kit = 1, key = 'wall', ring = st.P } = {}) {
  const w = ring === st.P ? st.w : new Wrap(ring, st.B);
  w.wall(key, 0, w.W, y, y + h, 0, col, 0.94, 1);
  w.ledge(key, 0, w.W, y + h, -t, 0, col, 1);
  const inner = new Wrap(grow(ring, -t).reverse(), st.B);
  inner.wall(key, 0, inner.W, y, y + h, 0, st.wall, 0.66, 0.85);
  w.cap('wall', y, KIT.ROOF, -0.05, 0.85);
  if (kit) rooftop(st, y, ring, kit);
}
const CYL = new THREE.CylinderGeometry(1, 1, 1, 12, 1);
const M4 = new THREE.Matrix4(), V3 = new THREE.Vector3(), QT = new THREE.Quaternion(), SC = new THREE.Vector3();
export function drum(st, key, x, y, z, r, h, col) {
  M4.compose(V3.set(x, y + h / 2, z), QT.identity(), SC.set(r, h, r));
  st.B(key).addGeometry(CYL, M4, col);
}
/** The stair's and the lift's head, tanks, the cooling plant. */
function rooftop(st, y, ring, k = 1) {
  const { rnd, B } = st;
  let cx = 0, cz = 0;
  for (const p of ring) (cx += p[0] / ring.length), (cz += p[1] / ring.length);
  const flat = ring.flatMap((p) => p), ry = Math.atan2(st.w.E[0].nx, st.w.E[0].nz);
  if (!inRing(flat, cx, cz)) return;
  const c = Math.cos(ry), s = Math.sin(ry);
  const spotAt = (u, v) => [cx + u * c + v * s, cz - u * s + v * c];
  B('wall').box(cx, y + 1.5 * k, cz, 4.4, 3 * k, 3.6, ry, st.wall);
  B('wall').box(cx, y + 3 * k + 0.08, cz, 5, 0.16, 4.2, ry, st.trim);
  const put = [];
  for (let i = 0; i < 4; i++) {
    const [x, z] = spotAt((rnd() - 0.5) * 16, (rnd() < 0.5 ? -1 : 1) * (3.6 + rnd() * 4));
    // (all of it on this roof, and none of it in another)
    if (![[0, 0], [1.4, 1.4], [-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4]].every(([a, b]) => inRing(flat, x + a, z + b)) || put.some(([a, b]) => Math.hypot(a - x, b - z) < 3)) continue;
    put.push([x, z]);
    if (rnd() < 0.5) {
      drum(st, 'plain', x, y + 0.5, z, 0.75, 1.9, rnd() < 0.3 ? C('#2c6ca8') : C('#c4cacc'));
      B('wall').box(x, y + 0.25, z, 1.7, 0.5, 1.7, ry, CONC);
    } else {
      B('plain').box(x, y + 0.75, z, 2.2, 1.5, 1.6, ry, C('#b9bdb8'));
      drum(st, 'plain', x, y + 1.5, z, 0.55, 0.2, DARK);
    }
  }
}
/** Mouldings stepping out under an edge: n of them, `out` in all, `h` high, their top at y. */
export function cornice(w, u0, u1, y, out, h, col, { n = 3, key = 'wall', ends = '' } = {}) {
  for (let k = 0; k < n; k++) w.band(key, u0, u1, y - h * (1 - k / n), y - h * (1 - (k + 1) / n) + (k < n - 1 ? 0.01 : 0), 0, (out * (k + 1)) / n, col, 'fb' + (k === n - 1 ? 't' : '') + ends, 1 - 0.04 * (n - 1 - k));
}

/** Rooms lit or not, by the kit's window names: 'dark', 'warm', 'drawn'. */
const lamp = (st) => KIT.stateOf(st);
/**
 * A flat front with holes in it: windows ww by h, about `every` apart, n floors of S from y0, set
 * `deep` into it; item(st) gives each one's painted window. Its own wall round them.
 */
export function punched(st, u0, u1, y0, n, S, { every = 2.4, ww = 1.4, h = 1.5, sill = 0.9, deep = 0.28, item, col = st.wall, key = 'wall', hood = 0, frame = null, uvPart = null } = {}) {
  const { w, lite } = st;
  const d = lite ? 0 : deep;
  for (const [a, b] of w.runs) {
    const p = Math.max(a, u0), q = Math.min(b, u1);
    if (q - p < 0.4) continue;
    const m = Math.max(1, Math.round((q - p) / every)), c = (q - p) / m, top = y0 + n * S;
    const g = Math.min(ww, c - 0.3) / 2;
    if (q - p < 1.2) {
      w.wall(key, p, q, y0, top, 0, col, 0.88, 1);
      continue;
    }
    for (let i = 0; i <= m; i++) w.wall(key, i === 0 ? p : p + (i - 0.5) * c + g, i === m ? q : p + (i + 0.5) * c - g, y0, top, 0, col, 0.86, 1);
    for (let i = 0; i < m; i++) {
      const l = p + (i + 0.5) * c - g, r = l + 2 * g;
      for (let k = 0; k < n; k++) {
        const y = y0 + k * S + sill;
        w.wall(key, l, r, k ? y - S + h : y0, y, 0, col, 0.88, 0.98);
        const it = item(st, i, k);
        let uv = it.uv;
        if (uvPart) uv = [uv[0] + (uv[2] - uv[0]) * uvPart[0], uv[1], uv[0] + (uv[2] - uv[0]) * uvPart[1], uv[3]];
        w.wall('bk', l, r, y, y + h, -d, WHITE, 1, 0.84, { uv });
        if (d) {
          w.ledge(key, l, r, y, -d, 0, col, 0.95);
          w.ledge(key, l, r, y + h, -d, 0, col, 0.7, false);
          w.end(key, l, 1, y, y + h, -d, 0, col, 0.5, 0.82);
          w.end(key, r, -1, y, y + h, -d, 0, col, 0.5, 0.82);
        }
        if (frame) {
          for (const [e0, e1] of [[l - 0.1, l], [r, r + 0.1]]) w.wall('wall', e0, e1, y - 0.1, y + h + 0.1, 0.03, frame);
          w.band('wall', l - 0.16, r + 0.16, y - 0.12, y, 0, 0.1, frame, 'ftb');
        }
        if (hood) w.band('wall', l - 0.12, r + 0.12, y + h + 0.04, y + h + 0.13, 0, hood, st.trim, lite ? 'fb' : 'ftbe');
      }
      w.wall(key, l, r, y0 + (n - 1) * S + sill + h, top, 0, col, 0.9, 1);
    }
  }
}
/** Offices: a band of wall and a band of glass to a floor, the glass set back; fins: upright bars over it every so far. */
export function ribbons(st, u0, u1, y0, n, S, { sill = 1.05, head = 0.4, back = 0.22, col = st.trim, tint = GLASS, key = 'wall', fins = 0, fin = [0.08, 0.1], finCol = col, pane = 1.35 } = {}) {
  const { w } = st;
  const gh = S - sill - head;
  for (let k = 0; k <= n; k++) {
    const y = y0 + k * S;
    if (k === n) w.band(key, u0, u1, y - head, y, -back, 0, col, 'fb');
    else w.band(key, u0, u1, k ? y - head : y, y + sill, -back, 0, col, k ? 'ftb' : 'ft');
    if (k < n) w.wall('curtain', u0, u1, y + sill, y + sill + gh, -back, tint, 1, 0.8, { tile: [pane * 8, gh * 6], from: y + sill - (k % 6) * gh });
  }
  if (fins) w.posts(key, fins, fin[0], y0, y0 + n * S, -back, fin[1], finCol, { u0, u1, faces: 'flr' });
}
/** A wall of glass in its frame, floors of S. */
export function curtain(st, u0, u1, y0, y1, S, { o = 0, tint = GLASS, pane = 1.35, rows = 2 } = {}) {
  st.w.wall('curtain', u0, u1, y0, y1, o, tint, 1, 1, { tile: [pane * 8, (S * 6) / rows], from: y0 });
}
/**
 * A street storey behind its columns: a shop's glass `deep` back, its picture lit, the soffit over
 * it. shops: names of the kit's rooms.
 */
export function arcade(st, u0, u1, y0, y1, { deep = 2.4, shops = ['in_store'], every = 4, post = 0.5, postCol = st.trim, band = 0.9, bandCol = st.trim, floor = true, warm = 0.8 } = {}) {
  const { w, A, rnd } = st;
  const top = y1 - band;
  w.bays(every, (u, c, k) => {
    const a = u - c / 2, b = u + c / 2;
    const it = A[shops[k % shops.length]];
    w.wall('bk', a, b, y0, top - 0.02, -deep, WHITE, 1, 1, { uv: it.uv });
    if (!st.lite) {
      w.post('plain', a, 0.07, y0, top, -deep, -deep + 0.09, STEEL);
      w.band('plain', a, b, y0 + 2.3, y0 + 2.38, -deep, -deep + 0.08, STEEL, 'fb');
    }
  }, u0, u1);
  w.wall('wall', u0, u1, top, y1, 0, bandCol, 0.92, 1);
  w.ledge('wall', u0, u1, top, -deep, 0, C('#efe6d2'), warm, false);
  if (floor) w.ledge('paver', u0, u1, y0, -deep, 0, WHITE, 0.9);
  if (floor && y0 > DECK + 0.02) w.wall('stone', u0, u1, DECK - 0.06, y0, -0.02, C('#b9b2a4'), 0.7, 0.92);
  if (post) w.posts('wall', every * 2, post, 0, top, -post, 0, postCol, { u0: u0 + post / 2 + 0.01, u1: u1 - post / 2 - 0.01 });
  void rnd;
}
/** Asked of the signs' sheet, later (bangkokSigns.js): a board on this wall. */
export const wants = (ctx, o) => (ctx.boards ||= []).push(o);

// ------------------------------------------------------------------ the driver's left

/**
 * The department store across the end of Yaowarat, at the turn into Maha Chai: seven floors of
 * cream panels between pairs of orange columns that run on past the parapet, its boards on the
 * corner, a glazed street floor back behind the columns, painted steps.
 */
MARKS.mall = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 1130, 30, -1)), { H: 30, seed: 3, wall: '#e3d2ae', trim: '#c67f3c' });
  const { w, O } = st;
  const G = 6.2, H = 30, F = DECK + 0.64;
  const ORANGE = C('#c67f3c'), CREAM = C('#ead9b8');
  const [u0, u1] = along(st, 1099.5, 1161.5, 24, -1, 21);
  w.wall('wall', 0, u0, 0, H, 0, st.wall, 0.8, 0.98);
  w.wall('wall', u1, w.W, 0, H, 0, st.wall, 0.8, 0.98);
  w.wall('stone', u0, u1, G, H, 0, CREAM, 0.94, 1, { tile: SLAB, from: G });
  arcade(st, u0, u1, F, G, { deep: 3, shops: ['in_gift', 'in_store', 'in_gift', 'in_gold'], every: 4.2, post: 0, band: 1.35, bandCol: C('#8d2f6b') });
  // the pairs of columns, a slot of glass between the two
  w.bays(8.4, (u, c) => {
    for (const d of [-0.92, 0.92]) {
      w.post('wall', u + d, 1.02, 0, H + 2.4, -0.3, 0.72, ORANGE, 'flrt', 1);
      w.post('wall', u + d, 1.26, 0, F + 0.4, -0.3, 0.84, C('#8a5a34'), 'flrt', 1);
      w.post('wall', u + d, 1.2, H + 2.1, H + 2.5, -0.3, 0.84, C('#d99a55'), 'flrtb', 1);
    }
    w.wall('curtain', u - 0.41, u + 0.41, G + 1.2, H - 0.8, 0.03, GLASS, 1, 1, { tile: [PANES.w, PANES.h], from: G });
    // (ribs down the panels)
    if (!st.lite) for (let k = 1; k < 7; k++) {
      const q = u + 1.43 + ((c - 2.86) * k) / 7;
      if (q < u1 - 0.3) w.post('wall', q, 0.09, G + 0.2, H - 1.3, 0, 0.09, CREAM, 'flr', 0.9);
    }
  }, u0, u1);
  w.band('wall', u0, u1, H - 1.2, H, 0, 0.3, ORANGE, 'fb');
  // its boards, on the corner the traffic comes at
  const f = along(st, 1101, 1118, 15, -1);
  bill(st, f[0] + 1.6, f[0] + 12.6, 10.4, 15.6, O.mall_a);
  bill(st, f[0] + 1.6, f[0] + 12.6, 17.2, 20.2, O.mall_b);
  bill(st, u0 + 0.7, u0 + 7.4, 11.5, 20.5, O.bill_tea);
  wants(ctx, { id: 'mall', st, u0: f[0] + 14, u1: f[0] + 34, y0: 4.95, y1: 6.1, o: 0.74 }); // (before the columns, not through them)
  flatRoof(st, H, 1.0, { col: ORANGE });
  // the steps up to its doors, each a colour
  const e = along(st, 1112, 1146, 15, -1);
  ['#c8372d', '#e08a2a', '#e6c93c', '#3f9a55'].forEach((c, k) => {
    const y = DECK + 0.16 * k, o = 2.2 - k * 0.55;
    w.band('plain', e[0] - 1 + k * 0.25, e[1] + 1 - k * 0.25, y, y + 0.16, k === 3 ? 0 : -0.4, o, C(c), 'fte', 0.92);
  });
};
/** A printed board in its frame, on the wall. */
export function bill(st, u0, u1, y0, y1, it, o = 0.95) {
  const { w } = st;
  w.band('plain', u0 - 0.14, u1 + 0.14, y0 - 0.14, y1 + 0.14, o - 0.3, o, C('#3a4044'), 'ftbe');
  w.wall('orn', u0, u1, y0, y1, o + 0.02, WHITE, 1, 1, { uv: it.uv });
  if (st.lite) return;
  // its lamps on arms over the top edge, lattice behind
  const n = Math.max(2, Math.round((u1 - u0) / 2.6));
  for (let k = 0; k < n; k++) {
    const u = u0 + ((u1 - u0) * (k + 0.5)) / n, m = w.at(u, o);
    const L = new Face([m.x - m.rx * 0.21, m.z - m.rz * 0.21], [m.x + m.rx * 0.21, m.z + m.rz * 0.21], st.B), a = L.p(0.21, y1 + 0.1, -0.1), b = L.p(0.21, y1 + 0.38, 0.72);
    bar(st.ctx.cb, a[0], a[1], a[2], b[0], b[1], b[2], 0.05, 0.05, STEEL);
    L.box('plain', 0, 0.42, y1 + 0.3, y1 + 0.42, 0.62, 0.84, DARK, 'flrtb');
  }
  w.posts('plain', 2.6, 0.1, y0 + 0.2, y1 - 0.2, 0, o - 0.3, STEEL, { u0, u1, faces: 'lr' });
}

/** White blades over dark glass, their heads cut to a slope; the street floor brown and set back. */
MARKS.blades = (ctx) => {
  const st = job(ctx, ringOf(ctx, [[1229, 40], [1227, 12.1], [1271, 12.15], [1271, 36], [1259, 40]], -1), { H: 24, seed: 5, wall: '#e9e8e2', trim: '#f2f1ec' });
  const { w } = st;
  find(ctx, 1240, 20, -1);
  const [u0, u1] = along(st, 1227, 1271, 12.1, -1);
  const G = 5.2, BROWN = C('#6d4a33');
  const top = (u) => 22.6 + ((u - u0) / (u1 - u0)) * 3.4;
  w.wall('wall', 0, u0, 0, 22.6, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, 22.6, 0, st.wall, 0.75, 0.95);
  curtain(st, u0, u1, G, 22.6, 3.5, { tint: C('#7f8c92') });
  for (let k = 1; k < 5; k++) w.band('wall', u0, u1, G + k * 3.5 - 0.22, G + k * 3.5 + 0.2, 0, 0.1, C('#cfcfca'), 'ftb');
  const n = Math.round((u1 - u0) / (st.lite ? 1.9 : 1.25));
  for (let k = 0; k <= n; k++) {
    const u = u0 + ((u1 - u0) * k) / n;
    w.post('stucco', Math.min(u1 - 0.09, Math.max(u0 + 0.09, u)), 0.18, G - 0.2, top(u), 0, 0.62, st.trim, 'flrt');
  }
  w.band('stucco', u0, u1, G - 0.55, G - 0.15, -2.2, 0.72, st.trim, 'ftbe');
  // the street floor: brown panels and glass, back under it, planters before it
  arcade(st, u0, u1, DECK + 0.12, G - 0.4, { deep: 2.2, shops: ['in_store', 'in_med', 'in_eat1', 'in_gift'], every: 4.4, post: 0.6, postCol: BROWN, band: 0.5, bandCol: BROWN });
  w.bays(8.8, (u, c, k) => {
    if (k % 2) return;
    w.band('orn', u - 1.7, u + 1.7, DECK, DECK + 0.62, 0.35, 1.05, C('#b98d6d'), 'e');
    w.wall('orn', u - 1.7, u + 1.7, DECK, DECK + 0.62, 1.05, WHITE, 0.8, 1, { uv: st.O.slats.uv });
    w.ledge('hedge', u - 1.65, u + 1.65, DECK + 0.6, 0.35, 1.03, WHITE, 0.9, true, 1.6);
    KIT.pots(faceOn(st, u - 1.6, u + 1.6), st, 0.2, 3, DECK + 0.6, 0.72, true);
  }, u0, u1);
  flatRoof(st, 22.6, 0.5, { col: st.trim });
};

/** The old white house on the corner of Charoen Krung: five floors round a curve, a canopy to every one, green windows. */
MARKS.roundCorner = (ctx) => {
  const ring = fillet(ringOf(ctx, [[1271, 32], [1271, 12.15], [1294.4, 12.15], [1298.4, 14.6], [1297, 22], [1283, 19.9], [1281.5, 33]], -1), 0);
  const st = job(ctx, rounded(ctx, ring, [[1294.4, 12.15], [1298.4, 14.6]], -1, 5.2), { H: 19.6, seed: 8, wall: '#e8e4d8', trim: '#f6f4ec', kind: 'old' });
  const { w, A } = st;
  const [u0, u1] = along(st, 1271.2, 1297.2, 12.1, -1, 21.8);
  const G = 4.6, S = 3.75, GREEN = C('#3f6d58');
  w.wall('wall', 0, u0, 0, 19.6, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, 19.6, 0, st.wall, 0.75, 0.95);
  for (let k = 0; k < 4; k++) {
    const y = G + k * S;
    punched(st, u0, u1, y, 1, S, { every: 2.5, ww: 1.75, h: 2.05, sill: 0.8, deep: 0.22, item: () => A[lamp(st) === 'dark' ? 'case_g_dark' : 'case_g_warm'], frame: k % 2 ? null : st.trim });
    // the canopy that runs right round
    w.band('wall', u0, u1, y + 3.02, y + 3.16, 0, 0.95, st.trim, 'ftbe');
    w.band('wall', u0, u1, y - 0.1, y + 0.08, 0, 0.12, st.trim, 'ftb');
  }
  w.band('wall', u0, u1, G - 0.2, G + 0.12, 0, 1.3, st.trim, 'ftbe');
  // the street floor: pilasters, a dark door on the curve, shops along Maha Chai
  const c = w.near(...spot(ctx, 1298, 12.4, -1));
  const shop = [u0, c - 3.4];
  arcade(st, shop[0], shop[1], DECK + 0.1, G - 0.2, { deep: 0.9, shops: ['in_med', 'in_hard', 'in_dry'], every: 4, post: 0.5, band: 0.7, bandCol: st.wall });
  w.wall('wall', shop[1], u1, 0, G, 0, st.wall, 0.7, 0.95);
  w.wall('bk', c - 1.15, c + 1.15, DECK, 3.1, 0.04, C('#6a5a4c'), 0.9, 0.7, { uv: A.timber_brown.uv });
  for (const d of [-1.55, 1.55]) w.post('wall', c + d, 0.42, 0, G - 0.2, 0, 0.26, st.trim);
  // the gold medallion over the door, on every floor's curve a flower box
  for (let k = 0; k < 14; k++) {
    const a0 = (k / 14) * Math.PI * 2, a1 = ((k + 1) / 14) * Math.PI * 2;
    const p = w.at(c, 0.14), f = new Face([p.x - p.rx, p.z - p.rz], [p.x + p.rx, p.z + p.rz], st.B);
    f.q('gold', f.p(1, G + 13.9, 0), f.p(1 + Math.cos(a0) * 0.78, G + 13.9 + Math.sin(a0) * 0.78, 0), f.p(1 + Math.cos(a1) * 0.78, G + 13.9 + Math.sin(a1) * 0.78, 0), f.p(1, G + 13.9, 0.1), KIT.NOUV, [p.nx, 0, p.nz], C('#e6b13e'), 1.1, 0.8, 0.8, 1.1);
  }
  void GREEN;
  cornice(w, u0, u1, 19.7, 0.75, 0.6, st.trim, { ends: 'e' });
  flatRoof(st, 19.6, 0.9);
};
/** The ring with the corners nearest these lap points turned round radius R. */
export function rounded(ctx, P, pts, sg, R) {
  const r = {};
  for (const [s, d] of pts) {
    const [x, z] = spot(ctx, s, d, sg);
    let k = 0, b = Infinity;
    P.forEach((p, i) => {
      const q = Math.hypot(p[0] - x, p[1] - z);
      if (q < b) [b, k] = [q, i];
    });
    r[k] = R;
  }
  return fillet(P, r, ctx.lite ? 2 : 1);
}

/** Eight floors of tan concrete, a grid of deep square holes; its blank end wall to the bridge. */
MARKS.honey = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 1345, 20, -1)), { H: 29, seed: 12, wall: '#cdb58d', trim: '#dcc8a4', night: 0.22 });
  const { w, A } = st;
  const G = 5, S = 3.4;
  const [a, b] = along(st, 1326, 1372, 13.4, -1);
  const [c0] = along(st, 1320, 1326, 20, -1, 13.4);
  w.wall('wall', 0, c0, 0, 28.8, 0, st.wall, 0.75, 0.95);
  w.wall('wall', b, w.W, 0, 28.8, 0, st.wall, 0.78, 0.98);
  punched(st, c0, b, G, 7, S, { every: 2.55, ww: 1.62, h: 1.7, sill: 0.85, deep: 0.55, item: () => A['slide_' + lamp(st)], uvPart: [0.25, 0.75] });
  arcade(st, c0, b, DECK + 0.15, G, { deep: 2, shops: ['in_store', 'in_eat0', 'in_hard', 'in_med', 'in_store'], every: 5.1, post: 0.55, band: 1.1, bandCol: C('#b59a70') });
  w.band('wall', c0, b, G - 0.12, G + 0.1, 0, 0.8, st.trim, 'ftbe');
  flatRoof(st, 28.8, 1.1, { col: st.wall });
  void a;
};

/** A white grid seven floors high (gridOffice): slabs, blades and rounded recesses; dark glass below under a curved cream fascia. */
MARKS.gridOffice = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 1882, 20, -1)), { H: 26, seed: 21, wall: '#e9e8e2', trim: '#f4f3ee', night: 0.2 });
  const { w } = st;
  const G = 4.8, S = 3.5, [a, b] = along(st, 1871, 1894, 7.2, -1);
  w.wall('wall', 0, a, 0, 25.8, 0, st.wall, 0.75, 0.95);
  w.wall('wall', b, w.W, 0, 25.8, 0, st.wall, 0.78, 0.98);
  w.wall('curtain', a, b, G, 25.8, -0.55, C('#8b9aa0'), 1, 1, { tile: [PANES.w, S * 3], from: G });
  for (const [u, d] of [[a, 1], [b, -1]]) w.end('wall', u, d, G, 25.8, -0.55, 0, st.wall, 0.5, 0.9);
  for (let k = 0; k <= 6; k++) w.band('stucco', a, b, G + k * S - (k ? 0.16 : 0), G + k * S + (k === 6 ? 0 : 0.16), k === 6 ? 0 : -0.55, 0.28, st.trim, 'ftbe');
  w.ledge('stucco', a, b, G + 6 * S - 0.16, -0.55, 0, st.trim, 0.6, false);
  const n = Math.round((b - a) / 1.75);
  for (let i = 0; i <= n; i++) {
    const u = Math.min(b - 0.1, Math.max(a + 0.1, a + ((b - a) * i) / n));
    w.post('stucco', u, i % 2 ? 0.12 : 0.18, G, 25.8, -0.55, i % 2 ? 0.16 : 0.26, st.trim);
    // (the recesses' round heads: a haunch in each corner)
    if (!st.lite && i < n) for (let k = 0; k < 6; k++) {
      const y = G + (k + 1) * S - 0.16, c = (b - a) / n;
      const f = faceOn(st, u, u + c);
      for (const [x, d] of [[0.1, 1], [c - 0.1, -1]]) f.q('stucco', f.p(x, y - 0.5, 0.1), f.p(x + d * 0.14, y - 0.18, 0.1), f.p(x + d * 0.5, y, 0.1), f.p(x, y, 0.1), KIT.NOUV, [f.nx, 0, f.nz], st.trim, 0.92);
    }
  }
  // the glass street floor, the fascia curving out over it
  arcade(st, a, b, DECK + 0.1, 3.7, { deep: 0.8, shops: ['in_store', 'in_store', 'in_hard'], every: 3.9, post: 0, band: 0.3, bandCol: C('#2a2c2e') });
  const CREAM = C('#e6dcc0');
  for (let k = 0; k < 5; k++) {
    const t0 = (k / 5) * 1.35, t1 = ((k + 1) / 5) * 1.35;
    const o0 = Math.sin(t0) * 0.9, o1 = Math.sin(t1) * 0.9, y0 = 3.5 + (1 - Math.cos(t0)) * 1.1, y1 = 3.5 + (1 - Math.cos(t1)) * 1.1;
    const f = faceOn(st, a, b), l = Math.hypot(o1 - o0, y1 - y0);
    f.q('stucco', f.p(0, y0, o0), f.p(f.W, y0, o0), f.p(f.W, y1, o1), f.p(0, y1, o1), KIT.NOUV, [(f.nx * (y1 - y0)) / l, -(o1 - o0) / l, (f.nz * (y1 - y0)) / l], CREAM, 0.7 + k * 0.05, 0.7 + k * 0.05, 0.75 + k * 0.05, 0.75 + k * 0.05);
  }
  w.band('stucco', a - 0.02, b + 0.02, 4.3, G + 0.06, 0, 0.9, CREAM, 'fte');
  wants(ctx, { id: 'grid', st, u0: a + 4, u1: b - 4, y0: 4.32, y1: 4.8, o: 0.9 });
  flatRoof(st, 25.8, 0.9);
};

/** Yellow-beige bands and ribbon windows, eight floors; a blank grey side to the driver. */
MARKS.bandOffice = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 1918, 24, -1)), { H: 30, seed: 22, wall: '#a9a9a4', trim: '#dcc88e', night: 0.25 });
  const { w } = st;
  const G = 4.8, S = 3.55, [a, b] = along(st, 1902, 1937, 10.1, -1, 16);
  w.wall('wall', 0, a, 0, 29.6, 0, st.wall, 0.72, 0.95);
  w.wall('wall', b, w.W, 0, 29.6, 0, st.wall, 0.75, 0.95);
  ribbons(st, a, b, G, 7, S, { sill: 1.25, head: 0.35, back: 0.3, tint: C('#8f9a94'), fins: st.lite ? 0 : 3.9, fin: [0.16, 0.06], finCol: C('#cdb87c') });
  arcade(st, a, b, DECK + 0.12, G, { deep: 2.2, shops: ['in_store', 'in_eat2', 'in_store', 'in_gift'], every: 4.2, post: 0.6, postCol: C('#8a7c5e'), band: 1.1, bandCol: C('#8f6a44') });
  w.band('wall', a, b, G - 0.15, G + 0.05, 0, 1.1, st.trim, 'ftbe');
  flatRoof(st, 29.65, 1.2, { col: st.trim });
};

/**
 * The newspaper's old house on the corner of Worachak: three cream-yellow floors round a curve, the
 * clock in its pediment, a balcony under it, brown louvred shutters, tiled eaves far out over the walls.
 */
MARKS.sab = (ctx) => {
  const P = outline(ctx.geo, find(ctx, 1645, 12, -1));
  const st = job(ctx, rounded(ctx, P, [[1633, 7.4], [1631, 9.4]], -1, 4.6), { H: 13, seed: 31, wall: '#dcc68c', trim: '#ead9ab', night: 0.3, kind: 'old' });
  const { w, A } = st;
  const G = 4.5, S = 4.1, H = G + 2 * S, STONE = C('#cfb676'), MAROON = C('#7d1f1c');
  const [u0, u1] = along(st, 1630.4, 1656.5, 37, -1, 8.6);
  const c = w.near(...spot(ctx, 1631, 7.4, -1)); // (the middle of the curve)
  w.wall('wall', 0, u0, 0, H, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, H, 0, st.wall, 0.75, 0.95);
  const shutter = () => A[lamp(st) === 'dark' ? 'shutt_dark' : 'shutt_open'];
  for (let k = 0; k < 2; k++) {
    const y = G + k * S, o = { every: 3.3, ww: 1.9, h: 2.55, sill: 0.62, deep: 0.16, item: shutter, frame: STONE };
    punched(st, u0, c - 3.1, y, 1, S, o);
    punched(st, c + 3.1, u1, y, 1, S, o);
    // the curve: three tall pairs between its piers
    punched(st, c - 3.1, c + 3.1, y, 1, S, { ...o, every: 2.06, ww: 1.42, h: 2.9, sill: 0.35 });
    // a hood on brackets over each window of the lower floor
    w.bays(3.3, (u) => {
      if (Math.abs(u - c) < 3.4) return;
      w.band('wall', u - 1.25, u + 1.25, y + 3.3, y + 3.46, 0, 0.34, STONE, 'ftbe');
      if (!st.lite) for (const d of [-1.0, 1.0]) w.post('wall', u + d, 0.16, y + 3.02, y + 3.32, 0, 0.26, STONE, 'flrb');
    }, u0, u1);
    w.band('wall', u0, u1, y - 0.14, y + 0.16, 0, 0.22, STONE, 'ftb');
  }
  // piers up the curve and at the ends, their caps
  for (const u of [c - 3.05, c - 1.03, c + 1.03, c + 3.05, u0 + 0.35, u1 - 0.35]) {
    w.post('wall', u, 0.5, G, H - 0.5, 0, 0.16, st.trim);
    w.post('wall', u, 0.66, H - 0.75, H - 0.5, 0, 0.26, STONE, 'flrtb');
  }
  // the balcony on the curve
  const yb = G + S + 0.1;
  w.band('wall', c - 3.2, c + 3.2, yb - 0.22, yb, 0, 1.15, st.trim, 'ftbe');
  w.bays(1.6, (u, t) => w.wall('bkCut', u - t / 2, u + t / 2, yb, yb + 0.92, 1.06, WHITE, 1, 1, { uv: A.cut_balu.uv }), c - 3.1, c + 3.1);
  w.band('wall', c - 3.2, c + 3.2, yb + 0.9, yb + 1.02, 0.94, 1.18, st.trim, 'ftbe');
  if (!st.lite) for (const u of [c - 2.4, c, c + 2.4]) w.slope('wall', u - 0.16, u + 0.16, 0, yb - 1.0, 0.95, yb - 0.22, STONE, 0.6, 0.8);
  // the street floor: courses of stone, the shops behind their piers, the door on the curve
  arcade(st, u0, c - 2.2, DECK + 0.1, G - 0.14, { deep: 0.5, shops: ['in_store', 'in_eat1', 'in_store', 'in_med'], every: 3.3, post: 0, band: 0.8, bandCol: STONE });
  arcade(st, c + 2.2, u1, DECK + 0.1, G - 0.14, { deep: 0.5, shops: ['in_gift', 'in_store', 'in_eat0'], every: 3.3, post: 0, band: 0.8, bandCol: STONE });
  w.wall('wall', c - 2.2, c + 2.2, 0, G - 0.14, 0, st.wall, 0.7, 0.95);
  w.wall('bk', c - 1.0, c + 1.0, DECK, 3.2, 0.03, C('#8a7a5c'), 0.9, 0.8, { uv: A.timber_brown.uv });
  w.each(3.3, (u) => {
    for (let k = 0; k < (st.lite ? 1 : 6); k++) w.post('wall', Math.min(u1 - 0.36, Math.max(u0 + 0.36, u)), 0.72, st.lite ? 0 : 0.6 * k + 0.02, st.lite ? 3.6 : 0.6 * k + 0.56, 0, 0.14, STONE, 'flrt', k % 2 ? 1 : 0.94);
  }, u0, u1);
  w.band('wall', c - 4.6, c + 4.6, 3.55, 4.42, 0, 0.34, MAROON, 'ftbe');
  wants(ctx, { id: 'clock', st, u0: c - 4.3, u1: c + 4.3, y0: 3.62, y1: 4.35, o: 0.36 });
  // the eaves: brackets, a boarded soffit, tiles up to a ridge
  const E = 1.55, y1 = H - 0.25, WOOD = C('#6b4c30');
  for (const [a, b] of [[u0, c - 3.6], [c + 3.6, u1]]) {
    w.slope('wall', a, b, 0, H - 0.05, E, y1, WOOD, 0.45, 0.75);
    w.wall('wall', a, b, y1 - 0.02, y1 + 0.2, E, st.trim, 0.95, 1);
    w.slope('tiles', a, b, E + 0.08, y1 + 0.18, -4.4, H + 2.75, C('#f0c8b4'), 0.95, 1, { tile: [1.6, 1.6] });
    for (const [u, d] of [[a, -1], [b, 1]]) {
      const f = faceOn(st, u - 0.01, u + 0.01), n = [f.rx * d, 0, f.rz * d], g = [f.p(0, H - 0.1, 0), f.p(0, y1 + 0.18, E), f.p(0, H + 2.75, -4.4), f.p(0, H - 0.1, -4.4)];
      if (d > 0) f.q('wall', g[1], g[0], g[3], g[2], KIT.NOUV, n, st.trim, 0.85);
      else f.q('wall', g[0], g[1], g[2], g[3], KIT.NOUV, n, st.trim, 0.85);
    }
    if (!st.lite) w.each(0.95, (u) => w.post('wall', Math.min(b - 0.1, Math.max(a + 0.1, u)), 0.13, H - 0.52, H - 0.12, 0, E - 0.2, WOOD, 'flrb'), a, b);
  }
  w.cap('wall', H + 2.7, C('#9a6a50'), -4.35, 0.9);
  w.wall('wall', 0, u0, H, H + 2.7, -4.35, st.wall, 0.8, 0.9);
  w.wall('wall', u1, w.W, H, H + 2.7, -4.35, st.wall, 0.8, 0.9);
  // the pediment: shoulders curving up to the clock, a little roof on it, balls on the ends
  const p0 = c - 3.6, p1 = c + 3.6;
  w.wall('wall', p0, p1, H - 0.5, H + 0.3, 0.12, st.wall, 0.95, 1);
  cornice(w, p0, p1, H + 0.42, 0.6, 0.5, STONE, { ends: 'e' });
  const head = (t) => {
    const x = Math.abs(t - 0.5) * 7.2;
    return H + 0.4 + (x < 1.45 ? 3.3 : x > 3.3 ? 0.5 : 0.5 + 1.75 * Math.pow((3.3 - x) / 1.85, 2.1));
  };
  w.skyline('wall', p0, p1, H + 0.42, head, 0.16, st.wall, { n: st.lite ? 14 : 30, thick: 0.6, cap: STONE });
  w.wall('orn', c - 0.98, c + 0.98, H + 1.25, H + 3.21, 0.18, WHITE, 1, 1, { uv: st.O.clock.uv });
  for (const d of [-1.3, 1.3]) w.post('wall', c + d, 0.3, H + 0.4, H + 3.7, 0.1, 0.42, st.trim, 'flrt');
  w.band('wall', c - 1.95, c + 1.95, H + 3.66, H + 3.9, -0.6, 0.78, STONE, 'ftbe');
  w.slope('tiles', c - 2.05, c + 2.05, 0.86, H + 3.86, -0.2, H + 4.35, C('#f0c8b4'), 1, 1, { tile: [1.6, 1.6] });
  w.wall('wall', c - 0.42, c + 0.42, H + 4.1, H + 4.8, 0.1, st.trim);
  w.band('wall', c - 0.42, c + 0.42, H + 4.1, H + 4.8, -0.3, 0.1, st.trim, 'te');
  for (const u of [p0 + 0.35, p1 - 0.35]) {
    const q = w.at(u, -0.1);
    new Stand(q.x, q.z, q.nx, q.nz, 0, st.B).turned('wall', 0, 0, [[0.26, H + 0.9], [0.2, H + 1.05], [0.12, H + 1.12], [0.3, H + 1.42], [0.26, H + 1.66], [0.06, H + 1.86], [0, H + 1.95]], st.lite ? 6 : 10, st.trim);
  }
};

/** The white corner house by Soi Mangkon: tall teal windows under round heads, medallions, balustrades, a shaped attic. */
MARKS.whiteCorner = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 2080, 20, -1)), { H: 22, seed: 33, wall: '#eeebe0', trim: '#faf8f1', night: 0.34, kind: 'old' });
  const { w, A, O } = st;
  const G = 4.6, S = 3.95, H = G + 4 * S;
  const [u0, u1] = along(st, 2068.5, 2087, 27, -1, 9.8);
  const [c0, c1] = along(st, 2071, 2075, 14.3, -1, 10.5);
  w.wall('wall', 0, u0, 0, H, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, H, 0, st.wall, 0.75, 0.95);
  const win = () => O[lamp(st) === 'dark' ? 'teal_win' : 'teal_win_lit'];
  for (let k = 0; k < 4; k++) {
    const y = G + k * S;
    w.wall('wall', u0, u1, y, y + S, 0, st.wall, 0.92, 1);
    w.bays(2.35, (u, c, i, n) => {
      w.wall('orn', u - 0.82, u + 0.82, y + 0.42, y + 3.34, 0.05, WHITE, 1, 1, { uv: win().uv });
      w.band('wall', u - 0.95, u + 0.95, y + 0.3, y + 0.42, 0, 0.22, st.trim, 'ftbe');
      if (k === 0) w.band('wall', u - 0.95, u + 0.95, y + 3.38, y + 3.5, 0, 0.3, st.trim, 'ftbe');
      // piers between, an oval on each second floor's
      for (const d of i === n - 1 ? [-1, 1] : [-1]) w.post('wall', u + (d * c) / 2 - d * 0.24, 0.42, y, y + S, 0, 0.18, st.trim);
      if (k === 2) w.wall('orn', u - 0.4, u + 0.4, y + S - 0.42, y + S + 0.38, 0.2, WHITE, 1, 1, { uv: O.medallion.uv });
    }, u0, u1);
    w.band('wall', u0, u1, y - 0.18, y + 0.12, 0, k === 1 ? 0.95 : 0.34, st.trim, 'ftb');
    if (k === 1) {
      w.bays(1.9, (u, t) => w.wall('bkCut', u - t / 2, u + t / 2, y + 0.12, y + 1.0, 0.86, WHITE, 1, 1, { uv: A.cut_balu.uv }), u0, u1);
      w.band('wall', u0, u1, y + 0.98, y + 1.1, 0.74, 0.98, st.trim, 'ftb');
    }
  }
  arcade(st, u0, u1, DECK + 0.1, G - 0.18, { deep: 0.6, shops: ['in_gold', 'in_med', 'in_gold', 'in_eat0'], every: 4.2, post: 0.6, band: 1.0, bandCol: C('#8e1015') });
  wants(ctx, { id: 'white', st, u0: c0 + 0.4, u1: c1 - 0.4, y0: 3.55, y1: 4.35, o: 0.04 });
  cornice(w, u0, u1, H + 0.3, 0.95, 0.9, st.trim, { n: 4 });
  // the attic: a balustrade between plinths, a shaped piece over the corner
  w.bays(1.9, (u, t) => w.wall('bkCut', u - t / 2, u + t / 2, H + 0.3, H + 1.25, -0.1, WHITE, 1, 1, { uv: A.cut_balu.uv }), u0, u1);
  w.band('wall', u0, u1, H + 1.22, H + 1.38, -0.24, 0.06, st.trim, 'ftb');
  w.each(4.7, (u) => w.post('wall', Math.min(u1 - 0.3, Math.max(u0 + 0.3, u)), 0.55, H + 0.3, H + 1.6, -0.3, 0.12, st.trim, 'flrt'), u0, u1);
  w.skyline('wall', c0 + 0.2, c1 - 0.2, H + 0.3, (t) => H + 1.5 + 1.9 * Math.pow(Math.sin(Math.PI * t), 0.7), 0.1, st.wall, { n: 18, thick: 0.4, cap: st.trim });
  w.wall('orn', (c0 + c1) / 2 - 0.85, (c0 + c1) / 2 + 0.85, H + 0.95, H + 2.65, 0.13, WHITE, 1, 1, { uv: O.medallion.uv });
  w.cap('wall', H + 0.3, KIT.ROOF, -0.05, 0.85);
};

/** The corner that carries two of the biggest boards on Charoen Krung. */
MARKS.billCorner = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 2297, 20, -1)), { H: 16, seed: 35, wall: '#dccfae', trim: '#e9e0c8' });
  const { w, O } = st;
  const G = 4.4, H = 15, [u0, u1] = along(st, 2286, 2304.8, 30, -1, 8);
  const [c0, c1] = along(st, 2291, 2294, 11.2, -1, 8.1);
  w.wall('wall', 0, u0, 0, H, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, H, 0, st.wall, 0.75, 0.95);
  punched(st, u0, u1, G, 3, 3.5, { every: 3.2, ww: 2.1, h: 1.6, sill: 0.95, deep: 0.18, item: () => KIT.windowCell(st, 'case_w', lamp(st)), hood: 0.45 });
  arcade(st, u0, u1, DECK + 0.1, G, { deep: 1.6, shops: ['in_eat1', 'in_store', 'in_gift'], every: 4, post: 0.45, band: 0.9 });
  bill(st, c1 + 1.2, u1 - 1.2, 5.6, 16.4, O.bill_cola, 1.2);
  bill(st, u0 + 1.4, Math.min(c0 - 0.4, u0 + 9.6), 5.6, 16.2, O.bill_tea, 1.1);
  flatRoof(st, H, 0.9);
};

/** The hotel back off the road: a grey tower with a white end over three floors of brown slats in a wave; its court, a yellow kiosk. */
MARKS.hotelCourt = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 2380, 45, -1)), { H: 12, seed: 37, wall: '#8d9194', trim: '#d9dad6', night: 0.3 });
  const { w } = st;
  const G = 4.4, H = 12;
  const [u0, u1] = along(st, 2338, 2413, 43, -1, 43.5);
  w.wall('wall', 0, u0, 0, H, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, H, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u0, u1, G, H, 0, C('#4a3a30'), 0.9, 1);
  const wave = (u) => 0.32 + 0.3 * Math.sin(u / 2.6);
  for (let u = u0 + 0.2; u < u1; u += st.lite ? 1.1 : 0.55) w.post('wall', u, 0.16, G - 0.1, H + 0.4 + 0.35 * Math.sin(u / 4.1), 0, wave(u), C(Math.round(u * 3) % 3 ? '#8a5c3c' : '#a06e48'), 'flrt', 0.95);
  arcade(st, u0, u1, DECK + 0.05, G, { deep: 2.6, shops: ['in_eat1', 'in_store', 'in_eat2'], every: 4.4, post: 0.5, postCol: C('#5a4636'), band: 0.8, bandCol: C('#5a4636') });
  flatRoof(st, H, 0.5, { kit: 0 });
  // ---- the tower over it
  const t = job(ctx, ringOf(ctx, [[2341, 43.5], [2354.5, 21], [2408, 48.5], [2394.5, 71]], -1), { H: 41, seed: 38, wall: '#9a9ea0', trim: '#e9e9e5', solid: false, night: 0.32 });
  const T = 41, [a, b] = along(t, 2354.5, 2408, 21, -1, 48.5);
  for (const [r0, r1] of t.w.runs) {
    if (r1 - r0 < 32) {
      // (the ends: white, blind)
      t.w.wall('stucco', r0, r1, H, T, 0, t.trim, 0.9, 1);
      continue;
    }
    t.w.wall('wall', r0, r1, H, H + 1, 0, t.wall);
    ribbons(t, r0, r1, H + 1, 8, 3.5, { sill: 1.0, head: 0.45, back: 0.35, col: t.wall, tint: C('#7f98ab'), fins: 3.6, fin: [0.3, 0.04], finCol: C('#b4b8b8') });
  }
  flatRoof(t, T, 1.2);
  void [a, b];
  kiosk(ctx, 2377, 13.6, -1);
};
/** A yellow shipping container with a counter cut in its side: ribbed steel, a room in it, its hatch propped open over whoever orders. */
function kiosk(ctx, s, d, sg) {
  const p = at(ctx.track, s, d * sg, {});
  const B = (key) => ctx.cb.get(p.x, p.z, key), Y = C('#e8b520'), IN = C('#e9e3d2');
  const S = new Stand(p.x, p.z, -p.rx * sg, -p.rz * sg, DECK, B), P = (...a) => S.box('plain', ...a);
  const Z = 1.2, T = 1.0, H = 2.2; // (its half depth; the opening's sill and head)
  P(-3, 3, 0.08, T, -Z, Z, Y, 'fklr', 0.96);
  P(-3, 3, H, 2.6, -Z, Z, Y, 'fklrt');
  for (const [a, b] of [[-3, -2.3], [2.3, 3]]) P(a, b, T, H, -Z, Z, Y, a < 0 ? 'fkl' : 'fkr');
  P(-2.3, 2.3, T, H, -Z, -Z + 0.02, Y, 'k');
  // (its corner castings, its feet, its ribs)
  for (const x of [-3, 2.84]) for (const z of [-Z, Z - 0.16]) for (const y of [0, 2.46]) P(x - 0.01, x + 0.17, y, y + 0.15, z - 0.01, z + 0.17, C('#8d6d14'), 'fklrtb');
  if (!ctx.lite) {
    for (let u = -2.74; u < 2.72; u += 0.2) {
      for (const [y0, y1] of Math.abs(u + 0.05) > 2.36 ? [[0.14, 2.5]] : [[0.14, T - 0.06], [H + 0.08, 2.5]]) P(u, u + 0.1, y0, y1, Z, Z + 0.03, Y, 'flrtb', 1.04);
      P(u, u + 0.1, 0.14, 2.5, -Z - 0.03, -Z, Y, 'klrtb', 0.92);
    }
    for (const m of [-1, 1]) for (let z = -Z + 0.2; z < Z - 0.24; z += 0.2) P(m < 0 ? -3.03 : 3, m < 0 ? -3 : 3.03, 0.14, 2.5, z, z + 0.1, Y, m < 0 ? 'fkltb' : 'fkrtb', 0.98);
  }
  // the room: its back and sides, ceiling and light, a bench with an urn and a stove, shelves of jars, the menu
  S.quad('plain', [-2.3, 0, -Z + 0.06], [2.3, 0, -Z + 0.06], [2.3, H, -Z + 0.06], [-2.3, H, -Z + 0.06], [0, 0, 1], IN, 1);
  for (const m of [-1, 1]) S.quad('plain', [m * 2.3, T, -Z], [m * 2.3, T, Z], [m * 2.3, H, Z], [m * 2.3, H, -Z], [-m, 0, 0], IN, 0.9);
  S.quad('plain', [-2.3, H, -Z], [2.3, H, -Z], [2.3, H, Z], [-2.3, H, Z], [0, -1, 0], IN, 0.95);
  P(-2.3, 2.3, 0, 0.96, -Z + 0.06, -Z + 0.6, C('#4a4640'), 'ft');
  S.box('lamp', -1.7, 1.7, H - 0.05, H - 0.02, 0, 0.05, C('#ffe2b0'), 'fkb');
  S.turned('metal', -1.5, -0.85, [[0.17, 0.96], [0.17, 1.4], [0.12, 1.46], [0.03, 1.5], [0, 1.52]], ctx.lite ? 8 : 12, STEEL);
  P(-0.95, 0.05, 0.96, 1.14, -1.08, -0.66, DARK, 'flrt');
  for (const x of [-0.7, -0.2]) S.turned('metal', x, -0.87, [[0.14, 1.14], [0.15, 1.32], [0.13, 1.32], [0.12, 1.2], [0, 1.2]], ctx.lite ? 7 : 11, C('#9aa2a5'));
  for (const y of [1.5, 1.82]) {
    P(0.4, 2.1, y, y + 0.03, -Z + 0.06, -Z + 0.3, C('#8a6238'), 'flrtb');
    const n = ctx.lite ? 5 : 11;
    for (let k = 0; k < n; k++) {
      const x = 0.5 + (k * 1.5) / (n - 1), c = C(['#8a1c10', '#e8d9b0', '#d9a21e', '#3f6a3a', '#6b3a1c'][(k * 3 + (y > 1.6 ? 1 : 0)) % 5]);
      S.box('plain', x - 0.045, x + 0.045, y + 0.03, y + 0.15 + (k % 3) * 0.02, -Z + 0.12, -Z + 0.22, c, 'flrt');
    }
  }
  S.quad('bk', [-2.1, 1.58, -Z + 0.08], [0.1, 1.58, -Z + 0.08], [0.1, 2.1, -Z + 0.08], [-2.1, 2.1, -Z + 0.08], [0, 0, 1], WHITE, 1, KIT.cellUv(ctx.bk.items.in_eat0));
  // the counter's board, the hatch and its struts
  P(-2.36, 2.36, T - 0.04, T, Z - 0.5, Z + 0.34, C('#8a6238'), 'fklrtb');
  S.quad('plain', [-2.3, 2.42, 2.3], [2.3, 2.42, 2.3], [2.3, H + 0.02, Z + 0.02], [-2.3, H + 0.02, Z + 0.02], [0, 0.98, -0.2], Y, 1);
  S.quad('plain', [-2.3, 2.39, 2.3], [2.3, 2.39, 2.3], [2.3, H - 0.01, Z + 0.02], [-2.3, H - 0.01, Z + 0.02], [0, -0.98, 0.2], Y, 0.7);
  P(-2.3, 2.3, 2.38, 2.43, 2.29, 2.31, Y, 'fklrtb');
  for (const x of [-2.2, 2.2]) S.tube('plain', [[x, 1.5, Z + 0.02], [x, 2.38, 2.1]], 0.018, STEEL, 4);
  KIT.markPoly(ctx.world, [[-3.2, -1.4], [3.2, -1.4], [3.2, 2], [-3.2, 2]].flatMap(([u, o]) => { const q = S.p(u, 0, o); return [q[0], q[2]]; }), 4);
}

/** The bank in the round at the five-way junction: five white floors, a band and a ring of fins to each. */
MARKS.rotunda = (ctx) => {
  const P = outline(ctx.geo, find(ctx, 2612, 24, -1));
  const R = rounded(ctx, P, [[2607, 8.1], [2603, 10], [2599, 13.4], [2596, 18.7], [2595, 24], [2595, 28.3], [2597, 32.7], [2603, 38.3]], -1, 14);
  const st = job(ctx, R, { H: 21, seed: 41, wall: '#e6e5df', trim: '#f3f2ec', night: 0.28 });
  const { w } = st;
  const G = 5, S = 3.7, H = G + 4 * S, BLUE = C('#1d4f9c');
  const [u0, u1] = along(st, 2616, 2628.6, 47.5, -1, 8.2);
  w.wall('wall', 0, u0, 0, H, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, H, 0, st.wall, 0.75, 0.95);
  for (let k = 0; k < 4; k++) {
    const y = G + k * S;
    w.wall('curtain', u0, u1, y + 0.6, y + S - 0.35, -0.3, C('#93a4ad'), 1, 0.85, { tile: [PANES.w, (S - 0.95) * 6], from: y + 0.6 });
    w.band('stucco', u0, u1, y - 0.35, y + 0.6, -0.3, 0.55, st.trim, 'ftb');
    w.each(st.lite ? 2.8 : 1.4, (u) => w.post('stucco', u, 0.16, y + 0.6, y + S - 0.35, -0.3, 0.42, st.trim, 'flr'), u0, u1);
  }
  w.band('stucco', u0, u1, H - 0.35, H + 1.0, -0.3, 0.7, st.trim, 'ftb');
  arcade(st, u0, u1, DECK + 0.12, G - 0.35, { deep: 2.0, shops: ['in_store', 'in_med', 'in_store'], every: 4, post: 0.55, band: 1.15, bandCol: BLUE });
  wants(ctx, { id: 'bank', st, u0: w.near(...spot(ctx, 2601, 11, -1)) - 5, u1: w.near(...spot(ctx, 2601, 11, -1)) + 5, y0: 3.6, y1: 4.5, o: 0.04 });
  w.cap('wall', H, KIT.ROOF, -0.05, 0.85);
  rooftop(st, H, st.P);
};

/** A frame of tan tile seven floors high round a dark-blue grid of glass. */
MARKS.tanTower = (ctx, lot) => {
  const d = lot.f;
  const st = job(ctx, ringOf(ctx, [[2880, d], [2892, d], [2892, d + 16], [2880, d + 16]], -1), { H: 26, seed: 43, wall: '#b08f6c', trim: '#c9a983' });
  const { w } = st;
  clear(ctx, [[2878, d - 1], [2893, d - 1], [2893, d + 18], [2878, d + 18]], -1);
  const [u0, u1] = along(st, 2880, 2892, d, -1), G = 4.6, H = 25.4;
  for (const [a, b] of [[0, u0], [u1, w.W]]) if (b - a > 0.02) w.wall('stone', a, b, 0, H, 0, st.wall, 0.8, 0.98, { tile: SLAB });
  w.wall('curtain', u0 + 1.1, u1 - 1.1, G, H - 1.4, -0.3, C('#4a6a94'), 1, 1, { tile: [PANES.w, 3.45 * 3], from: G });
  for (const [a, b] of [[u0, u0 + 1.1], [u1 - 1.1, u1]]) w.wall('stone', a, b, 0, H, 0, st.trim, 0.85, 1, { tile: SLAB });
  w.end('stone', u0 + 1.1, 1, 0, H - 1.4, -0.3, 0, st.trim, 0.6, 0.9);
  w.end('stone', u1 - 1.1, -1, 0, H - 1.4, -0.3, 0, st.trim, 0.6, 0.9);
  w.band('stone', u0 + 1.1, u1 - 1.1, H - 1.4, H, -0.3, 0, st.trim, 'fb');
  for (let k = 1; k < 6; k++) w.band('plain', u0 + 1.1, u1 - 1.1, G + k * 3.45 - 0.1, G + k * 3.45 + 0.1, -0.3, -0.12, C('#6d7c8c'), 'ftb');
  arcade(st, u0 + 1.1, u1 - 1.1, DECK + 0.1, G, { deep: 1.4, shops: ['in_store', 'in_med', 'in_store'], every: 3.3, post: 0, band: 0.9, bandCol: st.trim });
  flatRoof(st, H, 0.8, { col: st.trim });
};

/**
 * The hospital at the circle: eight floors of white stone, eight bays of teal glass between its
 * piers, two of them edged in red, a low gable along the top; its canopy, planter and hedges.
 */
MARKS.hospital = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 3050, 30, -1)), { H: 32, seed: 47, wall: '#e9e8e4', trim: '#f4f3ef', night: 0.4 });
  const { w } = st;
  const G = 5, S = 3.6, n = 6, TOP = G + n * S, TEAL = C('#8fd8cc'), RED = C('#c02a2c');
  const [f0, f1] = along(st, 3034, 3073, 7.5, -1, 11.5);
  const [e0] = along(st, 3027, 3031, 10.9, -1, 7.7);
  const [s0] = along(st, 2980, 3027, 56, -1, 11);
  const ridge = (u) => {
    const t = (u - e0) / (f1 - e0);
    return 29.4 + 3.4 * (1 - Math.abs(t - 0.62) / (t < 0.62 ? 0.62 : 0.38));
  };
  w.wall('stone', 0, s0, 0, 29.4, 0, st.wall, 0.8, 0.98, { tile: SLAB });
  w.wall('stone', f1, w.W, 0, 29.4, 0, st.wall, 0.8, 0.98, { tile: SLAB });
  const bay = (u0, u1, every) => {
    w.wall('stone', u0, u1, TOP, 29.4, 0, st.wall, 0.96, 1, { tile: SLAB, from: TOP });
    w.wall('curtain', u0, u1, G - 0.6, TOP, -0.42, TEAL, 1, 1, { tile: [PANES.w * 0.72, S * 2], from: G });
    w.ledge('stone', u0, u1, TOP, -0.42, 0, st.wall, 0.6, false);
    for (let k = 0; k < n; k++) w.band('plain', u0, u1, G + k * S - 0.5, G + k * S - 0.05, -0.42, -0.26, C('#bfe8e0'), 'ftb');
    w.each(every, (u) => w.post('stone', Math.min(u1 - 0.65, Math.max(u0 + 0.65, u)), 1.3, 0, TOP, -0.42, 0.2, st.trim, 'flrt'), u0, u1);
    w.bays(every, (u) => {
      if (!st.lite) for (const d of [-0.9, 0, 0.9]) w.post('plain', u + d, 0.07, G - 0.6, TOP, -0.42, -0.3, C('#dff0ec'), 'flr');
      // the top floor's row of small windows
      for (const d of [-0.95, 0, 0.95]) w.wall('bk', u + d - 0.4, u + d + 0.4, TOP + 1.5, TOP + 2.6, 0.02, WHITE, 1, 1, { uv: st.A.slide_dark.uv });
    }, u0, u1);
    arcade(st, u0, u1, DECK + 0.1, G - 0.6, { deep: 2.2, shops: ['in_med', 'in_store'], every, post: 0, band: 0.6, bandCol: C('#7a5a44') });
  };
  bay(f0, f1, 4.9);
  bay(s0, e0, 5.4);
  w.wall('stone', e0, f0, 0, 29.4, 0, st.trim, 0.85, 1, { tile: SLAB });
  // the red strips each side of the middle
  for (const t of [0.52, 0.76]) w.post('plain', f0 + (f1 - f0) * t, 0.5, 0.4, TOP, 0.2, 0.42, RED);
  w.skyline('stone', e0, f1, 29.4, (t) => ridge(e0 + (f1 - e0) * t), 0, st.trim, { n: 18, thick: 0.5, cap: st.trim, lip: 0.14 });
  w.cap('wall', 29.4, KIT.ROOF, -0.05, 0.85);
  w.band('stone', s0, e0, 29.4, 30.4, -0.3, 0, st.trim, 'fte');
  rooftop(st, 29.4, st.P);
  // over its door: a canopy of red steel; a stone planter along the footpath, round bushes in it
  const m = f0 + (f1 - f0) * 0.64;
  w.band('plain', m - 5, m + 5, 4.0, 4.24, 0, 2.6, RED, 'ftbe');
  for (const d of [-4.8, 4.8]) w.post('plain', m + d, 0.16, 0.2, 4.0, 2.35, 2.5, RED);
};

/**
 * The long block before the last building site: a blank end wall of tan brick between white edges,
 * white bands in a curve, balconies set back between, a podium of brown tile.
 */
MARKS.empire = (ctx) => {
  const P = outline(ctx.geo, find(ctx, 3212, 22, -1));
  const st = job(ctx, rounded(ctx, P, [[3243, 16.2]], -1, 7), { H: 36, seed: 53, wall: '#d9d6cc', trim: '#f1efe8', night: 0.34 });
  const { w, O } = st;
  const G = 5, POD = 8.6, S = 3.35, n = 8, H = POD + n * S, BROWN = C('#8c6248');
  const [u0, u1] = along(st, 3181, 3243, 14.2, -1, 16.6);
  const [e0] = along(st, 3180, 3181, 29, -1, 14.2);
  w.wall('wall', 0, e0, 0, H, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, H, 0, st.wall, 0.75, 0.95);
  // the blind end the traffic sees first
  const q = 2.35;
  for (let y = 0; y < H - 0.01; y += q) w.cells(() => O.brick, q, y, Math.min(H, y + q), 0, { key: 'orn', u0: e0 + 0.9, u1: u0 - 0.9, col: C('#f2dcc4') });
  for (const [a, b] of [[e0, e0 + 0.9], [u0 - 0.9, u0]]) w.wall('stucco', a, b, 0, H + 1.1, 0.12, st.trim, 0.9, 1);
  w.band('stucco', e0, u0, H, H + 1.1, 0, 0.14, st.trim, 'ftb');
  // the front: bands and glass; a slot of balconies near the end wall
  const s1 = u0 + 9;
  ribbons(st, s1, u1, POD, n, S, { sill: 1.1, head: 0.4, back: 0.3, col: st.trim, tint: C('#8b9ba3') });
  w.wall('wall', u0, s1, POD, H, -1.4, st.wall, 0.8, 0.95);
  for (let k = 0; k < n; k++) {
    const y = POD + k * S;
    w.band('stucco', u0, s1, y - 0.2, y, -1.4, 0.12, st.trim, 'ftb');
    w.bays(3, (u, c) => {
      w.wall('bk', u - c * 0.42, u + c * 0.42, y, y + 2.4, -1.36, WHITE, 1, 0.8, { uv: KIT.windowCell(st, 'door_s', lamp(st)).uv });
      w.wall('stucco', u - c / 2, u + c / 2, y, y + 1.0, 0.1, st.trim, 0.9, 1);
    }, u0, s1);
  }
  w.end('wall', u0, 1, POD, H, -1.4, 0.1, st.trim, 0.6, 0.9);
  w.end('wall', s1, -1, POD, H, -1.4, 0, st.trim, 0.6, 0.9);
  // the podium
  w.wall('stone', u0, u1, G, POD, 0.02, BROWN, 0.95, 1, { tile: SLAB });
  w.band('stucco', u0, u1, POD - 0.25, POD, 0, 0.4, st.trim, 'ftb');
  arcade(st, u0, u1, DECK + 0.12, G, { deep: 2.4, shops: ['in_store', 'in_gift', 'in_eat1', 'in_med', 'in_store'], every: 4.6, post: 0.6, postCol: BROWN, band: 1.0, bandCol: BROWN });
  const m = (u0 + u1) / 2;
  w.band('stucco', m - 6, m + 6, 4.1, 4.5, 0, 3.4, st.trim, 'ftbe');
  for (const d of [-5.6, 5.6]) w.post('stucco', m + d, 0.36, 0.2, 4.1, 2.8, 3.2, st.trim);
  flatRoof(st, H, 1.1);
};

// ------------------------------------------------------------------ the driver's right

/** The gold dealers' tower: nine floors of blue mirror glass over a purple fascia; white blind sides. */
MARKS.royal = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 148, 24, 1)), { H: 38, seed: 61, wall: '#e2e2de', trim: '#f0f0ec', night: 0.3, kind: 'neon' });
  const { w } = st;
  const G = 6.4, S = 3.5, n = 9, H = G + n * S, BLUE = C('#5f8fc4');
  const [u0, u1] = along(st, 132, 165, 9.6, 1);
  for (const [a, b] of w.runs) {
    if (a > u0 - 0.5 && b < u1 + 0.5) continue;
    if (b - a < 0.8) w.wall('wall', a, b, 0, H, 0, st.wall, 0.8, 0.98);
    else {
      w.wall('wall', a, b, 0, G, 0, st.wall, 0.72, 0.9);
      punched(st, a, b, G, n, S, { every: 5.6, ww: 1.3, h: 1.1, sill: 1.2, deep: 0.14, item: () => KIT.windowCell(st, 'case_w', lamp(st)) });
    }
  }
  curtain(st, u0, u1, G, H, S, { tint: BLUE });
  // the frame's heavier lines: each third floor, each fourth pane
  for (let k = 0; k <= n; k += 3) w.band('plain', u0, u1, G + k * S - 0.14, G + k * S + 0.14, 0, 0.14, C('#a9b8c6'), 'ftb');
  w.posts('plain', 5.4, 0.2, G, H, 0, 0.16, C('#a9b8c6'), { u0, u1 });
  // below: the shops, the purple fascia, a band of green glass, brown slats for the boards
  const f = faceOn(st, u0, u1);
  const stG = { ...st, G: 4.0, design: 'clad', lot: { ...st.lot, reach: 1.2, known: { shop: 'gold' } } };
  KIT.ground({ f: new Face([f.p(0, 0, 0)[0], f.p(0, 0, 0)[2]], [f.p(f.W, 0, 0)[0], f.p(f.W, 0, 0)[2]], st.B), type: 'front', bays: 8 }, stG);
  w.band('flood', u0, u1, 4.0, 5.2, 0, 0.55, C('#5b2a86'), 'ftbe');
  w.wall('curtain', u0, u1, 5.2, G, 0.05, C('#6fc49a'), 1, 1, { tile: [PANES.w, 7.2], from: 5.2 });
  wants(ctx, { id: 'royal', st, u0: u0 + 3, u1: u1 - 3, y0: 4.1, y1: 5.1, o: 0.57 });
  flatRoof(st, H, 1.3, { col: C('#8fa3b4') });
};

/**
 * The hotel by Ratchawong Road: four floors of cream mouldings with a drum at the corner, and over
 * them twelve of white bands in long curves, stepping back; a dark glass lift shaft up its side.
 */
MARKS.china = (ctx, lot) => {
  if (lot.s0 + lot.len < 560) return; // (its terrace, across the street's mouth)
  const P = outline(ctx.geo, find(ctx, 578, 30, 1));
  const st = job(ctx, rounded(ctx, P, [[567, 11.4]], 1, 7), { H: 16, seed: 65, wall: '#e6d9b8', trim: '#f3ead0', night: 0.4, kind: 'old' });
  const { w, A } = st;
  const G = 5, S = 3.7, POD = G + 3 * S;
  const [u0, u1] = along(st, 557, 592, 32, 1, 38);
  w.wall('wall', 0, u0, 0, POD, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, POD, 0, st.wall, 0.75, 0.95);
  for (let k = 0; k < 3; k++) {
    const y = G + k * S;
    punched(st, u0, u1, y, 1, S, { every: 3.1, ww: 1.8, h: 2.2, sill: 0.75, deep: 0.24, item: () => KIT.windowCell(st, 'case_t', lamp(st)), frame: st.trim });
    w.band('wall', u0, u1, y - 0.16, y + 0.16, 0, 0.3, st.trim, 'ftb');
    w.each(3.1, (u) => w.post('wall', Math.min(u1 - 0.26, Math.max(u0 + 0.26, u)), 0.5, y + 0.16, y + S - 0.16, 0, 0.2, st.trim), u0, u1);
  }
  arcade(st, u0, u1, DECK + 0.1, G - 0.16, { deep: 1.8, shops: ['in_gold', 'in_eat1', 'in_store', 'in_gift'], every: 4.4, post: 0.6, band: 0.95, bandCol: C('#7a1b1b') });
  wants(ctx, { id: 'china', st, u0: w.near(...spot(ctx, 578, 11, 1)) - 6, u1: w.near(...spot(ctx, 578, 11, 1)) + 6, y0: 4.0, y1: 4.76, o: 0.04 });
  cornice(w, u0, u1, POD + 0.25, 0.8, 0.8, st.trim);
  w.bays(2, (u, t) => w.wall('bkCut', u - t / 2, u + t / 2, POD + 0.25, POD + 1.2, 0.35, WHITE, 1, 1, { uv: A.cut_balu.uv }), u0, u1);
  w.band('wall', u0, u1, POD + 1.18, POD + 1.32, 0.22, 0.48, st.trim, 'ftb');
  w.cap('wall', POD + 0.05, KIT.ROOF, 0, 0.85);
  // the drum over the corner, its dome
  const c = w.at(w.near(...spot(ctx, 566, 12, 1)), -2.6);
  const D = new Stand(c.x, c.z, c.nx, c.nz, 0, st.B);
  D.turned('stucco', 0, 0, [[3.1, POD], [3.1, POD + 0.4], [2.8, POD + 0.5], [2.8, POD + 3.3], [3.3, POD + 3.4], [3.3, POD + 3.75], [2.9, POD + 3.8]], ctx.lite ? 12 : 22, st.trim);
  D.turned('flood', 0, 0, [[2.9, POD + 3.8], [2.75, POD + 4.7], [2.1, POD + 5.7], [1.1, POD + 6.4], [0.3, POD + 6.7], [0.14, POD + 7.6], [0, POD + 8]], ctx.lite ? 12 : 22, C('#4f8d86'));
  // ---- the tower
  const tier = (d, y0, m, cap) => {
    const ring = fillet(grow(P, -d), 9, ctx.lite ? 3 : 1.6);
    const t = job(ctx, ring, { H: y0 + m * 3.35, seed: 66, wall: '#ecebe5', trim: '#f4f3ee', solid: false, take: false, night: 0.34 });
    ribbons(t, 0, t.w.W, y0, m, 3.35, { sill: 1.25, head: 0.5, back: 0.55, key: 'stucco', tint: C('#66767e') });
    t.w.cap('wall', y0 + m * 3.35, KIT.ROOF, 0, 0.9);
    if (cap) {
      t.w.band('stucco', 0, t.w.W, y0 + m * 3.35 - 0.1, y0 + m * 3.35 + 1.3, -0.3, 0.12, t.trim, 'ftb');
      rooftop(t, y0 + m * 3.35, t.P, 1.3);
    }
    return t;
  };
  tier(3.2, POD, 7, false);
  const top = tier(6, POD + 7 * 3.35, 5, true);
  // (the lift shaft: a strip of dark glass up the road's side)
  const e = top.w.near(...spot(ctx, 584, 16, 1));
  top.w.band('curtain', e - 2.2, e + 2.2, POD, POD + 12 * 3.35 + 3, -0.6, 3.1, C('#3d474d'), 'fe');
  top.w.ledge('plain', e - 2.2, e + 2.2, POD + 12 * 3.35 + 3, -0.6, 3.1, C('#596268'));
};

/** The parking tower on the corner: eleven decks behind white rails that sweep round the corner, a ribbed blue drum at the canal end. */
MARKS.parkSouth = (ctx) => {
  const P = outline(ctx.geo, find(ctx, 1062, 30, 1));
  // (which corner is the drum's: the map's outline runs round it in short steps)
  const st = job(ctx, P, { H: 34, seed: 71, wall: '#d5d4ce', trim: '#efeee9' });
  const { w } = st;
  const G = 4.6, S = 2.85, n = 10, H = G + n * S, BLUE = C('#2f6fb4'), DEEP = C('#3f4346');
  const V = (x, z) => w.near(x, z);
  const drumR = [V(-582.6, -493.2), V(-584.2, -499.6)].sort((a, b) => a - b);
  const south = [V(-584.2, -499.6), V(-603.1, -504.1)].sort((a, b) => a - b);
  const west = [V(-609.4, -520.9), V(-605.2, -538.5)].sort((a, b) => a - b);
  const curve = [V(-603.1, -504.1), V(-609.4, -520.9)].sort((a, b) => a - b);
  // the decks: open all round but the drum
  const decks = (u0, u1) => {
    w.wall('wall', u0, u1, 0, H, -4.2, DEEP, 0.5, 0.62);
    for (let k = 0; k <= n; k++) {
      const y = G + k * S;
      w.band('stucco', u0, u1, y - 0.35, y + 0.85, -0.18, 0.12, st.trim, 'ftb');
      if (k < n) {
        w.ledge('wall', u0, u1, y - 0.3, -4.2, -0.1, C('#9b9c98'), 1, true);
        w.ledge('wall', u0, u1, y + S - 0.36, -4.2, -0.1, C('#a9aaa6'), 0.9, false);
        // its tubes, lit, along the soffit
        w.bays(6.5, (u) => w.wall('bk', u - 0.9, u + 0.9, y + S - 0.56, y + S - 0.37, -2.6, WHITE, 1, 1, { uv: st.A.pan_lit.uv }), u0, u1);
      }
    }
    w.each(6.5, (u) => w.post('wall', u, 0.7, 0, H, -1.2, -0.4, C('#b9b8b2'), 'flr', 0.9), u0, u1, false);
  };
  // (the outline may run either way round: the sweep is the street's side with the corner's curve)
  const sweep = [Math.min(south[0], curve[0]), Math.max(south[1], curve[1])];
  decks(sweep[0], sweep[1]);
  decks(west[0], west[1]);
  // (the canal's side and the back are open decks too, above a wall at their foot)
  const rest = [], free = [];
  let upTo = 0;
  for (const [a, b] of [sweep, west, drumR].sort((p, q) => p[0] - q[0])) {
    if (a > upTo + 0.05) free.push([upTo, a]);
    upTo = Math.max(upTo, b);
  }
  if (w.W > upTo + 0.05) free.push([upTo, w.W]);
  for (const [a, b] of free) {
    for (const [p, q] of w.runs) {
      const u = Math.max(a, p), v = Math.min(b, q);
      if (v - u < 0.05) continue;
      if (v - u > 9) {
        decks(u + 0.8, v - 0.8);
        w.wall('wall', u + 0.8, v - 0.8, 0, G - 0.35, -0.05, st.wall, 0.66, 0.92);
        rest.push([u, u + 0.8], [v - 0.8, v]);
      } else rest.push([u, v]);
    }
  }
  for (const [a, b] of rest) {
    w.wall('wall', a, b, 0, H, 0, st.wall, 0.72, 0.95);
    for (let k = 0; k <= n; k++) w.band('wall', a, b, G + k * S - 0.3, G + k * S, 0, 0.08, st.trim, 'ftb');
  }
  // the drum: blue ribs, white hoops
  w.wall('wall', drumR[0], drumR[1], 0, H + 1.6, 0, BLUE, 0.8, 1);
  for (let u = drumR[0] + 0.2; u < drumR[1]; u += ctx.lite ? 0.9 : 0.45) w.post('wall', u, 0.16, 2.6, H + 1.6, 0, 0.12, C('#4a8fd0'), 'flr');
  for (const y of [G - 0.2, H - 0.4]) w.band('stucco', drumR[0], drumR[1], y, y + 0.5, 0, 0.22, st.trim, 'ftb');
  // blue strips down the corner and at the ends
  for (const u of [curve[0] + 1.2, curve[1] - 1.2, west[0] < curve[0] ? west[0] + 0.7 : west[1] - 0.7, south[0] < curve[0] ? south[0] + 0.7 : south[1] - 0.7]) w.post('stucco', u, 1.0, G, H + 1.4, -0.1, 0.34, BLUE, 'flrt');
  // the street floor and its fascia, the way in for cars on Maha Chai
  for (const [a, b] of [sweep, west]) {
    arcade(st, a, b, DECK + 0.06, G - 0.35, { deep: 2.4, shops: ['in_store', 'in_eat2', 'in_hard', 'in_gift', 'in_eat0'], every: 4.4, post: 0.6, band: 0.9, bandCol: BLUE });
  }
  wants(ctx, { id: 'park', st, u0: west[0] + 2, u1: west[0] + 12, y0: G - 1.2, y1: G - 0.4, o: 0.05 });
  for (const [a, b] of [[0, drumR[0]], [drumR[1], w.W]]) w.wall('stucco', a, b, H, H + 0.9, 0, st.trim, 1, 1);
  w.cap('wall', H, KIT.ROOF, -0.05, 0.85);
  rooftop(st, H, P);
  // the low row of shops before it on Yaowarat
  const r = ringOf(ctx, [[1053.5, 13], [1068.5, 13], [1068.5, 14.5], [1053.5, 18.4]], 1);
  const lo = job(ctx, r, { H: 4.2, seed: 72, wall: '#cfc6b4', kind: 'block' });
  const [a, b] = along(lo, 1053.5, 1068.5, 13, 1);
  for (const [p, q] of lo.w.runs) if (p < a - 0.1 || p > b - 0.1) lo.w.wall('wall', p, q, 0, 4.4, 0, lo.wall, 0.75, 0.95);
  KIT.ground({ f: faceOn(lo, a, b), type: 'front', bays: 4 }, { ...lo, G: 4.0, lot: { ...lo.lot, reach: 0.9 } });
  lo.w.wall('wall', a, b, 4.0, 4.4, 0, lo.trim);
  lo.w.cap('wall', 4.2, KIT.ROOF, 0, 0.85);
};
MARKS.parkWest = (ctx) => footbridge(ctx, 1108);

/**
 * The covered footbridge over Maha Chai Road: a deck on brown-red girders 5.4 m over the asphalt,
 * light posts and a flat roof, its stairs down on both footpaths.
 */
function footbridge(ctx, s) {
  const { track, cb } = ctx;
  const p = at(track, s, 0, {});
  const RED = C('#7c3a2c'), POST = C('#c9ced0'), TREAD = C('#8d8a82');
  const Y = 5.4, W = 2.7, top = Y + 0.95;
  // (u: across the road, left to right; o: along the lap)
  const S = new Stand(p.x, p.z, p.tx, p.tz, 0, (k) => cb.get(p.x, p.z, k));
  const sx = Math.sign(S.rx * p.rx + S.rz * p.rz) || 1; // (which way u runs: 1 the driver's right)
  const hw = track.hwAt(track.indexAt(s)), L = -(hw + 4.2), R = hw + 4.6;
  const X = (d) => d * sx;
  const box = (d0, d1, y0, y1, o0, o1, col, f = 'fklrtb', k = 1, key = 'plain') => S.box(key, Math.min(X(d0), X(d1)), Math.max(X(d0), X(d1)), y0, y1, o0, o1, col, f, k);
  // the girders: a web between two flanges, stiffeners
  for (const o of [-W / 2, W / 2]) {
    box(L, R, Y, top, o - 0.05, o + 0.05, RED);
    for (const y of [Y, top - 0.06]) box(L, R, y, y + 0.06, o - 0.17, o + 0.17, RED);
    if (!ctx.lite) for (let d = L + 0.8; d < R; d += 1.6) box(d, d + 0.05, Y + 0.05, top - 0.05, o - 0.15, o + 0.15, RED, 'fklr');
  }
  box(L, R, top - 0.25, top - 0.1, -W / 2, W / 2, TREAD, 'tb');
  // its rails, posts, roof
  for (const o of [-W / 2, W / 2]) {
    for (const y of [0.55, 1.1]) box(L, R, top + y - 0.03, top + y + 0.03, o - 0.03, o + 0.03, POST);
    for (let d = L; d <= R + 0.01; d += (R - L) / 10) box(d - 0.05, d + 0.05, top, top + 2.6, o - 0.05, o + 0.05, POST, 'fklr');
    if (!ctx.lite) for (let d = L + 0.2; d < R; d += 0.36) box(d - 0.012, d + 0.012, top, top + 1.1, o - 0.012, o + 0.012, POST, 'fk');
  }
  box(L - 0.4, R + 0.4, top + 2.6, top + 2.78, -W / 2 - 0.5, W / 2 + 0.5, C('#dfe2e0'));
  for (let d = L + 1.5; d < R; d += 4.2) box(d - 0.6, d + 0.6, top + 2.52, top + 2.6, -0.1, 0.1, WHITE, 'fklrb', 1, 'lamp');
  // four legs a side stand on the footpaths, the stairs go down north
  for (const [d, sg] of [[L + 0.35, -1], [R - 0.35, 1]]) {
    for (const o of [-W / 2 + 0.1, W / 2 - 0.1]) {
      box(d - 0.17, d + 0.17, 0, Y, o - 0.17, o + 0.17, RED, 'fklr');
      box(d - 0.3, d + 0.3, 0.2, 0.62, o - 0.3, o + 0.3, KIT.CONC, 'fklrt', 1, 'wall');
    }
    const e = [d - 0.75, d + 0.75], run = 12, n = ctx.lite ? 10 : 20;
    for (let k = 0; k < n; k++) {
      const y1 = top - 0.1 - ((k + 1) * (top - 0.3)) / n, o0 = W / 2 + (k * run) / n, o1 = W / 2 + ((k + 1) * run) / n;
      box(e[0], e[1], y1, y1 + 0.06, o0, o1 + 0.03, TREAD, 'fkt');
      box(e[0], e[1], y1 - (top - 0.3) / n, y1, o1 - 0.01, o1 + 0.02, C('#6b6964'), 'f', 0.8);
    }
    const c0 = [W / 2, top - 0.5], c1 = [W / 2 + run, 0.1];
    for (const x of e) {
      const q = (o, y) => S.p(X(x), y, o);
      const a = q(c0[0], c0[1]), b = q(c1[0], c1[1]);
      bar(cb, a[0], a[1], a[2], b[0], b[1], b[2], 0.08, 0.36, RED);
      for (const h of [0.95, 1.4]) {
        const r0 = q(c0[0], c0[1] + h), r1 = q(c1[0], c1[1] + h);
        bar(cb, r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], 0.05, 0.05, POST);
      }
      for (let k = 0; k <= 6; k++) {
        const t = k / 6, o = c0[0] + (c1[0] - c0[0]) * t, y = c0[1] + (c1[1] - c0[1]) * t;
        box(x - 0.03, x + 0.03, y, y + 1.4, o - 0.03, o + 0.03, POST, 'fklr');
      }
    }
    // (nothing else stands where it comes down; an auto can't go through its legs)
    const c = S.p(X(d), 0, run / 2);
    ctx.world.occ.markRect(c[0], c[2], 2.6, run + W + 1, S.ry, 3);
    for (const o of [-W / 2 + 0.1, W / 2 - 0.1]) {
      const q = S.p(X(d), 0, o);
      ctx.world.solids?.offer(q[0], q[2], 0.3, 0.3, S.ry, 0, Y, false, 'metal');
    }
    const f = S.p(X(d), 0, W / 2 + run * 0.7);
    ctx.world.solids?.offer(f[0], f[2], 0.8, run * 0.3, S.ry, 0, 2.4, false, 'metal');
    void sg;
  }
}

/** A tired six-floor block under a scaffold, one film poster the height of it. */
MARKS.poster = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 1163, 30, 1)), { H: 20, seed: 75, wall: '#b9b4a8' });
  const { w, O } = st;
  const G = 4.4, H = 19.4, [u0, u1] = along(st, 1157, 1168, 17.2, 1);
  w.wall('wall', 0, u0, 0, H, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, H, 0, st.wall, 0.75, 0.95);
  punched(st, u0, u1, G, 5, 3, { every: 2.8, ww: 1.8, h: 1.5, item: () => st.A.slide_dark });
  arcade(st, u0, u1, DECK + 0.1, G, { deep: 1.6, shops: ['in_hard', 'in_store'], every: 3.6, post: 0.45 });
  bill(st, u0 + 0.9, u1 - 0.9, 6.2, 16.8, O.poster_moon, 1.6);
  if (!ctx.lite) {
    // the scaffold's tubes round it
    for (const o of [0.5, 1.5]) for (let k = 0; k <= 5; k++) w.post('plain', u0 + 0.1 + ((u1 - u0 - 0.2) * k) / 5, 0.06, 0.2, H + 0.6, o - 0.03, o + 0.03, C('#a39a88'), 'flr');
    for (let y = 2.2; y < H; y += 2.1) w.band('plain', u0, u1, y, y + 0.05, 1.45, 1.52, C('#a39a88'), 'ftb');
  }
  flatRoof(st, H, 0.8);
};

/** The hotel whose tower is folded like a screen: fifteen white floors in a zig-zag, a grey-pink podium under it. */
MARKS.zigzag = (ctx) => {
  const st = job(ctx, outline(ctx.geo, find(ctx, 1186, 40, 1)), { H: 10, seed: 77, wall: '#b8a8a2', trim: '#d6cbc6', night: 0.36 });
  const { w } = st;
  const G = 5, POD = 9.6, [u0, u1] = along(st, 1169, 1202, 18.4, 1, 18.9);
  w.wall('wall', 0, u0, 0, POD, 0, st.wall, 0.75, 0.95);
  w.wall('wall', u1, w.W, 0, POD, 0, st.wall, 0.75, 0.95);
  w.wall('stone', u0, u1, G, POD, 0, st.trim, 0.95, 1, { tile: SLAB });
  arcade(st, u0, u1, DECK + 0.5, G, { deep: 3, shops: ['in_store', 'in_eat1', 'in_gift'], every: 4.6, post: 0.7, band: 1.1, bandCol: C('#7d5d58') });
  w.band('stucco', u0 + 9, u1 - 9, 4.3, 4.75, 0, 3.6, C('#eceae4'), 'ftbe');
  flatRoof(st, POD, 0.8, { kit: 0 });
  // the tower: its street front in five folds
  const a = [1172, 23], b = [1199, 23.4], F = 5, Z = [];
  for (let k = 0; k < F; k++) {
    const s0 = a[0] + ((b[0] - a[0]) * k) / F, s1 = a[0] + ((b[0] - a[0]) * (k + 1)) / F;
    Z.push([s0, 23.2], [s0 + (s1 - s0) * 0.62, 21.0]);
    if (k === F - 1) Z.push([s1, 23.2]);
  }
  const t = job(ctx, ringOf(ctx, [...Z, [1199, 42], [1172, 42]], 1), { H: 60, seed: 78, wall: '#e9e8e4', trim: '#f4f3ef', solid: false, take: false, night: 0.36 });
  const S = 3.15, n = 15, T = POD + n * S;
  const [z0, z1] = along(t, 1172, 1199, 23.2, 1);
  for (const [r0, r1] of t.w.runs) {
    if (r0 > z0 - 0.2 && r1 < z1 + 0.2) {
      const wide = r1 - r0 > 3.6;
      if (!wide) {
        t.w.wall('stucco', r0, r1, POD, T, 0, t.trim, 0.92, 1);
        continue;
      }
      // balconies in the long side of each fold, dark behind
      t.w.wall('curtain', r0, r1, POD, T, -1.1, C('#54636c'), 1, 1, { tile: [PANES.w, S * 3], from: POD });
      for (let k = 0; k <= n; k++) t.w.band('stucco', r0, r1, POD + k * S - 0.12, POD + k * S + (k < n ? 0.98 : 1.2), -1.1, 0.02, t.trim, 'ftb');
      for (const u of [r0 + 0.16, r1 - 0.16]) t.w.post('stucco', u, 0.32, POD, T, -1.1, 0.06, t.trim);
    } else if (r1 - r0 < 21) {
      t.w.wall('stucco', r0, r1, POD, T, 0, t.wall, 0.9, 1);
    } else ribbons(t, r0, r1, POD, n, S, { col: t.wall, tint: C('#6f8088') });
  }
  flatRoof(t, T, 1.2, { key: 'stucco' });
};

// ------------------------------------------------------------------ Wat Mangkon station

const CREAM = '#efeee6', MOULD = C('#c9cdb8');
/** The station's first building: three cream floors, pilasters, small balconies, louvred windows. */
MARKS.stationA = (ctx) => {
  const d = 8.35;
  clear(ctx, [[2170, d], [2205, d], [2205, 24], [2170, 24]], 1);
  const st = job(ctx, ringOf(ctx, [[2172, d], [2204, d], [2204, 22], [2172, 22]], 1), { H: 14, seed: 81, wall: CREAM, trim: '#f8f7f1', night: 0.3, kind: 'tidy' });
  const { w, A } = st;
  const G = 4.8, S = 3.9, H = G + 2 * S;
  const [u0, u1] = along(st, 2172, 2204, d, 1);
  for (const [a, b] of [[0, u0], [u1, w.W]]) if (b - a > 0.02) w.wall('stucco', a, b, 0, H, 0, st.wall, 0.8, 0.96);
  for (let k = 0; k < 2; k++) {
    const y = G + k * S;
    punched(st, u0, u1, y, 1, S, { every: 2.3, ww: 1.15, h: 2.3, sill: 0.5, deep: 0.16, item: () => A[lamp(st) === 'dark' ? 'louv_dark' : 'louv_warm'], frame: MOULD, key: 'stucco', uvPart: [0, 0.5] });
    w.band('stucco', u0, u1, y - 0.18, y + 0.14, 0, 0.26, st.trim, 'ftb');
    // a small balcony to every other pair
    w.bays(4.6, (u, c, i) => {
      if (i % 2 === k % 2) return;
      w.band('stucco', u - 2.0, u + 2.0, y + 0.14, y + 0.32, 0, 0.85, st.trim, 'ftbe');
      for (const e of [-1, 1]) w.wall('bkCut', u + e - 0.98, u + e + 0.98, y + 0.32, y + 1.22, 0.78, C('#f2f3ea'), 1, 1, { uv: A.cut_balu.uv });
      w.band('stucco', u - 2.0, u + 2.0, y + 1.2, y + 1.32, 0.66, 0.9, st.trim, 'ftbe');
      if (!st.lite) for (const e of [-1.9, 1.9]) w.post('stucco', u + e, 0.18, y + 0.32, y + 1.36, 0, 0.88, st.trim, 'flrt');
    }, u0, u1);
  }
  for (let i = 0; i <= 7; i++) w.post('stucco', Math.min(u1 - 0.3, Math.max(u0 + 0.3, u0 + ((u1 - u0) * i) / 7)), 0.56, 0, H - 0.4, 0, 0.2, st.trim);
  arcade(st, u0, u1, DECK + 0.1, G - 0.18, { deep: 0.4, shops: ['office_dark', 'office_cool'], every: 4.6, post: 0, band: 0.9, bandCol: st.wall });
  cornice(w, u0, u1, H + 0.25, 0.85, 0.7, st.trim, { key: 'stucco' });
  flatRoof(st, H, 1.0, { key: 'stucco' });
};
/** Exit 2: one tall storey, pilasters in pairs, a curved gable with the emblem over the way in, a round glass end. */
MARKS.stationHall = (ctx) => {
  clear(ctx, [[2203, 11.5], [2227, 11.5], [2227, 24], [2203, 24]], 1);
  const R = rounded(ctx, ringOf(ctx, [[2204.1, 12.2], [2224.5, 12.2], [2224.5, 21], [2204.1, 21]], 1), [[2224.5, 12.2]], 1, 4);
  const st = job(ctx, R, { H: 6.4, seed: 82, wall: CREAM, trim: '#f8f7f1', night: 0.9, kind: 'tidy' });
  const { w, O } = st;
  const H = 6, D = DECK, [u0, u1] = along(st, 2204.2, 2224.4, 12.2, 1, 20.8);
  const e = w.near(...spot(ctx, 2213, 12.2, 1)), g = [w.near(...spot(ctx, 2220.2, 12.2, 1)), w.near(...spot(ctx, 2224.4, 20.8, 1))].sort((a, b) => a - b);
  for (const [a, b] of [[0, Math.min(u0, g[0])], [Math.max(u1, g[1]), w.W]]) if (b - a > 0.02) w.wall('stucco', a, b, 0, H, 0, st.wall, 0.8, 0.96);
  // the round end, all glass
  curtain(st, g[0], g[1], D, H - 0.9, 3.2, { tint: C('#a9c6c4'), rows: 2 });
  w.wall('stucco', g[0], g[1], H - 0.9, H, 0, st.trim);
  // the front: windows between pairs of pilasters, the way in at exit 2
  const f0 = g[0] > e ? u0 : g[1], f1 = g[0] > e ? g[0] : u1;
  const door = [e - 2.3, e + 2.3];
  for (const [a, b] of [[f0, door[0]], [door[1], f1]]) {
    w.wall('stucco', a, b, 0, 0.9, 0, st.trim, 0.8, 0.95);
    w.wall('curtain', a, b, 0.9, 4.4, -0.16, C('#b4cfcd'), 1, 1, { tile: [PANES.w, 10.5], from: 0.9 });
    w.wall('stucco', a, b, 4.4, H, 0, st.wall, 0.95, 1);
    w.each(3.5, (u) => {
      for (const d of [-0.34, 0.34]) w.post('stucco', Math.min(b - 0.2, Math.max(a + 0.2, u + d)), 0.36, 0, H - 0.5, -0.16, 0.2, st.trim);
    }, a, b);
  }
  stationDoor(st, door, H - 1.3);
  cornice(w, u0, u1, H + 0.15, 0.6, 0.55, st.trim, { key: 'stucco' });
  w.skyline('stucco', door[0] - 1.6, door[1] + 1.6, H + 0.1, (t) => H + 0.75 + 2.2 * Math.pow(Math.sin(Math.PI * t), 1.35), 0.3, st.wall, { n: 20, thick: 0.5, cap: st.trim });
  w.wall('orn', e - 0.72, e + 0.72, H + 0.95, H + 2.39, 0.32, WHITE, 1, 1, { uv: O.roundel.uv });
  flatRoof(st, H, 0.7, { key: 'stucco', kit: 0 });
};
/** A way down: a dark opening with its stair and the light below, the sign over it, gates of steel folded back. */
function stationDoor(st, [a, b], top) {
  const { w, O, A } = st;
  const D = 5.5, y0 = DECK;
  w.wall('stucco', a, b, top, top + 1.4, 0, st.trim, 0.95, 1);
  for (const [u, d] of [[a, 1], [b, -1]]) w.end('stucco', u, d, 0, top, -D, 0, C('#d9dbd0'), 0.45, 0.8);
  w.ledge('stucco', a, b, top, -D, 0, C('#fff2d6'), 1, false);
  w.wall('bk', a, b, y0 - 1.4, top, -D, WHITE, 1, 1, { uv: A.side_white.uv });
  // the stair going down, a rail up the middle
  const n = st.lite ? 5 : 9;
  for (let k = 0; k < n; k++) {
    const o0 = -0.9 - k * 0.42, y = y0 + (k ? 0 : 0.03) - k * 0.17; // (the sill a finger up from the footpath)
    w.ledge('stucco', a, b, y, k === 0 ? -1.3 : o0 - 0.42, k === 0 ? 0 : o0, C('#c9c6bc'), 0.9);
    w.wall('stucco', a, b, y0 - (k + 1) * 0.17, y, o0 - 0.42, C('#a5a298'), 0.7, 0.8);
    if (!k) w.wall('stucco', a, b, y0 - 0.1, y, 0.004, C('#a5a298'), 0.7, 0.8);
  }
  w.post('plain', (a + b) / 2, 0.06, y0, y0 + 0.95, -1.0, -0.94, STEEL);
  // the board: once, by name
  const m = (a + b) / 2;
  w.band('plain', m - 1.62, m + 1.62, top - 0.86, top + 0.02, -0.1, 0.32, C('#16286f'), 'ftbe');
  w.wall('orn', m - 1.55, m + 1.55, top - 0.82, top - 0.02, 0.34, WHITE, 1, 1, { uv: O.station_sign.uv });
}
/** Exit 1: an arcade of moulded arches one storey high, two floors with long balconies back behind it. */
MARKS.stationB = (ctx) => {
  clear(ctx, [[2259, 11.5], [2285, 11.5], [2285, 30], [2259, 30]], 1);
  const st = job(ctx, ringOf(ctx, [[2260, 12.8], [2284, 12.8], [2284, 28], [2260, 28]], 1), { H: 5, seed: 83, wall: CREAM, trim: '#f8f7f1', night: 0.4, kind: 'tidy' });
  const { w, O, A } = st;
  const G = 4.9, [u0, u1] = along(st, 2260, 2284, 12.8, 1);
  for (const [a, b] of [[0, u0], [u1, w.W]]) if (b - a > 0.02) w.wall('stucco', a, b, 0, G, 0, st.wall, 0.8, 0.96);
  const e = w.near(...spot(ctx, 2275, 12.8, 1)), n = 6, c = (u1 - u0) / n;
  const doorAt = Math.floor((e - u0) / c);
  for (let k = 0; k < n; k++) {
    const a = u0 + k * c, b = a + c;
    if (k === doorAt) {
      w.wall('stucco', a, a + 0.35, 0, G, 0, st.wall, 0.85, 1);
      w.wall('stucco', b - 0.35, b, 0, G, 0, st.wall, 0.85, 1);
      stationDoor(st, [a + 0.35, b - 0.35], 3.5);
      continue;
    }
    w.wall('orn', a, b, DECK, G, 0, WHITE, 0.92, 1, { uv: O[k === doorAt - 1 ? 'arch_shut' : 'arch_panel'].uv });
    // a lamp between the bays, shining up and down the wall
    w.post('plain', a, 0.13, 2.62, 2.98, 0, 0.17, DARK, 'flr');
    for (const y of [2.56, 2.98]) w.post('lamp', a, 0.13, y, y + 0.06, 0, 0.17, C('#ffe2b0'), 'flrtb');
  }
  w.band('stucco', u0, u1, G - 0.1, G + 0.42, 0, 0.55, st.trim, 'ftbe');
  w.cap('stucco', G + 0.3, C('#dcdbd2'), 0, 0.95);
  // ---- the floors behind
  const t = job(ctx, ringOf(ctx, [[2260, 17], [2284, 17], [2284, 28], [2260, 28]], 1), { H: 13, seed: 84, wall: CREAM, trim: '#f8f7f1', solid: false, take: false, night: 0.3 });
  const S = 3.8, H = G + 0.3 + 2 * S, [a, b] = along(t, 2260, 2284, 17, 1);
  for (const [p, q] of [[0, a], [b, t.w.W]]) if (q - p > 0.02) t.w.wall('stucco', p, q, G, H, 0, t.wall, 0.85, 0.98);
  for (let k = 0; k < 2; k++) {
    const y = G + 0.3 + k * S;
    punched(t, a, b, y, 1, S, { every: 2.0, ww: 1.1, h: 2.05, sill: 0.55, deep: 0.14, item: () => A[lamp(t) === 'dark' ? 'louv_dark' : 'louv_warm'], frame: MOULD, key: 'stucco', uvPart: [0, 0.5] });
    t.w.band('stucco', a, b, y + 0.02, y + 0.2, 0, 1.05, t.trim, 'ftbe');
    t.w.bays(2, (u, q) => t.w.wall('bkCut', u - q / 2, u + q / 2, y + 0.2, y + 1.1, 0.98, C('#eef0e6'), 1, 1, { uv: A.cut_balu.uv }), a, b);
    t.w.band('stucco', a, b, y + 1.08, y + 1.2, 0.88, 1.08, t.trim, 'ftbe');
    // the eaves over it on their brackets
    t.w.band('stucco', a, b, y + S - 0.32, y + S - 0.12, 0, 1.3, t.trim, 'ftbe');
    t.w.each(4, (u) => t.w.slope('stucco', Math.max(a, u - 0.07), Math.min(b, u + 0.07), 0.02, y + S - 1.1, 1.1, y + S - 0.32, t.trim, 0.8, 1), a, b);
  }
  flatRoof(t, H, 0.9, { key: 'stucco' });
};
/** The court between the two: trees in tubs, a rank of green bins; room for a coffee kiosk and market tents. */
MARKS.forecourt = (ctx) => {
  // (the kiosk and the tents: bangkokCourt.js; here the ground is kept for them)
  find(ctx, 2237, 16, 1);
  for (const [s, d, w, l] of [[2237.4, 15.95, 7.6, 7], [2229.5, 16.3, 3.6, 7.4], [2243.4, 16.5, 3.6, 7.4]]) {
    const p = at(ctx.track, s, d, {});
    ctx.world.occ.markRect(p.x, p.z, w, l, Math.atan2(-p.rx, -p.rz), 3);
  }
  tub(ctx, 2232.5, 11.2, 1);
  tub(ctx, 2241.5, 11.2, 1);
  tub(ctx, 2254, 11.6, 1);
  tub(ctx, 2257.5, 15.5, 1);
  const q = at(ctx.track, 2256.2, 19.4, {});
  for (let i = 0; i < 3; i++) {
    const x = q.x + q.tx * (i - 1) * 0.95, z = q.z + q.tz * (i - 1) * 0.95;
    ctx.cb.get(x, z, 'plain').box(x, DECK + 0.55, z, 0.62, 0.95, 0.72, q.h, C('#2f7a45'));
    ctx.cb.get(x, z, 'plain').box(x, DECK + 1.06, z, 0.68, 0.1, 0.78, q.h, C('#245f36'));
  }
};
/** A tree in a round tub. */
export function tub(ctx, s, d, sg) {
  const p = at(ctx.track, s, d * sg, {});
  const S = new Stand(p.x, p.z, -p.rx, -p.rz, DECK, (k) => ctx.cb.get(p.x, p.z, k));
  S.turned('stucco', 0, 0, [[0.62, 0], [0.8, 0.34], [0.84, 0.62], [0.92, 0.66], [0.92, 0.76], [0.76, 0.76]], ctx.lite ? 8 : 14, C('#cfcabd'));
  S.turned('hedge', 0, 0, [[0.76, 0.7], [0, 0.78]], ctx.lite ? 8 : 14, WHITE, { tile: [2, 1.6] });
  ctx.world.treeRequests.push({ x: p.x, z: p.z, type: 'slim', s: 0.6 + (s % 3) * 0.06, y: DECK + 0.7 });
  ctx.world.occ.markRect(p.x, p.z, 1.9, 1.9, 0, 3);
  ctx.world.solids?.offer(p.x, p.z, 0.75, 0.75, 0, DECK, DECK + 0.76, false, 'concrete');
}

// ------------------------------------------------------------------ what is being built

/** A hoarding along the footpath from s0 to s1: printed panels among plain ones, h high, on posts; mesh over it. */
function hoarding(ctx, s0, s1, sg, d, { h = 4.6, prints, plain, mesh = 0, back = true, lamps = 22 } = {}) {
  const n = Math.max(1, Math.round((s1 - s0) / 4.6)), O = ctx.orn.items;
  for (let k = 0; k < n; k++) {
    const a = spot(ctx, s0 + ((s1 - s0) * k) / n, d, sg), b = spot(ctx, s0 + ((s1 - s0) * (k + 1)) / n, d, sg);
    const [p, q] = sg < 0 ? [a, b] : [b, a];
    const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, B = (key) => ctx.cb.get(cx, cz, key);
    const f = new Face(p, q, B);
    // (a print is two panels long: the left one has its left half)
    const j = sg < 0 ? k : n - 1 - k, set = Math.floor(j / 2), print = set % 3 === 0 && j - set * 2 < 2 && !(j === n - 1 && j % 2 === 0) ? O[prints[(set / 3) % prints.length]] : null;
    if (print) f.cell(print, 0, f.W, DECK, DECK + h, 0, WHITE, 0.9, 1, 'orn', j % 2 ? 0.5 : 0, j % 2 ? 1 : 0.5);
    else {
      f.front('flood', 0, f.W, DECK, DECK + h, 0, plain, 0.8, 1);
      if (!ctx.lite) for (let v = 1; v < 4; v++) f.box('plain', (f.W * v) / 4 - 0.02, (f.W * v) / 4 + 0.02, DECK, DECK + h, 0, 0.012, C('#1a1f22'), 'f');
    }
    f.box('plain', 0, f.W, DECK + h, DECK + h + 0.08, -0.08, 0.06, C('#8f9698'), 'ftb');
    f.box('plain', -0.05, 0.05, 0, DECK + h + mesh, -0.16, -0.02, C('#7c8488'), 'lrk');
    if (back) f.q('wall', f.p(f.W, 0, -0.06), f.p(0, 0, -0.06), f.p(0, DECK + h, -0.06), f.p(f.W, DECK + h, -0.06), KIT.NOUV, [-f.nx, 0, -f.nz], C('#8f9496'), 0.8);
    if (mesh) {
      for (const y of [0.05, mesh / 2, mesh]) f.box('plain', 0, f.W, DECK + h + y - 0.02, DECK + h + y + 0.02, -0.1, -0.06, C('#a2a9ab'), 'fkb');
      if (!ctx.lite) for (let u = 0.3; u < f.W; u += 0.3) f.box('plain', u, u + 0.018, DECK + h, DECK + h + mesh, -0.09, -0.07, C('#a2a9ab'), 'f');
    }
    ctx.world.solids?.offer(cx - f.nx * 0.1, cz - f.nz * 0.1, f.W / 2, 0.1, f.ry, 0, DECK + h, false, 'metal');
    ctx.world.occ.markRect(cx, cz, f.W, 0.8, f.ry, 3);
  }
  for (let s = s0 + lamps / 2; s < s1; s += lamps) {
    // a floodlight on its arm over the top
    const p = at(ctx.track, s, sg * (d + 0.05), {}), q = at(ctx.track, s, sg * (d - 1.1), {}), y = DECK + h + 1.1;
    bar(ctx.cb, p.x, DECK + h - 0.3, p.z, p.x, y, p.z, 0.07, 0.07, STEEL);
    bar(ctx.cb, p.x, y, p.z, q.x, y + 0.3, q.z, 0.06, 0.06, STEEL);
    ctx.cb.get(q.x, q.z, 'plain').box(q.x, y + 0.26, q.z, 0.5, 0.16, 0.34, p.h + Math.PI / 2, DARK);
    ctx.cb.get(q.x, q.z, 'lamp').box(q.x, y + 0.17, q.z, 0.44, 0.03, 0.28, p.h + Math.PI / 2, C('#fff4d8'));
  }
}
/** The ends of a site: its hoarding turned in along the neighbours. */
function returns(ctx, s0, s1, sg, d, o) {
  for (const s of [s0, s1]) {
    const a = spot(ctx, s, d, sg), b = spot(ctx, s, d + 16, sg);
    for (const [p, q] of [[a, b], [b, a]]) {
      const f = new Face(p, q, (key) => ctx.cb.get(a[0], a[1], key));
      f.front('flood', 0, f.W, 0, DECK + (o.h || 4.6), 0.02, o.plain, 0.75, 0.95);
    }
  }
}
MARKS.site = (ctx, lot) => {
  const d = lot.f + 0.35, first = lot.s0 < 2800;
  const o = first ? { h: 5, mesh: 2.2, prints: ['hoard_navy'], plain: C('#0f3047') } : { h: 4.2, prints: ['hoard_white', 'hoard_green'], plain: C('#e6e5de'), lamps: 26 };
  const a = lot.s0 + 0.2, b = lot.s0 + lot.len - 0.2;
  hoarding(ctx, a, b, lot.sg, d, o);
  returns(ctx, a, b, lot.sg, d, o);
  // what shows over it: a piling rig's mast, the site's office in two stacked cabins
  const r = mulberry32(lot.seed);
  const p = at(ctx.track, a + (b - a) * 0.62, lot.sg * (d + 21), {});
  const S = new Stand(p.x, p.z, -p.rx * lot.sg, -p.rz * lot.sg, 0, (k) => ctx.cb.get(p.x, p.z, k));
  const Y = C('#d9a21e');
  S.box('plain', -1.6, 1.6, 0.9, 2.9, -2.4, 2.2, Y);
  for (const x of [-1.9, 1.3]) S.box('plain', x, x + 0.6, 0, 0.9, -2.6, 2.4, C('#33373a'));
  for (const [x, z] of [[-0.35, 2.4], [0.35, 2.4], [-0.35, 3.1], [0.35, 3.1]]) S.box('plain', x - 0.06, x + 0.06, 0.6, 19, z - 0.06, z + 0.06, C('#c63a2c'), 'fklr');
  if (!ctx.lite) for (let y = 1.4; y < 18.6; y += 1.2) for (const z of [2.4, 3.1]) S.tube('plain', [[-0.35, y, z], [0.35, y + 1.2, z]], 0.035, C('#c63a2c'), 4);
  S.tube('plain', [[0, 2.6, -2], [0, 14, 2.4]], 0.09, STEEL, 5);
  S.box('plain', -0.5, 0.5, 18.8, 19.4, 2.2, 3.3, C('#33373a'));
  const c = at(ctx.track, a + (b - a) * (0.22 + r() * 0.1), lot.sg * (d + 9), {});
  for (let k = 0; k < 2; k++) {
    const T = new Stand(c.x, c.z, -c.rx * lot.sg, -c.rz * lot.sg, k * 2.605, (q) => ctx.cb.get(c.x, c.z, q));
    T.box('plain', -4, 4, 0.05, 2.65, -1.3, 1.3, k ? C('#dfe3e3') : C('#3b78b4'));
    for (const x of [-2.4, 0, 2.4]) T.quad('bk', [x - 0.7, 1.0, 1.32], [x + 0.7, 1.0, 1.32], [x + 0.7, 2.1, 1.32], [x - 0.7, 2.1, 1.32], [0, 0, 1], WHITE, 1, KIT.cellUv(ctx.bk.items[r() < 0.5 ? 'slide_warm' : 'slide_dark'] || ctx.bk.items.slide_dark));
  }
};
/** The new metro line's works at the bridge: white boards with orange arrows, concrete barriers, a digger, blue sheds. */
MARKS.works = (ctx, lot) => {
  const d = lot.f + 0.5, a = lot.s0 + 0.2, b = lot.s0 + lot.len - 0.2, sg = lot.sg, O = ctx.orn.items;
  const o = { h: 2.4, prints: ['works'], plain: C('#e7e5dd'), lamps: 18 };
  // the boards: white steel sheets, an orange one with arrows every few
  const n = Math.max(1, Math.round((b - a) / 2.4));
  for (let k = 0; k < n; k++) {
    const p = spot(ctx, a + ((b - a) * k) / n, d, sg), q = spot(ctx, a + ((b - a) * (k + 1)) / n, d, sg);
    const [l, r] = sg < 0 ? [p, q] : [q, p];
    const cx = (p[0] + q[0]) / 2, cz = (p[1] + q[1]) / 2, f = new Face(l, r, (key) => ctx.cb.get(cx, cz, key));
    f.front('flood', 0, f.W, DECK, DECK + o.h, 0, o.plain, 0.78, 1);
    if (k % 3 === 1) f.cell(O.works, 0.06, f.W - 0.06, DECK + 0.9, DECK + 2.1, 0.032, WHITE, 1, 1, 'orn');
    if (!ctx.lite) for (let v = 1; v < 6; v++) f.box('plain', (f.W * v) / 6 - 0.015, (f.W * v) / 6 + 0.015, DECK, DECK + o.h, 0, 0.02, C('#c9c6bc'), 'f');
    f.q('wall', f.p(f.W, 0, -0.06), f.p(0, 0, -0.06), f.p(0, DECK + o.h, -0.06), f.p(f.W, DECK + o.h, -0.06), KIT.NOUV, [-f.nx, 0, -f.nz], C('#8f9496'), 0.8);
    f.box('plain', 0, f.W, DECK + o.h, DECK + o.h + 0.06, -0.08, 0.05, C('#e4621b'), 'ftb');
    // the barrier before it, red and white
    f.box('wall', 0.05, f.W - 0.05, DECK, DECK + 0.3, 0.35, 0.92, k % 2 ? C('#e9e7e0') : C('#c8322a'), 'flrt', 0.95);
    f.box('wall', 0.05, f.W - 0.05, DECK + 0.3, DECK + 0.88, 0.5, 0.76, k % 2 ? C('#e9e7e0') : C('#c8322a'), 'flrt', 1);
    ctx.world.solids?.offer(cx + f.nx * 0.4, cz + f.nz * 0.4, f.W / 2, 0.5, f.ry, 0, DECK + 0.88, false, 'concrete');
    ctx.world.occ.markRect(cx, cz, f.W, 2.2, f.ry, 3);
  }
  returns(ctx, a, b, sg, d, o);
  const r = mulberry32(lot.seed), len = b - a;
  // the digger, its arm over the boards
  const p = at(ctx.track, a + len * 0.55, sg * (d + 7), {});
  const S = new Stand(p.x, p.z, -p.rx * sg, -p.rz * sg, 0, (k) => ctx.cb.get(p.x, p.z, k)), Y = C('#dba11c');
  for (const x of [-1.5, 0.9]) S.box('plain', x, x + 0.6, 0, 0.9, -1.9, 1.9, C('#2f3335'));
  S.box('plain', -1.4, 1.4, 1.05, 2.3, -2.2, 1.0, Y);
  S.box('plain', -1.3, -0.1, 2.3, 3.2, -0.6, 1.0, C('#2b3a42'));
  S.tube('plain', [[0.5, 1.9, 0.9], [0.5, 4.9, 2.6], [0.5, 5.6, 4.2]], 0.26, Y, 4);
  S.tube('plain', [[0.5, 5.6, 4.2], [0.5, 3.0, 5.4]], 0.18, Y, 4);
  S.box('plain', 0.05, 0.95, 2.3, 3.1, 5.0, 5.7, C('#4a4e50'));
  // two blue sheds and a pair of tall poles with lights
  for (let k = 0; k < 2; k++) {
    const c = at(ctx.track, a + len * (0.18 + k * 0.62), sg * (d + 13 + r() * 3), {});
    const T = new Stand(c.x, c.z, -c.rx * sg, -c.rz * sg, 0, (q) => ctx.cb.get(c.x, c.z, q));
    T.box('plain', -3.2, 3.2, 0, 3.08, -2, 2, C('#2f62a6'), 'fklr', 0.95);
    for (const x of [-3.2, 3.2]) T.quad('plain', [x, 3.07, -2], [x, 3.07, 2], [x, 3.88, 0], [x, 3.88, 0], [Math.sign(x), 0, 0], C('#2f62a6'), 0.9);
    for (const e of [-1, 1]) T.quad('plain', [-3.5, 2.95, e * 2.3], [3.5, 2.95, e * 2.3], [3.5, 3.9, 0], [-3.5, 3.9, 0], [0, 0.9, e * 0.4], C('#3f7ac0'), 1);
    const g = at(ctx.track, a + len * (0.3 + k * 0.4), sg * (d + 4), {});
    ctx.cb.get(g.x, g.z, 'plain').box(g.x, 4.5, g.z, 0.16, 9, 0.16, g.h, C('#c9ced0'));
    ctx.cb.get(g.x, g.z, 'plain').box(g.x, 9, g.z, 1.2, 0.24, 0.4, g.h, DARK);
    ctx.cb.get(g.x, g.z, 'lamp').box(g.x, 8.86, g.z, 1.1, 0.04, 0.34, g.h, C('#fff4d8'));
  }
};
