import * as THREE from 'three';
import { barLike, capture } from '../core/GeoBuilder.js';

/** Small building tools for Yaowarat (world/bangkok*.js). */
const WHITE = new THREE.Color(1, 1, 1);

/**
 * A straight bar from a to b, w wide (level, across it) and h deep: a strut, an arm, a rail that
 * climbs, a cable tray. On the metal beside a 'plain' builder where metal is split off
 * (GeoBuilder). solid: false leaves it out of what an auto can hit.
 */
export function bar(cb, ax, ay, az, bx, by, bz, w, h, col = WHITE, key = 'plain', ends = true) {
  let dx = bx - ax, dy = by - ay, dz = bz - az;
  const L = Math.hypot(dx, dy, dz);
  if (L < 1e-4) return;
  dx /= L;
  dy /= L;
  dz /= L;
  // across: level, square to the bar (any way round, for an upright one)
  let ux = -dz, uz = dx;
  const ul = Math.hypot(ux, uz);
  if (ul < 1e-3) [ux, uz] = [1, 0];
  else {
    ux /= ul;
    uz /= ul;
  }
  // and the third way: u x d
  const vx = -uz * dy, vy = uz * dx - ux * dz, vz = ux * dy;
  const B0 = cb.get((ax + bx) / 2, (az + bz) / 2, key);
  const B = B0.twin && barLike(w, h, L) ? B0.twin() : B0;
  const W = w / 2, H = h / 2;
  const P = (e, i, j) => [(e ? bx : ax) + ux * W * i + vx * H * j, (e ? by : ay) + vy * H * j, (e ? bz : az) + uz * W * i + vz * H * j];
  const face = (i0, j0, i1, j1, n, sz) => B.quad(P(0, i0, j0), P(1, i0, j0), P(1, i1, j1), P(0, i1, j1), [0, 0, L / 4, 0, L / 4, sz / 4, 0, sz / 4], col, n);
  const U = [ux, 0, uz], V = [vx, vy, vz], neg = (a) => a.map((q) => -q);
  // (each wound to be seen from outside, whichever way u, v and d make their hand)
  const hand = (n, i0, j0, i1, j1, sz) => {
    const p = P(0, i0, j0), q = P(1, i0, j0), r = P(1, i1, j1);
    const e1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], e2 = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (c[0] * n[0] + c[1] * n[1] + c[2] * n[2] > 0) face(i0, j0, i1, j1, n, sz);
    else face(i1, j1, i0, j0, n, sz);
  };
  hand(U, 1, -1, 1, 1, h);
  hand(neg(U), -1, 1, -1, -1, h);
  hand(V, 1, 1, -1, 1, w);
  hand(neg(V), -1, -1, 1, -1, w);
  if (ends) {
    const D = [dx, dy, dz];
    for (const e of [0, 1]) {
      const n = e ? D : neg(D);
      const a = P(e, -1, -1), b = P(e, 1, -1), c = P(e, 1, 1), d = P(e, -1, 1);
      const cr = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
      if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] > 0) B.quad(a, b, c, d, undefined, col, n);
      else B.quad(d, c, b, a, undefined, col, n);
    }
  }
  if (capture.fn && B.chunked && Math.min(ay, by) < 2.4) {
    const ry = Math.atan2(dx, dz);
    capture.fn(B, (ax + bx) / 2, (az + bz) / 2, w / 2, (Math.hypot(bx - ax, bz - az) + w) / 2, ry, Math.min(ay, by) - h / 2, Math.max(ay, by) + h / 2, false);
  }
}

/**
 * How far any point of the town is from the lap (m), to its nearest sample every 6 m, and which
 * one (far.i). The town's own: TrackGrid.nearest only looks in the cells round a point, some 40 m.
 */
export function lapReach(track) {
  const n = Math.max(1, Math.round(6 / track.ds)), DOZEN = 36;
  const P = [], B = [];
  for (let i = 0; i < track.N; i += n) P.push(track.x[i], track.z[i], i);
  // (asked some hundred thousand times a city: the samples by the dozen, each dozen in its box, and
  // a box further off than the nearest so far is passed over whole)
  for (let k = 0; k < P.length; k += DOZEN) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let j = k; j < Math.min(P.length, k + DOZEN); j += 3) {
      x0 = Math.min(x0, P[j]);
      x1 = Math.max(x1, P[j]);
      z0 = Math.min(z0, P[j + 1]);
      z1 = Math.max(z1, P[j + 1]);
    }
    B.push(x0, x1, z0, z1);
  }
  let best = Infinity, near = 0;
  const look = (k, x, z) => {
    const e = Math.min(P.length, (k + 1) * DOZEN);
    for (let j = k * DOZEN; j < e; j += 3) {
      const dx = P[j] - x, dz = P[j + 1] - z, d = dx * dx + dz * dz;
      if (d > best || (d === best && P[j + 2] > far.i)) continue;
      best = d;
      far.i = P[j + 2];
      near = k;
    }
  };
  const far = (x, z) => {
    // (the last answer's dozen first: neighbours ask one after another)
    const k0 = near;
    best = Infinity;
    look(k0, x, z);
    for (let k = 0, q = 0; q < B.length; k++, q += 4) {
      if (k === k0) continue;
      const dx = x < B[q] ? B[q] - x : x > B[q + 1] ? x - B[q + 1] : 0, dz = z < B[q + 2] ? B[q + 2] - z : z > B[q + 3] ? z - B[q + 3] : 0;
      if (dx * dx + dz * dz <= best) look(k, x, z);
    }
    return Math.sqrt(best);
  };
  far.i = 0;
  return far;
}
