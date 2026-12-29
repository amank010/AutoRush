import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';
import { mulberry32, makeCanvas, canvasTexture, laneCount } from './textures.js';
import { paintWorld, RAMP_SOFT } from './materials.js';
import { Stand } from './bangkokShapes.js';
import { at } from './bangkok.js';
import { nearby } from './streetProps.js';
import { besideExpressway } from './corridor.js';
import { C, WHITE, COL, DECK } from './gurugramKit.js';
import { STREETS, THINGS, PAINT, WIRES } from './cityPlan.js';
import { FURNITURE, shelter } from './gurugramThings.js';
import { DELHI_THINGS } from './delhiThings.js';
import { FENCES, panel } from './streetFences.js';
import { signs } from './gurugramSigns.js';
import { strungWires, string, FLOWER } from './gurugramBig.js';
import { dressGali, lightGali } from './gurugramGali.js';
import { buildRoads } from './gurugramRoads.js';

/**
 * What lies and stands between the kerbs and the buildings of Gurugram and Delhi (cityPlan.js), as
 * Street View, photographs and the drives of the laps have it (looked at, December 2026): forecourts paved right up to the malls, lawns and
 * dust between them, clipped hedges behind the kerb, bougainvillea down the medians, railings,
 * compound walls with their gates and guards, ropes on bollards, steel guard rails on the
 * expressway, arrows and SLOW on the road, and whoever is walking by.
 *
 * Built last but the trees (World.buildTrack), when the lights, shelters, stalls and lamps stand:
 * everything here keeps clear of them. What an auto can reach (the medians only: the road's edge is
 * a wall) is breakable, made of small pieces.
 */
export function dressGurugram(world) {
  const ctx = world.real;
  if (!ctx) return null;
  const { track } = world;
  const group = new THREE.Group();
  group.name = 'gurugram';
  ctx.street = group;
  ctx.things = []; // [x, z, r] of all this sets down on the footpaths
  const F = (ctx.F = footpath(ctx));
  ctx.onStreet = streetTest(world);
  const quiet = (fn) => (world.solids ? world.solids.quiet(fn) : fn());
  ctx.quiet = quiet;
  quiet(() => verges(ctx, F));
  quiet(() => buildRoads(ctx, F));
  signs(ctx, F);
  furniture(ctx, F);
  quiet(() => (world.shelters || []).forEach((q, k) => shelter(ctx, q, k)));
  quiet(() => bounds(ctx, F));
  quiet(() => kerbside(ctx, F));
  quiet(() => wallTops(ctx, F));
  medians(ctx, F);
  poles(ctx, F);
  trees(ctx, F);
  dressGali(ctx);
  const lines = strungWires(ctx);
  if (lines) group.add(lines);
  const paint = roadPaint(ctx, F);
  if (paint) group.add(paint);
  walkers(ctx, F);
  ctx.crowd.build(world, group);
  ctx.cb.build(
    group,
    { plain: world.mats.plain, road: world.mats.road, stucco: world.mats.stucco, concrete: world.mats.concrete, paver: world.mats.paver, curb: world.mats.curb, grass: world.mats.grass, signBoard: world.signMats.board, ...ctx.mats },
    new Set(ctx.shadowKeys)
  );
  lightGali(ctx, group);
  return group;
}

const wrap = (s, L) => ((s % L) + L) % L;
const LEAF = [C('#3d6426'), C('#5d8a35'), C('#2c4a1c')], PINK = C('#cf2f78');
const GALV = C('#a3a9ab'), YEL = C('#f2bd16'), BLK = C('#1d1e20');

// ------------------------------------------------------------------ the footpath's own frame

/**
 * "Is any of these within r of (x, z)?", of a list that only grows, each [x, z, …] with a reach of
 * its own: filed by the 8 m square it stands in, for this is asked tens of thousands of times.
 */
export function filed(list, own = () => 0) {
  const H = new Map(), key = (i, j) => i * 100003 + j, sq = (v) => Math.floor(v / 8);
  let of = null, n = 0, most = 0;
  return (x, z, r) => {
    const all = list();
    if (all !== of || all.length < n) {
      H.clear();
      of = all;
      n = most = 0;
    }
    for (; n < all.length; n++) {
      const p = all[n], k = key(sq(p[0]), sq(p[1]));
      most = Math.max(most, own(p));
      if (H.has(k)) H.get(k).push(p);
      else H.set(k, [p]);
    }
    const R = r + most, i1 = sq(x + R), j1 = sq(z + R);
    for (let i = sq(x - R); i <= i1; i++) for (let j = sq(z - R); j <= j1; j++) {
      const c = H.get(key(i, j));
      if (c) for (const p of c) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < (r + own(p)) ** 2) return true;
    }
    return false;
  };
}

/** Tools for setting things out along the road: which stretch is it, where is the kerb, is there room? */
function footpath(ctx) {
  const { world, track } = ctx, L = track.length, N = track.N, fr = {}, solids = world.solids;
  const F = { L, N };
  F.idx = (s) => track.indexAt(wrap(s, L));
  F.far = (i, sg) => sg > 0 && !!track.divided[i];
  /** From the lap's middle to the footpath's kerb on that side (past a divided road's other carriageway), and to its far edge. */
  F.kerb = (i, sg) => (F.far(i, sg) ? CROSS.oppEnd : CROSS.HW) + CROSS.CURB;
  F.end = (i, sg) => (F.far(i, sg) ? CROSS.farWalkEnd : CROSS.walkEnd);
  F.flat = (i) => !track.elevated[i] && !track.sunk?.[i];
  F.mouth = (i, sg) => !!((track.mouth?.[i] || 0) & (sg < 0 ? 1 : 2));
  // (each metre's own stretch, by side: the plan's, later ones over earlier)
  const by = { '-1': new Array(N).fill(null), 0: new Array(N).fill(null), 1: new Array(N).fill(null) };
  for (const [a, b, sg, o] of STREETS[track.layout.id] || []) {
    const n = Math.round(wrap(b - a, L) / track.ds), i0 = F.idx(a);
    for (let k = 0; k <= n; k++) by[sg][(i0 + k) % N] = { ...by[sg][(i0 + k) % N], ...o };
  }
  F.at = (i, sg) => by[sg][i];
  F.p = (s, d) => at(track, s, d, {});
  F.stand = (s, sg, out, y = DECK) => {
    s = wrap(s, L);
    const i = track.indexAt(s), d = sg * (F.kerb(i, sg) + out);
    track.frameAt(s, fr);
    const x = fr.x + fr.rx * d, z = fr.z + fr.rz * d, S = new Stand(x, z, -sg * fr.rx, -sg * fr.rz, track.y[i] + y, (key) => ctx.cb.get(x, z, key));
    return Object.assign(S, { s, i, sg, out, tx: fr.tx, tz: fr.tz, h: fr.heading });
  };
  const things = filed(() => ctx.things, (t) => t[2]), folk = filed(() => world.people || []), ours = filed(() => ctx.crowd.spots);
  /** Does anything already stand within r of (x, z), up to `top` high? */
  F.hit = (x, z, r, top = 2.2, occ = true) => {
    if (occ && world.occ.get(x, z) >= 3) return true;
    if (solids?.poleNear(x, z, r)) return true;
    if (solids) for (const c of nearby(solids, x, z)) {
      if (c.y0 > top || c.y1 < 0.3) continue;
      const dx = x - c.x, dz = z - c.z;
      const u = c.round ? Math.max(0, Math.sqrt(dx * dx + dz * dz) - c.hx) : Math.max(0, Math.abs(dx * c.c - dz * c.s) - c.hx), v = c.round ? 0 : Math.max(0, Math.abs(dx * c.s + dz * c.c) - c.hz);
      if (u * u + v * v < r * r) return true;
    }
    if (things(x, z, r)) return true;
    return !!world.clear?.blocked(x, z, 0.1, top, Math.min(r, 0.6));
  };
  F.crowded = (x, z, r) => folk(x, z, r) || ours(x, z, r);
  // (the zebra at each light: nothing stands across the way onto it)
  const lights = (world.signals?.lights || []).map((l) => l.s);
  F.crossing = (s, m = 1) => lights.some((q) => Math.abs(track.deltaS(q + 2.2, s)) < 3 + m);
  /** Runs of the samples where test(i) holds: [first s, last s]. */
  F.runs = (test, step = 1) => {
    const on = [], M = Math.floor(L / step);
    for (let k = 0; k < M; k++) on.push(!!test(k * step));
    let k0 = on.indexOf(false);
    if (k0 < 0) return [[0, L]];
    const out = [];
    let a = null;
    for (let k = 1; k <= M; k++) {
      const q = k0 + k;
      if (on[q % M] && a === null) a = q;
      if (!on[q % M] && a !== null) {
        if (q - a > 1) out.push([a * step, (q - 1) * step]);
        a = null;
      }
    }
    return out;
  };
  return F;
}

/** One thing an auto can knock over: its looks (build), its footprint [half along x, half along z, height] in its own frame. */
export function loose(ctx, S, spec, build, [hx, hz, h]) {
  const { solids } = ctx.world;
  ctx.things.push([S.x, S.z, Math.hypot(hx, hz)]);
  if (!solids) return build();
  solids.begin({ mass: 0.05, strength: 1.6, x: S.x, y: S.y, z: S.z, ry: S.ry, ...spec });
  try {
    solids.quiet(build);
    solids.offer(S.x, S.z, hx, hz, S.ry, S.y, S.y + h, false, spec.mat);
  } finally {
    solids.end();
  }
}

// ------------------------------------------------------------------ strips along the road

/**
 * A profile drawn along the road from a to b: prof [[o, y]...] from its road side over to the
 * other, place(s, o, y) the point there. wob: how unevenly it was clipped. Darker at its foot.
 */
export function ribbon(ctx, key, a, b, place, prof, { step = 1, tile = 1.6, col = WHITE, wob = 0, seed = 1, caps = true, dark = 0.52, tone = 0 } = {}) {
  const n = Math.max(1, Math.round((b - a) / step)), m = prof.length;
  // (its outline's own normals, smooth over the top)
  const nrm = prof.map((p, j) => {
    const q = prof[Math.max(0, j - 1)], r = prof[Math.min(m - 1, j + 1)], dx = r[0] - q[0], dy = r[1] - q[1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  const arc = [0];
  for (let j = 1; j < m; j++) arc.push(arc[j - 1] + Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]));
  const H = Math.max(...prof.map((p) => p[1])), mid = place((a + b) / 2, 0, 0), B = ctx.cb.get(mid[0], mid[2], key);
  B.note();
  const noise = (k, j) => {
    const v = Math.sin((k * 12.9898 + j * 78.233 + seed * 37.7) * 1.3) * 43758.5453;
    return v - Math.floor(v) - 0.5;
  };
  const base = B.count, c = new THREE.Color(), rows = [];
  for (let k = 0; k <= n; k++) {
    const s = a + ((b - a) * k) / n, key0 = Math.round(s / step), P0 = place(s, 0, 0), P1 = place(s, 1, 0), ox = P1[0] - P0[0], oz = P1[2] - P0[2], t = 1 + tone * noise(key0, 99);
    const row = [];
    for (let j = 0; j < m; j++) {
      const w = wob && prof[j][1] > 0.12 ? wob : 0, p = place(s, prof[j][0] + w * noise(key0, j) * 1.4, prof[j][1] + w * noise(key0, j + 40) * 1.6);
      const f = (dark + (1 - dark) * Math.min(1, prof[j][1] / (H * 0.8))) * t;
      c.setRGB(col.r * f, col.g * f, col.b * f);
      B.vert(p[0], p[1], p[2], ox * nrm[j][0], nrm[j][1], oz * nrm[j][0], s / tile, arc[j] / tile, c);
      row.push(p);
    }
    rows.push(row);
  }
  // (which way round: seen from outside, whichever side of the road it is on)
  const e1 = rows[1][0].map((v, q) => v - rows[0][0][q]), e2 = rows[0][1].map((v, q) => v - rows[0][0][q]);
  const P0 = place(a, 0, 0), P1 = place(a, 1, 0), out = [(P1[0] - P0[0]) * nrm[0][0], nrm[0][1], (P1[2] - P0[2]) * nrm[0][0]];
  const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], flip = cr[0] * out[0] + cr[1] * out[1] + cr[2] * out[2] < 0;
  for (let k = 0; k < n; k++) for (let j = 0; j < m - 1; j++) {
    const p = base + k * m + j, q = p + m;
    if (flip) B.idx.push(p, p + 1, q + 1, p, q + 1, q);
    else B.idx.push(p, q, q + 1, p, q + 1, p + 1);
  }
  if (caps) for (const e of [0, n]) {
    const R = rows[e], dir = e ? 1 : -1, t = rows[e ? n : 1][0].map((v, q) => (v - rows[e ? n - 1 : 0][0][q]) * dir), l = Math.hypot(t[0], t[2]) || 1, N = [t[0] / l, 0, t[2] / l];
    for (let j = 0; j < m >> 1; j++) {
      const A = [R[j], R[m - 1 - j], R[m - 2 - j], R[j + 1]], u = A.map((p) => [Math.hypot(p[0] - R[0][0], p[2] - R[0][2]) / tile, p[1] / tile]);
      const x1 = A[1].map((v, q) => v - A[0][q]), x2 = A[3].map((v, q) => v - A[0][q]), z = (x1[1] * x2[2] - x1[2] * x2[1]) * N[0] + (x1[0] * x2[1] - x1[1] * x2[0]) * N[2], o = z >= 0 ? [0, 1, 2, 3] : [1, 0, 3, 2];
      c.copy(col).multiplyScalar(0.72);
      B.quad(...o.map((q) => A[q]), o.flatMap((q) => u[q]), c, N);
    }
  }
}
/** A clipped hedge's outline, h high and w thick, its road side at o. */
export const HEDGE = (o, w, h, lite) => (lite ? [[o, 0], [o - 0.02, h * 0.88], [o + 0.16, h], [o + w - 0.16, h], [o + w + 0.02, h * 0.88], [o + w, 0]] : [[o + 0.03, 0], [o - 0.03, h * 0.3], [o - 0.03, h * 0.78], [o + 0.05, h * 0.95], [o + 0.2, h], [o + w - 0.2, h], [o + w - 0.05, h * 0.95], [o + w + 0.03, h * 0.78], [o + w + 0.03, h * 0.3], [o + w - 0.03, 0]]);
/** The loose shoots standing up out of a hedge's top, along both its edges: leaf cards. */
export function shoots(ctx, a, b, place, o, w, h, key = 'leaf') {
  if (ctx.lite) return;
  const n = Math.max(1, Math.round((b - a) / 2.4));
  for (let k = 0; k < n; k++) {
    const s0 = a + ((b - a) * k) / n, s1 = a + ((b - a) * (k + 1)) / n;
    for (const [x, lean] of [[o + 0.1, -0.05], [o + w * 0.5, 0.02], [o + w - 0.1, 0.05]]) {
      const p = place(s0, x, h - 0.07), q = place(s1, x, h - 0.07), r = place(s1, x + lean, h + 0.17), t = place(s0, x + lean, h + 0.17), u = (k * 0.37) % 1;
      ctx.cb.get(p[0], p[2], key).quad(p, q, r, t, [u, 0, u + 1, 0, u + 1, 1, u, 1], WHITE, [0, 1, 0]);
    }
  }
}
let LEAVES = null, BLOOMS = null;
/** Leaves on short stems against nothing, 2.4 m by 0.24 to a tile. */
export function leafMaterial(ctx) {
  const draw = (tones, seed) => {
    const W = 1024, H = 104, c = makeCanvas(W, H), g = c.getContext('2d'), r = mulberry32(seed);
    for (let k = 0; k < 900; k++) {
      const x = r() * W, top = H * (0.12 + 0.75 * r() * r()), y = H - r() * (H - top), a = -Math.PI / 2 + (r() - 0.5) * 2.2, q = 5 + r() * 6;
      const t = tones[Math.floor(r() * tones.length)], v = 0.82 + r() * 0.36;
      g.fillStyle = `rgb(${(t[0] * v) | 0},${(t[1] * v) | 0},${(t[2] * v) | 0})`;
      for (const ox of x < 14 ? [0, W] : x > W - 14 ? [0, -W] : [0]) {
        g.save();
        g.translate(x + ox, y);
        g.rotate(a);
        g.beginPath();
        g.ellipse(q * 0.5, 0, q, q * 0.44, 0, 0, 7);
        g.fill();
        g.restore();
      }
    }
    const t = canvasTexture(c, { repeat: true, aniso: 4 });
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  LEAVES ||= draw([[66, 100, 38], [84, 120, 46], [112, 146, 60], [52, 82, 30]], 12);
  BLOOMS ||= draw([[207, 47, 120], [221, 74, 140], [179, 24, 94], [84, 120, 46]], 13);
  const mk = (map) => paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true, map, alphaTest: 0.45, side: THREE.DoubleSide }), { paint: 0.2, grime: 0 });
  ctx.mats.leaf = mk(LEAVES);
  ctx.mats.leafBloom = mk(BLOOMS);
}

// ------------------------------------------------------------------ the ground beyond the footpath

/** What is laid before each kind of building, and how the plan's names lie: [key, metres to a tile, paved?]. */
const GROUND = { setts: ['setts', 2.4, true], tar: ['tar', 6, true], stone: ['paver', 2, true], lawn: ['lawn', 4, false], dust: ['dust', 5, false], scrub: ['dust', 5, false] };
const COURT = {
  grandArcade: 'setts', megaSquare: 'setts', sitara: 'setts', metropolis: 'setts', cityCentre: 'setts', store: 'setts', regent: 'setts', hub: 'stone', ambar: 'setts', world: 'stone',
  sco: 'setts', round: 'setts', pump: 'tar', drivein: 'tar', showroom: 'tar', iffco: 'lawn', shed: 'tar', factory: 'tar', palace: 'stone', inn: 'setts',
};
/** What lies there, metre by metre: { key, deep } by side, drives marked. */
function verges(ctx, F) {
  const { track, world } = ctx, { N } = F, ds = track.ds;
  const lay = (ctx.verge = { '-1': new Array(N).fill(null), 1: new Array(N).fill(null) });
  for (const sg of [-1, 1]) {
    const cell = lay[sg];
    for (let i = 0; i < N; i++) {
      const st = F.at(i, sg);
      if (st?.verge && F.flat(i)) cell[i] = { key: st.verge, deep: st.deep || 8, bound: st.bound || null };
    }
    for (const b of ctx.built) {
      if (b.side !== sg || b.set > 30) continue;
      const key = b.court || COURT[b.kind], half = b.w / 2 + (key ? 2.5 : 0), i0 = F.idx(b.s - half), n = Math.round((half * 2) / ds);
      if (key) for (let k = 0; k <= n; k++) {
        const i = (i0 + k) % N;
        if (F.flat(i)) cell[i] = { key, deep: b.set + 2.5, bound: null };
      }
      else {
        // (a lawn or the stretch's own ground before it, the drive to its door paved)
        const wide = b.kind === 'house' ? 1.7 : 3.4, q = b.s + (b.gate || 0), j0 = F.idx(q - wide), m = Math.round((wide * 2) / ds);
        for (let k = 0; k <= n; k++) {
          const i = (i0 + k) % N;
          if (F.flat(i) && cell[i]) cell[i] = { ...cell[i], deep: Math.max(cell[i].deep, b.set + 2.5) };
        }
        for (let k = 0; k <= m; k++) {
          const i = (j0 + k) % N;
          if (F.flat(i)) cell[i] = { key: 'setts', deep: b.set + 2.5, bound: null, drive: true };
        }
        b.gateAt = wrap(q, F.L);
      }
    }
    // a metro gate's forecourt: paved from the footpath right up to its steps, which stand askew to the road
    for (const g of world.metroGates || []) {
      if (!g.fore || g.side !== sg) continue;
      const i0 = track._globalNearest(g.x, g.z), m = Math.ceil(16 / ds);
      for (let k = -m; k <= m; k++) {
        const i = (i0 + k + N) % N, w0 = F.end(i, sg);
        let deep = 0;
        for (let d = w0; d < w0 + 17; d += 0.25) {
          const x = track.x[i] - track.tz[i] * sg * d - g.x, z = track.z[i] + track.tx[i] * sg * d - g.z;
          if (x * g.nx + z * g.nz >= g.D / 2 - 0.15 && Math.abs(x * g.nz - z * g.nx) < g.W / 2 + 1.6) deep = d - w0;
        }
        if (deep > 0.4 && F.flat(i)) cell[i] = { key: 'setts', deep, bound: null };
      }
    }
    // a monument's forecourt (delhiFort.js): open paving from the footpath up to its walls
    for (const g of world.courts || []) {
      if (g.side !== sg) continue;
      for (let k = -Math.round(g.half / ds); k <= Math.round(g.half / ds); k++) {
        const i = (g.i + k + N) % N;
        if (F.flat(i)) cell[i] = { key: 'setts', deep: g.far - F.end(i, sg), bound: null };
      }
    }
    // how far out it can go: to a side street, to where another stretch of the lap is nearer
    const stop = (i, w, d1) => {
      const P = (d) => [track.x[i] - track.tz[i] * sg * d, track.z[i] + track.tx[i] * sg * d];
      const bad = (d) => {
        const [x, z] = P(d);
        return ctx.onStreet(x, z) || ctx.far(x, z) < d - 0.5 || (world.occ.get(x, z) === 1 && d > w + 3.2);
      };
      for (let d = w + 0.15; d < d1; d += 0.6) if (bad(d)) {
        let a = Math.max(w, d - 0.6), b = d;
        for (let t = 0; t < 4; t++) bad((a + b) / 2) ? (b = (a + b) / 2) : (a = (a + b) / 2);
        return a;
      }
      return d1;
    };
    const reach = cell.map((c, i) => (c && !F.mouth(i, sg) ? stop(i, F.end(i, sg), Math.min(F.end(i, sg) + c.deep, track.curv[i] * -sg > 0.02 ? 0.9 / Math.abs(track.curv[i]) : 1e3)) : 0));
    ctx.verge[sg].reach = reach;
    const same = (a, b) => a && b && a.key === b.key && !!a.drive === !!b.drive;
    const P = (i, d, y) => [track.x[i] - track.tz[i] * sg * d, y, track.z[i] + track.tx[i] * sg * d];
    const LOW = -0.1;
    for (let i = 0; i < N; ) {
      let j = (i + 1) % N;
      const c = cell[i], w0 = F.end(i, sg);
      if (!c || reach[i] - w0 < 0.25) {
        i++;
        continue;
      }
      // (a straight even stretch in one piece, up to 6 m)
      let n = 1;
      while (n < 6 && i + n < N - 1 && same(c, cell[i + n]) && Math.abs(reach[i + n] - reach[i]) < 0.02 && Math.abs(track.curv[i + n]) < 0.004 && F.end(i + n, sg) === w0) n++;
      j = (i + n) % N;
      const [key, tile, paved] = GROUND[c.key], end = !cell[j] || !same(c, cell[j]) || F.end(j, sg) !== w0, a = reach[i], b = Math.max(F.end(j, sg), F.end(j, sg) !== w0 ? w0 : reach[j] || F.end(j, sg));
      const top = 0.2, yo = (d) => (paved ? top : top + (LOW - top) * Math.min(1, Math.max(0, (d - w0) / Math.max(4, c.deep - 0.01))));
      const p = P(i, w0, top), B = ctx.cb.get(p[0], p[2], key);
      const q = [p, P(i, a, yo(a)), P(j, b, yo(b)), P(j, w0, top)], o = sg > 0 ? q : [q[1], q[0], q[3], q[2]];
      B.quad(o[0], o[1], o[2], o[3], o.flatMap((v) => [v[0] / tile, v[2] / tile]), WHITE, [0, 1, 0]);
      if (paved) {
        const face = (u, v) => {
          const e = [u, v, [v[0], LOW, v[2]], [u[0], LOW, u[2]]], K = ctx.cb.get(u[0], u[2], 'concrete');
          K.quad(e[0], e[1], e[2], e[3], undefined, COL.conc);
          K.quad(e[1], e[0], e[3], e[2], undefined, COL.conc);
        };
        // (its edge where it stops in open ground, and where softer ground falls away beside it)
        if (a > w0 + c.deep - 0.1 && !ctx.world.buildMask?.get(...[0, 2].map((k) => q[1][k]))) face(q[1], q[2]);
        // (3 cm back from the end of the road's own footpath: the two in one plane flickered)
        const inn = (v, k, e) => [v[0] + track.tx[k] * e, v[1], v[2] + track.tz[k] * e];
        if (end) face(inn(P(j, w0, top), j, -0.03), inn(P(j, b, top), j, -0.03));
        const prev = (i + N - 1) % N;
        if (!same(c, cell[prev])) face(inn(P(i, w0, top), i, 0.03), inn(P(i, a, top), i, 0.03));
      }
      // (nothing wild grows on it)
      if (c.key !== 'scrub') for (let k = 0; k <= n; k++) for (let d = w0 + 0.6; d < a; d += 1.4) {
        const v = P((i + k) % N, d, 0);
        if (world.occ.get(v[0], v[2]) < 2) world.occ.markPoint(v[0], v[2], 2);
      }
      i += n;
    }
  }
}

/** Is (x, z) on a side street as it was laid (streets.js), or on its footpath? */
function streetTest(world) {
  const cell = 16, H = new Map();
  for (const S of world.laidStreets || []) {
    const [ax, az, bx, bz, h] = S;
    for (let i = Math.floor((Math.min(ax, bx) - h) / cell); i <= Math.floor((Math.max(ax, bx) + h) / cell); i++) for (let j = Math.floor((Math.min(az, bz) - h) / cell); j <= Math.floor((Math.max(az, bz) + h) / cell); j++) {
      const k = i * 100003 + j;
      H.has(k) ? H.get(k).push(S) : H.set(k, [S]);
    }
  }
  return (x, z, m = 0.04) => {
    for (const sc of world.track.shortcuts || []) if (sc.covers(x, z, m + 0.6)) return true;
    for (const [ax, az, bx, bz, h] of H.get(Math.floor(x / cell) * 100003 + Math.floor(z / cell)) || []) {
      const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < (h + m) ** 2) return true;
    }
    return false;
  };
}

// ------------------------------------------------------------------ along the kerb

/** Hedges, ropes, rails and grilles behind the kerb, wherever nothing stands in their way. */
function kerbside(ctx, F) {
  const { track, lite, world } = ctx;
  // (open in front of a bus shelter, or nobody could get on)
  const stop = (s, sg) => (world.shelters || []).some((q) => q.side === sg && track.inRange(s, q.s - q.L / 2 - 1, q.s + q.L / 2 + 1));
  for (const sg of [-1, 1]) {
    const kindAt = (i) => F.at(i, sg)?.kerb;
    for (const kind of ['hedge', 'bloom', 'wbeam', 'rope', 'grille', 'chain']) {
      const thick = kind === 'hedge' || kind === 'bloom';
      const runs = F.runs((s) => {
        const i = F.idx(s);
        if (kindAt(i) !== kind || !F.flat(i) || F.crossing(s, 0.6) || stop(s, sg)) return false;
        for (const e of [-2, -1, 0, 1, 2]) if (F.mouth(F.idx(s + e), sg)) return false;
        if (ctx.verge[sg][i]?.drive) return false;
        const S = F.stand(s, sg, thick ? 0.56 : 0.3);
        return !F.hit(S.x, S.z, thick ? 0.62 : 0.34, 1.5) && !F.crowded(S.x, S.z, thick ? 0.85 : 0.6);
      });
      for (const [a, b] of runs) {
        if (b - a < (thick ? 2.5 : 3.5) || F.kerb(F.idx(a), sg) !== F.kerb(F.idx(b), sg)) continue;
        const place = (s, o, y) => {
          const i = F.idx(s), p = at(track, s, sg * (F.kerb(i, sg) + o), {});
          return [p.x, track.y[i] + DECK + y, p.z];
        };
        const h = F.at(F.idx(a), sg).h || 1;
        if (thick) pieces(a, b, 24, (u, v, first, last) => {
          const q = h * (0.94 + 0.12 * (0.5 + 0.5 * Math.sin(u * 0.21 + sg)));
          ribbon(ctx, kind, u, v, place, HEDGE(0.12, 0.88, q, lite), { step: lite ? 3 : 0.8, wob: 0.075, seed: sg + 5, caps: true, tone: 0.16 });
          shoots(ctx, u, v, place, 0.12, 0.88, q, kind === 'bloom' ? 'leafBloom' : 'leaf');
          void first, last;
        });
        else if (kind === 'wbeam') wbeam(ctx, a, b, place);
        else if (kind === 'rope') ropes(ctx, F, a, b, sg);
        else if (kind === 'chain') chains(ctx, F, a, b, sg);
        else grille(ctx, F, a, b, sg);
      }
    }
  }
}
const pieces = (a, b, len, fn) => {
  const n = Math.max(1, Math.round((b - a) / len));
  for (let k = 0; k < n; k++) fn(a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n, k === 0, k === n - 1);
};
/** The expressway's steel guard rail: a W in section on posts every two metres, its ends turned down. */
export function wbeam(ctx, a, b, place) {
  const prof = [[0.16, 0.5], [0.08, 0.545], [0.08, 0.585], [0.15, 0.64], [0.15, 0.665], [0.08, 0.72], [0.08, 0.76], [0.16, 0.81], [0.175, 0.81], [0.175, 0.5]];
  pieces(a, b, 24, (u, v) => {
    ribbon(ctx, 'plain', u, v, place, prof, { step: ctx.lite ? 6 : 3, col: GALV, dark: 0.86, caps: false });
    const n = Math.round((v - u) / 2);
    for (let k = 0; k < n; k++) {
      const s = u + ((v - u) * (k + 0.5)) / n, p = place(s, 0.24, 0), q = place(s, 1, 0), S = new Stand(p[0], p[2], p[0] - q[0], p[2] - q[2], p[1], (key) => ctx.cb.get(p[0], p[2], key));
      S.box('plain', -0.05, 0.05, 0, 0.8, -0.07, 0.07, GALV, 'fklrt', 0.9);
      // (a red and a white reflector, turn about)
      if (!ctx.lite) S.box('lamp', -0.04, 0.04, 0.6, 0.67, 0.075, 0.085, k % 2 ? C('#7a1a14') : C('#8f8c84'), 'f');
    }
  });
}
/** Short concrete posts, banded, two wire ropes through them. */
function ropes(ctx, F, a, b, sg) {
  const n = Math.max(1, Math.round((b - a) / 1.7)), n8 = ctx.lite ? 6 : 10;
  let last = null;
  for (let k = 0; k <= n; k++) {
    const S = F.stand(a + ((b - a) * k) / n, sg, 0.3);
    S.turned('flood', 0, 0, [[0.11, 0], [0.1, 0.62]], n8, WHITE);
    S.turned('flood', 0, 0, [[0.102, 0.62], [0.102, 0.78]], n8, YEL);
    S.turned('flood', 0, 0, [[0.1, 0.78], [0.095, 0.9], [0.05, 0.96], [0, 0.965]], n8, WHITE);
    if (last) for (const y of [0.42, 0.72]) {
      const p = last.p(0, y, 0), q = S.p(0, y, 0), m = [(p[0] + q[0]) / 2, y - 0.045 + S.y, (p[2] + q[2]) / 2], v = (P) => [(P[0] - S.x) * S.rx + (P[2] - S.z) * S.rz, P[1] - S.y, (P[0] - S.x) * S.nx + (P[2] - S.z) * S.nz];
      S.tube('plain', [v(p), v(m), v(q)], 0.014, C('#6d7376'), ctx.lite ? 3 : 5);
    }
    last = S;
  }
}
/** Kartavya Path's: low white stone bollards, a black chain hung from each to the next. */
function chains(ctx, F, a, b, sg) {
  const n = Math.max(1, Math.round((b - a) / 2.3)), n8 = ctx.lite ? 6 : 12, BLACK = C('#1b1c1e'), LIME = C('#e9e5da');
  let last = null;
  for (let k = 0; k <= n; k++) {
    const S = F.stand(a + ((b - a) * k) / n, sg, 0.34);
    S.turned('flood', 0, 0, ctx.lite ? [[0.16, 0], [0.13, 0.56], [0.08, 0.68], [0, 0.7]] : [[0.19, 0], [0.19, 0.08], [0.14, 0.12], [0.125, 0.5], [0.16, 0.54], [0.16, 0.6], [0.12, 0.67], [0.05, 0.71], [0, 0.715]], n8, LIME);
    if (last) {
      const p = last.p(0, 0.5, 0), q = S.p(0, 0.5, 0), m = ctx.lite ? 4 : 7, v = (t) => {
        const P = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - 0.2 * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t];
        return [(P[0] - S.x) * S.rx + (P[2] - S.z) * S.rz, P[1] - S.y, (P[0] - S.x) * S.nx + (P[2] - S.z) * S.nz];
      };
      S.tube('plain', Array.from({ length: m + 1 }, (_, j) => v(j / m)), 0.022, BLACK, ctx.lite ? 3 : 5);
    }
    last = S;
  }
}
/** The footpath's railing along the kerb, painted green, its posts capped. */
function grille(ctx, F, a, b, sg) {
  const n = Math.max(1, Math.round((b - a) / 2.4)), it = ctx.sheet.items.fence;
  let last = null;
  for (let k = 0; k <= n; k++) {
    const S = F.stand(a + ((b - a) * k) / n, sg, 0.26);
    S.box('plain', -0.035, 0.035, 0, 1.08, -0.035, 0.035, C('#1f7a4c'), 'fklrt');
    if (last) panel(ctx, last.p(0, 0.08, 0), S.p(0, 0.08, 0), 0.94, it);
    last = S;
  }
}
/** The hedge along an underpass's wall top (layout.underpasses[].tops), its bougainvillea hanging down over the road. */
function wallTops(ctx, F) {
  const { track, lite } = ctx, rnd = mulberry32(2203), T = track.halfWidth + 0.45, PARA = 1.0; // (the walls' middle and height: roadMesh.js)
  for (const u of track.underpasses || []) for (const [sg, kind] of [[-1, u.tops?.left], [1, u.tops?.right]]) {
    if (kind !== 'hedge') continue;
    for (const [a, b] of F.runs((s) => track.inRange(s, u.s0, u.s1) && track.sunk[F.idx(s)] && !track.roofed[F.idx(s)])) {
      const place = (s, o, y) => {
        const p = at(track, s, sg * (T + o), {});
        return [p.x, PARA + y, p.z];
      };
      let lv = 1;
      pieces(a, b, 3, (p, q) => {
        lv = lv === 1 ? (rnd() < 0.45 ? 2 : 0) : rnd() < 0.7 ? 1 : lv;
        ribbon(ctx, FLOWER[lv], p, q, place, HEDGE(-0.36, 0.78, 0.86, lite), { step: lite ? 3 : 0.75, wob: 0.1, seed: 31, tone: 0.18 });
        shoots(ctx, p, q, place, -0.36, 0.78, 0.86, lv === 2 ? 'leafBloom' : 'leaf');
        // (over the edge: what has grown long, down the wall's face)
        if (lv && !lite) for (let k = 0; k < 2; k++) {
          // (each a few rows of leaves one under the other, narrower as it goes)
          const m = p + (q - p) * (0.25 + k * 0.5), rows = 2 + Math.floor(rnd() * 5);
          for (let j = 0; j < rows; j++) {
            const w = 0.72 * (1 - (0.55 * j) / rows), o = -0.47 - 0.02 * (j % 2), y = 0.34 - j * 0.19, A = place(m - w, o, y), B = place(m + w, o, y), n = place(m - w, o - 1, y), u = rnd();
            ctx.cb.get(A[0], A[2], 'leafBloom').quad([A[0], A[1] - 0.27, A[2]], [B[0], B[1] - 0.27, B[2]], B, A, [u, 1, u + w * 0.84, 1, u + w * 0.84, 0, u, 0], WHITE, [n[0] - A[0], 0.2, n[2] - A[2]]);
          }
        }
      });
    }
  }
}

// ------------------------------------------------------------------ medians

/**
 * What grows and stands on the medians, in pieces 2.2 m long that an auto crossing over drives
 * down (kind 'hedge', of leaves: solids.js 'plant'); the openings and their approaches bare.
 */
function medians(ctx, F) {
  const { world, track, lite } = ctx, { solids } = world, rnd = mulberry32(4117);
  // (where an expressway runs beside the lap: the strip of green between the two roads)
  const H = track.layout.highway, sg = H ? 1 : 0, mid = H ? CROSS.walkEnd + 0.95 : CROSS.medianCentre;
  const open = (i) => (H ? besideExpressway(track, i) : track.divided[i] && !track.medianCut?.[i] && !track.medianClear?.[i]);
  const free = (s, r = 0.75) => {
    const i = F.idx(s);
    if (!open(i) || !F.flat(i) || F.crossing(s, 0.8)) return false;
    const p = at(track, s, mid, {});
    return !F.hit(p.x, p.z, r, 2.4, false);
  };
  const place = (s, o, y) => {
    const p = at(track, s, mid + o, {});
    return [p.x, track.y[F.idx(s)] + DECK + y, p.z];
  };
  const LEN = 2.2;
  let lv = 0; // (how much of it is in flower: a step at a time, so green never stops dead at pink)
  for (const [a, b] of F.runs((s) => free(s))) {
    const n = Math.floor((b - a) / LEN);
    for (let k = 0; k < n; k++) {
      const u = a + ((b - a - n * LEN) / 2) + k * LEN, v = u + LEN, m = (u + v) / 2, st = F.at(F.idx(m), sg), dice = rnd(), dice2 = rnd();
      if (!st?.plant) continue;
      const up = st.plant === 'bloom' ? 0.8 : 0.34;
      lv = st.plant === 'hedge' ? 0 : lv === 1 ? (dice < up ? 2 : 0) : dice < (lv ? 0.75 : up) ? 1 : lv;
      const bloom = lv === 2, h = (st.h || 0.8) * (0.94 + dice2 * 0.12) * (1 + lv * 0.05), w = st.w || 1.3;
      const p = at(track, m, mid, {}), now = lv;
      const build = () => {
        ribbon(ctx, FLOWER[now], u, v, place, HEDGE(-w / 2, w, h, lite), { step: lite ? LEN : 0.73, wob: now ? 0.12 : 0.07, seed: 9, tone: 0.18, caps: true });
        shoots(ctx, u, v, place, -w / 2, w, h, bloom ? 'leafBloom' : 'leaf');
      };
      if (!solids) build();
      else {
        solids.begin({ kind: 'hedge', mat: 'plant', strength: 1.2, mass: 0.02, x: p.x, y: DECK, z: p.z, ry: p.h, colors: bloom ? [PINK, LEAF[0], LEAF[1]] : LEAF });
        try {
          solids.quiet(build);
          solids.offer(p.x, p.z, w / 2, LEN / 2, p.h, DECK, DECK + h, false, 'plant');
        } finally {
          solids.end();
        }
      }
    }
  }
  // the advertisements on the metro's piers, one to each side a driver sees, framed, a lamp over them
  const ADS = ['p_school', 'p_coach', 'p_paint', 'p_juice', 'p_home'], pj = {};
  if (world.piers) world.piers.forEach(([x, z, r], k) => {
    track.project(x, z, -1, pj);
    if (Math.abs(pj.d) > CROSS.farWalkEnd + 2 || ctx.far(x, z) > 24 || k % 3 === 2) return;
    const f = track.frameAt(pj.s, {});
    for (const way of [-1, 1]) {
      const S = new Stand(x, z, f.tx * way, f.tz * way, 0, (key) => ctx.cb.get(x, z, key)), it = ctx.sheet.items[ADS[(k * 2 + (way > 0 ? 1 : 0)) % ADS.length]], o = r + 0.16, w = 0.95, y = 2.35;
      ctx.quiet(() => {
        S.cell(it, -w, w, y, y + (it.h * w * 2) / it.w, o + 0.1, { key: 'gg' });
        S.box('plain', -w - 0.05, w + 0.05, y - 0.05, y + (it.h * w * 2) / it.w + 0.05, o - 0.12, o + 0.06, COL.dark, 'fklrtb');
      });
    }
  });
}

// ------------------------------------------------------------------ compounds

/** The walls, railings and hedges round the offices' and the houses' ground along the footpath, their gates and the guards at them. */
function bounds(ctx, F) {
  const { track, world, lite } = ctx, A = ctx.sheet.items, rnd = mulberry32(5519);
  for (const sg of [-1, 1]) {
    const cell = ctx.verge[sg], { reach } = cell;
    for (const kind of ['rail', 'wall', 'hedge', 'net', 'plaster', 'terra', 'white', 'jali', 'iron']) {
      const ok = (s) => {
        const i = F.idx(s), c = cell[i];
        if (!c || c.bound !== kind || reach[i] < F.end(i, sg) + 1.2) return false;
        const p = at(track, s, sg * (F.end(i, sg) + 0.45), {});
        return !F.hit(p.x, p.z, 0.4, 1.8);
      };
      for (const [a, b] of F.runs(ok)) {
        if (b - a < 3) continue;
        const place = (s, o, y) => {
          const i = F.idx(s), p = at(track, s, sg * (F.end(i, sg) + 0.45 + o), {});
          return [p.x, 0.2 + y, p.z];
        };
        const S0 = (s) => {
          const p = place(s, 0, 0), q = place(s, 1, 0);
          return new Stand(p[0], p[2], p[0] - q[0], p[2] - q[2], p[1], (key) => ctx.cb.get(p[0], p[2], key));
        };
        if (kind === 'hedge') pieces(a, b, 24, (u, v) => {
          ribbon(ctx, 'hedge', u, v, place, HEDGE(-0.1, 0.95, 1.3, lite), { step: lite ? 3 : 0.9, wob: 0.08, seed: 21 + sg, tone: 0.16 });
          shoots(ctx, u, v, place, -0.1, 0.95, 1.3);
        });
        const { every, post, fill, bills } = FENCES[kind] || {}, n = kind === 'hedge' ? -1 : Math.max(1, Math.round((b - a) / every));
        let last = null;
        for (let k = 0; k <= n; k++) {
          const s = a + ((b - a) * k) / n, S = S0(s);
          post(S);
          if (last !== null) {
            const m = Math.max(1, Math.ceil((s - last) / 2.4 - 0.01));
            for (let j = 0; j < m; j++) fill(ctx, last + ((s - last) * j) / m, last + ((s - last) * (j + 1)) / m, place, A);
            // (a bill pasted on the wall now and then)
            if (bills && rnd() < 0.2) {
              const it = A[['p_school', 'p_coach', 'p_paint', 'p_home'][Math.floor(rnd() * 4)]], T = S0((last + s) / 2), w = 0.42;
              T.cell(it, -w, w, 0.62, 0.62 + (it.h / it.w) * w * 2, 0.125, { key: 'gg' });
            }
          }
          last = s;
        }
      }
    }
    // ---- the gates: two pillars, a guard's cabin, its boom up, the guard beside it
    for (const b of ctx.built) {
      if (b.side !== sg || b.gateAt === undefined || b.set < 6.5 || b.set > 30) continue;
      const i = F.idx(b.gateAt), c = cell[i];
      if (!c?.drive || reach[i] < F.end(i, sg) + 4) continue;
      const wide = b.kind === 'house' ? 1.7 : 3.4, put = (e, o) => {
        const j = F.idx(b.gateAt + e), p = at(track, b.gateAt + e, sg * (F.end(j, sg) + o), {});
        return new Stand(p.x, p.z, -sg * p.rx, -sg * p.rz, 0.2, (key) => ctx.cb.get(p.x, p.z, key));
      };
      const posts = [];
      for (const e of [-1, 1]) {
        const S = put(e * (wide + 0.45), 0.45);
        if (F.hit(S.x, S.z, 0.4, 2)) continue;
        posts.push(e);
        const key = b.kind === 'house' ? 'wall' : 'stone', col = b.kind === 'house' ? C('#e6d6b4') : COL.off;
        S.box(key, -0.3, 0.3, 0, 1.95, -0.3, 0.3, col, 'fklr');
        S.box('flood', -0.38, 0.38, 1.95, 2.06, -0.38, 0.38, WHITE, 'fklrtb');
        S.box('lamp', -0.13, 0.13, 2.06, 2.3, -0.13, 0.13, C('#ffe6b8'), 'fklrt');
        S.box('plain', -0.17, 0.17, 2.3, 2.34, -0.17, 0.17, COL.dark, 'fklrt');
      }
      if (b.kind === 'house') {
        // (its sheet gate, standing half open: a leaf on each pillar that is there, back into the yard)
        const col = C(['#3a4a5c', '#5b3a2a', '#2f4a3a', '#6b6f73'][b.seed % 4]), dark = col.clone().multiplyScalar(0.72);
        for (const e of [-1, 1]) {
          const S = put(e * (wide + 0.12), 0.5).sub(0, 0, 0, e * sg * (1.05 + rnd() * 0.3)), f = e * sg;
          if (!posts.includes(e)) continue;
          const part = (u0, u1, y0, y1, t, c) => S.box('plain', f > 0 ? u0 : -u1, f > 0 ? u1 : -u0, y0, y1, -t, t, c, 'fklrtb');
          part(0.05, 1.6, 0.12, 1.66, 0.012, col);
          for (const y of [0.08, 0.82, 1.64]) part(0, 1.65, y, y + 0.07, 0.042, dark);
          for (const u of lite ? [0, 1.59] : [0, 0.4, 0.8, 1.2, 1.59]) part(u, u + 0.06, 0.08, 1.71, 0.036, dark);
        }
        continue;
      }
      const S = put(wide + 1.9, 1.5);
      if (F.hit(S.x, S.z, 1, 2)) continue;
      cabin(ctx, S);
      ctx.things.push([S.x, S.z, 1.1]);
      const G = put(wide + 0.5, 1.1);
      ctx.world.gatherings.push([G.x, G.z]);
      ctx.crowd.add(G.x, 0.2, G.z, G.ry + 0.3 * sg, 1, { clip: 'atEase', body: 'man_shirt', color: C('#39465e'), bottom: C('#22262f'), work: true });
      // (the boom, up)
      const T = put(wide - 0.1, 1.0);
      T.box('plain', -0.13, 0.13, 0, 1.0, -0.13, 0.13, YEL, 'fklrt');
      for (let k = 0; k < 7; k++) {
        const y0 = 0.95 + k * 0.72, f = 0.12 + k * 0.1;
        T.tube('plain', [[f * sg, y0, 0], [(f + 0.1) * sg, y0 + 0.72, 0]], 0.045, k % 2 ? WHITE : COL.red, lite ? 4 : 6);
      }
    }
  }
}
/** A guard's cabin: painted sheet, a window on three sides, a sloping lid. */
export function cabin(ctx, S, col = C('#e9ecec'), band = C('#2f6ea8')) {
  S.box('flood', -0.72, 0.72, 0, 0.12, -0.72, 0.72, COL.conc, 'fklrt');
  S.box('flood', -0.65, 0.65, 0.12, 0.98, -0.65, 0.65, band, 'fklr');
  S.box('flood', -0.65, 0.65, 0.98, 1.08, -0.65, 0.65, col, 'fklrt');
  // (the glass a hand's width in: flush with the sheet it shimmered from down the road)
  S.box('curtain', -0.55, 0.55, 1.08, 1.9, -0.55, 0.55, C('#8fb0b8'), 'fklr', 0.9, [0, 0, 0.12, 0, 0.12, 0.08, 0, 0.08]);
  for (const [u, o] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) S.box('flood', u * 0.65 - 0.05, u * 0.65 + 0.05, 1.08, 1.9, o * 0.65 - 0.05, o * 0.65 + 0.05, col, 'fklr');
  S.box('flood', -0.67, 0.67, 1.9, 2.2, -0.67, 0.67, col, 'fklrb');
  S.box('flood', -0.86, 0.86, 2.2, 2.3, -0.86, 0.95, band, 'fklrtb');
}

// ------------------------------------------------------------------ set pieces and trees

/** The plan's own things (THINGS): each at the first free place near where the real one is. */
function furniture(ctx, F) {
  (THINGS[ctx.track.layout.id] || []).forEach(([s, sg, kind, how = {}], k) => {
    const T = FURNITURE[kind] || DELHI_THINGS[kind];
    if (!T) return;
    const { out = 1.2, top = 2.4 } = T, r = how.r ?? (kind === 'barricade' ? (how.n || 3) * 1.12 : T.r || 0.5);
    const S = [0, 1.5, -1.5, 3, -3, 5, -5, 8, -8, 11, -11].map((o) => F.stand(s + o, sg, how.out ?? out)).find((q) => F.flat(q.i) && !F.mouth(q.i, sg) && !F.mouth(F.idx(q.s + r), sg) && !F.mouth(F.idx(q.s - r), sg) && !F.hit(q.x, q.z, r, top) && !F.crowded(q.x, q.z, r + 0.3) && !ctx.onStreet(q.x, q.z, r) && (!T.fits || T.fits(ctx, q, how, F)));
    if (!S) return void (ctx.missed ||= []).push([kind, Math.round(s), sg]);
    T.build(ctx, S, how, F, mulberry32(k * 71 + 5));
    ctx.things.push([S.x, S.z, r]);
    if (T.about) ctx.world.gatherings.push([S.x, S.z]);
  });
}

/**
 * The electricity board's poles down a street (cityPlan.js WIRES) and all that hangs between
 * them: four bare lines on their insulators, and lower down the cable and broadband men's black
 * bundles, sagging as they like; coils of the spare on the poles.
 */
function poles(ctx, F) {
  const { world, lite } = ctx, rnd = mulberry32(7411), G = C('#b7b1a4');
  for (const [a, b, sg, out = 3.75, every = 27] of WIRES[ctx.track.layout.id] || []) {
    const len = wrap(b - a, F.L), n = Math.max(1, Math.round(len / every));
    let last = null;
    for (let k = 0; k <= n; k++) {
      const S = [0, 2, -2, 4, -4, 6, -6, 8, -8].map((o) => F.stand(a + (len * k) / n + o, sg, out, 0)).find((q) => F.flat(q.i) && !F.mouth(q.i, sg) && !F.hit(q.x, q.z, 0.55, 7.5) && !ctx.onStreet(q.x, q.z, 0.4) && !F.crowded(q.x, q.z, 0.7) && !world.clear?.blocked(q.x, q.z, 0.1, 8.4, 0.6));
      if (!S) {
        last = null;
        continue;
      }
      S.y = 0;
      S.box('flood', -0.12, 0.12, 0, 8.2, -0.1, 0.1, G, 'fklrt');
      for (const y of [7.3, 7.95]) S.box('plain', -0.045, 0.045, y, y + 0.09, -0.72, 0.72, C('#7d8386'), 'fklrtb');
      for (const [y, o] of [[8.04, -0.62], [8.04, 0.62], [7.39, -0.62], [7.39, 0.62]]) S.turned('plain', 0, o, [[0.05, y], [0.065, y + 0.05], [0.035, y + 0.09], [0.055, y + 0.13], [0.02, y + 0.17]], lite ? 4 : 6, C('#e6e0d2'));
      if (rnd() < 0.55) {
        const y = 5.2 + rnd() * 0.5, m = lite ? 6 : 10, P = [];
        for (let q = 0; q <= m; q++) P.push([Math.sin((q / m) * 6.283) * 0.24, y + Math.cos((q / m) * 6.283) * 0.27, 0.15]);
        S.tube('plain', P, 0.03, BLK, lite ? 3 : 4);
      }
      if (rnd() < 0.4) S.box('plain', -0.17, 0.17, 4.3, 4.78, 0.1, 0.32, C('#8c9296'), 'flrtb');
      ctx.things.push([S.x, S.z, 0.4]);
      world.solids?.pole(S.x, S.z, 0.5);
      if (last) {
        for (const [y, o] of [[8.21, -0.62], [8.21, 0.62], [7.56, -0.62], [7.56, 0.62]]) string(ctx, last.p(0, y, o), S.p(0, y, o), 0.35, lite ? 4 : 7);
        const sag = rnd(); // (one roll for them all: a phone hangs fewer)
        for (let q = 0; q < (lite ? 2 : 5); q++) string(ctx, last.p(0, 5.3 + q * 0.22, 0.12), S.p(0, 5.25 + q * 0.24, 0.12), 0.5 + ((sag + q * 0.37) % 1) * 0.8, lite ? 5 : 8);
      }
      last = S;
    }
  }
}

/** Trees along the back of the footpath and in the lawns, the plan's kinds, clear of the lamps, the boards and the doors. */
function trees(ctx, F) {
  const { world, track } = ctx, rnd = mulberry32(9091), put = [];
  const ask = (x, z, type, s, y, tx, tz, gap = 36) => {
    if (put.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < gap)) return false;
    put.push([x, z]);
    world.treeRequests.push({ x, z, type, s, y, tx, tz, lawn: true });
    ctx.things.push([x, z, 0.45]);
    return true;
  };
  for (const sg of [-1, 1]) for (let s = 5; s < F.L; ) {
    const i = F.idx(s), st = F.at(i, sg), a = rnd(), b = rnd(), c = rnd(), d = rnd();
    if (!st?.tree) {
      s += 6;
      continue;
    }
    s += st.tree * (0.7 + a * 0.6);
    const j = F.idx(s), cell = ctx.verge[sg][j], end = F.end(j, sg);
    if (!F.flat(j) || F.mouth(j, sg) || F.mouth(F.idx(s + 3), sg) || F.mouth(F.idx(s - 3), sg) || cell?.drive || !F.at(j, sg)?.tree) continue;
    const kinds = st.kinds || ['round'], type = kinds[Math.floor(b * kinds.length)];
    // (in the open ground behind the wall where there is some, else at the footpath's back edge)
    const room = (ctx.verge[sg].reach[j] || 0) - end, deep = room > 5.5 && c < 0.62 && !COURT_OPEN.has(cell?.key), out = deep ? end + 2.4 + d * Math.min(4, room - 5) : end - 0.7;
    const p = at(track, s, sg * out, {});
    if (F.hit(p.x, p.z, deep ? 2.2 : 1.3, 7) || world.buildMask?.get(p.x, p.z) === 1 || ctx.onStreet(p.x, p.z, 1)) continue;
    // (nor before a direction board, where its leaves would hang over the words)
    if (!deep && (ctx.masts || []).some(([q, e]) => e === sg && track.wrapS(q - s) < 20)) continue;
    const near = [1.8, -1.8].some((e) => [e, 0].some((f) => world.buildMask?.get(p.x + e, p.z + f) === 1 || world.buildMask?.get(p.x + f, p.z + e) === 1));
    if (near) continue;
    ask(p.x, p.z, type, (st.size || 1) * (0.82 + d * 0.36), deep ? 0.05 : 0.2, p.tx, p.tz);
  }
  // the belts of tall trees along the highways, and round a flyover's foot, their crowns over its
  // parapet: rows on the open ground from `lo` to `hi` m out past the road's own edge
  for (const sg of [-1, 1]) for (let s = 3; s < F.L; ) {
    const g = F.at(F.idx(s), sg)?.belt, a = rnd();
    if (!g) {
      s += 5;
      continue;
    }
    s += g.every * (0.75 + a * 0.5);
    for (let o = g.lo; o <= g.hi; o += g.row || 7) {
      const b = rnd(), c = rnd(), d = rnd(), e = rnd(), j = F.idx(s + (b - 0.5) * 4), out = F.end(j, sg) + o + (c - 0.5) * 3, p = at(track, s + (b - 0.5) * 4, sg * out, {});
      if (!F.at(j, sg)?.belt || (F.flat(j) && F.mouth(j, sg)) || ctx.far(p.x, p.z) < out - 1.5 || world.occ.get(p.x, p.z) >= 2 || F.hit(p.x, p.z, 1.5, 9) || world.buildMask?.get(p.x, p.z) === 1 || ctx.onStreet(p.x, p.z, 1.6) || besideRoad(world, p.x, p.z)) continue;
      ask(p.x, p.z, g.kinds[Math.floor(d * g.kinds.length)], (g.size || 1) * (0.85 + e * 0.35), -0.05, p.tx, p.tz, 19);
    }
  }
}
/** Is (x, z) on the expressway that runs on past the lap (world/highway.js), or within 3 m of it? */
function besideRoad(world, x, z) {
  const H = world.track.layout.highway;
  if (!H) return false;
  const r = H.carriageway + H.median / 2 + (H.verge || 0) + 3, A = H.axis, e = H.extend || 0, n = A.length;
  const on = (a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return (a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2 < r * r;
  };
  const past = (p, q) => {
    const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
    return [p[0] + ((p[0] - q[0]) / l) * e, p[1] + ((p[1] - q[1]) / l) * e];
  };
  for (let k = 0; k + 1 < n; k++) if (on(A[k], A[k + 1])) return true;
  return on(A[0], past(A[0], A[1])) || on(A[n - 1], past(A[n - 1], A[n - 2]));
}
const COURT_OPEN = new Set(['setts', 'tar', 'stone']);

// ------------------------------------------------------------------ paint on the road

const PU = { ahead: [0, 1 / 8], left: [1 / 8, 2 / 8], right: [2 / 8, 3 / 8], both: [3 / 8, 4 / 8], slow: [4 / 8, 7 / 8], solid: [7.3 / 8, 7.7 / 8] };
let PAINTED = null;
/** Arrows and words, thermoplastic white, worn: eight columns; up the picture is on along the road. */
function paintTexture() {
  if (PAINTED) return PAINTED;
  const W = 1024, H = 512, q = W / 8, c = makeCanvas(W, H), g = c.getContext('2d'), r = mulberry32(31);
  g.fillStyle = '#fff';
  const poly = (i, P) => {
    g.beginPath();
    P.forEach(([x, y], k) => (k ? g.lineTo((i + x) * q, y * H) : g.moveTo((i + x) * q, y * H)));
    g.closePath();
    g.fill();
  };
  const shaft = (i, x0, x1, y0, y1) => poly(i, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  shaft(0, 0.43, 0.57, 0.34, 0.98);
  poly(0, [[0.5, 0.02], [0.8, 0.36], [0.2, 0.36]]);
  for (const [i, m] of [[1, 1], [2, -1]]) {
    const X = (x) => (m > 0 ? x : 1 - x);
    poly(i, [[X(0.62), 0.98], [X(0.76), 0.98], [X(0.76), 0.3], [X(0.42), 0.17], [X(0.42), 0.28], [X(0.62), 0.37]]);
    poly(i, [[X(0.06), 0.2], [X(0.46), 0.03], [X(0.46), 0.42]]);
  }
  shaft(3, 0.6, 0.72, 0.34, 0.98);
  poly(3, [[0.66, 0.02], [0.92, 0.36], [0.4, 0.36]]);
  poly(3, [[0.62, 0.74], [0.62, 0.62], [0.34, 0.5], [0.34, 0.6]]);
  poly(3, [[0.04, 0.52], [0.38, 0.38], [0.38, 0.7]]);
  g.save();
  g.translate(5.5 * q, H * 0.5);
  g.scale(1, 1.9);
  g.font = '900 150px "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('SLOW', 0, 6, q * 2.86);
  g.restore();
  g.fillRect(7 * q, 0, q, H);
  // (worn by the wheels)
  g.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 2600; k++) {
    g.globalAlpha = 0.25 + r() * 0.6;
    g.fillRect(r() * W, r() * H, 1 + r() * 4, 2 + r() * 9);
  }
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  return (PAINTED = canvasTexture(c, { repeat: false, aniso: 8 }));
}
function roadPaint(ctx, F) {
  const { track } = ctx, { L } = F, list = PAINT[track.layout.id] || [];
  if (!list.length) return null;
  const pos = [], uv = [], idx = [], col = [], p = {}, WHT = [0.86, 0.85, 0.8];
  const lay = (s0, s1, d0, d1, [u0, u1], v0, v1, c = WHT, y = 0.014) => {
    const n = Math.max(1, Math.ceil((s1 - s0) / 2.4));
    for (let k = 0; k <= n; k++) {
      const t = k / n, s = s0 + (s1 - s0) * t;
      at(track, s, 0, p);
      const Y = track.y[F.idx(s)] + y;
      pos.push(p.x + p.rx * d0, Y, p.z + p.rz * d0, p.x + p.rx * d1, Y, p.z + p.rz * d1);
      uv.push(u0, v0 + (v1 - v0) * t, u1, v0 + (v1 - v0) * t);
      col.push(...c, ...c);
      if (k) {
        const b = pos.length / 3 - 4;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
  };
  const HW = track.halfWidth;
  for (const [s, kind, how = []] of list) {
    if (F.crossing(s, 6)) continue;
    if (kind === 'arrows') how.forEach((a, k) => {
      if (!a) return;
      const n = how.length, d = -HW + ((k + 0.5) * 2 * HW) / n;
      lay(s, s + 5, d - 0.62, d + 0.62, PU[a], 0, 1);
    });
    else if (kind === 'slow') for (const d of [1, 3].map((k) => -HW + (k * HW) / laneCount(2 * HW))) lay(s, s + 4.2, d - 1.3, d + 1.3, PU.slow, 0.06, 0.94);
    else if (kind === 'rumble') for (let k = 0; k < 9; k++) lay(s + k * 0.72, s + k * 0.72 + 0.26, -HW + 0.35, HW - 0.35, PU.solid, 0.1, 0.16, WHT);
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) {
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]];
    g.computeVertexNormals();
  }
  const mat = paintWorld(new THREE.MeshToonMaterial({ map: paintTexture(), alphaTest: 0.42, vertexColors: true, gradientMap: RAMP_SOFT, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { paint: 0.2, grime: 0, road: true });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'gurugram:paint';
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  void L;
  return mesh;
}

// ------------------------------------------------------------------ whoever is walking by

/**
 * People walking along the footpaths, each on a straight stretch of their own with nothing and
 * nobody standing in it: office workers in twos by Cyber City, shoppers thick before the malls, a
 * few on the expressway's service road. Then those standing about at the doors.
 */
function walkers(ctx, F) {
  const { track } = ctx, { L } = F, rnd = mulberry32(6263 + track.N), taken = [];
  for (const sg of [-1, 1]) {
    let s = 3;
    while (s < L - 4) {
      const i0 = F.idx(s), every = F.at(i0, sg)?.walk;
      if (!every || !F.flat(i0)) {
        s += 6;
        continue;
      }
      const l = 7 + rnd() * 10, m = Math.ceil(l / 0.5), thick = F.at(i0, sg).kerb === 'hedge' || F.at(i0, sg).kerb === 'bloom';
      // (well in from the far carriageway's edge: whoever stands by it narrows the road there, corridor.js)
      const lo = F.far(i0, sg) ? 1.75 : thick ? 1.45 : 0.95, hi = 3.7;
      let ok = null;
      for (let t = 0; t < 7 && !ok; t++) {
        const out = lo + (hi - lo) * ((rnd() + t) / 7), A = F.stand(s, sg, out), B = F.stand(s + l, sg, out);
        let good = F.kerb(A.i, sg) === F.kerb(B.i, sg);
        const beside = taken.filter((p) => p.sg === sg && Math.abs(p.out - out) < 0.84 && s + l > p.a - 0.6 && s < p.b + 0.6);
        for (let k = 0; k <= m && good; k++) {
          const u = k / m, x = A.x + (B.x - A.x) * u, z = A.z + (B.z - A.z) * u, q = s + l * u, i = F.idx(q);
          if (F.mouth(i, sg) || !F.flat(i) || F.crossing(q, 0.4)) good = false;
          else if (beside.some((p) => q > p.a - 0.6 && q < p.b + 0.6)) good = false;
          else if (F.hit(x, z, 0.42, 2.3) || F.crowded(x, z, 0.62)) good = false;
          else if (k === m >> 1) {
            const M = F.stand(q, sg, out);
            if ((M.x - x) ** 2 + (M.z - z) ** 2 > 0.09) good = false;
          }
        }
        if (good) ok = { A, B, out };
      }
      if (ok) {
        const [P, Q] = rnd() < 0.5 ? [ok.B, ok.A] : [ok.A, ok.B], w = Math.hypot(Q.x - P.x, Q.z - P.z);
        ctx.crowd.add(P.x, P.y, P.z, Math.atan2(Q.x - P.x, Q.z - P.z), 0.94 + rnd() * 0.1, { clip: rnd() < 0.34 ? 'stroll' : 'walk', walk: w, speed: 0.9 + rnd() * 0.22 });
        taken.push({ sg, out: ok.out, a: s, b: s + l });
        s += every * (0.5 + rnd());
      } else s += 1.8;
    }
  }
  // ---- over the footbridges
  for (const [x0, z0, x1, z1, y] of ctx.decks || []) {
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 15));
    for (let k = 0; k < n; k++) {
      const a = (k + 0.08 + rnd() * 0.2) / n, b = (k + 0.92) / n, back = rnd() < 0.5, [p, q] = back ? [b, a] : [a, b], X = (t) => x0 + (x1 - x0) * t, Z = (t) => z0 + (z1 - z0) * t;
      ctx.crowd.add(X(p), y, Z(p), Math.atan2(X(q) - X(p), Z(q) - Z(p)), 0.95 + rnd() * 0.08, { clip: 'walk', walk: l * (b - a), speed: 0.92 + rnd() * 0.18 });
    }
  }
  ctx.walkerCount = taken.length;
  // ---- standing about on the forecourts: in twos and threes, waiting, talking, on their phones
  const CROWDED = { grandArcade: 9, megaSquare: 8, sitara: 11, metropolis: 12, cityCentre: 11, store: 8, regent: 5, hub: 16, ambar: 12, world: 10, sco: 5, market: 4, drivein: 5, office: 3, round: 4, gateway: 4, inn: 3, hotel: 3, aero: 4 };
  for (const b of ctx.built) {
    const n = b.crowd ?? CROWDED[b.kind];
    if (!n || !b.side || b.set > 30) continue;
    const { S } = b;
    // (its doors, all along the front: what they stand about for)
    for (let u = -b.w / 2; u <= b.w / 2; u += 5) {
      const p = S.p(u, 0, 4.2);
      ctx.world.gatherings.push([p[0], p[2]]);
    }
    for (let k = 0, tries = 0; k < n && tries < n * 6; tries++) {
      const u = (rnd() - 0.5) * (b.w - 5), o = 1.2 + rnd() * Math.max(0.6, Math.min(b.set - 1.4, 7)), two = rnd() < 0.55, p = S.p(u, 0, o), y = 0.2;
      if (F.hit(p[0], p[2], 0.5, 2.2, false) || F.crowded(p[0], p[2], 1.1) || ctx.world.buildMask?.get(p[0], p[2]) === 1 || ctx.onStreet(p[0], p[2], 0.6)) continue;
      const j = ctx.far(p[0], p[2]);
      if (j < CROSS.walkEnd + 0.6 && !F.flat(ctx.far.i)) continue;
      const ry = rnd() * Math.PI * 2;
      if (two) for (const e of [-1, 1]) ctx.crowd.add(p[0] + Math.sin(ry) * 0.42 * e, y, p[2] + Math.cos(ry) * 0.42 * e, ry + (e > 0 ? Math.PI : 0), 0.95 + rnd() * 0.08, { clip: ['talk', 'idle', 'folded', 'talk'][Math.floor(rnd() * 4)] });
      else ctx.crowd.add(p[0], y, p[2], S.ry + (rnd() - 0.5) * 1.6, 0.95 + rnd() * 0.08, { clip: ['phone', 'idle', 'phone', 'eat', 'folded'][Math.floor(rnd() * 5)] });
      k += two ? 2 : 1;
    }
  }
}
