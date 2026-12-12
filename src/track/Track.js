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

// The one standard cross-section a road is built to (roadMesh.js and
// corridor.js have the same numbers): the kerb's width, the median's and the
// footpath's. Track.warpD maps it onto a track's real one (layout.sections).
const SECTION_REF = { CURB: 0.35, MEDIAN: 3.0, WALK: 4.15 };
// m: how far one street's cross-section takes to become the next's
const SECTION_EASE = 24;

/**
 * Per sample: the carriageway's half-width, the median's width and the
 * footpath's (layout.sections: [{ from, to, hw, median, walk }] by control
 * point and metres; outside them the layout's halfWidth and the standard
 * median and footpath), eased from one section to the next.
 */
function sectionsOf(track, sections) {
  const N = track.N;
  const hws = new Float32Array(N).fill(track.halfWidth);
  const meds = new Float32Array(N).fill(SECTION_REF.MEDIAN);
  const walks = new Float32Array(N).fill(SECTION_REF.WALK);
  if (!sections?.length) return { hws, meds, walks, varied: false };
  const raw = [hws.slice(), meds.slice(), walks.slice()];
  for (const sc of sections) {
    const s0 = track.cpS[sc.from[0]] + sc.from[1];
    const s1 = track.cpS[sc.to[0]] + sc.to[1];
    for (let i = 0; i < N; i++) {
      if (!track.inRange(i * track.ds, s0, s1)) continue;
      if (sc.hw != null) raw[0][i] = sc.hw;
      if (sc.median != null) raw[1][i] = sc.median;
      if (sc.walk != null) raw[2][i] = sc.walk;
    }
  }
  // (a moving average SECTION_EASE long: each section's own numbers through
  // its middle, a straight change across its ends)
  const R = Math.max(1, Math.round(SECTION_EASE / 2 / track.ds));
  const out = [hws, meds, walks];
  raw.forEach((arr, q) => {
    let acc = 0;
    for (let k = -R; k <= R; k++) acc += arr[(k + N) % N];
    for (let i = 0; i < N; i++) {
      out[q][i] = acc / (2 * R + 1);
      acc += arr[(i + R + 1) % N] - arr[(i - R + N) % N];
    }
  });
  return { hws, meds, walks, varied: true };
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
    // (a shuttle's way back runs over its way up: each point found on the way heading as it does)
    this.cpS = pts.map((p, k) => {
      if (!layout.shuttle) return this._globalNearest(p.x, p.z) * this.ds;
      const a = pts[(k - 1 + pts.length) % pts.length];
      const b = pts[(k + 1) % pts.length];
      return this._globalNearest(p.x, p.z, null, b.x - a.x, b.z - a.z) * this.ds;
    });

    // A sprint (layout.sprint, the Atal Tunnel's): one run from the start
    // line to a finish line part way round; the rest of the lap (it must
    // close: everything else here is laps) is hidden, deep underground,
    // never driven. raceLength: how far a race is (a lap's length otherwise).
    const sprint = layout.sprint;
    this.hidden = new Uint8Array(N);
    this.sprint = !!sprint;
    this.raceLength = L;
    // (closedS: where the road is closed off either side of the hidden end, a
    // barricade across it, so nobody drives in: the run-out's far end, and
    // behind the grid. Between them, going on round, nothing may be put.)
    this.closedS = null;
    if (sprint) {
      this.raceLength = this.cpS[sprint.finish[0]] + sprint.finish[1];
      const h0 = this.cpS[sprint.hidden[0]];
      const h1 = this.cpS[sprint.hidden[1]];
      for (let i = 0; i < N; i++) if (this.inRange(i * this.ds, h0 + this.ds, h1)) this.hidden[i] = 1;
      this.closedS = [Math.max(this.raceLength + 120, h0 - 60), h1 + 40];
    }
    // lapMarks: where round the lap each lap of a race ends (a lap race: at the
    // line, the lap's end; a sprint: its finish)
    this.lapMarks = [this.raceLength];
    // A shuttle (layout.shuttle, the Atal Tunnel's): a lap is one way along a
    // road the race goes up and comes back down, round a turning bay at each
    // end; the track's lap is there and back, each end a lap's end. The way
    // back runs over the way up: mirror[i], its samples where it does (nothing
    // of the world built twice for them), mate[i] the other way's sample
    // beside each (mateD how far, -1 none). raceLength: the first lap's.
    this.shuttle = !!layout.shuttle;
    this.legs = [[0, this.raceLength]];
    this.mirror = null;
    this.bay = null;
    if (layout.shuttle) {
      const ends = layout.shuttle.ends.map((k) => this.cpS[k]).sort((a, b) => a - b);
      this.lapMarks = ends;
      this.raceLength = ends[0];
      const b0 = this.cpS[layout.shuttle.back[0]];
      const b1 = this.cpS[layout.shuttle.back[1]];
      // (the racing stretches, each a leg: up to the end; back from the bay to the start)
      this.legs = [[0, ends[0]], [b0, ends[1]]];
      // (the half of the lap that is the way back: from the top bay's apex to the bottom one's, wayAt)
      this.backHalf = layout.shuttle.turns.map((k) => this.cpS[k]);
      const { mate, mateD } = mates(this, 20);
      this.mate = mate;
      this.mateD = mateD;
      // (the turning bays: where the two ways part round an island)
      this.bay = new Uint8Array(N);
      for (const [a, b] of layout.shuttle.bays || []) {
        for (let si = this.cpS[a]; this.inRange(si, this.cpS[a], this.cpS[b]); si += this.ds) this.bay[this.indexAt(si)] = 1;
      }
      this.mirror = new Uint8Array(N);
      const paved = (layout.shuttle.paved || []).map(([a, b]) => [this.cpS[a[0]] + a[1], this.cpS[b[0]] + b[1]]);
      for (let i = 0; i < N; i++) {
        const si = i * this.ds;
        if (!this.inRange(si, b0, b1)) continue;
        if ((mateD[i] >= 0 && mateD[i] < 1) || paved.some(([a, b]) => this.inRange(si, a, b))) this.mirror[i] = 1;
      }
    }
    // (layout.finishGrid: past the line at the race's end the field pulls up in its finishing order, parkSpot)
    this.finishGrid = layout.finishGrid || (sprint ? { front: 100 } : null);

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
    // (a mountain road, layout.heightAt: the real road's own climb, read off
    // its smoothed profile at every sample; no flyover's ramps)
    const heightAt = layout.heightAt;
    for (let i = 0; heightAt && i < N; i++) y[i] = heightAt(x[i], z[i]);
    // (read off a profile point by point it carries small kinks, where the
    // nearest point of the centre line moves from one stretch to the next:
    // eased out over ~25 m, twice, or a kink is a crest that throws autos)
    // (never across a sprint's hidden end: the visible road keeps its own
    // heights right up to where the hidden one dives away underground)
    const hid = this.hidden;
    for (let pass = 0; heightAt && pass < 2; pass++) {
      const R = Math.max(1, Math.round(12 / this.ds));
      const src = y.slice();
      for (let i = 0; i < N; i++) {
        let acc = 0;
        let n = 0;
        for (let k = -R; k <= R; k++) {
          const j = (i + k + N) % N;
          if (hid[j] !== hid[i]) continue;
          acc += src[j];
          n++;
        }
        y[i] = acc / n;
      }
    }
    for (let i = 0; !heightAt && i < N; i++) {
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
    // (a mountain road's heights are above its own datum, not a city's ground: nothing sunk)
    for (let i = 0; i < N; i++) this.sunk[i] = !heightAt && y[i] < -0.05 ? 1 : 0;
    for (const u of this.underpasses) {
      for (let s = u.r0; s <= u.r1; s += this.ds) this.roofed[this.indexAt(s)] = 1;
    }
    // a tunnel through a mountain (layout.tunnels, the Atal Tunnel): roofed, not sunk
    this.tunnels = (layout.tunnels || []).map((t) => ({ s0: this.cpS[t.from[0]] + t.from[1], s1: this.cpS[t.to[0]] + t.to[1] }));
    for (const t of this.tunnels) {
      for (let s = t.s0; this.inRange(s, t.s0, t.s1 + this.ds); s += this.ds) {
        this.roofed[this.indexAt(s)] = 1;
        if (s - t.s0 > this.length) break;
      }
    }

    // gaps in the road (layout.voids: the Collision's broken slabs): nothing to drive on, an
    // auto too slow to fly across falls in (Vehicle._vertical, Game._voidRescue)
    this.voids = (layout.voids || []).map((v) => ({ s0: this.cpS[v.from[0]] + v.from[1], s1: this.cpS[v.to[0]] + v.to[1] }));
    this.void = this.voids.length ? new Uint8Array(N) : null;
    for (const v of this.voids) {
      for (let s = v.s0; this.inRange(s, v.s0, v.s1); s += this.ds) {
        this.void[this.indexAt(s)] = 1;
        if (s - v.s0 > this.length) break;
      }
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

    // the road's own cross-section along the lap (layout.sections: a real
    // city's streets aren't all one width, Indiranagar's 100 Feet Road is wider
    // than CMH Road under the metro): per sample, the carriageway's half-width,
    // the median's width beside it and the footpath's. A track without
    // sections keeps the one cross-section everywhere (roadMesh CROSS)
    const sec = sectionsOf(this, layout.sections);
    this.hws = sec.hws;
    this.meds = sec.meds;
    this.walks = sec.walks;
    this.varWidth = sec.varied;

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

  /**
   * The ground of a shortcut's lane under (x, z), its asphalt or its verge (street level,
   * whatever the race road nearby is doing), or null off every lane: for what falls there.
   */
  laneGround(x, z) {
    for (const sc of this.shortcuts || []) if (sc.covers(x, z, 0.5)) return sc.groundAt(sc._pr.d);
    return null;
  }

  /** s-range membership that handles wrap-around ranges. */
  /** Is s on a sprint's closed road (past either barricade, the hidden end between)? */
  isClosed(s) {
    return !!this.closedS && this.inRange(s, this.closedS[0], this.closedS[1]);
  }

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

  /** The carriageway's half-width at sample i (layout.sections; else layout.halfWidth). */
  hwAt(i) {
    return this.hws[i % this.N];
  }

  /**
   * A lateral offset in the track's one standard cross-section (the layout's
   * halfWidth, roadMesh's kerb, median and footpath widths) -> the same place
   * in the real cross-section at sample i (layout.sections): the carriageway
   * stretched to its own width, the kerbs kept as they are, the median and
   * the footpaths stretched to theirs, everything beyond moved out or in with
   * them. On the right of a divided road, past the median, the other
   * carriageway (as wide as this one) and its footpath. Without sections it
   * is d itself, so every other track's road is drawn exactly as before.
   */
  warpD(i, d) {
    if (!this.varWidth) return d;
    const k = ((i % this.N) + this.N) % this.N;
    const H = this.halfWidth;
    const h = this.hws[k];
    const a = d < 0 ? -d : d;
    if (a <= H) return (d * h) / H;
    const w = this.walks[k];
    const C = SECTION_REF.CURB;
    const W = SECTION_REF.WALK;
    // (the far footpath, the kerbs and the ground beyond: their own widths, moved)
    const walkOut = (a0, b0) => {
      if (a <= a0 + C) return b0 + (a - a0);
      if (a <= a0 + C + W) return b0 + C + ((a - a0 - C) * w) / W;
      return b0 + C + w + (a - a0 - C - W);
    };
    let out;
    if (d > 0 && this.divided?.[k]) {
      const M = SECTION_REF.MEDIAN;
      const m = this.meds[k];
      if (a <= H + C) out = h + (a - H);
      else if (a <= H + C + M) out = h + C + ((a - H - C) * m) / M;
      else if (a <= H + 2 * C + M) out = h + C + m + (a - H - C - M);
      else {
        const opp0 = H + 2 * C + M;
        const opp0r = h + 2 * C + m;
        if (a <= opp0 + 2 * H) out = opp0r + ((a - opp0) * h) / H;
        else out = walkOut(opp0 + 2 * H, opp0r + 2 * h);
      }
    } else out = walkOut(H, h);
    return d < 0 ? -out : out;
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

  _globalNearest(px, pz, py = null, hx = null, hz = null) {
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
      // (a way going the other way over the same road: the one heading as the auto does)
      if (hx !== null && this.tx[i] * hx + this.tz[i] * hz < 0) d2 += 400;
      if (d2 < bestD) {
        bestD = d2;
        best = i;
      }
    }
    return best;
  }

  /** The progress (m from the start) at which the k-th lap (1, 2, …) of a race ends: k laps; a shuttle's at its two ends in turn. */
  progressAtLap(k) {
    const n = this.lapMarks.length;
    return Math.floor((k - 1) / n) * this.length + this.lapMarks[(k - 1) % n];
  }

  /** Which way along the road s is: +1, or -1 on a shuttle's way back. */
  wayAt(s) {
    return this.shuttle && this.inRange(s, this.backHalf[0], this.backHalf[1]) ? -1 : 1;
  }

  /** How many laps are done at a progress. */
  lapsAt(p) {
    const L = this.length;
    const loops = Math.floor(p / L);
    const r = p - loops * L;
    let k = loops * this.lapMarks.length;
    for (const m of this.lapMarks) if (r >= m) k++;
    return k;
  }

  /**
   * The finish grid (layout.finishGrid): where the k-th auto over the line at
   * the end of a race of `laps` pulls up and parks, in the start grid's
   * formation (two abreast, 7.5 m a row, the right one 2.5 m back), the first
   * finisher at the front, `front` m past the line, everyone square to the road.
   * { s along the lap, ahead: m past the finish line, d } (null: no finish grid).
   */
  parkSpot(k, laps = 1) {
    if (!this.finishGrid) return null;
    const ahead = this.finishGrid.front - Math.floor(k / 2) * 7.5 - (k % 2) * 2.5;
    const s = this.wrapS(this.progressAtLap(laps) + ahead);
    // (two abreast: no nearer the road's edge than a metre)
    const d = (k % 2 ? 1 : -1) * Math.min(2.7, this.hwAt(this.indexAt(s)) - 1.0);
    return { s, ahead, d };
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
  project(px, pz, hint, out, py = null, hx = null, hz = null) {
    const N = this.N;
    let best;
    if (hint < 0) {
      best = this._globalNearest(px, pz, py, hx, hz);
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
 * A shuttle's other way beside each sample: the nearest sample heading the
 * other way (at least 40 m round the lap, within `reach` m), and how far off
 * it is. Plain arithmetic on the layout: every browser gets the same.
 */
function mates(track, reach) {
  const N = track.N;
  const mate = new Int32Array(N).fill(-1);
  const mateD = new Float32Array(N).fill(-1);
  const minGap = Math.round(40 / track.ds);
  const grid = new Map();
  const key = (x, z) => Math.floor(x / reach) + ',' + Math.floor(z / reach);
  for (let i = 0; i < N; i++) {
    const k = key(track.x[i], track.z[i]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  for (let i = 0; i < N; i++) {
    const gx = Math.floor(track.x[i] / reach);
    const gz = Math.floor(track.z[i] / reach);
    let best = -1;
    let bd = reach * reach;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const j of grid.get(gx + dx + ',' + (gz + dz)) || []) {
          const along = Math.abs(i - j);
          if (Math.min(along, N - along) < minGap) continue;
          if (track.tx[i] * track.tx[j] + track.tz[i] * track.tz[j] > -0.7) continue;
          const d2 = (track.x[j] - track.x[i]) ** 2 + (track.z[j] - track.z[i]) ** 2 + (track.y[j] - track.y[i]) ** 2 * 4;
          if (d2 >= bd) continue;
          bd = d2;
          best = j;
        }
      }
    }
    if (best < 0) continue;
    mate[i] = best;
    mateD[i] = Math.sqrt(bd);
  }
  return { mate, mateD };
}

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
