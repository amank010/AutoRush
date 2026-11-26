import * as THREE from 'three';
import { farCarriageway, FAR, MEDIAN_SPAN } from '../world/corridor.js';

const LANE_W = 3.5; // m: about as wide as a lane is painted
const SIDE_ROOM = 150; // m of two-way road a driver wants left, to bother going over
const CHECK = 0.2; // s between looks for a way across the median
const BODY = 1.5; // m: what has to fit along the way across (its body, and some room to miss)
export const CROSS_SPEED = 27; // m/s: the most it takes a median at
const DWELL = 9; // s on one side of the road before it thinks of going back over
const SCAN = 2.5; // m between looks along the far side for what stands on it

/**
 * The lanes of a track, for the drivers: how many the road has, and along
 * each stretch of two-way road (track.twoWay) where the other carriageway
 * lies. Sample by sample, so a road's bends and NH-48's wandering expressway
 * come out right.
 */
export class Lanes {
  constructor(track) {
    const N = track.N;
    this.track = track;
    this.hw = track.halfWidth;
    this.count = Math.max(2, Math.round((2 * this.hw) / LANE_W));
    this.farC = new Float32Array(N); // the other carriageway's centre, from the road's (0: none here)
    this.farHW = new Float32Array(N); // and its half width
    this.runOf = new Int16Array(N).fill(-1); // which stretch of two-way road (-1: none)
    this.runEnd = new Int32Array(N); // samples on to that stretch's end
    this.share = 0; // how much of a lap is two-way road
    (track.twoWay || []).forEach(({ i0, n }, r) => {
      for (let k = 0; k < n; k++) {
        const i = (i0 + k) % N;
        this.runOf[i] = r;
        this.runEnd[i] = n - k;
        if (farCarriageway(track, i)) {
          this.farC[i] = FAR.c;
          this.farHW[i] = FAR.hw;
          this.share += 1 / N;
        }
      }
    });
  }

  /**
   * What stands on the far carriageway (a flyover's pier, a toll plaza's booths):
   * looked over once, the first time anyone asks, since the city it needs is built
   * after the track. For each sample and lane: is it clear? And how far ahead does
   * the far side stay open, with at least one lane clear, up to the next thing right across it?
   */
  _scan() {
    if (this.scanned || !this.track.solids) return;
    this.scanned = true;
    const tr = this.track;
    const N = tr.N;
    const free = (this.farFree = new Uint8Array(N * this.count).fill(1));
    const open = new Uint8Array(N).fill(1);
    const P2 = new THREE.Vector3();
    const every = Math.max(1, Math.round(SCAN / tr.ds));
    for (let i = 0; i < N; i += every) {
      if (!this.farC[i]) continue;
      let any = false;
      for (let k = 0; k < this.count; k++) {
        tr.pointAt(i * tr.ds, this.farC[i] + this.offset(k, this.farHW[i]), P2);
        const clear = tr.solids.clearAt(P2.x, P2.z, P2.y, BODY);
        for (let j = 0; j < every; j++) free[((i + j) % N) * this.count + k] = clear ? 1 : 0;
        any ||= clear;
      }
      if (!any) for (let j = 0; j < every; j++) open[(i + j) % N] = 0;
    }
    // walk back round the lap: from each sample, how much far side is open ahead
    this.farRoom = new Float32Array(N);
    for (let pass = 0, room = 0; pass < 2; pass++) {
      for (let i = N - 1; i >= 0; i--) {
        room = this.farC[i] && open[i] ? room + tr.ds : 0;
        this.farRoom[i] = room;
      }
    }
  }

  /** Is lane k clear of anything standing on the far carriageway at sample i? */
  farLaneFree(i, k) {
    this._scan();
    return !this.farFree || !!this.farFree[i * this.count + k];
  }

  /** The race road's half width at sample i (a street of its own widths: layout.sections). */
  hwAt(i) {
    return this.track.hwAt(i);
  }

  /** Lane k (from the left) on a carriageway of half width hw: its offset from that carriageway's centre. */
  offset(k, hw = this.hw) {
    return -hw + ((k + 0.5) * 2 * hw) / this.count;
  }

  /** Metres of two-way road left ahead of sample i, as far as something right across its far side (0: none). */
  left(i) {
    this._scan();
    const end = this.runEnd[i] * this.track.ds;
    return this.farRoom ? Math.min(end, this.farRoom[i]) : end;
  }

  /** Is lateral offset d at sample i on the other carriageway? */
  isFar(i, d) {
    return this.farC[i] > 0 && d > this.farC[i] - this.farHW[i] - 0.5;
  }
}

const smooth = (t) => t * t * (3 - 2 * t);
const P = new THREE.Vector3();

/**
 * One driver's way down the road: the lane it holds, the carriageway it is on
 * and, when it wants the other one, a planned way across the median, taken
 * only where nothing solid (a tree, a lamp) stands on the line. AIDriver and
 * PoliceDriver both steer by it.
 */
export class LanePlan {
  constructor(lanes, rnd) {
    this.lanes = lanes;
    this.rnd = rnd;
    this.lane = -1;
    this.wantFar = false;
    this.onFar = false;
    this.cross = null; // the way across: { s0, d0, d1, len, far }
    this.check = 0;
    this.since = DWELL; // s since it last went over
    this.dwell = DWELL; // s it stays on a side before going back over
    this.ignore = null; // who needn't be waited for on the way over (the one a police unit is after)
    this.bold = false; // goes over unless it would really hit someone (in a chase, a road with nobody on it never comes)
    this.d = 0; // where it wants to be now
    this.c0 = 0; // the centre of the carriageway it is on
    this.chw = lanes.hw; // and its half width
  }

  /** Going over from d to d1, gap metres behind o: would they meet, both holding their speed? */
  _wouldHit(o, v, gap, d, d1, len) {
    const secs = len / Math.max(v.speed, 8);
    for (let t = 0; t <= 1; t += 0.125) {
      const apart = gap - (v.speed - o.speed) * secs * t;
      if (Math.abs(apart) < 4.5 && Math.abs(o.proj.d - (d + (d1 - d) * smooth(t))) < 2.2) return true;
    }
    return false;
  }

  /** A clear way across to lane offset d1, from (s, d) on the road? */
  _tryCross(v, s, d, d1, far) {
    const L = this.lanes;
    const tr = L.track;
    // (long and easy: the slower it goes, the sooner it is over)
    const len = Math.max(30, Math.abs(d1 - d) * (1.5 + Math.min(CROSS_SPEED, Math.max(10, v.speed)) * 0.14));
    // (nobody on the way: it would cut straight across their bows)
    for (const o of this.others || []) {
      if (o === v || o === this.ignore || o.absent) continue;
      const gap = tr.deltaS(s, o.proj.s);
      if (this.bold) {
        if (this._wouldHit(o, v, gap, d, d1, len)) return false;
        continue;
      }
      if (gap < -7 || gap > Math.min(len * 0.7, 28)) continue;
      const lo = Math.min(d, d1) - 2.2;
      const hi = Math.max(d, d1) + 2.2;
      if (o.proj.d > lo && o.proj.d < hi) return false;
    }
    const solids = tr.solids;
    for (let a = 0; a <= len + 6; a += 2.5) {
      const dk = d + (d1 - d) * smooth(Math.min(1, a / len));
      // over a median only by an opening in it (no driving through its hedges)
      const ik = tr.indexAt(s + a);
      if (tr.divided?.[ik] && dk > L.hwAt(ik) && dk < L.hwAt(ik) + MEDIAN_SPAN && !tr.medianCut?.[ik]) return false;
      if (solids) {
        tr.pointAt(s + a, dk, P);
        if (!solids.clearAt(P.x, P.z, P.y, BODY)) return false;
      }
    }
    this.cross = { s0: s, d0: d, d1, len, far };
    return true;
  }

  /**
   * Where to steer, look metres down the road (sets this.d, and onFar, c0, chw).
   * v: the vehicle; s: how far round it is.
   */
  update(dt, v, s, look) {
    const L = this.lanes;
    const tr = L.track;
    const i = v.proj.index;
    const k = tr.indexAt(s + look);
    if (this.lane < 0) this.lane = Math.min(L.count - 1, Math.max(0, Math.floor(((v.proj.d + L.hwAt(i)) * L.count) / (2 * L.hwAt(i)))));
    if (this.cross) {
      const c = this.cross;
      const u = Math.min(1, tr.deltaS(c.s0, s + look) / c.len);
      this.d = c.d0 + (c.d1 - c.d0) * smooth(Math.max(0, u));
      this.onFar = c.far;
      if (tr.deltaS(c.s0, s) >= c.len || !L.farC[k]) this.cross = null;
    } else {
      this.onFar = L.isFar(i, v.proj.d);
      this.check -= dt;
      this.since += dt;
      const room = L.left(i);
      // (no going over with the far side about to end or blocked: only to be sent back.
      // And staying a while on the side it chose: every crossing costs time. Unless it
      // must get back: then as soon as it can)
      const want = this.wantFar && room > SIDE_ROOM;
      const mustBack = this.onFar && room < SIDE_ROOM;
      if (want !== this.onFar && L.farC[k] && this.check <= 0 && (mustBack || this.since > this.dwell)) {
        this.check = CHECK;
        const d1 = want ? L.farC[k] + L.offset(this.lane, L.farHW[k]) : L.offset(this.lane, L.hwAt(k));
        if (this._tryCross(v, s, v.proj.d, d1, want)) this.since = 0;
      }
      if (this.cross) return this.update(0, v, s, look);
      // over there, its lane running into something: the nearest one that doesn't
      if (this.onFar && L.farC[k] && !L.farLaneFree(k, this.lane)) {
        for (const o of [1, -1, 2, -2, 3, -3, 4, -4]) {
          const n = this.lane + o;
          if (n >= 0 && n < L.count && L.farLaneFree(k, n)) {
            this.lane = n;
            break;
          }
        }
      }
      this.d = this.onFar && L.farC[k] ? L.farC[k] + L.offset(this.lane, L.farHW[k]) : L.offset(this.lane, L.hwAt(k));
    }
    this.c0 = this.onFar && L.farC[k] ? L.farC[k] : 0;
    this.chw = this.onFar && L.farC[k] ? L.farHW[k] : L.hwAt(k);
    return this.d;
  }

  /** Hold a lane with nobody in the way, near this one. others: the vehicles about. */
  pickLane(v, s, others) {
    const L = this.lanes;
    const tr = L.track;
    let best = this.lane;
    let bestCost = Infinity;
    for (let k = 0; k < L.count; k++) {
      const d = this.c0 + L.offset(k, this.chw);
      let cost = Math.abs(k - this.lane) * 0.6 + this.rnd() * 1.4;
      for (const o of others) {
        if (o === v || o.absent) continue;
        const gap = tr.deltaS(s, o.proj.s);
        if (gap > -6 && gap < 30 && Math.abs(o.proj.d - d) < 1.8) cost += gap > 0 ? 2 : 1;
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = k;
      }
    }
    this.lane = best;
  }
}
