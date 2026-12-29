import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';
import { GALI } from '../track/Shortcut.js';

const CURB_TOP = 0.22;
const LIFT = 0.03; // just above the surface (the material also has polygon offset)
const LIT = new THREE.Color(1, 1, 1);
const DARK = new THREE.Color(0, 0, 0);
const EPS = 0.003;

/**
 * Pools of lamplight laid ON the surface under each lamp, never floating over
 * it. A pool is a small mesh that follows the road's cross-section: the
 * carriageway, the kerb steps, the footpaths, a median, a flyover deck, or
 * whatever ground lies beyond. Where there is nothing to light (off the edge
 * of a deck) its vertices go black, which adds no light. The blob texture is
 * mapped by world distance from the lamp, so it stays round on curves.
 */
export class LightPools {
  constructor(builder, col = LIT) {
    this.b = builder;
    this.col = col; // (a sign's own colour: world/bangkokNeon.js)
    this.fr = {};
    this.proj = {};
  }

  /** Emit one row-major grid of vertices (rows x cols) as quads. */
  _grid(rows, cols, verts) {
    // (a ChunkedBuilder: the chunk the pool's first corner is in)
    const b = this.b.get ? this.b.get(verts[0][0], verts[0][2], 'pool') : this.b;
    b.note(); // (a lamp knocked down takes its pool of light with it: see Solids._fold)
    const base = b.count;
    for (const [x, y, z, lit, u, v] of verts) b.vert(x, y, z, 0, 1, 0, u, v, lit ? this.col : DARK);
    for (let j = 0; j < rows - 1; j++) {
      for (let k = 0; k < cols - 1; k++) {
        const a = base + j * cols + k;
        const c = a + cols;
        // wind so the face points up whichever way the row/column axes run
        b.idx.push(a, c, c + 1, a, c + 1, a + 1);
      }
    }
  }

  /**
   * Pool under a lamp beside (or over) the track, built in track space.
   * (lx, lz): lamp head; hint: a track sample near it; beyond(x, z): height
   * of whatever lies past the footpaths (null for plain ground).
   */
  onTrack(track, lx, lz, hint, r = 5.5, beyond = null, step = 1) {
    const fr = this.fr;
    const proj = track.project(lx, lz, hint, this.proj);
    const sL = proj.s;
    const dL = proj.d;
    // lateral breakpoints: 1 m steps plus both sides of every surface edge
    const ds = new Set();
    // (right out to r both ways: cut short, the light it still had there ended in a straight line)
    const n = Math.max(1, Math.ceil((2 * r) / step - 1e-6));
    for (let k = 0; k <= n; k++) ds.add(+(dL - r + (2 * r * k) / n).toFixed(4));
    const edges = [-CROSS.walkEnd, -(CROSS.HW + CROSS.CURB), -CROSS.HW, CROSS.HW, CROSS.HW + CROSS.CURB, CROSS.walkEnd, CROSS.oppStart - CROSS.CURB, CROSS.oppStart, CROSS.oppEnd, CROSS.oppEnd + CROSS.CURB, CROSS.farWalkEnd];
    // (the lap's own other leg beside it: its median and carriageway's edges)
    const tw = track.twin?.[track.indexAt(sL)] ? track.twinD[track.indexAt(sL)] : 0;
    if (tw) edges.push(tw - CROSS.HW - CROSS.CURB, tw - CROSS.HW, tw + CROSS.HW, tw + CROSS.HW + CROSS.CURB);
    const iL = track.indexAt(sL);
    for (const e0 of edges) {
      const e = track.varWidth ? track.warpD(iL, e0) : e0; // (a street with its own widths: its own kerbs)
      if (e < dL - r || e > dL + r) continue;
      ds.add(+(e - EPS).toFixed(4));
      ds.add(+(e + EPS).toFixed(4));
    }
    const cols = [...ds].sort((a, b) => a - b);
    const rows = [];
    for (let k = 0; k <= n; k++) rows.push(sL - r + (2 * r * k) / n);

    const verts = [];
    for (const s of rows) {
      track.frameAt(s, fr);
      const i = track.indexAt(s);
      const row = cols.map((d) => {
        const x = fr.x + fr.rx * d;
        const z = fr.z + fr.rz * d;
        return [x, surfaceY(track, i, d, x, z, beyond), z];
      });
      // nothing to light: sit at the nearest lit height (it adds no light)
      let last = row.find((p) => p[1] !== null)?.[1] ?? track.y[i];
      for (const p of row) {
        if (p[1] === null) p.push(false);
        else {
          last = p[1];
          p.push(true);
        }
        p[1] = (p[1] ?? last) + LIFT;
      }
      for (const [x, y, z, lit] of row) verts.push([x, y, z, lit, (x - lx) / (2 * r) + 0.5, (lz - z) / (2 * r) + 0.5]);
    }
    this._grid(rows.length, cols.length, orientUp(verts, rows.length, cols.length));
  }

  /** Pool on an arbitrary surface given by height(x, z) (null = unlit). */
  onSurface(lx, lz, height, r = 5.5, n = 12) {
    const verts = [];
    for (let j = 0; j <= n; j++) {
      for (let k = 0; k <= n; k++) {
        const x = lx - r + (2 * r * k) / n;
        const z = lz - r + (2 * r * j) / n;
        const h = height(x, z);
        verts.push([x, (h ?? 0) + LIFT, z, h !== null, (x - lx) / (2 * r) + 0.5, (lz - z) / (2 * r) + 0.5]);
      }
    }
    this._grid(n + 1, n + 1, orientUp(verts, n + 1, n + 1));
  }

  /**
   * Pool under a lamp beside a shortcut's lane (track/Shortcut.js), as far as the house fronts:
   * its grid runs with the lane and breaks at the drain's and the paving's edges, or it cut
   * through the step between them.
   */
  onLane(sc, lx, lz, r = 5.5, step = 1) {
    const { d: dL, index } = sc.project(lx, lz, this.proj), hw = sc.halfWidth, out = hw + sc.verge - 0.01, n = Math.ceil((2 * r) / step), ds = new Set();
    for (let k = 0; k <= n; k++) ds.add(+Math.max(-out, Math.min(out, dL - r + (2 * r * k) / n)).toFixed(4));
    for (const e of [-hw - GALI.drain, -hw, hw, hw + GALI.drain]) if (Math.abs(e - dL) < r) ds.add(+(e - EPS).toFixed(4)).add(+(e + EPS).toFixed(4));
    const cols = [...ds].sort((a, b) => a - b), m = Math.ceil(r / sc.ds), verts = [];
    let rows = 0;
    for (let k = Math.max(0, index - m); k <= Math.min(sc.N - 1, index + m); k++, rows++) for (const d of cols) {
      const x = sc.x[k] - sc.tz[k] * d, z = sc.z[k] + sc.tx[k] * d;
      verts.push([x, Math.max(0.03, sc.groundAt(d)) + 0.02, z, true, (x - lx) / (2 * r) + 0.5, (lz - z) / (2 * r) + 0.5]);
    }
    if (rows > 1 && cols.length > 1) this._grid(rows, cols.length, orientUp(verts, rows, cols.length));
  }
}

/**
 * Flip the column order if the grid's first cell faces down, so every quad
 * is front-facing from above (the pool material is single sided).
 */
function orientUp(verts, rows, cols) {
  if (rows < 2 || cols < 2) return verts;
  const a = verts[0], b = verts[1], c = verts[cols];
  const ux = b[0] - a[0], uz = b[2] - a[2];
  const vx = c[0] - a[0], vz = c[2] - a[2];
  // triangle (a, c, c+1): normal.y of (c - a) x (b - a) must be positive
  const ny = vz * ux - vx * uz;
  if (ny > 0) return verts;
  const out = [];
  for (let j = 0; j < rows; j++) for (let k = cols - 1; k >= 0; k--) out.push(verts[j * cols + k]);
  return out;
}

/** A place across the road on the standard cross-section (Track.warpD the other way round): surfaceY reckons in its widths. */
function refD(track, i, d) {
  if (!track.varWidth) return d;
  const e = d < 0 ? -1 : 1, a = Math.abs(d);
  let p = 0, P = 0;
  for (const q of d > 0 && track.divided?.[i] ? [CROSS.HW, CROSS.HW + CROSS.CURB, CROSS.oppStart - CROSS.CURB, CROSS.oppStart, CROSS.oppEnd, CROSS.oppEnd + CROSS.CURB, CROSS.farWalkEnd] : [CROSS.HW, CROSS.HW + CROSS.CURB, CROSS.walkEnd]) {
    const Q = Math.abs(track.warpD(i, e * q));
    if (a <= Q) return e * (p + ((q - p) * (a - P)) / Math.max(1e-6, Q - P));
    p = q;
    P = Q;
  }
  return e * (p + a - P);
}

/** Height of the surface at lateral offset d from track sample i. */
function surfaceY(track, i, d, x, z, beyond) {
  d = refD(track, i, d);
  const y = track.y[i];
  const a = Math.abs(d);
  if (track.elevated[i]) return a <= CROSS.HW ? y : null; // deck only
  if (a <= CROSS.HW) return y;
  if (track.varWidth && a <= CROSS.walkEnd && (track.mouth?.[i] || 0) & (d < 0 ? 1 : 2)) return y + 0.004; // (a side street's mouth: asphalt)
  if (track.sunk?.[i]) return a < CROSS.HW + 0.65 ? null : a <= CROSS.walkEnd ? CURB_TOP : -0.07; // an underpass: the footpaths are up at ground level
  if (d > 0 && track.twin?.[i]) {
    // the median the lap's two legs share, and the other leg's carriageway and footpath
    const D = track.twinD[i];
    const kh = track.medianKerbH?.[i] ?? CURB_TOP; // (Marine Drive's median kerbs stand higher)
    if (d <= CROSS.HW + CROSS.CURB) return y + kh;
    if (d < D - CROSS.HW - CROSS.CURB) return y + (kh > CURB_TOP ? kh + 0.02 : CURB_TOP + 0.04);
    if (d < D - CROSS.HW) return y + kh;
    if (d <= D + CROSS.HW) return y;
    if (d <= D + CROSS.HW + CROSS.CURB + CROSS.WALK) return y + CURB_TOP;
  } else if (d > 0 && track.divided[i]) {
    const kh = track.medianKerbH?.[i] ?? CURB_TOP;
    if (d <= CROSS.HW + CROSS.CURB) return y + kh;
    if (d < CROSS.oppStart - CROSS.CURB) return y + (kh > CURB_TOP ? kh + 0.02 : CURB_TOP + 0.04); // median
    if (d < CROSS.oppStart) return y + kh;
    if (d <= CROSS.oppEnd) return y; // opposite carriageway
    if (d <= CROSS.farWalkEnd) return y + CURB_TOP;
  } else if (a <= CROSS.walkEnd) return y + CURB_TOP;
  return beyond?.(x, z) ?? -0.07; // open ground (the ground plane is at -0.1)
}
