import { geoFrame } from './route.js';

/**
 * A lane's verge, lower than the race road's footpath (whose kerb is 0.22 m and
 * runs on to shop fronts and walls): an auto can ride up onto it, out to the house
 * fronts or the railings, and knock down what stands there (the user, 9 Dec 2026:
 * "the shortcut area should allow the auto to hit footpath also ... so the auto
 * will hit till the buildings"). Distances out from the lane's asphalt edge.
 *  GALI  a village gali: an open drain, then paving up to the shop-houses;
 *  LAWN  a lane across lawns: a kerb and a footpath up to the iron railings.
 */
export const GALI = { drain: 0.55, front: 2.1, drainY: 0.05, paveY: 0.14 };
export const LAWN = { walk: 2.2, kerb: 0.3, y: 0.22, rail: 2.0 };
const VERGE_RAMP = 8; // m along the lane, past its kerb line at either end, for the verge to open up
const VERGE_SLOPE = 0.5; // (and at most this far out or in, per metre along: no sudden steps)
const CELL = 4; // m: the grid that finds the lane's nearest sample from a point

/**
 * A shortcut: a real lane off the race road (from the map) that joins it
 * again further round the lap. It has its own centreline, sampled every
 * metre, from a point on the race road out through an opening in the
 * footpath, along the lane, and back in through another opening. While an
 * auto is on it (see Vehicle._shortcut) it drives against the lane's walls
 * instead of the race road's, and its progress round the lap runs from the
 * mouth it took to the mouth it comes out of, evenly along the lane.
 *
 * def: { name, way: [[x, z]...] real metres (the lane, from its end by the
 * race road to its other end), halfWidth, radius (its corners) }.
 */
export class Shortcut {
  constructor(track, def) {
    this.def = def;
    this.name = def.name;
    this.halfWidth = def.halfWidth ?? 3.6;
    const f = geoFrame(track.layout.geo);
    const lane = def.way.map(([x, z]) => f.toGame(x, z));
    const HW = track.halfWidth;
    // the race road at either end: where the lane leaves and rejoins it
    const end = (p, lead) => {
      const i = track._globalNearest(p[0], p[1]);
      const fr = track.frameAt(i * track.ds, {});
      const side = (p[0] - fr.x) * fr.rx + (p[1] - fr.z) * fr.rz < 0 ? -1 : 1;
      const at = (s, d) => {
        const g = track.frameAt(s, {});
        return [g.x + g.rx * d, g.z + g.rz * d];
      };
      const s = i * track.ds;
      // on the road (a lane in from the kerb), then the kerb line, then the lane
      return { s, side, pts: lead < 0 ? [at(s - 14, side * (HW - 2.4)), at(s - 2, side * (HW + 1))] : [at(s + 2, side * (HW + 1)), at(s + 14, side * (HW - 2.4))] };
    };
    const a = end(lane[0], -1);
    const b = end(lane[lane.length - 1], 1);
    this.side0 = a.side;
    this.side1 = b.side;
    this.sIn = track.wrapS(a.s - 14); // where the lane's centreline leaves the race road
    this.sOut = track.wrapS(b.s + 14); // and where it rejoins it
    this.mouth0 = a.s; // the openings in the footpath
    this.mouth1 = b.s;
    this.skip = track.deltaS(this.sIn, this.sOut);
    if (this.skip < 0) this.skip += track.length;
    const poly = roundCorners([...a.pts, ...lane, ...b.pts], def.radius ?? 9);
    // resample every metre
    const cum = [0];
    for (let k = 1; k < poly.length; k++) cum.push(cum[k - 1] + Math.hypot(poly[k][0] - poly[k - 1][0], poly[k][1] - poly[k - 1][1]));
    const total = cum[cum.length - 1];
    const N = Math.max(2, Math.round(total));
    this.N = N + 1;
    this.length = total;
    this.ds = total / N;
    this.x = new Float32Array(this.N);
    this.z = new Float32Array(this.N);
    this.tx = new Float32Array(this.N);
    this.tz = new Float32Array(this.N);
    let j = 0;
    for (let k = 0; k <= N; k++) {
      const s = k * this.ds;
      while (j < cum.length - 2 && cum[j + 1] < s) j++;
      const t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
      this.x[k] = poly[j][0] + (poly[j + 1][0] - poly[j][0]) * t;
      this.z[k] = poly[j][1] + (poly[j + 1][1] - poly[j][1]) * t;
    }
    for (let k = 0; k <= N; k++) {
      const p = Math.max(0, k - 1);
      const n = Math.min(N, k + 1);
      const dx = this.x[n] - this.x[p];
      const dz = this.z[n] - this.z[p];
      const l = Math.hypot(dx, dz) || 1;
      this.tx[k] = dx / l;
      this.tz[k] = dz / l;
    }
    // how far along the lane its two ends overlap the race road (the
    // openings: there the auto can be on either)
    this.mouthIn = 20;
    this.mouthOut = total - 20;
    // where it crosses the kerb line at either end (its lap position runs
    // with the road's up to here, then evenly along the lane)
    const kerb = (p) => this.project(p[0], p[1], {}).u;
    this.uIn = kerb(a.pts[1]);
    this.uOut = kerb(b.pts[0]);
    // the verge (GALI, LAWN): how far out from the centre an auto may go, by sample and side
    // (the asphalt's edge until the world fits the verge, see fitVerge)
    this.gali = !!def.houses;
    this.verge = this.gali ? GALI.front : LAWN.rail;
    this.wallL = null;
    this.wallR = null;
    // a coarse grid over the lane and its verge: each cell's nearest sample (a hint for project)
    this.cells = new Map();
    const pad = this.halfWidth + this.verge + 2;
    for (let k = 0; k < this.N; k++) {
      for (let i = Math.floor((this.x[k] - pad) / CELL); i <= Math.floor((this.x[k] + pad) / CELL); i++) {
        for (let j = Math.floor((this.z[k] - pad) / CELL); j <= Math.floor((this.z[k] + pad) / CELL); j++) {
          const key = i * 65536 + j;
          const was = this.cells.get(key);
          const cx = (i + 0.5) * CELL - this.x[k];
          const cz = (j + 0.5) * CELL - this.z[k];
          const d2 = cx * cx + cz * cz;
          if (was === undefined || d2 < was[1]) this.cells.set(key, [k, d2]);
        }
      }
    }
    this._pr = {};
  }

  /**
   * The verge's walls: reach(k, side) says how far out from the centre the ground stays
   * clear of the race road at sample k (world/shortcuts.js); at the lane's ends, where it
   * crosses the race road's footpath, only the asphalt, the verge opening up past them.
   */
  fitVerge(reach) {
    const hw = this.halfWidth;
    const ramp = (u) => Math.min(1, Math.max(0, Math.min(u - this.uIn - 4, this.uOut - 4 - u) / VERGE_RAMP));
    const fit = (side) => {
      const w = new Float32Array(this.N);
      for (let k = 0; k < this.N; k++) w[k] = hw + Math.max(0, Math.min(this.verge, reach(k, side) - hw)) * ramp(k * this.ds);
      const step = VERGE_SLOPE * this.ds;
      for (let k = 1; k < this.N; k++) w[k] = Math.min(w[k], w[k - 1] + step);
      for (let k = this.N - 2; k >= 0; k--) w[k] = Math.min(w[k], w[k + 1] + step);
      return w;
    };
    this.wallL = fit(-1);
    this.wallR = fit(1);
  }

  /** How far out from the centre an auto's side may go at sample k, on side (-1 left, 1 right). */
  wallAt(k, side) {
    return (side < 0 ? this.wallL : this.wallR)?.[k] ?? this.halfWidth;
  }

  /** The ground's height d out from the centre (the lane is at street level: y 0). */
  groundAt(d) {
    const a = Math.abs(d) - this.halfWidth;
    if (a <= 0) return 0;
    if (!this.gali) return LAWN.y;
    return a < GALI.drain ? GALI.drainY : GALI.paveY;
  }

  /**
   * Is (x, z) on this lane or its verge, pad metres wider, between its ends' kerb lines?
   * Fills out as project does; false off it (cheaply, by the grid, far from it).
   */
  covers(x, z, pad = 0, out = this._pr) {
    const c = this.cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL));
    if (!c) return false;
    this.project(x, z, out, c[0]);
    return !out.past && out.u > this.uIn && out.u < this.uOut && Math.abs(out.d) < this.halfWidth + this.verge + pad;
  }

  /**
   * Nearest point of the lane to (x, z): out = { index, u (metres along),
   * d (signed, + to the lane's right) }. hint: the last index (or -1).
   */
  project(x, z, out, hint = -1) {
    let best = 0;
    let bd = Infinity;
    const lo = hint < 0 ? 0 : Math.max(0, hint - 40);
    const hi = hint < 0 ? this.N - 1 : Math.min(this.N - 1, hint + 40);
    for (let k = lo; k <= hi; k++) {
      const d2 = (this.x[k] - x) ** 2 + (this.z[k] - z) ** 2;
      if (d2 < bd) {
        bd = d2;
        best = k;
      }
    }
    const dx = x - this.x[best];
    const dz = z - this.z[best];
    const along = dx * this.tx[best] + dz * this.tz[best];
    out.index = best;
    out.u = Math.max(0, Math.min(this.length, best * this.ds + along));
    out.d = dx * -this.tz[best] + dz * this.tx[best];
    out.past = (best === 0 && along < 0) || (best === this.N - 1 && along > 0); // off either end
    return out;
  }

  /** Lap position (race road arc length) that a point `u` metres along the lane counts as. */
  lapS(track, u) {
    const a = this.uIn;
    const b = this.uOut;
    let s;
    if (u <= a) s = this.sIn + u;
    else if (u >= b) s = this.sIn + this.skip - (this.length - u);
    else s = this.sIn + a + ((u - a) / (b - a)) * (this.skip - a - (this.length - b));
    return track.wrapS(s);
  }
}

/** Open polyline with every corner rounded to (at most) radius r. */
function roundCorners(P, r) {
  const out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1];
    const b = P[i];
    const c = P[i + 1];
    const u = [b[0] - a[0], b[1] - a[1]];
    const v = [c[0] - b[0], c[1] - b[1]];
    const lu = Math.hypot(u[0], u[1]);
    const lv = Math.hypot(v[0], v[1]);
    const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    const th = Math.abs(turn);
    if (th < 0.05 || lu < 1e-6 || lv < 1e-6) {
      out.push(b);
      continue;
    }
    const t = Math.min(r * Math.tan(th / 2), lu * 0.48, lv * 0.48);
    const rr = t / Math.tan(th / 2);
    const nu = [u[0] / lu, u[1] / lu];
    const p0 = [b[0] - nu[0] * t, b[1] - nu[1] * t];
    const sgn = Math.sign(turn);
    const cx = p0[0] - nu[1] * rr * sgn;
    const cz = p0[1] + nu[0] * rr * sgn;
    const a0 = Math.atan2(p0[1] - cz, p0[0] - cx);
    const steps = Math.max(2, Math.ceil((rr * th) / 2));
    for (let k = 0; k <= steps; k++) {
      const ang = a0 + (turn * k) / steps;
      out.push([cx + Math.cos(ang) * rr, cz + Math.sin(ang) * rr]);
    }
  }
  out.push(P[P.length - 1]);
  return out;
}
