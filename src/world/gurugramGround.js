import * as THREE from 'three';
import { GALI } from '../track/Shortcut.js';
import { mulberry32 } from './textures.js';
import { inRing, obbOverlap } from './occupancy.js';

/**
 * Whose ground is it: where a building of Gurugram's may stand (every one of them asks freeRing),
 * and how Mahipalpur's shortcut is set out between its houses. Nothing in here draws: tested in
 * node (gurugramGround.test.js).
 */

/** One of a list, by the dice. */
export const pickOf = (rnd) => (l) => l[Math.floor(rnd() * l.length)];
/** A deck of cards dealt round, shuffled by the building's own dice: no two neighbours alike. */
export const deal = (rnd, l) => {
  const d = [...l];
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  let k = 0;
  return () => d[k++ % d.length];
};

/** Is all of the ring P ([x, z] corners) on free ground, m metres round it too? */
export function freeRing(ctx, P, m = 1.2, limit = 0) {
  const { occ } = ctx.world, lanes = ctx.track.shortcuts || [];
  // (a shortcut's lane is laid after the city is built: nothing may stand in it or on its paving)
  const lane = (x, z) => lanes.some((sc) => sc.covers(x, z, 0.3));
  const flat = P.flatMap((p) => p);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of P) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (z0 = Math.min(z0, z)), (z1 = Math.max(z1, z));
  for (let x = x0; x <= x1; x += 2) for (let z = z0; z <= z1; z += 2) if (inRing(flat, x, z) && (occ.get(x, z) > limit || lane(x, z))) return false;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    for (let t = 0; t <= L; t += 1.5) {
      const x = a[0] + ((b[0] - a[0]) * t) / L, z = a[1] + ((b[1] - a[1]) * t) / L;
      if (occ.get(x + nx * m, z + nz * m) > limit || lane(x, z)) return false;
    }
  }
  return true;
}
/** This ground is taken. */
export function take(ctx, P, v = 3) {
  const { world } = ctx, flat = P.flatMap((p) => p);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of P) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (z0 = Math.min(z0, z)), (z1 = Math.max(z1, z));
  for (let x = x0; x <= x1; x += 1) for (let z = z0; z <= z1; z += 1) if (inRing(flat, x, z)) {
    world.occ.markPoint(x, z, v);
    if (v >= 3) world.buildMask?.markPoint(x, z, 1);
  }
}

// ------------------------------------------------------------------ the lane set out

const C = (h) => new THREE.Color(h);
export const PLASTER = ['#ecdfc0', '#e0c08e', '#d9a88e', '#bcd0c7', '#c6d1dc', '#ead9d2', '#dfd9cc', '#c9b28e', '#e6d28a', '#efeade', '#d3c3b0', '#c5cfae'].map(C);
const TILES = ['#8a4636', '#4d5d6d', '#97765a', '#6a7568', '#b3a08a', '#3f5a5c', '#77506a'].map(C);

/** The line of the house fronts down one side, [{ x, z, t }]: t metres along it. (Inside a bend, where it would double back on itself, it turns a corner.) */
function frontLine(sc, side, out) {
  const P = [], pr = {};
  for (let k = 0; k < sc.N; k++) {
    const x = sc.x[k] - sc.tz[k] * side * out, z = sc.z[k] + sc.tx[k] * side * out;
    if (Math.abs(sc.project(x, z, pr, k).d) < out - 0.04) continue;
    const q = P[P.length - 1], l = q ? Math.hypot(x - q.x, z - q.z) : 0;
    if (q && l < 0.2) continue;
    P.push({ x, z, k, t: q ? q.t + l : 0 });
  }
  return P;
}
export const along = (P, t) => {
  let a = 0, b = P.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (P[m].t <= t) a = m;
    else b = m;
  }
  const f = Math.min(1, Math.max(0, (t - P[a].t) / (P[b].t - P[a].t || 1)));
  return { x: P[a].x + (P[b].x - P[a].x) * f, z: P[a].z + (P[b].z - P[a].z) * f, k: P[a].k, t };
};

/** Where the map's own lanes and streets come up to it: [{ side, t (along the front line), wide, x, z, dx, dz (outwards) }]. */
function mouths(ctx, sc, wide, line, out) {
  const { world, geo } = ctx, list = [], pr = {}, reach = sc.halfWidth + sc.verge + 5;
  // (the ground the lane is on, with room to spare: the map's other streets can't come up to it)
  const [x0, x1, z0, z1] = [Math.min(...sc.x) - reach, Math.max(...sc.x) + reach, Math.min(...sc.z) - reach, Math.max(...sc.z) + reach];
  for (const road of geo?.roads || []) {
    if (road.cls > 4 || road.tunnel || road.bridge) continue;
    const P = road.pts, w = Math.min(5.2, wide(road));
    let last = null;
    for (let i = 0; i + 3 < P.length; i += 2) {
      if (Math.max(P[i], P[i + 2]) < x0 || Math.min(P[i], P[i + 2]) > x1 || Math.max(P[i + 1], P[i + 3]) < z0 || Math.min(P[i + 1], P[i + 3]) > z1) {
        last = null;
        continue;
      }
      const L = Math.hypot(P[i + 2] - P[i], P[i + 3] - P[i + 1]), n = Math.max(1, Math.ceil(L / 0.3));
      for (let j = 0; j < n; j++) {
        const x = P[i] + ((P[i + 2] - P[i]) * j) / n, z = P[i + 1] + ((P[i + 3] - P[i + 1]) * j) / n, q = { x, z, in: sc.covers(x, z, 0, pr), d: pr.d };
        if (last && last.in !== q.in) {
          const a = q.in ? q : last, b = q.in ? last : q;
          if (Math.abs(Math.abs(a.d) - out) < 0.6) list.push({ side: a.d < 0 ? -1 : 1, x: a.x, z: a.z, dx: (b.x - a.x) / 0.3, dz: (b.z - a.z) / 0.3, w });
        }
        last = q;
      }
    }
  }
  const good = [];
  for (const m of list) {
    const P = line[m.side], l = Math.hypot(m.dx, m.dz) || 1;
    m.dx /= l;
    m.dz /= l;
    const q = P.reduce((a, b) => ((b.x - m.x) ** 2 + (b.z - m.z) ** 2 < (a.x - m.x) ** 2 + (a.z - m.z) ** 2 ? b : a));
    m.t = q.t;
    // (straight out from the lane more or less, its ground free a little way in, clear of the last one)
    const c = Math.abs(m.dx * -sc.tz[q.k] + m.dz * sc.tx[q.k]);
    m.wide = m.w / Math.max(0.5, c) + 0.5;
    let free = c > 0.72;
    for (let a = 1.5; a <= 11 && free; a += 1) if (world.occ.get(m.x + m.dx * a, m.z + m.dz * a) > 0) free = false;
    if (free && !good.some((g) => g.side === m.side && Math.abs(g.t - m.t) < (g.wide + m.wide) / 2 + 3)) good.push(m);
  }
  // (the ground behind each gate kept: no house stands across a lane)
  for (const m of good) for (let a = 1; a < 17; a += 1.5) world.occ.markRect(m.x + m.dx * a, m.z + m.dz * a, m.w + 0.4, 1.6, Math.atan2(m.dx, m.dz), 2);
  return good;
}

/**
 * The lane set out: { lots, gates, walls, line, out }. lots: a house each, its middle front (x, z),
 * the way it faces, w by d, and what it is; every one of them behind the line an auto may come up
 * to, on free ground, off its neighbours. walls: the stretches [side, t0, t1] between them.
 * wide(road): how wide a street of the map is drawn.
 */
export function setOut(ctx, sc, wide) {
  const { world } = ctx, { occ } = world, rnd = mulberry32(1912), pick = pickOf(rnd), out = sc.halfWidth + GALI.front, pr = {};
  const line = { '-1': frontLine(sc, -1, out), 1: frontLine(sc, 1, out) }, gates = mouths(ctx, sc, wide, line, out), lots = [], walls = [];
  const kinds = deal(rnd, ['rail', 'hood', 'box', 'tile', 'rail', 'hood', 'cage', 'rail', 'box', 'old', 'tile', 'hood', 'guest', 'rail', 'raw', 'box', 'cage']);
  const floors = deal(rnd, [3, 4, 2, 3, 4, 3, 2, 4, 3, 5]);
  for (const side of [-1, 1]) {
    const P = line[side], T = P[P.length - 1].t, shut = gates.filter((g) => g.side === side).map((g) => [g.t - g.wide / 2, g.t + g.wide / 2]).sort((a, b) => a[0] - b[0]);
    const fit = (t, w) => {
      const A = along(P, t);
      let u = t + w, B = along(P, u);
      for (let j = 0; j < 40 && Math.hypot(B.x - A.x, B.z - A.z) < w && u < T; j++) B = along(P, (u += 0.1));
      const L = Math.hypot(B.x - A.x, B.z - A.z);
      if (L < w - 0.15) return null;
      // (towards the lane; and as far back from the line as a front straight across a bend needs)
      const nx = (side * (B.z - A.z)) / L, nz = (-side * (B.x - A.x)) / L;
      let near = Infinity, far = -Infinity;
      for (let j = 0; j <= 10; j++) {
        const f = j / 10, d = Math.abs(sc.project(A.x + (B.x - A.x) * f, A.z + (B.z - A.z) * f, pr, A.k).d) - out;
        near = Math.min(near, d);
        far = Math.max(far, d);
      }
      if (far - near > 0.55) return null;
      const back = Math.max(0, -near) + 0.01, x = (A.x + B.x) / 2 - nx * back, z = (A.z + B.z) / 2 - nz * back, ry = Math.atan2(nx, nz);
      for (const d of [10.4, 9, 7.6, 6.2, 5]) {
        const cx = x - (nx * d) / 2, cz = z - (nz * d) / 2;
        if (!occ.rectFree(cx, cz, w - 0.6, d - 0.6, ry, 0) || lots.some((q) => obbOverlap(cx, cz, w, d, ry, q.cx, q.cz, q.w, q.d, q.ry))) continue;
        let clear = true;
        for (let u1 = -w / 2; u1 <= w / 2 && clear; u1 += w / 6) for (let o = 0.05; o <= d && clear; o += 0.5) if (sc.covers(x + nz * u1 - nx * o, z - nx * u1 - nz * o, -0.03, pr)) clear = false;
        if (clear) return { side, x, z, cx, cz, nx, nz, ry, w, d, t0: t, t1: u, k: along(P, (t + u) / 2).k };
      }
      return null;
    };
    let t = 0.5, last = null;
    while (t < T - 4) {
      const g = shut.find(([a, b]) => t > a - 4.2 && t < b);
      if (g && g[0] - t < 4.2) {
        t = g[1];
        continue;
      }
      const next = shut.find(([a]) => a > t), room = (next ? next[0] : T) - t;
      let w = 4.7 + rnd() * 2.7;
      if (room - w < 4.4) w = room <= 7.6 ? room - 0.05 : room / 2;
      let q = null;
      for (const e of [w, w * 0.86, 5.1, 4.4]) if (!q && e <= room && e >= 4.2) q = fit(t, e);
      if (!q) {
        t += 0.4;
        continue;
      }
      // what it is: old ones low, the guest house wide, no two alike side by side
      let kind = kinds();
      if (kind === 'guest' && q.w < 5.4) kind = 'tile';
      if (last && last.kind === kind) kind = kinds();
      const G = 3.75 + rnd() * 0.35, n = kind === 'old' ? (rnd() < 0.6 ? 1 : 0) : Math.max(2, floors());
      Object.assign(q, { kind, G, n, S0: 2.95 + rnd() * 0.15, K: pick(PLASTER), T: pick(TILES), seed: Math.floor(rnd() * 1e6), flip: rnd() < 0.5 });
      if (last && last.K === q.K) q.K = PLASTER[(PLASTER.indexOf(q.K) + 5) % PLASTER.length];
      q.H = q.G + q.n * q.S0;
      // (how sharply it meets the last one: where they turn towards each other the balconies stop short)
      if (last && q.t0 - last.t1 < 0.6) {
        const turn = side * (last.nx * q.nz - last.nz * q.nx);
        q.turn0 = last.turn1 = Math.asin(Math.max(-1, Math.min(1, turn)));
        last.next = q;
        q.prev = last;
      }
      lots.push(q);
      last = q;
      t = q.t1 + 0.02;
    }
    // ---- what is left between them: a yard's wall, unless something already stands there or it is the race road's
    let from = null;
    for (let u = 0; u <= T + 0.5; u += 0.5) {
      const p = u <= T ? along(P, u) : null;
      const bare = p && !lots.some((q) => q.side === side && u > q.t0 - 0.05 && u < q.t1 + 0.05) && !shut.some(([a, b]) => u > a && u < b) && wallable(ctx, sc, p, side, out);
      if (bare && from === null) from = u;
      else if (!bare && from !== null) {
        if (u - from > 0.6) walls.push([side, from, u - 0.5]);
        from = null;
      }
    }
  }
  return { lots, gates, walls, line, out };
}
/** Could a wall stand at that point of the front line: off the race road's own ground, between the lane's two mouths? */
function wallable(ctx, sc, p, side, out) {
  const k = p.k, x = sc.x[k] - sc.tz[k] * side * (out + 0.5), z = sc.z[k] + sc.tx[k] * side * (out + 0.5), u = k * sc.ds;
  if (u < sc.uIn + 3 || u > sc.uOut - 3) return false;
  return ctx.world.occ.get(x, z) !== 1 && ctx.world.occ.get(p.x, p.z) !== 1;
}
