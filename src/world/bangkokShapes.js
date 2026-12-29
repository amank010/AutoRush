import * as THREE from 'three';
import { Face } from './bangkokFronts.js';

/**
 * Shapes for the buildings Yaowarat has one of (world/bangkokMarks.js, bangkokGates.js): a map
 * outline as a wall that runs right round it, corners rounded over where the building's are; swept
 * roofs with ribs of glazed tile and corners that turn up; things turned on a lathe.
 */

const WHITE = new THREE.Color(1, 1, 1);
const NOUV = [0, 0, 1, 0, 1, 1, 0, 1];

/** Building k's outline on the map: [[x, z], ...], in the order its faces run (each one, from outside, left to right). */
export function outline(geo, k) {
  const P = geo.buildings[k].pts, n = P.length / 2, out = [];
  let A = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    A += P[i * 2] * P[j * 2 + 1] - P[j * 2] * P[i * 2 + 1];
    out.push([P[i * 2], P[i * 2 + 1]]);
  }
  if (A > 0) out.reverse();
  return out.filter((p, i) => {
    const q = out[(i + 1) % out.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.25;
  });
}

/** The outline P, corner i rounded to R[i] metres (or R for them all). */
export function fillet(P, R, step = 1.1) {
  const n = P.length, out = [];
  for (let i = 0; i < n; i++) {
    const r = typeof R === 'number' ? R : R[i] || 0;
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n];
    if (!r) {
      out.push(b);
      continue;
    }
    let ux = a[0] - b[0], uz = a[1] - b[1], vx = c[0] - b[0], vz = c[1] - b[1];
    const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
    ux /= lu;
    uz /= lu;
    vx /= lv;
    vz /= lv;
    const half = Math.acos(Math.max(-1, Math.min(1, ux * vx + uz * vz))) / 2;
    if (half > 1.5 || half < 0.05) {
      out.push(b);
      continue;
    }
    const t = Math.min(r / Math.tan(half), lu * 0.49, lv * 0.49), q = t * Math.tan(half);
    const bx = ux + vx, bz = uz + vz, bl = Math.hypot(bx, bz) || 1;
    const cx = b[0] + (bx / bl) * (q / Math.sin(half)), cz = b[1] + (bz / bl) * (q / Math.sin(half));
    const a0 = Math.atan2(b[1] + uz * t - cz, b[0] + ux * t - cx);
    let da = Math.atan2(b[1] + vz * t - cz, b[0] + vx * t - cx) - a0;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const m = Math.max(3, Math.ceil((Math.abs(da) * q) / step));
    for (let k = 0; k <= m; k++) out.push([cx + Math.cos(a0 + (da * k) / m) * q, cz + Math.sin(a0 + (da * k) / m) * q]);
  }
  return out;
}

/** Four corners into builder B, each end its own normal (na the left one's, nb the right one's), the colour kb at the foot, kt at the head. */
function put(B, a, b, c, d, uv, na, nb, col, k0, k1 = k0, k2 = k0, k3 = k0) {
  B.note();
  const i = B.count;
  B.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  B.nor.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nb[0], nb[1], nb[2], na[0], na[1], na[2]);
  B.uv.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5], uv[6], uv[7]);
  const { r, g, b: l } = col;
  B.col.push(r * k0, g * k0, l * k0, r * k1, g * k1, l * k1, r * k2, g * k2, l * k2, r * k3, g * k3, l * k3);
  B.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

/**
 * A wall along the line P (seen from outside, left to right; closed: all the way round), u metres
 * along it, o out of it. Where it turns by less than `smooth` it is one curved surface.
 */
export class Wrap {
  constructor(P, B, { closed = true, smooth = 0.62 } = {}) {
    this.B = B;
    this.P = P;
    this.closed = closed;
    const n = P.length, m = closed ? n : n - 1, E = [];
    for (let i = 0; i < m; i++) {
      const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      if (L > 1e-4) E.push({ a, b, L, nx: -dz / L, nz: dx / L });
    }
    let u = 0;
    E.forEach((e, i) => {
      const p = closed || i > 0 ? E[(i + E.length - 1) % E.length] : null, q = closed || i < E.length - 1 ? E[(i + 1) % E.length] : null;
      e.u0 = u;
      e.u1 = u += e.L;
      const join = (o) => {
        if (!o) return { m: [e.nx, e.nz], n: [e.nx, 0, e.nz], sharp: true };
        const c = e.nx * o.nx + e.nz * o.nz, sx = e.nx + o.nx, sz = e.nz + o.nz, l = Math.hypot(sx, sz) || 1;
        const sharp = Math.acos(Math.min(1, Math.max(-1, c))) >= smooth;
        return { m: 1 + c > 0.2 ? [sx / (1 + c), sz / (1 + c)] : [e.nx, e.nz], n: sharp ? [e.nx, 0, e.nz] : [sx / l, 0, sz / l], sharp };
      };
      e.A = join(p);
      e.Z = join(q);
    });
    this.E = E;
    this.W = u;
    this.square = 0;
    // its runs: from one sharp corner to the next
    this.runs = [];
    let from = null;
    for (const e of E) {
      if (from === null || e.A.sharp) {
        if (from !== null) this.runs.push([from, e.u0]);
        from = e.u0;
      }
    }
    this.runs.push([from ?? 0, u]);
  }
  /**
   * Which way "out" runs at t (0 to 1) along piece e, for a strip that stops there or goes on round
   * the corner. Yaowarat's walls lean over bit by bit from one end's mitre to the other's; with
   * `square` set (Gurugram's) what stands out stands straight out and only the corners are mitred,
   * and with `square` 2 not even they are where a strip stops at a sharp one: a house between two
   * party walls, whose floors and frames end flush with its neighbours'.
   */
  way(e, t, stops = true) {
    if (!this.square) return [e.A.m[0] + (e.Z.m[0] - e.A.m[0]) * t, e.A.m[1] + (e.Z.m[1] - e.A.m[1]) * t];
    const k = t * e.L < 1e-3 ? e.A : (1 - t) * e.L < 1e-3 ? e.Z : null;
    return !k || (this.square > 1 && k.sharp && stops) ? [e.nx, e.nz] : k.m;
  }
  /** Where u is, o out of the wall: { x, z, nx, nz, rx, rz }. */
  at(u, o = 0) {
    const E = this.E;
    u = this.closed ? ((u % this.W) + this.W) % this.W : Math.min(this.W, Math.max(0, u));
    let e = E[E.length - 1];
    for (const q of E) if (u <= q.u1 + 1e-6) {
      e = q;
      break;
    }
    const t = (u - e.u0) / e.L;
    let nx = e.A.n[0] + (e.Z.n[0] - e.A.n[0]) * t, nz = e.A.n[2] + (e.Z.n[2] - e.A.n[2]) * t;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    const [mx, mz] = this.way(e, t);
    return { x: e.a[0] + (e.b[0] - e.a[0]) * t + mx * o, z: e.a[1] + (e.b[1] - e.a[1]) * t + mz * o, nx, nz, rx: nz, rz: -nx };
  }
  /** The pieces of [u0, u1]: fn(a, b, normal at a, normal at b, how far along at a, at b), a and b giving [x, z] at an offset. */
  span(u0, u1, fn) {
    const T = u1 - u0, round = this.closed && T > this.W - 1e-3;
    for (const e of this.E) {
      const p = Math.max(u0, e.u0), q = Math.min(u1, e.u1);
      if (q - p < 1e-4) continue;
      const end = (t, stops) => {
        const [mx, mz] = this.way(e, t, stops && !round);
        return (o) => [e.a[0] + (e.b[0] - e.a[0]) * t + mx * o, e.a[1] + (e.b[1] - e.a[1]) * t + mz * o];
      };
      const nor = (t) => {
        const x = e.A.n[0] + (e.Z.n[0] - e.A.n[0]) * t, z = e.A.n[2] + (e.Z.n[2] - e.A.n[2]) * t, l = Math.hypot(x, z) || 1;
        return [x / l, 0, z / l];
      };
      const a = (p - e.u0) / e.L, b = (q - e.u0) / e.L;
      fn(end(a, u0 > e.u0 - 1e-3), end(b, u1 < e.u1 + 1e-3), nor(a), nor(b), (p - u0) / T, (q - u0) / T, p, q);
    }
  }
  /** Facing out, u0..u1 by y0..y1, o out. uv: [left, bottom, right, top] of a painted cell, or tile: metres to a repeat (counted up from `from`; `on`: so many whole repeats further along). */
  wall(key, u0, u1, y0, y1, o, col = WHITE, kb = 1, kt = 1, { uv = null, tile = null, from = 0, on = 0 } = {}) {
    if (y1 - y0 < 0.01) return;
    const B = this.B(key);
    this.span(u0, u1, (a, b, na, nb, s, t, p, q) => {
      const l = a(o), r = b(o);
      let m = NOUV;
      if (uv) {
        const x0 = uv[0] + (uv[2] - uv[0]) * s, x1 = uv[0] + (uv[2] - uv[0]) * t;
        m = [x0, uv[1], x1, uv[1], x1, uv[3], x0, uv[3]];
      } else if (tile) m = [p / tile[0] + on, (y0 - from) / tile[1], q / tile[0] + on, (y0 - from) / tile[1], q / tile[0] + on, (y1 - from) / tile[1], p / tile[0] + on, (y1 - from) / tile[1]];
      put(B, [l[0], y0, l[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [l[0], y1, l[1]], m, na, nb, col, kb, kb, kt, kt);
    });
  }
  /** Facing up (or down), between o0 and o1. */
  ledge(key, u0, u1, y, o0, o1, col = WHITE, k = 1, up = true, tile = 0) {
    if (o1 - o0 < 0.005) return;
    const B = this.B(key), n = [0, up ? 1 : -1, 0];
    this.span(u0, u1, (a, b, na, nb, f, g, c, d) => {
      const p = a(o1), q = b(o1), r = b(o0), s = a(o0);
      const uv = tile ? [c / tile, o1 / tile, d / tile, o1 / tile, d / tile, o0 / tile, c / tile, o0 / tile] : NOUV;
      if (up) put(B, [p[0], y, p[1]], [q[0], y, q[1]], [r[0], y, r[1]], [s[0], y, s[1]], uv, n, n, col, k);
      else put(B, [s[0], y, s[1]], [r[0], y, r[1]], [q[0], y, q[1]], [p[0], y, p[1]], NOUV, n, n, col, k * 0.62, k * 0.62, k, k);
    });
  }
  /** Along the wall, from (o0, y0) to (o1, y1): a roof's slope, a cove, a soffit (it faces out and up as it goes in and up). */
  slope(key, u0, u1, o0, y0, o1, y1, col = WHITE, k0 = 1, k1 = k0, { tile = null } = {}) {
    const B = this.B(key), l = Math.hypot(o1 - o0, y1 - y0) || 1, h = (y1 - y0) / l, v = (o0 - o1) / l;
    this.span(u0, u1, (a, b, na, nb, s, t, p, q) => {
      const A = a(o0), D = b(o0), E = b(o1), F = a(o1);
      const m = tile ? [p / tile[0], 0, q / tile[0], 0, q / tile[0], l / tile[1], p / tile[0], l / tile[1]] : NOUV;
      put(B, [A[0], y0, A[1]], [D[0], y0, D[1]], [E[0], y1, E[1]], [F[0], y1, F[1]], m, [na[0] * h, v, na[2] * h], [nb[0] * h, v, nb[2] * h], col, k0, k0, k1, k1);
    });
  }
  /** A wall with a shaped top, y(t) for t from 0 to 1 along [u0, u1], from y0 up, t thick, its edge in `cap`. */
  skyline(key, u0, u1, y0, top, o, col = WHITE, { n = 16, thick = 0.3, cap = null, lip = 0.1, capH = 0.16 } = {}) {
    const B = this.B(key);
    for (let k = 0; k < n; k++) {
      const s = k / n, t = (k + 1) / n, ua = u0 + (u1 - u0) * s, ub = u0 + (u1 - u0) * t, ya = top(s), yb = top(t);
      const a = this.at(ua + 1e-4, o), b = this.at(ub - 1e-4, o), c = this.at(ub - 1e-4, o - thick), d = this.at(ua + 1e-4, o - thick);
      const na = [a.nx, 0, a.nz], nb = [b.nx, 0, b.nz];
      put(B, [a.x, y0, a.z], [b.x, y0, b.z], [b.x, yb, b.z], [a.x, ya, a.z], NOUV, na, nb, col, 0.94, 0.94, 1, 1);
      put(B, [c.x, y0, c.z], [d.x, y0, d.z], [d.x, ya, d.z], [c.x, yb, c.z], NOUV, [-b.nx, 0, -b.nz], [-a.nx, 0, -a.nz], col, 0.75);
      const e = cap || col, L = Math.hypot(ub - ua, yb - ya) || 1, up = [0, (ub - ua) / L, 0];
      const g = cap ? lip : 0, h = cap ? capH : 0;
      const p = this.at(ua + 1e-4, o + g), q = this.at(ub - 1e-4, o + g), r = this.at(ub - 1e-4, o - thick - g), v = this.at(ua + 1e-4, o - thick - g);
      put(B, [p.x, ya + h, p.z], [q.x, yb + h, q.z], [r.x, yb + h, r.z], [v.x, ya + h, v.z], NOUV, up, up, e, 1);
      if (cap) {
        put(B, [p.x, ya, p.z], [q.x, yb, q.z], [q.x, yb + h, q.z], [p.x, ya + h, p.z], NOUV, na, nb, e, 0.96);
        put(B, [a.x, ya, a.z], [b.x, yb, b.z], [q.x, yb, q.z], [p.x, ya, p.z], NOUV, [0, -1, 0], [0, -1, 0], e, 0.6);
      }
    }
    for (const [u, dir, y] of [[u0, -1, top(0)], [u1, 1, top(1)]]) this.end(key, u, dir, y0, y, o - thick, o, col, 0.85);
  }
  /** A band standing out of the wall: 'f' its face, 't' its top, 'b' its underside, 'e' its two ends. tile: mapped by the metre, so many to a repeat. */
  band(key, u0, u1, y0, y1, o0, o1, col = WHITE, faces = 'ftb', k = 1, tile = 0) {
    if (faces.includes('f')) this.wall(key, u0, u1, y0, y1, o1, col, k * 0.94, k, tile ? { tile: [tile, tile] } : undefined);
    if (faces.includes('t')) this.ledge(key, u0, u1, y1, o0, o1, col, k, true, tile);
    if (faces.includes('b')) this.ledge(key, u0, u1, y0, o0, o1, col, k * 0.6, false);
    if (faces.includes('e')) for (const [u, d] of [[u0, -1], [u1, 1]]) this.end(key, u, d, y0, y1, o0, o1, col, k * 0.9);
  }
  /** Square to the wall at u, from o0 out to o1, facing along it (dir 1) or back (-1): a band's end, a window's jamb. ki, ko: its shade inside and out. */
  end(key, u, dir, y0, y1, o0, o1, col = WHITE, ki = 1, ko = ki) {
    // (taken from the side the thing itself is on: a band's end behind it, a recess's jamb before it)
    const eps = dir > 0 === (this.square > 0 && o1 <= 0) ? 1e-4 : -1e-4;
    const a = this.at(u + eps, o0), b = this.at(u + eps, o1), n = [a.rx * dir, 0, a.rz * dir], B = this.B(key);
    if (dir > 0) put(B, [b.x, y0, b.z], [a.x, y0, a.z], [a.x, y1, a.z], [b.x, y1, b.z], NOUV, n, n, col, ko, ki, ki, ko);
    else put(B, [a.x, y0, a.z], [b.x, y0, b.z], [b.x, y1, b.z], [a.x, y1, a.z], NOUV, n, n, col, ki, ko, ko, ki);
  }
  /** Each run in [u0, u1] cut into bays about `every` wide: fn(middle, width, index, how many, run). */
  bays(every, fn, u0 = 0, u1 = this.W) {
    for (const [r, [a, b]] of this.runs.entries()) {
      const p = Math.max(a, u0), q = Math.min(b, u1);
      if (q - p < 0.3) continue;
      const n = Math.max(1, Math.round((q - p) / every));
      for (let k = 0; k < n; k++) fn(p + ((q - p) * (k + 0.5)) / n, (q - p) / n, k, n, r);
    }
  }
  /** The place along it nearest to (x, z). */
  near(x, z) {
    let best = Infinity, u = 0;
    for (const e of this.E) {
      const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1];
      const t = Math.min(1, Math.max(0, ((x - e.a[0]) * dx + (z - e.a[1]) * dz) / (e.L * e.L)));
      const d = Math.hypot(e.a[0] + dx * t - x, e.a[1] + dz * t - z);
      if (d < best - 1e-6) [best, u] = [d, e.u0 + e.L * t];
    }
    return u;
  }
  /** Evenly spaced along each run in [u0, u1], both ends: fn(u, place, index, how many). */
  each(every, fn, u0 = 0, u1 = this.W, ends = true) {
    for (const [a, b] of this.runs) {
      const p = Math.max(a, u0), q = Math.min(b, u1);
      if (q - p < 0.3) continue;
      const n = Math.max(1, Math.round((q - p) / every));
      for (let k = ends ? 0 : 1; k <= (ends ? n : n - 1); k++) fn(p + ((q - p) * k) / n, this.at(p + ((q - p) * k) / n + (k === 0 ? 1e-3 : k === n ? -1e-3 : 0)), k, n);
    }
  }
  /** A post, a fin, a pier against the wall at u: w wide, y0..y1, from o0 out to o1. */
  post(key, u, w, y0, y1, o0, o1, col = WHITE, faces = 'flr', k = 1) {
    const p = this.at(u);
    const L = [p.x - (p.rx * w) / 2, p.z - (p.rz * w) / 2], R = [p.x + (p.rx * w) / 2, p.z + (p.rz * w) / 2];
    new Face(L, R, this.B).box(key, 0, w, y0, y1, o0, o1, col, faces, k);
  }
  posts(key, every, w, y0, y1, o0, o1, col = WHITE, { faces = 'flr', k = 1, u0 = 0, u1 = this.W, ends = true } = {}) {
    this.each(every, (u) => this.post(key, u, w, y0, y1, o0, o1, col, faces, k), u0, u1, ends);
  }
  /** Painted cells side by side along each run, about `every` wide: item(k, run) gives each one's. */
  cells(item, every, y0, y1, o, { col = WHITE, kb = 1, kt = 1, key = 'bk', u0 = 0, u1 = this.W } = {}) {
    for (const [r, [a, b]] of this.runs.entries()) {
      const p = Math.max(a, u0), q = Math.min(b, u1);
      if (q - p < 0.3) continue;
      const n = Math.max(1, Math.round((q - p) / every));
      for (let k = 0; k < n; k++) {
        const it = item(k, r, n);
        if (it) this.wall(key, p + ((q - p) * k) / n, p + ((q - p) * (k + 1)) / n, y0, y1, o, col, kb, kt, { uv: it.uv });
      }
    }
  }
  /** The flat over it at height y, o out of (or, below 0, in from) the wall. */
  cap(key, y, col = WHITE, o = 0, k = 1, up = true) {
    const pts = this.E.map((e) => new THREE.Vector2(e.a[0] + e.A.m[0] * o, e.a[1] + e.A.m[1] * o));
    const B = this.B(key), n = [0, up ? 1 : -1, 0];
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) {
      const T = [a, b, c].map((v) => [pts[v].x, y, pts[v].y]);
      const s = (T[1][0] - T[0][0]) * (T[2][2] - T[0][2]) - (T[1][2] - T[0][2]) * (T[2][0] - T[0][0]);
      const [p, q, r] = s < 0 === up ? T : [T[0], T[2], T[1]];
      put(B, p, q, r, r, [p[0] / 4, p[2] / 4, q[0] / 4, q[2] / 4, r[0] / 4, r[2] / 4, r[0] / 4, r[2] / 4], n, n, col, k);
    }
  }
  /** Its straight faces, each as a Face of the shophouse kit. */
  faces() {
    return this.E.map((e) => new Face(e.a, e.b, this.B));
  }
}

/** The same outline, d metres out (in, below 0). */
export function grow(P, d) {
  const w = new Wrap(P, null);
  return w.E.map((e) => [e.a[0] + e.A.m[0] * d, e.a[1] + e.A.m[1] * d]);
}

// ------------------------------------------------------------------ roofs

/**
 * A frame to build in: O at the middle of a thing's foot, along x (its width, to the right as you
 * face it) and out z (towards you). p(x, y, z) in the world.
 */
export class Stand {
  constructor(x, z, nx, nz, y, B) {
    const l = Math.hypot(nx, nz) || 1;
    this.x = x;
    this.z = z;
    this.nx = nx / l;
    this.nz = nz / l;
    this.rx = this.nz;
    this.rz = -this.nx;
    this.y = y;
    this.B = B;
    this.ry = Math.atan2(this.nx, this.nz);
  }
  p(u, y, o) {
    return [this.x + this.rx * u + this.nx * o, this.y + y, this.z + this.rz * u + this.nz * o];
  }
  n(u, y, o) {
    return [this.rx * u + this.nx * o, y, this.rz * u + this.nz * o];
  }
  /** Another frame, set at (u, y, o) in this one, turned a radians (about the upright). */
  sub(u, y, o, a = 0) {
    const p = this.p(u, y, o), n = this.n(Math.sin(a), 0, Math.cos(a));
    return new Stand(p[0], p[2], n[0], n[2], p[1], this.B);
  }
  /** Any four corners (in this frame), seen from the side n points to. */
  quad(key, a, b, c, d, n, col = WHITE, k = 1, uv = NOUV, k2 = k) {
    const l = Math.hypot(...n) || 1, N = this.n(n[0] / l, n[1] / l, n[2] / l);
    // (whichever way round they came: turned to face n)
    const P = [a, b, c, d].map((q) => this.p(...q));
    const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
    let w = (e1[1] * e2[2] - e1[2] * e2[1]) * N[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * N[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * N[2];
    if (Math.abs(w) < 1e-9) {
      const e3 = [P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]];
      w = (e2[1] * e3[2] - e2[2] * e3[1]) * N[0] + (e2[2] * e3[0] - e2[0] * e3[2]) * N[1] + (e2[0] * e3[1] - e2[1] * e3[0]) * N[2];
    }
    if (w >= 0) put(this.B(key), P[0], P[1], P[2], P[3], uv, N, N, col, k, k, k2, k2);
    else put(this.B(key), P[1], P[0], P[3], P[2], [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]], N, N, col, k, k, k2, k2);
  }
  /** An upright box: x0..x1, y0..y1, z0..z1. faces: f front, k back, l, r, t, b. */
  box(key, x0, x1, y0, y1, z0, z1, col = WHITE, faces = 'fklrt', k = 1, uv = NOUV) {
    if (faces.includes('f')) this.quad(key, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, k, uv);
    if (faces.includes('k')) this.quad(key, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, k, uv);
    if (faces.includes('r')) this.quad(key, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, k * 0.94, uv);
    if (faces.includes('l')) this.quad(key, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, k * 0.94, uv);
    if (faces.includes('t')) this.quad(key, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, k, uv);
    if (faces.includes('b')) this.quad(key, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, k * 0.55, uv);
  }
  /** A painted cell (its uv) upright at z, seen from the front (back: from behind). */
  cell(it, x0, x1, y0, y1, z, { col = WHITE, k = 1, k2 = k, key = 'orn', back = false } = {}) {
    const [a, b, c, d] = it.uv;
    if (back) this.quad(key, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], [0, 0, -1], col, k, [a, b, c, b, c, d, a, d], k2);
    else this.quad(key, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1], col, k, [a, b, c, b, c, d, a, d], k2);
  }
  /** Turned on a lathe: profile [[radius, height], ...] from the foot up, n sides, at (u, o). */
  turned(key, u, o, prof, n = 12, col = WHITE, { k = 1, tile = null, sq = 0 } = {}) {
    const B = this.B(key);
    for (let j = 0; j + 1 < prof.length; j++) {
      const [r0, y0] = prof[j], [r1, y1] = prof[j + 1];
      const sl = Math.hypot(r0 - r1, y1 - y0) || 1, nr = (y1 - y0) / sl, ny = (r0 - r1) / sl;
      for (let i = 0; i < n; i++) {
        const a0 = ((i + sq) / n) * Math.PI * 2, a1 = ((i + 1 + sq) / n) * Math.PI * 2;
        const am = (a0 + a1) / 2;
        const A = sq ? [am, am] : [a0, a1];
        const N0 = this.n(Math.sin(A[0]) * nr, ny, Math.cos(A[0]) * nr), N1 = this.n(Math.sin(A[1]) * nr, ny, Math.cos(A[1]) * nr);
        const P = (r, a, y) => this.p(u + Math.sin(a) * r, y, o + Math.cos(a) * r);
        const uv = tile ? [(i * tile[0]) / n, y0 / tile[1], ((i + 1) * tile[0]) / n, y0 / tile[1], ((i + 1) * tile[0]) / n, y1 / tile[1], (i * tile[0]) / n, y1 / tile[1]] : NOUV;
        put(B, P(r0, a0, y0), P(r0, a1, y0), P(r1, a1, y1), P(r1, a0, y1), uv, N0, N1, col, k);
      }
    }
  }
  /** An egg: its middle [x, y, z], its three radii, tipped forward by `tip` radians. n round, m up. */
  blob(key, c, r, col = WHITE, { n = 10, m = 6, k = 1, tip = 0, tile = 0 } = {}) {
    const B = this.B(key), ct = Math.cos(tip), st = Math.sin(tip);
    const at = (i, j) => {
      const a = (i / n) * Math.PI * 2, b = -Math.PI / 2 + (j / m) * Math.PI;
      const x = Math.sin(a) * Math.cos(b), y = Math.sin(b), z = Math.cos(a) * Math.cos(b);
      const X = x * r[0], Y = y * r[1], Z = z * r[2];
      let nx = x / r[0], ny = y / r[1], nz = z / r[2];
      const l = Math.hypot(nx, ny, nz) || 1;
      (nx /= l), (ny /= l), (nz /= l);
      return [this.p(c[0] + X, c[1] + Y * ct - Z * st, c[2] + Y * st + Z * ct), this.n(nx, ny * ct - nz * st, ny * st + nz * ct)];
    };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const [a, na] = at(i, j), [b, nb] = at(i + 1, j), [q] = at(i + 1, j + 1), [d] = at(i, j + 1);
      const s = k * (0.78 + (0.22 * (j + 1)) / m);
      let uv = NOUV;
      if (tile) {
        // (tile: metres to a repeat; round it and up it, by its own size)
        const U = (2 * Math.PI * Math.max(r[0], r[2])) / tile, V = (Math.PI * r[1]) / tile;
        uv = [(i / n) * U, (j / m) * V, ((i + 1) / n) * U, (j / m) * V, ((i + 1) / n) * U, ((j + 1) / m) * V, (i / n) * U, ((j + 1) / m) * V];
      }
      put(B, a, b, q, d, uv, na, nb, col, s, s, s, s);
    }
  }
  /** A length of round or square bar through the points Q (in this frame), r thick, n sides. */
  tube(key, Q, r, col = WHITE, n = 6, k = 1) {
    const B = this.B(key);
    const P = Q.map((q) => this.p(...q));
    let prev = null, e = null;
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      // (each ring's sideways is the last one's, squared to the bar again: a fresh one at every
      // point turned half over wherever a pipe bends from upright to level, and pinched it there)
      if (e) e.addScaledVector(d, -e.dot(d));
      if (!e || e.lengthSq() < 1e-6) e = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
      e.normalize();
      const f = new THREE.Vector3().crossVectors(e, d).normalize();
      const R = typeof r === 'function' ? r(i / (P.length - 1)) : r;
      const ring = [];
      for (let v = 0; v <= n; v++) {
        const t = (v / n) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t);
        const m = [e.x * x + f.x * y, e.y * x + f.y * y, e.z * x + f.z * y];
        ring.push([[P[i][0] + m[0] * R, P[i][1] + m[1] * R, P[i][2] + m[2] * R], m]);
      }
      if (prev) for (let v = 0; v < n; v++) {
        const [a0, n0] = prev[v], [a1, n1] = prev[v + 1], [b1] = ring[v + 1], [b0] = ring[v];
        // (seen from outside: e x f points back along d, so it winds this way)
        put(B, a0, b0, b1, a1, NOUV, n0, n1, col, k);
      }
      prev = ring;
    }
  }
}

/**
 * A Chinese roof on a frame: w by d at the eaves (y), its ridge h above them, hollow in the slope,
 * the corners swept up by `lift`, ribs of round tile down it. hip: how far in from each end the
 * ridge stops (0: a gable end). Its eaves' edge, soffit with the rafters' ends, ridge and the tips.
 */
export function sweptRoof(S, y, w, d, h, o = {}) {
  // (half 1 or -1: only the right or the left half of it, cut square at the middle where it meets a wall)
  const { lift = 0.9, hip = w * 0.16, tile = WHITE, rim = WHITE, under = WHITE, ridge = rim, lite = false, thick = 0.16, tips = true, key = 'glaze', flat = 1.55, half = 0 } = o;
  const N = Math.max(8, Math.round(w / (lite ? 0.9 : 0.45))) & ~1, M = lite ? 3 : 5;
  const hw = w / 2, hd = d / 2;
  const I0 = half > 0 ? N / 2 : 0, I1 = half < 0 ? N / 2 : N, ENDS = half ? [half] : [1, -1];
  const up = (x) => lift * Math.pow(Math.abs(x) / hw, 4);
  // the slope at t (0 the ridge, 1 the eaves): across it, how high, and how far the ends have come in
  const pt = (s, t, sz) => {
    const x = s * (hw - hip * (1 - t) ** 1.15);
    return [x, y + h * Math.pow(1 - t, flat) + up(s * hw) * t * t, sz * hd * t];
  };
  const norm = (s, t, sz) => {
    const a = pt(s, Math.min(1, t + 0.02), sz), b = pt(s, Math.max(0, t - 0.02), sz);
    const dy = b[1] - a[1], dz = a[2] - b[2];
    return [0, Math.abs(dz), sz * Math.abs(dy)];
  };
  const T = 2; // (the tile sheet is 2 m square)
  for (const sz of [1, -1]) for (let j = 0; j < M; j++) for (let i = I0; i < I1; i++) {
    const s0 = -1 + (2 * i) / N, s1 = -1 + (2 * (i + 1)) / N, t0 = j / M, t1 = (j + 1) / M;
    const L = (h + hd) / T;
    S.quad(key, pt(s0, t1, sz), pt(s1, t1, sz), pt(s1, t0, sz), pt(s0, t0, sz), norm((s0 + s1) / 2, (t0 + t1) / 2, sz), tile, 0.96, [(s0 * hw) / T, -t1 * L, (s1 * hw) / T, -t1 * L, (s1 * hw) / T, -t0 * L, (s0 * hw) / T, -t0 * L], 1);
  }
  if (half) for (let j = 0; j < M; j++) {
    const a = pt(0, (j + 1) / M, 1), b = pt(0, j / M, 1);
    S.quad('flood', [0, a[1], a[2]], [0, a[1], -a[2]], [0, b[1], -b[2]], [0, b[1], b[2]], [-half, 0, 0], under, 0.7);
  }
  // the hips' ends (a gable's, closed)
  for (const e of ENDS) {
    if (hip > 0.05) for (let j = 0; j < M; j++) {
      const t0 = j / M, t1 = (j + 1) / M, K = lite ? 2 : 4;
      for (let i = 0; i < K; i++) {
        const g = (t, q) => {
          const a = pt(e, t, 1), v = -1 + (2 * q) / K;
          return [a[0], a[1] - (1 - v * v) * up(hw) * t * t * 0.9, v * hd * t];
        };
        S.quad(key, g(t1, i), g(t1, i + 1), g(t0, i + 1), g(t0, i), [e, 1.1, 0], tile, 0.9, [(i / K) * (d / T), -t1, ((i + 1) / K) * (d / T), -t1, ((i + 1) / K) * (d / T), -t0, (i / K) * (d / T), -t0], 0.96);
      }
    } else for (let j = 0; j < M; j++) {
      const a = pt(e, (j + 1) / M, 1), b = pt(e, j / M, 1);
      S.quad('flood', [a[0], y, a[2]], [a[0], y, -a[2]], [b[0], b[1], -b[2]], [b[0], b[1], b[2]], [e, 0, 0], under, 0.8);
    }
  }
  // the eaves: a thick edge in the rim's colour along the front, back and ends, the round tile ends on it, the soffit
  for (const sz of [1, -1]) for (let i = I0; i < I1; i++) {
    const s0 = -1 + (2 * i) / N, s1 = -1 + (2 * (i + 1)) / N;
    const a = pt(s0, 1, sz), b = pt(s1, 1, sz);
    S.quad('flood', [a[0], a[1] - thick, a[2]], [b[0], b[1] - thick, b[2]], b, a, [0, 0, sz], rim, 0.85, NOUV, 1);
    S.quad('flood', [a[0], a[1] - thick, a[2]], [b[0], b[1] - thick, b[2]], [b[0] * 0.8, y - thick * 0.6, b[2] * 0.52], [a[0] * 0.8, y - thick * 0.6, a[2] * 0.52], [0, -1, sz * 0.2], under, 0.75, NOUV, 0.5);
    if (!lite) {
      // a rafter's end under each second rib
      if (i % 2 === 0) S.box('flood', (a[0] + b[0]) / 2 - 0.07, (a[0] + b[0]) / 2 + 0.07, (a[1] + b[1]) / 2 - thick - 0.13, (a[1] + b[1]) / 2 - thick, sz > 0 ? a[2] - 0.55 : a[2] + 0.02, sz > 0 ? a[2] - 0.02 : a[2] + 0.55, o.rafter || under, sz > 0 ? 'flrb' : 'klrb', 1);
    }
  }
  for (const e of ENDS) {
    const a = pt(e, 1, 1), K = 4;
    for (let i = 0; i < K; i++) {
      const q = (v) => [a[0], a[1] - (1 - v * v) * up(hw) * 0.9, v * hd];
      const p0 = q(-1 + (2 * i) / K), p1 = q(-1 + (2 * (i + 1)) / K);
      S.quad('flood', [p0[0], p0[1] - thick, p0[2]], [p1[0], p1[1] - thick, p1[2]], p1, p0, [e, 0, 0], rim, 0.9);
      S.quad('flood', [p0[0], p0[1] - thick, p0[2]], [p1[0], p1[1] - thick, p1[2]], [p1[0] - e * hip * 0.9, y - thick * 0.6, p1[2] * 0.52], [p0[0] - e * hip * 0.9, y - thick * 0.6, p0[2] * 0.52], [e * 0.2, -1, 0], under, 0.7);
    }
  }
  // the ridge: a wall of tile along the top, turned up at its ends; the four hips' ridges
  const rh = hw - hip, rt = Math.max(0.16, h * 0.13);
  const K = lite ? 6 : 12;
  for (let i = half > 0 ? K / 2 : 0; i < (half < 0 ? K / 2 : K); i++) {
    const x0 = -rh + (2 * rh * i) / K, x1 = -rh + (2 * rh * (i + 1)) / K;
    const r = (x) => rt * 1.3 + rt * 2.4 * Math.pow(Math.abs(x) / rh, 5);
    const zt = rt * 0.45;
    for (const sz of [1, -1]) S.quad('flood', [x0, y + h - 0.12, sz * zt], [x1, y + h - 0.12, sz * zt], [x1, y + h + r(x1), sz * zt], [x0, y + h + r(x0), sz * zt], [0, 0, sz], ridge, 0.88, NOUV, 1.02);
    S.quad('flood', [x0, y + h + r(x0), zt], [x1, y + h + r(x1), zt], [x1, y + h + r(x1), -zt], [x0, y + h + r(x0), -zt], [0, 1, 0], ridge, 1);
  }
  for (const e of ENDS) S.quad('flood', [e * rh, y + h - 0.12, rt * 0.45], [e * rh, y + h - 0.12, -rt * 0.45], [e * rh, y + h + rt * 3.7, -rt * 0.45], [e * rh, y + h + rt * 3.7, rt * 0.45], [e, 0, 0], ridge, 0.95);
  if (hip > 0.05) for (const e of ENDS) for (const sz of [1, -1]) {
    const Q = [];
    for (let j = 0; j <= M + 1; j++) {
      const t = Math.min(1.06, j / M), a = pt(e, Math.min(1, t), sz);
      Q.push([a[0] * (t > 1 ? 1.03 : 1), a[1] + 0.07 + (t > 1 ? 0.24 : 0), a[2] * (t > 1 ? 1.06 : 1)]);
    }
    S.tube('flood', Q, (t) => rt * (0.62 - 0.22 * t), ridge, lite ? 4 : 6);
    if (tips) {
      // the tip: curled on up
      const a = pt(e, 1, sz);
      S.tube('flood', [[a[0] * 0.985, a[1] + 0.1, a[2] * 0.97], [a[0] * 1.03, a[1] + 0.34, a[2] * 1.06], [a[0] * 1.045, a[1] + 0.72, a[2] * 1.09], [a[0] * 1.02, a[1] + 0.98, a[2] * 1.04]], (t) => rt * (0.5 - 0.34 * t), o.tip || ridge, 5);
    }
  }
  // (its hips' line: end e, from 0 at the ridge to 1 at the corner, side sz)
  return pt;
}
