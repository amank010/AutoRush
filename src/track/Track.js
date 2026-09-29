import * as THREE from 'three';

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

    // Elevation profile.
    const keys = layout.elevation.map((k) => ({ s: this.cpS[k.cp] + k.off, y: k.y }));
    for (let i = 0; i < N; i++) {
      const s = i * this.ds;
      let h = 0;
      for (let k = 0; k < keys.length - 1; k++) {
        const k0 = keys[k];
        const k1 = keys[k + 1];
        if (s >= k0.s && s <= k1.s) {
          const t = smootherstep((s - k0.s) / (k1.s - k0.s));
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
