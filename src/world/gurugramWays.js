import * as THREE from 'three';
import { CROSS, RAMP_SOLID_BELOW } from '../track/roadMesh.js';

/**
 * The roads that leave Gurugram's laps, set out (gurugramPlan.js ROADS): where each of their
 * carriageways, medians and footpaths runs, how high, and where the lap's own ground is. Nothing in
 * here draws: tested in node (gurugramWays.test.js); what they are made of is gurugramRoads.js.
 */
export const K = 0.35, KH = 0.214; // (a kerb's width; its top, a hair under the lap's own: where they meet the lap's is over it)
export const LOW = -0.012; // (and the asphalt under the lap's)

/**
 * Is (x, z), or anything within m of it, on the lap's own ground: its carriageways and footpaths, or
 * the asphalt of a side street's mouth (mm: within so much of that)?
 */
export function onLap(track, grid) {
  const n = {};
  return (x, z, m = 0, mm = m) => {
    if (!grid.nearest(x, z, n)) return false;
    const { i, d } = n, a = Math.abs(d);
    if (n.dist > CROSS.farWalkEnd + 60) return false;
    if (track.elevated?.[i]) return track.y[i] < RAMP_SOLID_BELOW && a < CROSS.parapetOuter + m;
    if (a < CROSS.walkEnd + m || (d > 0 && track.divided?.[i] && d < CROSS.farWalkEnd + m)) return true;
    return !!((track.mouth?.[i] || 0) & (d < 0 ? 1 : 2)) && a < track.mouthReach[i] + 0.5 + mm;
  };
}

/**
 * One road: its samples P [{ x, z, tx, tz, rx, rz (its right), v (metres along), y }], its bands with
 * where each lies [{ kind, a, b (metres right of its line), n (lanes), how }], from d0 to d1.
 * at(v, d, h): the point there [x, y, z, tx, tz, rx, rz]; find(x, z): { d, y, v }; ground(x, z): how
 * high the ground is there, null off it.
 */
export function setOutRoad(spec, track, grid) {
  const curve = new THREE.CatmullRomCurve3(spec.way.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'), n = {}, P = [];
  curve.arcLengthDivisions = 60 * spec.way.length;
  const L = curve.getLength();
  for (let v = 0; ; ) {
    const u = Math.min(1, v / L), q = curve.getPointAt(u), t = curve.getTangentAt(u), l = Math.hypot(t.x, t.z) || 1, tx = t.x / l, tz = t.z / l;
    P.push({ x: q.x, z: q.z, tx, tz, rx: -tz, rz: tx, v, y: 0 });
    if (v >= L - 1e-6) break;
    // (fine by the lap, where its ends are cut; coarser further off)
    const near = grid.nearest(q.x, q.z, n) ? n.dist : 99;
    v = Math.min(L, v + (near < 34 && !track.elevated?.[n.i] ? 1 : spec.lift || near < 80 ? 3 : 6));
  }
  if (spec.lift) {
    // (as high as the lap's own flyover beside it, smoothed: the two bend differently)
    const raw = P.map((p) => (grid.nearest(p.x, p.z, n) && n.dist < 40 && track.y[n.i] > 0.25 ? track.y[n.i] : 0));
    P.forEach((p, i) => {
      let s = 0, w = 0;
      for (let k = Math.max(0, i - 4); k <= Math.min(P.length - 1, i + 4); k++) (s += raw[k]), w++;
      p.y = s / w < 0.04 ? 0 : s / w;
    });
  }
  const bands = [];
  let d = 0;
  spec.bands.forEach(([kind, w, ...rest], k) => {
    // (a kerb between a carriageway and what stands beside it: none at the highway's open edge)
    const last = spec.bands[k - 1]?.[0];
    if (last && (last === 'cw') !== (kind === 'cw') && last !== 'rail' && kind !== 'rail') d += K;
    bands.push({ kind, a: d, b: d + w, n: kind === 'cw' ? rest[0] : 0, how: (kind === 'cw' ? rest[1] : rest[0]) || {} });
    d += w;
  });
  const off = spec.off ?? -d / 2, cw = bands.filter((b) => b.kind === 'cw');
  for (const b of bands) (b.a += off), (b.b += off);
  const R = { spec, P, L, bands, d0: off, d1: off + d, cw0: cw[0].a, cw1: cw[cw.length - 1].b };
  const seg = (v) => {
    let a = 0, b = P.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (P[m].v <= v) a = m;
      else b = m;
    }
    return a;
  };
  R.at = (v, dd = 0, h = 0) => {
    const a = seg(v), p = P[a], q = P[a + 1], f = Math.min(1, Math.max(0, (v - p.v) / (q.v - p.v || 1))), l = (k) => p[k] + (q[k] - p[k]) * f;
    return [l('x') + l('rx') * dd, l('y') + h, l('z') + l('rz') * dd, l('tx'), l('tz'), l('rx'), l('rz')];
  };
  const wide = Math.max(-R.d0, R.d1) + 1, X = P.map((p) => p.x), Z = P.map((p) => p.z);
  const [x0, x1, z0, z1] = [Math.min(...X) - wide - 4, Math.max(...X) + wide + 4, Math.min(...Z) - wide - 4, Math.max(...Z) + wide + 4];
  const most = Math.max(...P.slice(1).map((p, i) => Math.hypot(p.x - P[i].x, p.z - P[i].z))); // (from one sample to the next)
  R.find = (x, z) => {
    if (x < x0 || x > x1 || z < z0 || z > z1) return null;
    let best = -1, near = wide + 4, bd = near * near;
    for (let i = 0; i < P.length; ) {
      const ex = X[i] - x, ez = Z[i] - z, q = ex * ex + ez * ez, l = Math.sqrt(q);
      if (q < bd) (bd = q), (near = l), (best = i);
      // (none can be nearer than that until the road has had time to come so much closer)
      i += Math.max(1, Math.floor((l - near - 0.01) / most));
    }
    if (best < 0) return null;
    // (on the piece either side of the nearest sample)
    let out = null, od = 1e9;
    for (const i of [best - 1, best]) {
      const p = P[i], q = P[i + 1];
      if (!p || !q) continue;
      const f = ((x - p.x) * (q.x - p.x) + (z - p.z) * (q.z - p.z)) / ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 || 1);
      if (f < -0.02 || f > 1.02) continue;
      const X = p.x + (q.x - p.x) * f, Z = p.z + (q.z - p.z) * f, dd = (x - X) * p.rx + (z - Z) * p.rz;
      if (Math.abs(dd) < Math.abs(od)) (od = dd), (out = { d: dd, y: p.y + (q.y - p.y) * f, v: p.v + (q.v - p.v) * f });
    }
    if (!out) {
      const p = P[best];
      if (Math.abs((x - p.x) * p.tx + (z - p.z) * p.tz) < 0.6) out = { d: (x - p.x) * p.rx + (z - p.z) * p.rz, y: p.y, v: p.v };
    }
    return out && out.d > R.d0 - 1 && out.d < R.d1 + 1 ? out : null;
  };
  R.ground = (x, z) => {
    const q = R.find(x, z);
    if (!q || q.d < R.d0 || q.d > R.d1) return null;
    const b = bands.find((w) => q.d >= w.a && q.d <= w.b);
    if (q.y > 0.05) return q.d > R.cw0 && q.d < R.cw1 ? q.y + LOW : null;
    return !b ? KH : b.kind === 'cw' ? LOW : b.kind === 'rail' ? -0.03 : b.kind === 'median' ? KH + 0.04 : KH;
  };
  return R;
}

/** Is (x, z) on the asphalt or a median of one of the others (so that this one's edge stops there)? */
export function onOthers(roads, R) {
  const rest = roads.filter((q) => q !== R);
  return (x, z) => rest.some((q) => {
    const f = q.find(x, z);
    return !!f && q.bands.some((b) => (b.kind === 'cw' || b.kind === 'median') && f.d > b.a - K && f.d < b.b + K);
  });
}

/** Where a road's asphalt crosses the lap's kerb and footpath: { side, s0, s1 } along the lap, null if it never does. */
export function meets(R, track, grid) {
  const n = {}, S = [];
  let side = 0;
  for (const p of R.P) {
    if (p.y > 0.05) continue;
    for (const b of R.bands) if (b.kind === 'cw' || (b.kind === 'median' && b.a > R.cw0 && b.b < R.cw1)) for (let d = b.a; d <= b.b + 1e-6; d += (b.b - b.a) / 8) {
      if (!grid.nearest(p.x + p.rx * d, p.z + p.rz * d, n) || track.elevated?.[n.i] || Math.abs(n.t) > 2) continue;
      const a = Math.abs(n.d);
      if (a < CROSS.HW + CROSS.CURB || a > CROSS.walkEnd) continue;
      side = n.d < 0 ? -1 : 1;
      S.push(n.i * track.ds + n.t);
    }
  }
  if (!S.length) return null;
  return { side, s0: Math.min(...S), s1: Math.max(...S) };
}
