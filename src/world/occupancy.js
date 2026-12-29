/**
 * Coarse 2D occupancy grid over the city. Roads, viaducts and placed
 * buildings mark cells so later placement never overlaps them.
 */
export class Occupancy {
  constructor(minX = -700, minZ = -650, maxX = 750, maxZ = 750, cell = 2) {
    this.minX = minX;
    this.minZ = minZ;
    this.cell = cell;
    this.w = Math.ceil((maxX - minX) / cell);
    this.h = Math.ceil((maxZ - minZ) / cell);
    this.grid = new Uint8Array(this.w * this.h);
  }

  _idx(x, z) {
    const i = Math.floor((x - this.minX) / this.cell);
    const j = Math.floor((z - this.minZ) / this.cell);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return -1;
    return j * this.w + i;
  }

  get(x, z) {
    const k = this._idx(x, z);
    return k < 0 ? 255 : this.grid[k];
  }

  markPoint(x, z, v = 1) {
    const k = this._idx(x, z);
    if (k >= 0) this.grid[k] = Math.max(this.grid[k], v);
  }

  markCircle(x, z, r, v = 1) {
    for (let dz = -r; dz <= r; dz += this.cell * 0.5) {
      for (let dx = -r; dx <= r; dx += this.cell * 0.5) {
        if (dx * dx + dz * dz <= r * r) this.markPoint(x + dx, z + dz, v);
      }
    }
  }

  /** Oriented rectangle centred at (cx, cz), size w (local x) by d (local z), rotated ry. */
  _rectCells(cx, cz, w, d, ry, fn) {
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const step = this.cell * 0.5;
    for (let lz = -d / 2; lz <= d / 2 + 1e-6; lz += step) {
      for (let lx = -w / 2; lx <= w / 2 + 1e-6; lx += step) {
        const x = cx + lx * cos + lz * sin;
        const z = cz - lx * sin + lz * cos;
        if (fn(x, z) === false) return false;
      }
    }
    return true;
  }

  rectFree(cx, cz, w, d, ry, margin = 0) {
    return this._rectCells(cx, cz, w + margin * 2, d + margin * 2, ry, (x, z) => this.get(x, z) === 0);
  }

  markRect(cx, cz, w, d, ry, v = 1) {
    this._rectCells(cx, cz, w, d, ry, (x, z) => {
      this.markPoint(x, z, v);
    });
  }

  /** Mark a lateral band [d0, d1] along the track between s0 and s1. */
  markTrackBand(track, s0, s1, d0, d1, v = 1) {
    const L = track.length;
    let len = s1 - s0;
    if (len < 0) len += L;
    const fr = {};
    for (let s = 0; s <= len; s += this.cell * 0.5) {
      track.frameAt(s0 + s, fr);
      for (let d = d0; d <= d1; d += this.cell * 0.5) {
        this.markPoint(fr.x + fr.rx * d, fr.z + fr.rz * d, v);
      }
    }
  }
}

/** Is (x, z) in the ring P (flat x, z)? */
export function inRing(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    if (P[i + 1] > z !== P[j + 1] > z && x < ((P[j] - P[i]) * (z - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) c = !c;
  }
  return c;
}

/** Do two rectangles (centre, width along local x, depth along local z, turned ry) overlap? */
export function obbOverlap(x1, z1, w1, d1, r1, x2, z2, w2, d2, r2) {
  // (further apart than their corners reach)
  if ((x2 - x1) ** 2 + (z2 - z1) ** 2 > (Math.hypot(w1, d1) + Math.hypot(w2, d2)) ** 2 / 4) return false;
  const axes = [r1, r2].flatMap((r) => [[Math.cos(r), -Math.sin(r)], [Math.sin(r), Math.cos(r)]]);
  const corners = (x, z, w, d, r) => {
    const c = Math.cos(r);
    const s = Math.sin(r);
    return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([lx, lz]) => [x + lx * c + lz * s, z - lx * s + lz * c]);
  };
  const A = corners(x1, z1, w1 - 0.1, d1 - 0.1, r1);
  const B = corners(x2, z2, w2 - 0.1, d2 - 0.1, r2);
  for (const [ax, az] of axes) {
    const pa = A.map(([x, z]) => x * ax + z * az);
    const pb = B.map(([x, z]) => x * ax + z * az);
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}
