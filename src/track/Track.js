import * as THREE from 'three';
import { Shortcut } from './Shortcut.js';

const TWO_PI = Math.PI * 2;

/**
 * Angle into [-π, π]. One step for any size of input: a subtracting loop
 * never ends for a huge value (1e20 - 2π === 1e20), and angles also arrive
 * from other players' browsers.
 */
export function wrapAngle(a) {
  if (a > Math.PI || a < -Math.PI) a -= TWO_PI * Math.floor((a + Math.PI) / TWO_PI);
  return a;
}

export function smootherstep(t) {
  t = Math.min(1, Math.max(0, t));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// A ramp down off a deck: the share of it spent in the sag at the bottom,
// and how sharply the crest at the top breaks over (vertical curvature,
// 1/m): an auto faster than sqrt(9.81 / CREST_K) ~ 28.6 m/s leaves the road.
const SAG = 0.35;
const CREST_K = 0.012;

/**
 * The crest share for a ramp down `drop` metres over `len`: the crest is as
 * long as it takes to reach the ramp's steady slope at CREST_K.
 */
function crestShare(drop, len) {
  const A = drop / (CREST_K * len * len);
  const B = 1 - SAG / 2;
  const c = B - Math.sqrt(Math.max(0, B * B - 2 * A));
  return Math.min(0.5, Math.max(Math.min(0.25, 4 / len), c));
}

/**
 * 0..1 -> 0..1 for a road ramping down: the slope builds over a short crest
 * (c of the way), holds, then eases off over a long sag (SAG). Smooth in
 * slope, sharp in curvature at the crest, like a flyover's top.
 */
export function crestEase(t, c) {
  t = Math.min(1, Math.max(0, t));
  const m = 1 / (1 - (c + SAG) / 2); // the steady slope
  if (t < c) return (m * t * t) / (2 * c);
  if (t < 1 - SAG) return m * (c / 2 + (t - c));
  const r = 1 - t;
  return 1 - (m * r * r) / (2 * SAG);
}

/**
 * Closed race track sampled at ~1 m spacing. Everything that needs to reason
 * about "where on the track" (physics, AI, lap counting, decoration) uses
 * track space: s = distance along the centreline, d = signed lateral offset
 * (positive = driver's right).
 *
 * Conventions: heading h gives forward = (sin h, 0, cos h) and
 * right = (-cos h, 0, sin h). Positive curvature = left-hand bend.
 */
export class Track {
  constructor(layout) {
    this.layout = layout;
    this.halfWidth = layout.halfWidth;

    const sc = layout.scale ?? 1;
    const pts = layout.points.map(([x, z]) => new THREE.Vector3(x * sc, 0, z * sc));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    curve.arcLengthDivisions = 8000;
    this.curve = curve;

    const L = curve.getLength();
    const N = Math.round(L / layout.sampleSpacing);
    this.N = N;
    this.length = L;
    this.ds = L / N;

    const x = (this.x = new Float32Array(N));
    const z = (this.z = new Float32Array(N));
    const y = (this.y = new Float32Array(N));
    const tx = (this.tx = new Float32Array(N));
    const tz = (this.tz = new Float32Array(N));
    const heading = (this.heading = new Float32Array(N));
    const curv = (this.curv = new Float32Array(N));
    const slope = (this.slope = new Float32Array(N));
    const ycurv = (this.ycurv = new Float32Array(N)); // d²y/ds²: crests < 0, sags > 0

    const tmp = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      curve.getPointAt(i / N, tmp);
      x[i] = tmp.x;
      z[i] = tmp.z;
    }
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N;
      const b = (i + 1) % N;
      const dx = x[b] - x[a];
      const dz = z[b] - z[a];
      const len = Math.hypot(dx, dz) || 1;
      tx[i] = dx / len;
      tz[i] = dz / len;
      heading[i] = Math.atan2(tx[i], tz[i]);
    }
    // Signed curvature from heading change, lightly smoothed.
    const raw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - 2 + N) % N;
      const b = (i + 2) % N;
      raw[i] = wrapAngle(heading[b] - heading[a]) / (4 * this.ds);
    }
    const K = 6;
    for (let i = 0; i < N; i++) {
      let acc = 0;
      for (let k = -K; k <= K; k++) acc += raw[(i + k + N) % N];
      curv[i] = acc / (2 * K + 1);
    }

    // Arc-length position of every control point.
    this.cpS = pts.map((p) => this._globalNearest(p.x, p.z) * this.ds);

    // Underpasses (real ones, from the map): the road ramps down into a
    // cutting, runs under a roof (a crossing road, a railway bridge) and
    // climbs out again.
    this.underpasses = (layout.underpasses || []).map((u) => {
      const s0 = this.cpS[u.from[0]] + u.from[1];
      const s1 = this.cpS[u.to[0]] + u.to[1];
      const ramp = Math.min(48, (s1 - s0) * 0.4);
      return { ...u, s0, s1, ramp, r0: this.cpS[u.roof[0][0]] + u.roof[0][1], r1: this.cpS[u.roof[1][0]] + u.roof[1][1] };
    });
    const dips = this.underpasses.flatMap((u) => [
      { s: u.s0, y: 0 },
      { s: u.s0 + u.ramp, y: -u.depth },
      { s: u.s1 - u.ramp, y: -u.depth },
      { s: u.s1, y: 0 },
    ]);

    // Elevation profile.
    const keys = [...layout.elevation.map((k) => ({ s: this.cpS[k.cp] + k.off, y: k.y })), ...dips].sort((a, b) => a.s - b.s);
    keys.forEach((k, j) => {
      const n = keys[j + 1];
      if (n && n.y !== k.y) k.crest = crestShare(Math.abs(k.y - n.y), n.s - k.s);
    });
    for (let i = 0; i < N; i++) {
      const s = i * this.ds;
      let h = 0;
      for (let k = 0; k < keys.length - 1; k++) {
        const k0 = keys[k];
        const k1 = keys[k + 1];
        if (s >= k0.s && s <= k1.s) {
          // every ramp breaks over a short crest at its top (fast autos
          // leave the road for a moment there) and eases out over a long
          // sag at its foot; going up, the same curve the other way round
          const u = (s - k0.s) / (k1.s - k0.s);
          const t = k1.y === k0.y ? 0 : k1.y < k0.y ? crestEase(u, k0.crest) : 1 - crestEase(1 - u, k0.crest);
          h = k0.y + (k1.y - k0.y) * t;
          break;
        }
      }
      y[i] = h;
    }
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N;
      const b = (i + 1) % N;
      slope[i] = (y[b] - y[a]) / (2 * this.ds);
      ycurv[i] = (y[b] - 2 * y[i] + y[a]) / (this.ds * this.ds);
    }
    // below ground level (an underpass), and under its roof
    this.sunk = new Uint8Array(N);
    this.roofed = new Uint8Array(N);
    for (let i = 0; i < N; i++) this.sunk[i] = y[i] < -0.05 ? 1 : 0;
    for (const u of this.underpasses) {
      for (let s = u.r0; s <= u.r1; s += this.ds) this.roofed[this.indexAt(s)] = 1;
    }

    // Zones -> s ranges.
    this.zones = layout.zones.map((zn) => ({
      ...zn,
      s0: this.cpS[zn.from[0]] + zn.from[1],
      s1: this.cpS[zn.to[0]] + zn.to[1],
    }));
    this.zoneIndex = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const s = i * this.ds;
      let found = 0;
      this.zones.forEach((zn, zi) => {
        if (this.inRange(s, zn.s0, zn.s1)) found = zi;
      });
      this.zoneIndex[i] = found;
    }

    // the expressway the race road runs beside (NH-48): how far its centre line
    // is off to the driver's right, per sample (0: not beside it). See corridor.js
    this.exD = expresswayOffsets(this, layout.highway);

    // a lap that comes back the other way along its own road (Marine Drive:
    // up one carriageway, back down the other, one median between them):
    // where the lap's other leg runs beside this sample, on the driver's
    // right. twin[i]: 0 none, 1 this side builds the shared median, 2 the
    // other side does (exactly one of each pair); twinD[i]: how far to the
    // right the other leg's centre line is; twinJ[i]: its sample
    const tw = twinLegs(this, layout.twin);
    this.twin = tw.twin;
    this.twinD = tw.twinD;
    this.twinJ = tw.twinJ;

    // shortcuts: real lanes off the race road (see Shortcut.js); at each of
    // their openings the road's edge on that side moves out to the back of
    // the footpath, tapering in at the ends (openL / openR: how far out)
    this.shortcuts = (layout.shortcuts || []).map((d) => new Shortcut(this, d));
    this.openL = new Float32Array(N);
    this.openR = new Float32Array(N);
    for (const sc of this.shortcuts) {
      const span = sc.halfWidth + 4;
      const reach = this.halfWidth + 6.5;
      for (const [m, side] of [[sc.mouth0, sc.side0], [sc.mouth1, sc.side1]]) {
        const arr = side < 0 ? this.openL : this.openR;
        for (let ds = -span - 3; ds <= span + 3; ds += 0.5) {
          const k = this.indexAt(m + ds);
          const taper = Math.min(1, Math.max(0, (span + 3 - Math.abs(ds)) / 3));
          arr[k] = Math.max(arr[k], this.halfWidth + (reach - this.halfWidth) * taper);
        }
      }
    }
  }

  /** s-range membership that handles wrap-around ranges. */
  inRange(s, s0, s1) {
    const L = this.length;
    s = ((s % L) + L) % L;
    s0 = ((s0 % L) + L) % L;
    s1 = ((s1 % L) + L) % L;
    return s0 <= s1 ? s >= s0 && s < s1 : s >= s0 || s < s1;
  }

  zoneAt(s) {
    return this.zones[this.zoneIndex[this.indexAt(s)]];
  }

  wrapS(s) {
    const L = this.length;
    return ((s % L) + L) % L;
  }

  /** Signed shortest distance from s0 forward to s1 (in [-L/2, L/2]). */
  deltaS(s0, s1) {
    const L = this.length;
    let d = (s1 - s0) % L;
    if (d > L / 2) d -= L;
    if (d < -L / 2) d += L;
    return d;
  }

  indexAt(s) {
    return Math.floor(this.wrapS(s) / this.ds) % this.N;
  }

  _globalNearest(px, pz, py = null) {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.N; i++) {
      const dx = px - this.x[i];
      const dz = pz - this.z[i];
      let d2 = dx * dx + dz * dz;
      if (py !== null) {
        const dy = py - this.y[i];
        d2 += dy * dy * 4;
      }
      if (d2 < bestD) {
        bestD = d2;
        best = i;
      }
    }
    return best;
  }

  /**
   * Interpolated frame at arc length s. Writes into `out`:
   * { x, y, z, tx, tz, rx, rz, heading, curv, slope }.
   */
  frameAt(s, out = {}) {
    const N = this.N;
    const f = this.wrapS(s) / this.ds;
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const t = f - Math.floor(f);
    const lerp = (arr) => arr[i0] + (arr[i1] - arr[i0]) * t;
    out.x = lerp(this.x);
    out.y = lerp(this.y);
    out.z = lerp(this.z);
    let ttx = lerp(this.tx);
    let ttz = lerp(this.tz);
    const len = Math.hypot(ttx, ttz) || 1;
    ttx /= len;
    ttz /= len;
    out.tx = ttx;
    out.tz = ttz;
    out.rx = -ttz;
    out.rz = ttx;
    out.heading = Math.atan2(ttx, ttz);
    out.curv = lerp(this.curv);
    out.slope = lerp(this.slope);
    return out;
  }

  /** World position of track-space point (s, d). */
  pointAt(s, d, out = new THREE.Vector3()) {
    const fr = this.frameAt(s, _frame);
    out.set(fr.x + fr.rx * d, fr.y, fr.z + fr.rz * d);
    return out;
  }

  /**
   * Project a world XZ position to track space, searching near `hint`
   * (a sample index). Writes { index, s, d } into out.
   * If hint < 0 a global search is performed (py disambiguates the flyover).
   */
  project(px, pz, hint, out, py = null) {
    const N = this.N;
    let best;
    if (hint < 0) {
      best = this._globalNearest(px, pz, py);
    } else {
      best = hint;
      let bestD = Infinity;
      const W = 48;
      for (let k = -W; k <= W; k++) {
        const i = (hint + k + N) % N;
        const dx = px - this.x[i];
        const dz = pz - this.z[i];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD) {
          bestD = d2;
          best = i;
        }
      }
    }
    // Refine on the two neighbouring segments.
    let bestS = best * this.ds;
    let bestDist = Infinity;
    let bestIdx = best;
    for (let seg = -1; seg <= 0; seg++) {
      const a = (best + seg + N) % N;
      const b = (a + 1) % N;
      const ax = this.x[a];
      const az = this.z[a];
      const bx = this.x[b] - ax;
      const bz = this.z[b] - az;
      const l2 = bx * bx + bz * bz || 1;
      let t = ((px - ax) * bx + (pz - az) * bz) / l2;
      t = Math.min(1, Math.max(0, t));
      const cx = ax + bx * t;
      const cz = az + bz * t;
      const dd = (px - cx) ** 2 + (pz - cz) ** 2;
      if (dd < bestDist) {
        bestDist = dd;
        bestS = (a + t) * this.ds;
        bestIdx = a;
      }
    }
    const fr = this.frameAt(bestS, _frame);
    out.index = bestIdx;
    out.s = this.wrapS(bestS);
    out.d = (px - fr.x) * fr.rx + (pz - fr.z) * fr.rz;
    out.y = fr.y;
    return out;
  }
}

const _frame = {};

/**
 * The lap's other leg beside each sample (layout.twin: { sep, minGap }): the
 * nearest sample at least minGap metres away along the lap (so not the
 * stretch an auto is on), on the driver's right, heading the other way,
 * whose centre line is within 1.25 sep. Plain arithmetic on the layout:
 * every browser gets the same.
 */
function twinLegs(track, cfg) {
  const N = track.N;
  const twin = new Uint8Array(N);
  const twinD = new Float32Array(N);
  const twinJ = new Int32Array(N).fill(-1);
  if (!cfg) return { twin, twinD, twinJ };
  const reach = cfg.sep * 1.25; // (round a U-turn's nose the nearest one is off at an angle: not a median's width)
  const minGap = Math.round((cfg.minGap ?? 40) / track.ds);
  // a coarse grid of the samples (cells of reach)
  const cell = reach;
  const grid = new Map();
  for (let i = 0; i < N; i++) {
    const k = Math.floor(track.x[i] / cell) + ',' + Math.floor(track.z[i] / cell);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  for (let i = 0; i < N; i++) {
    const gx = Math.floor(track.x[i] / cell);
    const gz = Math.floor(track.z[i] / cell);
    let best = -1;
    let bd = reach * reach;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const j of grid.get(gx + dx + ',' + (gz + dz)) || []) {
          const along = Math.abs(i - j);
          if (Math.min(along, N - along) < minGap) continue;
          const ex = track.x[j] - track.x[i];
          const ez = track.z[j] - track.z[i];
          const d2 = ex * ex + ez * ez;
          // on the right (right = (-tz, tx)), and running the other way
          if (d2 >= bd || ex * -track.tz[i] + ez * track.tx[i] <= 0 || track.tx[i] * track.tx[j] + track.tz[i] * track.tz[j] > -0.8) continue;
          bd = d2;
          best = j;
        }
      }
    }
    if (best < 0) continue;
    twinJ[i] = best;
    twinD[i] = Math.sqrt(bd);
    twin[i] = i < best ? 1 : 2;
  }
  return { twin, twinD, twinJ };
}

/**
 * For each sample of the race road, how far to the driver's right the centre
 * line of the expressway (layout.highway, as highway.js lays it) is, or 0 if
 * it isn't right there beside the road.
 */
function expresswayOffsets(track, cfg) {
  const out = new Float32Array(track.N);
  if (!cfg) return out;
  const curve = new THREE.CatmullRomCurve3(cfg.axis.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const pts = curve.getSpacedPoints(Math.ceil(curve.getLength() / 3));
  const half = cfg.median / 2 + 0.35 + cfg.carriageway + 0.35 + cfg.verge;
  for (let i = 0; i < track.N; i++) {
    let best = Infinity;
    let bx = 0;
    let bz = 0;
    for (const p of pts) {
      const d2 = (p.x - track.x[i]) ** 2 + (p.z - track.z[i]) ** 2;
      if (d2 < best) {
        best = d2;
        bx = p.x;
        bz = p.z;
      }
    }
    const dist = Math.sqrt(best);
    const side = (bx - track.x[i]) * -track.tz[i] + (bz - track.z[i]) * track.tx[i];
    // (off to the right, and square on to the road, not round the U-turn's end of it)
    if (side > 0 && side > dist * 0.97 && dist < half + track.halfWidth + 8) out[i] = dist;
  }
  return out;
}
